import { useState, useEffect, useCallback, useRef } from 'react'
import { UIInstructions, UIMode, RedesignEventPayload } from '../types/ai.types'
import { FormData } from '../types/form.types'
import { flattenFormData, mergeFlatIntoFormData, buildSafeSnapshot } from '../lib/formDataBridge'
import { getSocket } from '../lib/socket'

interface UseAIRedesignOptions {
  formData: FormData
  setFormData: React.Dispatch<React.SetStateAction<FormData>>
  sessionId?: string | null
  currentFormSection?: string
}

const RENDER_COMPILED_CODE = import.meta.env.VITE_RENDER_COMPILED_CODE === 'true'

export interface CompiledComponentState {
  code: string
  componentId: string
}

const FAILURE_MESSAGES: Record<string, string> = {
  snapshot_timeout: 'Form snapshot timed out — continuing with the full form.',
  rate_limited: 'Too many redesign attempts right now — continuing with the full form.',
  unavailable: 'AI layout helper is temporarily unavailable — please continue normally.',
  timeout: 'Optimization took too long — keeping your current form.',
  llm_error: 'Could not simplify layout right now — keeping your current form.',
  invalid: 'Generated layout did not pass safety checks — keeping your current form.',
  compile_error: 'Generated layout could not compile — keeping your current form.',
}

function formatFailureReason(reason?: string): string {
  if (!reason) return 'Could not simplify the form right now — continuing normally.'
  return (
    FAILURE_MESSAGES[reason] ||
    `Could not simplify the form (${reason}) — continuing normally.`
  )
}

