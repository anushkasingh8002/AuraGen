// PRIVACY RULE: Never read or send typed input values (e.g., target.value).
// Collect only field identifiers, pointer/click/focus/input timing, and error presence.

import { useEffect, useRef, useCallback, useState } from 'react'
import { TelemetrySnapshot } from '../types/telemetry.types'
import { getSocket } from '../lib/socket'

// ── Constants (aligned with PROTOCOL_SPEC & server/index.js) ─────────────────
const BATCH_INTERVAL_MS    = 500   // telemetry:batch send interval (ms)
const MOVE_THROTTLE_MS     = 50    // min ms between recorded mousemove speed samples
const RAGE_CLICK_WINDOW_MS = 1000  // sliding ms window for rage-click detection
const RAGE_CLICK_THRESHOLD = 3     // 3+ clicks in window & radius = rage
const RAGE_CLICK_RADIUS_PX = 30    // max pixel radius for rage-click clustering
const MAX_BATCH_EVENTS     = 200   // max events per telemetry:batch (drop oldest)
const HIGH_LOAD_THRESHOLD  = 65    // local threshold that triggers UI fallback callback
const MOUSE_HISTORY_WINDOW = 300   // ms of cursor history for local HUD display
const HESITATION_IDLE_MS   = 1500  // ms cursor pause for local HUD hesitation readout

type TelemetryEvent =
  | { k: 'move'; v: number; t: number }
  | { k: 'click'; f: string | null; rage: boolean; inert: boolean; t: number }
  | { k: 'focus' | 'blur' | 'input' | 'error'; f: string; t: number }

interface PointSample {
  x: number
  y: number
  ts: number
}

interface Options {
  sessionId: string | null
  formSection: string
  enabled?: boolean
  onHighCognitiveLoad?: (snap: TelemetrySnapshot) => void
}

const INTERACTIVE_SELECTOR =
  'a[href], button, input, select, textarea, label, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], [contenteditable="true"]'

function resolveFieldId(target: EventTarget | null): string | null {
  if (!target || !(target instanceof Element)) return null
  const fromWrapper = target.closest?.('[data-field-id]')?.getAttribute('data-field-id')
  if (fromWrapper) return fromWrapper
  const fromName = target.getAttribute('name')
  if (fromName) return fromName
  const fromId = target.getAttribute('id')
  return fromId || null
}

function isInertClick(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return true
  const interactive = target.closest(INTERACTIVE_SELECTOR)
  if (!interactive) return true
  if (
    (interactive instanceof HTMLButtonElement ||
      interactive instanceof HTMLInputElement ||
      interactive instanceof HTMLSelectElement ||
      interactive instanceof HTMLTextAreaElement) &&
    interactive.disabled
  ) {
    return true
  }
  return interactive.getAttribute('aria-disabled') === 'true'
}

function enqueueBounded(queue: TelemetryEvent[], evt: TelemetryEvent): void {
  queue.push(evt)
  if (queue.length > MAX_BATCH_EVENTS) {
    queue.splice(0, queue.length - MAX_BATCH_EVENTS)
  }
}

function calcWindowVelocity(history: PointSample[]): number {
  if (history.length < 2) return 0
  const a = history[0]
  const b = history[history.length - 1]
  const dt = b.ts - a.ts
  if (dt <= 0) return 0
  return Math.hypot(b.x - a.x, b.y - a.y) / dt
}

