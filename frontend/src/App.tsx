
import { useEffect, useRef, useState } from 'react'
import { useFormState } from './hooks/useFormState'
import { useFrictionEngine } from './hooks/useFrictionEngine'
import { useAIRedesign } from './hooks/useAIRedesign'
import LoanApplicationForm from './components/form/LoanApplicationForm'
import DynamicUIInstructionRenderer from './components/form/DynamicUIInstructionRenderer'
import CognitiveLoadIndicator from './components/debug/CognitiveLoadIndicator'
import { useSocketConnection } from './hooks/useSocketConnection'
import { mergeFlatIntoFormData } from './lib/formDataBridge'

const SECTION_NAMES: Record<number, string> = {
  1: 'personal',
  2: 'employment',
  3: 'loan',
  4: 'assets',
  5: 'review',
}

type Tab = 'overview' | 'friction' | 'ai' | 'workspace'

function MetricCard({
  label,
  value,
  detail,
  accent = 'cyan',
}: {
  label: string
  value: string
  detail: string
  accent?: string
}) {
  const accents: Record<string, string> = {
    cyan: 'text-cyan-300',
    indigo: 'text-indigo-300',
    emerald: 'text-emerald-300',
    amber: 'text-amber-300',
    rose: 'text-rose-300',
  }

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#111C30] p-5 shadow-lg shadow-black/10 transition duration-300 hover:-translate-y-1 hover:border-cyan-400/30">
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-3 text-3xl font-bold ${accents[accent] || accents.cyan}`}>
        {value}
      </p>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
    </div>
  )
}

function ProgressMetric({
  label,
  value,
  suffix = '',
}: {
  label: string
  value: number
  suffix?: string
}) {
  const safeValue = Math.max(0, Math.min(100, value))

  return (
    <div>
      <div className="mb-2 flex justify-between text-sm">
        <span className="text-slate-300">{label}</span>
        <span className="font-semibold text-white">
          {safeValue}{suffix}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500"
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  )
}

function ModeControls({
  autoModeEnabled,
  uiMode,
  enableAutoMode,
  setManualMode,
}: {
  autoModeEnabled: boolean
  uiMode: 'complex' | 'guided' | 'simplified'
  enableAutoMode: () => void
  setManualMode: (mode: 'complex' | 'guided' | 'simplified') => void
}) {
  const modes = [
    {
      id: 'complex' as const,
      label: 'Standard',
      active: 'bg-indigo-500 text-white',
      hover: 'hover:border-indigo-400/50',
    },
    {
      id: 'guided' as const,
      label: 'Guided',
      active: 'bg-amber-500 text-white',
      hover: 'hover:border-amber-400/50',
    },
    {
      id: 'simplified' as const,
      label: 'Simplified',
      active: 'bg-rose-500 text-white',
      hover: 'hover:border-rose-400/50',
    },
  ]

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111C30] p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-lg font-bold">Experience controls</h3>
          <p className="mt-1 text-xs text-slate-400">
            Choose how the application interface adapts.
          </p>
        </div>
        <span
          className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
            autoModeEnabled
              ? 'border border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
              : 'border border-indigo-400/30 bg-indigo-400/10 text-indigo-300'
          }`}
        >
          {autoModeEnabled ? 'Automatic mode active' : 'Manual mode active'}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          onClick={enableAutoMode}
          className={`rounded-xl px-5 py-3 text-sm font-semibold transition ${
            autoModeEnabled
              ? 'bg-cyan-500 text-white'
              : 'border border-white/15 text-slate-300 hover:border-cyan-400/50'
          }`}
        >
          Auto Mode {autoModeEnabled ? '✓' : ''}
        </button>

        {modes.map((mode) => {
          const isActive = !autoModeEnabled && uiMode === mode.id

          return (
            <button
              key={mode.id}
              onClick={() => setManualMode(mode.id)}
              className={`rounded-xl border px-5 py-3 text-sm font-semibold transition ${
                isActive
                  ? `${mode.active} border-transparent`
                  : `border-white/15 text-slate-300 ${mode.hover}`
              }`}
            >
              {mode.label}
              {isActive ? ' ✓' : ''}
            </button>
          )
        })}
      </div>

      <div className="mt-5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-4">
        <p className="text-xs uppercase tracking-widest text-slate-500">
          Current experience
        </p>
        <p className="mt-2 text-lg font-bold text-cyan-300">
          {uiMode === 'complex'
            ? 'Standard'
            : uiMode === 'guided'
              ? 'Guided'
              : 'Simplified'}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          {autoModeEnabled
            ? 'AuraGen can change the experience based on sustained friction signals.'
            : 'Your selected experience stays under manual control.'}
        </p>
      </div>
    </div>
  )
}

