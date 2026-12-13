// Native WebSocket client implementing docs/PROTOCOL_SPEC.md envelopes
// with server-assigned sessionId tracking and exponential backoff reconnect.
// PRIVACY RULE: Never log payloads, field identifiers, or typed user values.

export interface ProtocolEnvelope<T = unknown> {
  type: string
  sessionId: string
  payload: T
}

type Listener = (payload: unknown, envelope?: ProtocolEnvelope) => void

const INITIAL_RECONNECT_DELAY_MS = 1000
const MAX_RECONNECT_DELAY_MS = 30_000
const RECONNECT_JITTER_MS = 250

function resolveWebSocketUrl(): string {
  const configured =
    import.meta.env.VITE_WS_URL ||
    import.meta.env.VITE_SOCKET_URL ||
    'ws://localhost:4000'
  return configured
    .replace(/^http:\/\//i, 'ws://')
    .replace(/^https:\/\//i, 'wss://')
}

export class AuraSocket {
  private ws: WebSocket | null = null
  private sessionId: string | null = null
  private manualClose = false
  private reconnectAttempt = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private listeners = new Map<string, Set<Listener>>()

  constructor(private readonly url: string) {
    this.connect()
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  getSessionId(): string | null {
    return this.sessionId
  }

  connect(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return
    }

    this.manualClose = false
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }

    try {
      const ws = new WebSocket(this.url)
      this.ws = ws

      ws.onopen = () => {
        if (this.ws !== ws) return
        this.reconnectAttempt = 0
        this.dispatch('connect', {})
      }

      ws.onmessage = (event) => {
        if (this.ws !== ws) return
        let msg: ProtocolEnvelope
        try {
          msg = JSON.parse(String(event.data)) as ProtocolEnvelope
        } catch {
          return
        }
        if (!msg || typeof msg.type !== 'string') return

        if (
          msg.type === 'session:ready' &&
          typeof msg.sessionId === 'string' &&
          msg.sessionId.length > 0
        ) {
          this.sessionId = msg.sessionId
          this.dispatch('session:change', msg.sessionId, msg)
        }

        this.dispatch(msg.type, msg.payload ?? {}, msg)
      }

      ws.onerror = () => {
        if (this.ws !== ws) return
        console.warn('[AuraGen] WebSocket connection error')
        this.dispatch('connect_error', {})
      }

      ws.onclose = (event) => {
        if (this.ws !== ws) return
        this.ws = null
        if (this.sessionId !== null) {
          this.sessionId = null
          this.dispatch('session:change', null)
        }
        this.dispatch('disconnect', { code: event.code, reason: event.reason })
        if (!this.manualClose) {
          this.scheduleReconnect()
        }
      }
    } catch {
      this.dispatch('connect_error', {})
      if (!this.manualClose) {
        this.scheduleReconnect()
      }
    }
  }

  emit(type: string, data?: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false
    }

    const payload =
      data &&
      typeof data === 'object' &&
      'type' in data &&
      'payload' in data &&
      (data as { type?: unknown }).type === type
        ? (data as { payload: unknown }).payload
        : (data ?? {})

    const envelope: ProtocolEnvelope = {
      type,
      sessionId: this.sessionId || '',
      payload,
    }

    try {
      this.ws.send(JSON.stringify(envelope))
      return true
    } catch {
      return false
    }
  }

  on<T = unknown>(event: string, cb: (data: T, envelope?: ProtocolEnvelope) => void): void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(cb as Listener)
  }

  off<T = unknown>(event: string, cb: (data: T, envelope?: ProtocolEnvelope) => void): void {
    const set = this.listeners.get(event)
    if (!set) return
    set.delete(cb as Listener)
    if (set.size === 0) {
      this.listeners.delete(event)
    }
  }

  disconnect(): void {
    this.manualClose = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client closing')
      } catch {
        /* ignore close errors */
      }
      this.ws = null
    }
    if (this.sessionId !== null) {
      this.sessionId = null
      this.dispatch('session:change', null)
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.manualClose) return
    const expDelay = Math.min(
      INITIAL_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempt,
      MAX_RECONNECT_DELAY_MS
    )
    const delay = expDelay + Math.floor(Math.random() * RECONNECT_JITTER_MS)
    this.reconnectAttempt += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delay)
  }

  private dispatch(event: string, payload: unknown, envelope?: ProtocolEnvelope): void {
    const set = this.listeners.get(event)
    if (!set) return
    for (const cb of set) {
      cb(payload, envelope)
    }
  }
}

let socket: AuraSocket | null = null

export function getSocket(): AuraSocket {
  if (!socket) {
    socket = new AuraSocket(resolveWebSocketUrl())
  }
  return socket
}

export function disconnectSocket(): void {
  socket?.disconnect()
  socket = null
}