export function useFrictionEngine({
  sessionId,
  formSection,
  enabled = true,
  onHighCognitiveLoad,
}: Options) {
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot>({
    cognitiveLoadScore: 0,
    cursorVelocity: 0,
    hesitationScore: 0,
    rageClickCount: 0,
    errorRetryCount: 0,
    activeField: null,
    sessionDuration: 0,
  })

  // Mutable refs — no re-render on change
  const eventQueue         = useRef<TelemetryEvent[]>([])
  const lastMove           = useRef<PointSample | null>(null)
  const mouseHistory       = useRef<PointSample[]>([])
  const clickHistory       = useRef<PointSample[]>([])
  const visibleErrorFields = useRef<Set<string>>(new Set())
  const hesitationTimer    = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hesitation         = useRef(0)
  const rageClicks         = useRef(0)
  const errorRetries       = useRef(0)
  const activeField        = useRef<string | null>(null)
  const sessionStart       = useRef(Date.now())
  const batchTimer         = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastScore          = useRef(0)
  const serverScore        = useRef<number | null>(null)

  const recordError = useCallback((fieldId: string, now: number) => {
    errorRetries.current += 1
    enqueueBounded(eventQueue.current, { k: 'error', f: fieldId, t: now })
  }, [])

  const scanValidationErrors = useCallback(() => {
    if (typeof document === 'undefined') return
    const now = Date.now()
    const currentlyErrored = new Set<string>()
    const wrappers = document.querySelectorAll('[data-field-id]')

    wrappers.forEach((wrapper) => {
      const fieldId = wrapper.getAttribute('data-field-id')
      if (!fieldId) return
      const hasErrorUi =
        wrapper.querySelector('.error-text, [aria-invalid="true"]') !== null ||
        wrapper.getAttribute('aria-invalid') === 'true'
      if (!hasErrorUi) return

      currentlyErrored.add(fieldId)
      if (!visibleErrorFields.current.has(fieldId)) {
        recordError(fieldId, now)
      }
    })

    visibleErrorFields.current = currentlyErrored
  }, [recordError])

  // ── Signal collectors ───────────────────────────────────────────────────────

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const now = Date.now()
    const prev = lastMove.current
    if (prev && now - prev.ts < MOVE_THROTTLE_MS) return

    const sample: PointSample = { x: e.clientX, y: e.clientY, ts: now }
    if (prev) {
      const dt = now - prev.ts
      if (dt > 0) {
        const speed = Math.hypot(sample.x - prev.x, sample.y - prev.y) / dt
        enqueueBounded(eventQueue.current, {
          k: 'move',
          v: parseFloat(speed.toFixed(3)),
          t: now,
        })
      }
    }
    lastMove.current = sample

    mouseHistory.current.push(sample)
    mouseHistory.current = mouseHistory.current.filter(
      (p) => now - p.ts < MOUSE_HISTORY_WINDOW
    )

    // Reset hesitation decay timer on movement
    if (hesitationTimer.current) clearTimeout(hesitationTimer.current)
    hesitationTimer.current = setTimeout(() => {
      hesitation.current = Math.min(hesitation.current + 15, 100)
    }, HESITATION_IDLE_MS)
  }, [])

  const handleClick = useCallback((e: MouseEvent) => {
    const now = Date.now()
    const point: PointSample = { x: e.clientX, y: e.clientY, ts: now }

    clickHistory.current = clickHistory.current.filter(
      (c) => now - c.ts <= RAGE_CLICK_WINDOW_MS
    )
    clickHistory.current.push(point)

    const nearbyClicks = clickHistory.current.filter(
      (c) => Math.hypot(point.x - c.x, point.y - c.y) <= RAGE_CLICK_RADIUS_PX
    ).length
    const rage = nearbyClicks >= RAGE_CLICK_THRESHOLD
    if (rage) rageClicks.current += 1

    const f = resolveFieldId(e.target)
    const inert = isInertClick(e.target)
    enqueueBounded(eventQueue.current, { k: 'click', f, rage, inert, t: now })
  }, [])

  const handleFocus = useCallback((e: FocusEvent) => {
    const f = resolveFieldId(e.target)
    activeField.current = f
    if (f) {
      enqueueBounded(eventQueue.current, { k: 'focus', f, t: Date.now() })
    }
  }, [])

  const handleInput = useCallback((e: Event) => {
    // Privacy: resolve field identifier only — never read input value
    const f = resolveFieldId(e.target)
    if (f) {
      enqueueBounded(eventQueue.current, { k: 'input', f, t: Date.now() })
    }
  }, [])

  const handleBlur = useCallback(
    (e: FocusEvent) => {
      const now = Date.now()
      const f = resolveFieldId(e.target)
      if (f) {
        enqueueBounded(eventQueue.current, { k: 'blur', f, t: now })
      }

      const control = e.target as
        | HTMLInputElement
        | HTMLSelectElement
        | HTMLTextAreaElement
        | null
      if (control && 'validity' in control && control.validity && !control.validity.valid) {
        if (f) {
          recordError(f, now)
        } else {
          errorRetries.current += 1
        }
      }

      activeField.current = null
    },
    [recordError]
  )

  const handleInvalid = useCallback(
    (e: Event) => {
      const f = resolveFieldId(e.target)
      if (f) {
        recordError(f, Date.now())
      } else {
        errorRetries.current += 1
      }
    },
    [recordError]
  )

  // ── Local Cognitive Load Score formula (HUD / offline fallback) ─────────────
  const computeScore = useCallback((): number => {
    const velocity = calcWindowVelocity(mouseHistory.current)
    const velocityFactor   = velocity > 2 ? Math.min((velocity - 2) * 10, 40) : velocity < 0.1 ? 20 : 0
    const hesitationFactor = Math.min(hesitation.current * 0.3, 30)
    const rageFactor       = Math.min(rageClicks.current * 25, 40)
    const retryFactor      = Math.min(errorRetries.current * 10, 20)

    return Math.min(Math.round(velocityFactor + hesitationFactor + rageFactor + retryFactor), 100)
  }, [])

  // ── Batch flush loop (every 500 ms) ─────────────────────────────────────────
  const flushBatch = useCallback(() => {
    const velocity = calcWindowVelocity(mouseHistory.current)
    const localScore = computeScore()
    const score = serverScore.current ?? localScore
    const snap: TelemetrySnapshot = {
      cognitiveLoadScore: score,
      cursorVelocity:     parseFloat(velocity.toFixed(3)),
      hesitationScore:    Math.round(hesitation.current),
      rageClickCount:     Math.round(rageClicks.current),
      errorRetryCount:    errorRetries.current,
      activeField:        activeField.current,
      sessionDuration:    Date.now() - sessionStart.current,
    }

    setSnapshot(snap)

    const batch = eventQueue.current.splice(0, MAX_BATCH_EVENTS)
    try {
      const socket = getSocket()
      const activeSid = socket.getSessionId() ?? sessionId
      if (socket.connected && activeSid) {
        socket.emit('telemetry:batch', batch)
      }
    } catch {
      /* leave form usable offline */
    }

    if (Math.abs(score - lastScore.current) >= 5 || score >= HIGH_LOAD_THRESHOLD) {
      lastScore.current = score
      if (score >= HIGH_LOAD_THRESHOLD) onHighCognitiveLoad?.(snap)
    }

    // Decay local HUD signals over time
    hesitation.current = Math.max(0, hesitation.current - 2)
    rageClicks.current = Math.max(0, rageClicks.current - 0.1)
  }, [computeScore, sessionId, onHighCognitiveLoad])

  useEffect(() => {
    const socket = getSocket()
    const onScoreUpdate = (payload: { score?: number }) => {
      if (typeof payload?.score === 'number' && Number.isFinite(payload.score)) {
        serverScore.current = payload.score
      }
    }
    const onDisconnect = () => {
      serverScore.current = null
    }
    socket.on<{ score?: number }>('score:update', onScoreUpdate)
    socket.on('disconnect', onDisconnect)
    return () => {
      socket.off<{ score?: number }>('score:update', onScoreUpdate)
      socket.off('disconnect', onDisconnect)
    }
  }, [])

  // ── Lifecycle ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!enabled) return
    document.addEventListener('mousemove', handleMouseMove, { passive: true })
    document.addEventListener('click',     handleClick)
    document.addEventListener('focusin',   handleFocus)
    document.addEventListener('focusout',  handleBlur)
    document.addEventListener('input',     handleInput)
    document.addEventListener('invalid',   handleInvalid, true)

    scanValidationErrors()
    const observer =
      typeof MutationObserver !== 'undefined' && document.body
        ? new MutationObserver(() => scanValidationErrors())
        : null
    observer?.observe(document.body, { childList: true, subtree: true })

    batchTimer.current = setInterval(flushBatch, BATCH_INTERVAL_MS)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('click',     handleClick)
      document.removeEventListener('focusin',   handleFocus)
      document.removeEventListener('focusout',  handleBlur)
      document.removeEventListener('input',     handleInput)
      document.removeEventListener('invalid',   handleInvalid, true)
      observer?.disconnect()
      if (batchTimer.current)      clearInterval(batchTimer.current)
      if (hesitationTimer.current) clearTimeout(hesitationTimer.current)
    }
  }, [
    enabled,
    formSection,
    handleMouseMove,
    handleClick,
    handleFocus,
    handleBlur,
    handleInput,
    handleInvalid,
    scanValidationErrors,
    flushBatch,
  ])

  const reset = useCallback(() => {
    eventQueue.current = []
    lastMove.current = null
    mouseHistory.current = []
    clickHistory.current = []
    visibleErrorFields.current.clear()
    hesitation.current = 0
    rageClicks.current = 0
    errorRetries.current = 0
    activeField.current = null
    lastScore.current = 0
    serverScore.current = null
  }, [])

  return { snapshot, reset }
}
