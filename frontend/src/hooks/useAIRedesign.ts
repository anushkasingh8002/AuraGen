
import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type {
  UIInstructions,
  UIMode,
  RedesignEventPayload,
} from '../types/ai.types'
import type { FormData } from '../types/form.types'
import {
  flattenFormData,
  mergeFlatIntoFormData,
  buildFormSchema,
  buildSafeSnapshot,
  buildUIInstructionsFromSchema,
  type FormSchema,
} from '../lib/formDataBridge'
import { getSocket } from '../lib/socket'

interface UseAIRedesignOptions {
  formData: FormData
  setFormData: React.Dispatch<React.SetStateAction<FormData>>
  formSchema?: FormSchema
  sessionId?: string
  currentFormSection?: string
  cognitiveLoadScore?: number
}

type AutomaticMode = 'complex' | 'guided' | 'simplified'

const AUTO_MODE_DWELL_MS = 4000

function createSchemaInstructions(
  schema: FormSchema,
  reason: string,
  hotField?: string
) {
  return buildUIInstructionsFromSchema(schema, reason, hotField)
}

export function useAIRedesign({
  formData,
  setFormData,
  formSchema,
  sessionId = 'session-default',
  currentFormSection = 'personal',
  cognitiveLoadScore,
}: UseAIRedesignOptions) {
  const activeFormSchema = useMemo(
    () => formSchema ?? buildFormSchema(),
    [formSchema]
  )

  const [uiMode, setUiMode] = useState<UIMode>('complex')
  const [instructions, setInstructions] = useState<UIInstructions | null>(null)
  const [isAiOptimizing, setIsAiOptimizing] = useState(false)
  const [redesignNotice, setRedesignNotice] = useState<string | null>(null)

  const formDataRef = useRef(formData)
  const sectionRef = useRef(currentFormSection)
  const startedSessionRef = useRef<string | null>(null)
  const hotFieldRef = useRef<string | undefined>()

  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const simulationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const automaticModeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const automaticModeTargetRef = useRef<AutomaticMode | null>(null)

  const latestScoreRef = useRef(cognitiveLoadScore)
  const latestModeRef = useRef(uiMode)
  const latestOptimizingRef = useRef(isAiOptimizing)

  formDataRef.current = formData
  sectionRef.current = currentFormSection

  latestScoreRef.current = cognitiveLoadScore
  latestModeRef.current = uiMode
  latestOptimizingRef.current = isAiOptimizing

  const clearAutomaticTimer = useCallback(() => {
    if (automaticModeTimerRef.current) {
      clearTimeout(automaticModeTimerRef.current)
      automaticModeTimerRef.current = null
    }

    automaticModeTargetRef.current = null
  }, [])

  const showNotice = useCallback((notice: string, duration: number) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current)
    }

    setRedesignNotice(notice)

    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null
      setRedesignNotice(null)
    }, duration)
  }, [])

  const handleValuesChange = useCallback(
    (flatValues: Record<string, string>) => {
      setFormData((previous) =>
        mergeFlatIntoFormData(previous, flatValues)
      )
    },
    [setFormData]
  )

  const cancelRedesign = useCallback(() => {
    if (simulationTimerRef.current) {
      clearTimeout(simulationTimerRef.current)
      simulationTimerRef.current = null
    }

    clearAutomaticTimer()
    setInstructions(null)
    setIsAiOptimizing(false)
    setUiMode('complex')

    showNotice(
      'Returned to full multi-section form. All progress preserved.',
      4000
    )
  }, [clearAutomaticTimer, showNotice])

  const activateSimplifiedUI = useCallback(
    (nextInstructions: UIInstructions) => {
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current)
        simulationTimerRef.current = null
      }

      clearAutomaticTimer()
      setInstructions(nextInstructions)
      setUiMode('simplified')

      showNotice(
        `AI simplified form activated: ${
          nextInstructions.reason || 'Optimized for focus'
        }`,
        5000
      )
    },
    [clearAutomaticTimer, showNotice]
  )

  const triggerSimulatedRedesign = useCallback(
    (customReason?: string, hotField?: string) => {
      clearAutomaticTimer()
      setIsAiOptimizing(true)

      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current)
      }

      simulationTimerRef.current = setTimeout(() => {
        simulationTimerRef.current = null

        const reason =
          customReason ||
          `Detected hesitation while filling ${
            hotField || 'your application'
          }. Switched to step-by-step guidance.`

        setIsAiOptimizing(false)

        activateSimplifiedUI(
          createSchemaInstructions(activeFormSchema, reason, hotField)
        )
      }, 400)
    },
    [activateSimplifiedUI, activeFormSchema, clearAutomaticTimer]
  )

  // Automatic mode switching with a stable 4-second dwell period.
  useEffect(() => {
    if (
      typeof cognitiveLoadScore !== 'number' ||
      !Number.isFinite(cognitiveLoadScore) ||
      isAiOptimizing
    ) {
      clearAutomaticTimer()
      return
    }

    const score = Math.max(0, Math.min(100, cognitiveLoadScore))

    let target: AutomaticMode | null = null

    if (uiMode === 'complex' && score >= 35) {
      target = 'guided'
    } else if (uiMode === 'guided' && score >= 70) {
      target = 'simplified'
    } else if (uiMode === 'guided' && score <= 25) {
      target = 'complex'
    } else if (uiMode === 'simplified' && score <= 60) {
      target = 'guided'
    }

    if (!target) {
      clearAutomaticTimer()
      return
    }

    // Do not restart the timer for every incoming telemetry update.
    if (
      automaticModeTargetRef.current === target &&
      automaticModeTimerRef.current
    ) {
      return
    }

    clearAutomaticTimer()
    automaticModeTargetRef.current = target

    automaticModeTimerRef.current = setTimeout(() => {
      automaticModeTimerRef.current = null
      automaticModeTargetRef.current = null

      const latestScore = latestScoreRef.current
      const latestMode = latestModeRef.current

      if (
        latestOptimizingRef.current ||
        typeof latestScore !== 'number' ||
        !Number.isFinite(latestScore)
      ) {
        return
      }

      const safeScore = Math.max(0, Math.min(100, latestScore))

      let currentTarget: AutomaticMode | null = null

      if (latestMode === 'complex' && safeScore >= 35) {
        currentTarget = 'guided'
      } else if (latestMode === 'guided' && safeScore >= 70) {
        currentTarget = 'simplified'
      } else if (latestMode === 'guided' && safeScore <= 25) {
        currentTarget = 'complex'
      } else if (latestMode === 'simplified' && safeScore <= 60) {
        currentTarget = 'guided'
      }

      // Verify the original transition is still valid.
      if (currentTarget !== target) return

      if (target === 'simplified') {
        triggerSimulatedRedesign(
          'High cognitive load sustained. AI switched the application to a focused, one-question-at-a-time flow.',
          hotFieldRef.current
        )
      } else if (target === 'guided') {
        setUiMode('guided')

        showNotice(
          'Guided mode activated. Your entered information is preserved.',
          4000
        )
      } else {
        setInstructions(null)
        setUiMode('complex')

        showNotice(
          'Standard mode restored. Your entered information is preserved.',
          4000
        )
      }
    }, AUTO_MODE_DWELL_MS)
  }, [
    cognitiveLoadScore,
    uiMode,
    isAiOptimizing,
    clearAutomaticTimer,
    triggerSimulatedRedesign,
    showNotice,
  ])

  // Clean up all timers when the hook's component unmounts.
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current)
      }

      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current)
      }

      if (automaticModeTimerRef.current) {
        clearTimeout(automaticModeTimerRef.current)
      }
    }
  }, [])

  // Backend socket integration.
  useEffect(() => {
    const socket = getSocket()

    const startSession = () => {
      if (startedSessionRef.current === sessionId) return

      const sent = socket.emit('session:start', {
        formId: activeFormSchema.formId || 'form',
        section: sectionRef.current,
      })

      if (sent) {
        startedSessionRef.current = sessionId
      }
    }

    const handleSnapshotRequest = (data: { requestId?: string }) => {
      if (typeof data?.requestId !== 'string' || !data.requestId) {
        return
      }

      const snapshot = buildSafeSnapshot(
        formDataRef.current,
        activeFormSchema
      )

      const sent = socket.emit('snapshot:response', {
        requestId: data.requestId,
        ...snapshot,
      })

      if (!sent) {
        setIsAiOptimizing(false)

        showNotice(
          'The snapshot could not be sent because the backend connection was lost.',
          5000
        )
      }
    }

    const handleRedesignStarted = (payload: RedesignEventPayload) => {
      clearAutomaticTimer()
      setIsAiOptimizing(true)
      hotFieldRef.current = payload?.friction?.field || undefined
    }

    const handleRedesignReady = (payload: RedesignEventPayload) => {
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current)
        simulationTimerRef.current = null
      }

      setIsAiOptimizing(false)

      const hasCompiledResult =
        typeof payload?.code === 'string' &&
        payload.code.length > 0 &&
        typeof payload.componentId === 'string'

      const hasStructuredResult = Boolean(payload?.instructions)

      if (!hasCompiledResult && !hasStructuredResult) {
        return
      }

      const reason =
        payload.reason ||
        'Sustained friction detected. Your form has been reorganized into guided steps.'

      activateSimplifiedUI(
        createSchemaInstructions(
          activeFormSchema,
          reason,
          payload.friction?.field || hotFieldRef.current
        )
      )
    }

    const handleRedesignFailed = (payload: { reason?: string }) => {
      setIsAiOptimizing(false)

      showNotice(
        `Redesign unavailable (${
          payload?.reason || 'unknown error'
        }). Your form data is unchanged.`,
        5000
      )
    }

    const handleConnect = () => startSession()

    const handleDisconnect = () => {
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current)
        simulationTimerRef.current = null
      }

      clearAutomaticTimer()
      startedSessionRef.current = null
      setIsAiOptimizing(false)
    }

    socket.on('snapshot:request', handleSnapshotRequest)
    socket.on('redesign:started', handleRedesignStarted)
    socket.on('redesign:ready', handleRedesignReady)
    socket.on('redesign:failed', handleRedesignFailed)
    socket.on('ui:instructions', handleRedesignReady)
    socket.on('ai:redesign', handleRedesignReady)
    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)

    if (socket.connected) {
      startSession()
    }

    return () => {
      socket.off('snapshot:request', handleSnapshotRequest)
      socket.off('redesign:started', handleRedesignStarted)
      socket.off('redesign:ready', handleRedesignReady)
      socket.off('redesign:failed', handleRedesignFailed)
      socket.off('ui:instructions', handleRedesignReady)
      socket.off('ai:redesign', handleRedesignReady)
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
    }
  }, [
    sessionId,
    activeFormSchema,
    activateSimplifiedUI,
    showNotice,
    clearAutomaticTimer,
  ])

  return {
    uiMode,
    instructions,
    isAiOptimizing,
    redesignNotice,
    flattenedValues: flattenFormData(formData),
    handleValuesChange,
    cancelRedesign,
    activateSimplifiedUI,
    triggerSimulatedRedesign,
  }
}
