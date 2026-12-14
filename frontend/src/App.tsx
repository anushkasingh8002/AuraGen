import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useFormState } from './hooks/useFormState'
import { useFrictionEngine } from './hooks/useFrictionEngine'
import { useAIRedesign } from './hooks/useAIRedesign'
import LoanApplicationForm from './components/form/LoanApplicationForm'
import SimplifiedLoanWizard from './components/form/SimplifiedLoanWizard'
import DynamicUIInstructionRenderer from './components/form/DynamicUIInstructionRenderer'
import DynamicCodeRenderer from './components/form/DynamicCodeRenderer'
import CognitiveLoadIndicator from './components/debug/CognitiveLoadIndicator'
import { useSocketConnection } from './hooks/useSocketConnection'

const SECTION_NAMES: Record<number, string> = {
  1: 'personal',
  2: 'employment',
  3: 'loan',
  4: 'assets',
  5: 'review',
}

function App() {
  const formState = useFormState()
  const { formData, setFormData, currentStep } = formState
  const { status: socketStatus, sessionId } = useSocketConnection()
  const [showDebug, setShowDebug] = useState(true)
  const prefersReducedMotion = useReducedMotion() ?? false

  const morphDuration = prefersReducedMotion ? 0.15 : 0.35
  const morphOffsetY = prefersReducedMotion ? 0 : 12
  const morphTransition = { duration: morphDuration, ease: 'easeInOut' as const }

  // Current active section name for telemetry
  const activeSection = SECTION_NAMES[currentStep] || 'general'

  // AI Redesign & Data Bridge hook
  const {
    uiMode,
    instructions,
    compiledComponent,
    isAiOptimizing,
    loadingHint,
    redesignNotice,
    redesignFailedToast,
    dismissFailedToast,
    flattenedValues,
    handleValuesChange,
    cancelRedesign,
    handleCompiledFail,
    sendRenderResult,
    triggerSimulatedRedesign,
    submitWizard,
  } = useAIRedesign({
    formData,
    setFormData,
    sessionId,
    currentFormSection: activeSection,
  })

  // Friction Engine Telemetry hook
  const { snapshot } = useFrictionEngine({
    sessionId,
    formSection: activeSection,
    enabled: uiMode === 'complex', // monitor friction when in complex form
    onHighCognitiveLoad: (snap) => {
      // Offline fallback only: when connected, backend orchestrates redesign:started -> redesign:ready
      if (socketStatus !== 'connected') {
        triggerSimulatedRedesign(
          `High cognitive load detected (${snap.cognitiveLoadScore}/100) on field "${snap.activeField || 'financial details'}".`,
          snap.activeField || undefined
        )
      }
    },
  })

  const handleSubmit = (finalValues?: Record<string, string>) => {
    const mergedValues = finalValues ? { ...flattenedValues, ...finalValues } : flattenedValues
    if (finalValues) {
      handleValuesChange(finalValues)
    }
    submitWizard(mergedValues)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-aura-50 text-slate-800">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 shadow-sm sticky top-0 z-40">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-aura-500 to-aura-700 flex items-center justify-center shadow-md">
              <span className="text-white text-base font-bold">A</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 text-lg tracking-tight">Infotact Portal</span>
                <span className="text-[10px] font-semibold bg-aura-100 text-aura-800 px-2 py-0.5 rounded-full">
                  v1.0
                </span>
              </div>
              <p className="text-xs text-slate-400">Self-Healing Financial Services</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick action button to trigger AI simplification demo */}
            {uiMode === 'complex' ? (
              <button
                type="button"
                onClick={() => triggerSimulatedRedesign()}
                disabled={isAiOptimizing}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-aura-50 text-aura-700 border border-aura-200 hover:bg-aura-100 transition-colors shadow-2xs"
                title="Simulate receiving AI UI instructions to simplify the form"
              >
                <span>✨</span>
                <span>{isAiOptimizing ? 'Optimizing...' : 'Simulate AI Redesign'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={cancelRedesign}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
              >
                <span>←</span>
                <span>View Full Form</span>
              </button>
            )}

            {/* Toggle Debug Overlay */}
            <button
              type="button"
              onClick={() => setShowDebug((prev) => !prev)}
              className="text-xs px-2.5 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
            >
              {showDebug ? 'Hide Debug' : 'Show Debug'}
            </button>

            <span
              className={`text-xs font-medium rounded-full px-3 py-1 flex items-center gap-1.5 border ${
                socketStatus === 'connected'
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : socketStatus === 'error'
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : 'text-amber-700 bg-amber-50 border-amber-200'
              }`}
              title={sessionId ? `Session ${sessionId}` : 'Offline / reconnecting'}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  socketStatus === 'connected'
                    ? 'bg-emerald-500 animate-pulse'
                    : socketStatus === 'error'
                      ? 'bg-rose-500'
                      : 'bg-amber-400'
                }`}
              />
              Socket: {socketStatus}
            </span>
          </div>
        </div>
      </header>

      {/* Non-blocking Redesign Loading Hint */}
      {isAiOptimizing && (
        <div className="max-w-5xl mx-auto px-4 pt-4">
          <div className="bg-sky-50 border border-sky-200 text-sky-800 px-4 py-2.5 rounded-xl flex items-center justify-between text-xs shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-sky-500 animate-ping" />
              <span>{loadingHint || 'Optimizing form layout in the background...'}</span>
            </div>
            <span className="text-sky-600 font-medium">You can keep typing</span>
          </div>
        </div>
      )}

      {/* Non-blocking Redesign Failure Toast */}
      {redesignFailedToast && (
        <div className="max-w-5xl mx-auto px-4 pt-4">
          <div
            role="status"
            className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-2.5 rounded-xl flex items-center justify-between text-xs shadow-2xs"
          >
            <span>{redesignFailedToast}</span>
            <button
              type="button"
              onClick={dismissFailedToast}
              className="ml-3 text-amber-700 hover:text-amber-950 font-semibold"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Redesign Notification Banner */}
      {redesignNotice && (
        <div className="max-w-5xl mx-auto px-4 pt-4">
          <div className="bg-aura-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center justify-between text-sm animate-slideDown">
            <div className="flex items-center gap-2">
              <span className="text-lg">🤖</span>
              <span>{redesignNotice}</span>
            </div>
            <span className="text-xs bg-white/20 px-2 py-0.5 rounded text-white font-medium">
              Data Preserved 100%
            </span>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="max-w-5xl mx-auto px-4 py-8">
        <motion.div
          layout={!prefersReducedMotion}
          transition={{ layout: morphTransition }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={uiMode}
              initial={{ opacity: 0, y: morphOffsetY }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -morphOffsetY }}
              transition={morphTransition}
            >
              {uiMode === 'simplified' ? (
                <div>
                  {compiledComponent ? (
                    <div className="space-y-4">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={cancelRedesign}
                          className="text-xs text-slate-600 hover:text-slate-900 underline font-medium"
                        >
                          ← Back to full form
                        </button>
                      </div>
                      <DynamicCodeRenderer
                        code={compiledComponent.code}
                        componentId={compiledComponent.componentId}
                        initialValues={flattenedValues}
                        onChange={handleValuesChange}
                        onSubmit={handleSubmit}
                        onCancel={cancelRedesign}
                        onFail={handleCompiledFail}
                        onResult={sendRenderResult}
                      />
                    </div>
                  ) : instructions ? (
                    <DynamicUIInstructionRenderer
                      instructions={instructions}
                      initialValues={flattenedValues}
                      onChange={handleValuesChange}
                      onSubmit={handleSubmit}
                      onCancel={cancelRedesign}
                    />
                  ) : (
                    <SimplifiedLoanWizard
                      initialValues={flattenedValues}
                      onChange={handleValuesChange}
                      onSubmit={handleSubmit}
                      onCancel={cancelRedesign}
                    />
                  )}
                </div>
              ) : (
                <LoanApplicationForm {...formState} />
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </main>

      {/* Dev telemetry HUD / indicator */}
      <CognitiveLoadIndicator snapshot={snapshot} visible={showDebug} />
    </div>
  )
}

export default App