export function useAIRedesign({
  formData,
  setFormData,
  sessionId = null,
  currentFormSection = 'personal',
}: UseAIRedesignOptions) {
  const [uiMode, setUiMode] = useState<UIMode>('complex')
  const [instructions, setInstructions] = useState<UIInstructions | null>(null)
  const [compiledComponent, setCompiledComponent] = useState<CompiledComponentState | null>(null)
  const [isAiOptimizing, setIsAiOptimizing] = useState(false)
  const [loadingHint, setLoadingHint] = useState<string | null>(null)
  const [redesignNotice, setRedesignNotice] = useState<string | null>(null)
  const [redesignFailedToast, setRedesignFailedToast] = useState<string | null>(null)

  const formDataRef = useRef(formData)
  formDataRef.current = formData
  const sectionRef = useRef(currentFormSection)
  sectionRef.current = currentFormSection
  const sessionIdRef = useRef(sessionId)
  sessionIdRef.current = sessionId
  const instructionsRef = useRef(instructions)
  instructionsRef.current = instructions

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showNotice = useCallback((message: string, durationMs = 5000) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setRedesignNotice(message)
    noticeTimer.current = setTimeout(() => {
      setRedesignNotice(null)
      noticeTimer.current = null
    }, durationMs)
  }, [])

  const dismissFailedToast = useCallback(() => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current)
      toastTimer.current = null
    }
    setRedesignFailedToast(null)
  }, [])

  const showFailedToast = useCallback((message: string, durationMs = 5000) => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setRedesignFailedToast(message)
    toastTimer.current = setTimeout(() => {
      setRedesignFailedToast(null)
      toastTimer.current = null
    }, durationMs)
  }, [])

  // Sync flat values back into central form data immutably
  const handleValuesChange = useCallback(
    (flatValues: Record<string, string>) => {
      setFormData((prev) => mergeFlatIntoFormData(prev, flatValues))
    },
    [setFormData]
  )

  // Switch back to the complex full form
  const cancelRedesign = useCallback(() => {
    setUiMode('complex')
    setCompiledComponent(null)
    setIsAiOptimizing(false)
    setLoadingHint(null)
    showNotice('Returned to full multi-section form. All progress preserved.', 4000)
  }, [showNotice])

  // Trigger simplified UI with explicit instructions
  const activateSimplifiedUI = useCallback(
    (aiInstructions: UIInstructions) => {
      setCompiledComponent(null)
      setInstructions(aiInstructions)
      setUiMode('simplified')
      setIsAiOptimizing(false)
      setLoadingHint(null)
      showNotice(
        `AI simplified form activated: ${aiInstructions.reason || 'Optimized for focus'}`,
        5000
      )
    },
    [showNotice]
  )

  const handleCompiledFail = useCallback(() => {
    setCompiledComponent(null)
    if (!instructionsRef.current) {
      setUiMode('complex')
    }
    showFailedToast('Could not render AI component — fell back safely.', 5000)
  }, [showFailedToast])

  const sendRenderResult = useCallback(
    (result: { componentId: string; ok: boolean; error?: string }) => {
      if (!RENDER_COMPILED_CODE) return
      const socket = getSocket()
      const activeSid = socket.getSessionId() ?? sessionIdRef.current
      if (!socket.connected || !activeSid) return
      socket.emit('render:result', {
        ok: result.ok,
        componentId: result.componentId,
        ...(result.ok ? {} : { error: String(result.error || 'Render error').slice(0, 200) }),
      })
    },
    []
  )

  // Provide realistic simulated AI instructions for offline/mock demo
  const triggerSimulatedRedesign = useCallback(
    (customReason?: string, hotField?: string) => {
      setIsAiOptimizing(true)
      setLoadingHint('Preparing simplified guided view...')
      setTimeout(() => {
        const fieldName = hotField || 'financial figures'
        const reason =
          customReason ||
          `Detected hesitation while filling ${fieldName}. Switched to step-by-step guidance.`

        const mockInstructions: UIInstructions = {
          version: '1.0',
          mode: 'simplified_wizard',
          reason,
          frictionField: hotField,
          steps: [
            {
              step: 1,
              title: 'Your Full Legal Name',
              description: 'We need your official identity details to check eligibility.',
              fields: [
                {
                  id: 'fullName',
                  label: 'Legal Full Name',
                  type: 'text',
                  placeholder: 'e.g. Jane Doe',
                  required: true,
                  helperText: 'As it appears on your official documents.',
                },
                {
                  id: 'email',
                  label: 'Email Address',
                  type: 'email',
                  placeholder: 'jane@example.com',
                  required: true,
                  helperText: 'For sending loan approval updates.',
                },
              ],
            },
            {
              step: 2,
              title: 'Monthly Income',
              description: 'Enter your approximate take-home pay each month after tax.',
              fields: [
                {
                  id: 'monthlyIncome',
                  label: 'Monthly Net Income ($)',
                  type: 'number',
                  placeholder: 'e.g. 5000',
                  required: true,
                  helperText: 'Take-home pay after taxes and deductions.',
                },
                {
                  id: 'employmentStatus',
                  label: 'Employment Status',
                  type: 'select',
                  options: [
                    { label: 'Employed Full-Time', value: 'Full-time' },
                    { label: 'Employed Part-Time', value: 'Part-time' },
                    { label: 'Self-Employed / Contractor', value: 'Self-employed' },
                    { label: 'Retired', value: 'Retired' },
                    { label: 'Other', value: 'Other' },
                  ],
                },
              ],
            },
            {
              step: 3,
              title: 'Requested Loan Amount',
              description: 'How much financing would you like to borrow?',
              fields: [
                {
                  id: 'loanAmount',
                  label: 'Loan Amount ($)',
                  type: 'number',
                  placeholder: 'e.g. 20000',
                  required: true,
                  helperText: 'Standard terms from 12 to 60 months.',
                },
                {
                  id: 'purpose',
                  label: 'Loan Purpose',
                  type: 'text',
                  placeholder: 'e.g. Debt Consolidation, Home Improvement',
                  helperText: 'Helps us offer the lowest available interest rates.',
                },
              ],
            },
          ],
        }

        activateSimplifiedUI(mockInstructions)
      }, 400)
    },
    [activateSimplifiedUI]
  )

  const submitWizard = useCallback(
    (submittedValues: Record<string, string>) => {
      const socket = getSocket()
      const activeSid = socket.getSessionId() ?? sessionIdRef.current
      if (socket.connected && activeSid) {
        socket.emit('wizard:submit', submittedValues)
      } else {
        showNotice('Application saved locally (offline mode).', 5000)
      }
    },
    [showNotice]
  )

  // Listen to PROTOCOL_SPEC WebSocket server messages
  useEffect(() => {
    const socket = getSocket()

    const announceSession = () => {
      socket.emit('session:start', {
        formId: 'loan-application-v1',
        section: sectionRef.current,
      })
    }

    if (socket.connected && !socket.getSessionId()) {
      announceSession()
    }

    const handleDisconnect = () => {
      setIsAiOptimizing(false)
      setLoadingHint(null)
    }

    const handleRedesignStarted = (payload: RedesignEventPayload) => {
      setIsAiOptimizing(true)
      const targetField = payload?.friction?.field
      setLoadingHint(
        targetField
          ? `Simplifying layout around "${targetField}"...`
          : 'Simplifying layout to reduce cognitive load...'
      )
    }

    const handleRedesignProgress = (payload: RedesignEventPayload) => {
      if (typeof payload?.tokens === 'number') {
        setLoadingHint(`Simplifying layout (${payload.tokens} tokens generated)...`)
      }
    }

    // 1. Respond to snapshot requests from AI agent (sensitive values masked client-side)
    const handleSnapshotRequest = (data: { requestId: string; reason?: string }) => {
      if (!data?.requestId) return
      socket.emit('snapshot:response', buildSafeSnapshot(data.requestId, formDataRef.current))
    }

    // 2. Compiled CommonJS code is executed in DynamicCodeRenderer only when VITE_RENDER_COMPILED_CODE="true";
    // otherwise keep existing JSON-instruction / SimplifiedLoanWizard fallback and send nothing extra.
    const handleUIRedesign = (payload: RedesignEventPayload) => {
      setIsAiOptimizing(false)
      setLoadingHint(null)

      if (
        RENDER_COMPILED_CODE &&
        typeof payload?.code === 'string' &&
        payload.code.trim().length > 0
      ) {
        const componentId =
          typeof payload.componentId === 'string' ? payload.componentId : ''
        setInstructions(payload?.instructions ?? null)
        setCompiledComponent({ code: payload.code, componentId })
        setUiMode('simplified')
        showNotice(
          payload?.cached
            ? 'AI simplified wizard activated (cached layout).'
            : 'AI simplified wizard activated.',
          5000
        )
        return
      }

      if (payload?.instructions) {
        activateSimplifiedUI(payload.instructions)
      } else if (payload?.code || payload?.componentCode) {
        setCompiledComponent(null)
        setInstructions(null)
        setUiMode('simplified')
        showNotice(
          payload?.cached
            ? 'AI simplified wizard activated (cached layout).'
            : 'AI simplified wizard activated.',
          5000
        )
      }
    }

    // 3. Handle redesign failure without blocking the user or losing current form
    const handleRedesignFailed = (payload: { reason?: string }) => {
      setIsAiOptimizing(false)
      setLoadingHint(null)
      showFailedToast(formatFailureReason(payload?.reason))
    }

    // 4. Handle submission acknowledgment
    const handleSubmitAck = (payload: { ok?: boolean }) => {
      if (payload?.ok !== false) {
        showNotice('Loan application submitted successfully.', 5000)
      } else {
        showFailedToast('Submission could not be confirmed by server.')
      }
    }

    socket.on('connect', announceSession)
    socket.on('disconnect', handleDisconnect)
    socket.on<RedesignEventPayload>('redesign:started', handleRedesignStarted)
    socket.on<RedesignEventPayload>('redesign:progress', handleRedesignProgress)
    socket.on<{ requestId: string; reason?: string }>('snapshot:request', handleSnapshotRequest)
    socket.on<RedesignEventPayload>('ui:instructions', handleUIRedesign)
    socket.on<RedesignEventPayload>('redesign:ready', handleUIRedesign)
    socket.on<RedesignEventPayload>('ai:redesign', handleUIRedesign)
    socket.on<{ reason?: string }>('redesign:failed', handleRedesignFailed)
    socket.on<{ ok?: boolean }>('submit:ack', handleSubmitAck)

    return () => {
      socket.off('connect', announceSession)
      socket.off('disconnect', handleDisconnect)
      socket.off<RedesignEventPayload>('redesign:started', handleRedesignStarted)
      socket.off<RedesignEventPayload>('redesign:progress', handleRedesignProgress)
      socket.off<{ requestId: string; reason?: string }>('snapshot:request', handleSnapshotRequest)
      socket.off<RedesignEventPayload>('ui:instructions', handleUIRedesign)
      socket.off<RedesignEventPayload>('redesign:ready', handleUIRedesign)
      socket.off<RedesignEventPayload>('ai:redesign', handleUIRedesign)
      socket.off<{ reason?: string }>('redesign:failed', handleRedesignFailed)
      socket.off<{ ok?: boolean }>('submit:ack', handleSubmitAck)
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
  }, [activateSimplifiedUI, showNotice, showFailedToast])

  return {
    uiMode,
    instructions,
    compiledComponent,
    isAiOptimizing,
    loadingHint,
    redesignNotice,
    redesignFailedToast,
    dismissFailedToast,
    flattenedValues: flattenFormData(formData),
    handleValuesChange,
    cancelRedesign,
    handleCompiledFail,
    sendRenderResult,
    activateSimplifiedUI,
    triggerSimulatedRedesign,
    submitWizard,
  }
}