function App() {
  const formState = useFormState()
  const { formData, setFormData, currentStep } = formState

  const { status: socketStatus, socket, emit } = useSocketConnection()

  const [activeTab, setActiveTab] = useState<Tab>('overview')
  const [showDebug, setShowDebug] = useState(false)
  const [submissionStatus, setSubmissionStatus] = useState('')

  const submissionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!socket) return

    const handleSubmitAck = (payload: { ok?: boolean }) => {
      if (submissionTimeoutRef.current) {
        clearTimeout(submissionTimeoutRef.current)
        submissionTimeoutRef.current = null
      }

      setSubmissionStatus(
        payload?.ok === true
          ? 'Application received by the demo backend. No data is persisted.'
          : 'The backend did not confirm the application.'
      )
    }

    socket.on('submit:ack', handleSubmitAck)

    return () => {
      socket.off('submit:ack', handleSubmitAck)

      if (submissionTimeoutRef.current) {
        clearTimeout(submissionTimeoutRef.current)
        submissionTimeoutRef.current = null
      }
    }
  }, [socket])

  const activeSection = SECTION_NAMES[currentStep] || 'general'

  const { snapshot } = useFrictionEngine({
    sessionId: 'session-live',
    formSection: activeSection,
    enabled: true,
  })

  const {
    uiMode,
    instructions,
    isAiOptimizing,
    redesignNotice,
    flattenedValues,
    handleValuesChange,
    cancelRedesign,
    triggerSimulatedRedesign,
    autoModeEnabled,
    setManualMode,
    enableAutoMode,
  } = useAIRedesign({
    formData,
    setFormData,
    sessionId: 'session-live',
    currentFormSection: activeSection,
    cognitiveLoadScore: snapshot?.cognitiveLoadScore ?? 0,
  })

  const score = Math.round(snapshot.cognitiveLoadScore ?? 0)
  const frictionLevel = score < 35 ? 'Low' : score < 70 ? 'Moderate' : 'High'

  const frictionColor =
    score < 35
      ? 'text-emerald-300'
      : score < 70
        ? 'text-amber-300'
        : 'text-rose-300'

  const sessionMinutes = Math.floor((snapshot.sessionDuration ?? 0) / 60000)
  const sessionSeconds = Math.floor(
    ((snapshot.sessionDuration ?? 0) % 60000) / 1000
  )

  const handleSubmit = (finalValues?: Record<string, string>) => {
    const completeFormData = finalValues
      ? mergeFlatIntoFormData(formData, finalValues)
      : formData

    if (finalValues) setFormData(completeFormData)

    if (socketStatus !== 'connected' || !socket?.connected) {
      setSubmissionStatus(
        'Cannot submit while the backend connection is unavailable.'
      )
      return
    }

    setSubmissionStatus('Submitting application…')

    if (!emit('wizard:submit', completeFormData)) {
      setSubmissionStatus(
        'The application could not be sent because the connection was lost.'
      )
      return
    }

    if (submissionTimeoutRef.current) {
      clearTimeout(submissionTimeoutRef.current)
    }

    submissionTimeoutRef.current = setTimeout(() => {
      submissionTimeoutRef.current = null
      setSubmissionStatus(
        'No submission confirmation was received. The backend may have received the application; verify before retrying.'
      )
    }, 10000)
  }

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'overview', label: 'Overview', icon: '◈' },
    { id: 'friction', label: 'Friction Analytics', icon: '⌁' },
    { id: 'ai', label: 'Adaptive AI', icon: '✧' },
    { id: 'workspace', label: 'Loan Workspace', icon: '▤' },
  ]

  return (
    <div className="min-h-screen bg-[#080D19] text-slate-100">
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0B1220]/95 px-4 py-4 backdrop-blur-xl sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 text-xl font-black shadow-lg shadow-indigo-500/20">
              A
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold tracking-tight">AuraGen</h1>
                <span className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                  AI PLATFORM
                </span>
              </div>
              <p className="hidden text-xs text-slate-500 sm:block">
                Self-Healing Financial Services
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs sm:flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  socketStatus === 'connected'
                    ? 'animate-pulse bg-emerald-400'
                    : 'bg-rose-400'
                }`}
              />
              <span
                className={
                  socketStatus === 'connected'
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }
              >
                {socketStatus === 'connected' ? 'System online' : 'Disconnected'}
              </span>
            </div>
            <button
              onClick={() => setShowDebug(!showDebug)}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-300"
            >
              {showDebug ? 'Hide monitor' : 'Live monitor'}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-8">
        <nav className="flex gap-2 overflow-x-auto rounded-2xl border border-white/[0.07] bg-[#0D1728] p-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r from-indigo-500/25 to-cyan-500/15 text-cyan-200 shadow-inner'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {redesignNotice && (
          <div className="mb-6 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-4 py-3 text-sm text-cyan-100">
            ✦ {redesignNotice}
            <span className="ml-2 text-cyan-300">· Data preserved</span>
          </div>
        )}

        {submissionStatus && (
          <p
            role="status"
            aria-live="polite"
            className="mb-6 rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-4 text-sm text-cyan-100"
          >
            {submissionStatus}
          </p>
        )}

        {activeTab === 'overview' && (
          <section className="space-y-7">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.25em] text-cyan-400">
                  Intelligence dashboard
                </p>
                <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                  Welcome to{' '}
                  <span className="bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent">
                    AuraGen.
                  </span>
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Monitor user friction and adaptive application experience in real time.
                </p>
              </div>
              <div className="text-xs text-slate-500">
                SESSION · session-live
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Cognitive load"
                value={`${score}/100`}
                detail="Live backend score"
                accent="cyan"
              />
              <MetricCard
                label="Friction level"
                value={frictionLevel}
                detail="Based on current score"
                accent={
                  score < 35 ? 'emerald' : score < 70 ? 'amber' : 'rose'
                }
              />
              <MetricCard
                label="Session duration"
                value={`${sessionMinutes}m ${sessionSeconds}s`}
                detail="Current browser session"
                accent="indigo"
              />
              <MetricCard
                label="Socket status"
                value={socketStatus === 'connected' ? 'Online' : 'Offline'}
                detail="Backend connection"
                accent={socketStatus === 'connected' ? 'emerald' : 'rose'}
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
              <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#14233B] to-[#10192A] p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-400">
                      Live experience intelligence
                    </p>
                    <h3 className="mt-1 text-xl font-bold">
                      Cognitive load monitor
                    </h3>
                  </div>
                  <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-300">
                    ● LIVE
                  </span>
                </div>

                <div className="mt-8 flex flex-col items-center justify-center gap-5 sm:flex-row sm:justify-between">
                  <div className="relative flex h-40 w-40 items-center justify-center rounded-full border-[10px] border-slate-700/70">
                    <div
                      className="absolute inset-0 rounded-full border-[10px] border-transparent border-t-cyan-400 border-r-indigo-400"
                      style={{ transform: `rotate(${score * 3.6}deg)` }}
                    />
                    <div className="text-center">
                      <p className={`text-4xl font-black ${frictionColor}`}>
                        {score}
                      </p>
                      <p className="text-xs text-slate-500">out of 100</p>
                    </div>
                  </div>

                  <div className="w-full space-y-4 sm:max-w-xs">
                    <div>
                      <p className="text-sm text-slate-400">
                        Current friction state
                      </p>
                      <p className={`mt-1 text-2xl font-bold ${frictionColor}`}>
                        {frictionLevel}
                      </p>
                    </div>
                    <p className="text-sm leading-6 text-slate-400">
                      {score < 35
                        ? 'The current session indicates a low-friction experience.'
                        : score < 70
                          ? 'Moderate friction detected. A guided experience may help.'
                          : 'High friction detected. A simplified experience may help.'}
                    </p>
                    <button
                      onClick={() => setActiveTab('friction')}
                      className="text-sm font-semibold text-cyan-300 hover:text-cyan-200"
                    >
                      Explore friction analytics →
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#111C30] p-6">
                <p className="text-sm text-slate-400">Adaptive engine</p>
                <h3 className="mt-1 text-xl font-bold">Experience mode</h3>
                <div className="mt-6 rounded-xl border border-indigo-400/20 bg-indigo-400/10 p-4">
                  <p className="text-xs text-indigo-300">CURRENT MODE</p>
                  <p className="mt-2 text-2xl font-bold capitalize">
                    {uiMode === 'complex' ? 'Standard' : uiMode}
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    {autoModeEnabled
                      ? 'Automatic adaptation is enabled.'
                      : 'Manual mode is enabled.'}
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('ai')}
                  className="mt-5 w-full rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-cyan-400/40 hover:text-cyan-300"
                >
                  Open Adaptive AI Engine →
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#111C30] p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold">Live friction signals</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Telemetry collected for this session
                  </p>
                </div>
                <span className="text-xs text-cyan-300">REAL-TIME</span>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <ProgressMetric
                  label="Hesitation"
                  value={snapshot.hesitationScore ?? 0}
                  suffix="%"
                />
                <ProgressMetric
                  label="Cursor velocity"
                  value={(snapshot.cursorVelocity ?? 0) * 100}
                  suffix=" (scaled)"
                />
                <ProgressMetric
                  label="Rage clicks"
                  value={Math.min(100, (snapshot.rageClickCount ?? 0) * 10)}
                />
                <ProgressMetric
                  label="Error retries"
                  value={Math.min(100, (snapshot.errorRetryCount ?? 0) * 10)}
                />
              </div>
            </div>
          </section>
        )}

        {activeTab === 'friction' && (
          <section className="space-y-7">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-cyan-400">
                User experience telemetry
              </p>
              <h2 className="mt-2 text-3xl font-bold">Friction Analytics</h2>
              <p className="mt-2 text-sm text-slate-400">
                Live signals from the active application session.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Cognitive load"
                value={`${score}/100`}
                detail="Backend-calculated score"
              />
              <MetricCard
                label="Hesitation"
                value={`${snapshot.hesitationScore ?? 0}%`}
                detail="Current idle-time signal"
                accent="amber"
              />
              <MetricCard
                label="Rage clicks"
                value={String(snapshot.rageClickCount ?? 0)}
                detail="Detected repeated clicks"
                accent="rose"
              />
              <MetricCard
                label="Error retries"
                value={String(snapshot.errorRetryCount ?? 0)}
                detail="Invalid field attempts"
                accent="indigo"
              />
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#111C30] p-6">
              <h3 className="text-lg font-bold">Signal breakdown</h3>
              <p className="mb-7 mt-1 text-xs text-slate-500">
                Values are derived from the current telemetry snapshot.
              </p>
              <div className="space-y-7">
                <ProgressMetric
                  label="Hesitation score"
                  value={snapshot.hesitationScore ?? 0}
                  suffix="%"
                />
                <ProgressMetric
                  label="Rage click activity"
                  value={Math.min(100, (snapshot.rageClickCount ?? 0) * 10)}
                />
                <ProgressMetric
                  label="Error retry activity"
                  value={Math.min(100, (snapshot.errorRetryCount ?? 0) * 10)}
                />
              </div>
              <div className="mt-7 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-500">Cursor velocity</p>
                  <p className="mt-1 text-xl font-bold text-cyan-300">
                    {(snapshot.cursorVelocity ?? 0).toFixed(3)}
                    <span className="text-xs font-normal text-slate-500">
                      {' '}px/ms
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Active field</p>
                  <p className="mt-1 text-xl font-bold text-white">
                    {snapshot.activeField || 'None detected'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'ai' && (
          <section className="space-y-7">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-cyan-400">
                Intelligent adaptation
              </p>
              <h2 className="mt-2 text-3xl font-bold">Adaptive AI Engine</h2>
              <p className="mt-2 text-sm text-slate-400">
                Understand cognitive load and control how AuraGen adapts the application.
              </p>
            </div>

            <div className="rounded-2xl border border-cyan-400/20 bg-gradient-to-r from-indigo-500/15 to-cyan-500/10 p-6">
              <p className="text-sm text-slate-400">Current cognitive load</p>
              <div className="mt-2 flex items-end gap-3">
                <span className="text-5xl font-black text-white">{score}</span>
                <span className={`pb-2 font-semibold ${frictionColor}`}>
                  {frictionLevel} friction
                </span>
              </div>
              <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500"
                  style={{ width: `${score}%` }}
                />
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Score range: 0–100. Higher values indicate more detected interaction friction.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  name: 'Standard',
                  range: '0–34',
                  desc: 'Full application experience',
                },
                {
                  name: 'Guided',
                  range: '35–69',
                  desc: 'Additional guidance and support',
                },
                {
                  name: 'Simplified',
                  range: '70–100',
                  desc: 'Reduced-complexity experience',
                },
              ].map((mode) => (
                <div
                  key={mode.name}
                  className="rounded-2xl border border-white/10 bg-[#111C30] p-5"
                >
                  <p className="text-xs uppercase tracking-widest text-slate-500">
                    Score range {mode.range}
                  </p>
                  <h3 className="mt-3 text-xl font-bold">{mode.name}</h3>
                  <p className="mt-2 text-sm text-slate-400">{mode.desc}</p>
                </div>
              ))}
            </div>

            <ModeControls
              autoModeEnabled={autoModeEnabled}
              uiMode={uiMode}
              enableAutoMode={enableAutoMode}
              setManualMode={setManualMode}
            />

            <div className="rounded-2xl border border-white/10 bg-[#111C30] p-6">
              <h3 className="text-lg font-bold">AI redesign preview</h3>
              <p className="mt-2 text-sm text-slate-400">
                Preview the simplified application experience using the current form data.
              </p>
              <button
                onClick={() => triggerSimulatedRedesign()}
                disabled={isAiOptimizing || uiMode === 'simplified'}
                className="mt-5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-50"
              >
                {isAiOptimizing
                  ? 'Optimizing…'
                  : uiMode === 'simplified'
                    ? 'Simplified mode active'
                    : '✦ Simulate AI redesign'}
              </button>
              <p className="mt-4 text-xs text-slate-400">
                Automatic transitions use sustained score signals and hysteresis to reduce unnecessary switching.
              </p>
            </div>
          </section>
        )}

        {activeTab === 'workspace' && (
          <section className="space-y-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-cyan-400">
                Application workspace
              </p>
              <h2 className="mt-2 text-3xl font-bold">Loan Application</h2>
              <p className="mt-2 text-sm text-slate-400">
                Complete the application. Switch experience modes without leaving this page.
              </p>
            </div>

            <ModeControls
              autoModeEnabled={autoModeEnabled}
              uiMode={uiMode}
              enableAutoMode={enableAutoMode}
              setManualMode={setManualMode}
            />

            {uiMode === 'complex' ? (
              <LoanApplicationForm
                {...formState}
                onSubmit={() => handleSubmit()}
              />
            ) : instructions ? (
              <DynamicUIInstructionRenderer
                key={uiMode}
                mode={uiMode}
                instructions={instructions}
                initialValues={flattenedValues}
                onChange={handleValuesChange}
                onSubmit={handleSubmit}
                onCancel={cancelRedesign}
              />
            ) : (
              <p className="py-12 text-center text-slate-400">
                Preparing your adaptive experience...
              </p>
            )}
          </section>
        )}
      </main>

      <footer className="mx-auto mt-10 max-w-7xl border-t border-white/[0.07] px-4 py-6 text-center text-xs text-slate-600 sm:px-8">
        AuraGen · Adaptive Financial Experience · Demo environment
      </footer>

      <CognitiveLoadIndicator snapshot={snapshot} visible={true} />
    </div>
  )
}

export default App
