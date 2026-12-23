
import clsx from 'clsx'
import { TelemetrySnapshot } from '../../types/telemetry.types'
import { useSocketConnection } from '../../hooks/useSocketConnection'

interface Props {
  snapshot: TelemetrySnapshot
  visible?: boolean
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-700">
      <div
        className={clsx(
          'h-full rounded-full transition-all duration-500',
          color
        )}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  )
}

export default function CognitiveLoadIndicator({
  snapshot,
  visible = true,
}: Props) {
  const { status } = useSocketConnection()

  if (!visible) return null

  const score = Math.min(
    100,
    Math.max(0, snapshot.cognitiveLoadScore ?? 0)
  )

  const level = score < 35 ? 'LOW' : score < 70 ? 'MODERATE' : 'HIGH'

  const scoreColor =
    score < 35
      ? 'text-emerald-400'
      : score < 70
        ? 'text-amber-400'
        : 'text-rose-400'

  const barColor =
    score < 35
      ? 'bg-emerald-400'
      : score < 70
        ? 'bg-amber-400'
        : 'bg-rose-400'

  const signals = [
    {
      label: 'Cursor velocity',
      value: `${(snapshot.cursorVelocity ?? 0).toFixed(2)} px/ms`,
    },
    { label: 'Hesitation', value: snapshot.hesitationScore ?? 0 },
    { label: 'Rage clicks', value: Math.round(snapshot.rageClickCount ?? 0) },
    { label: 'Error retries', value: snapshot.errorRetryCount ?? 0 },
  ]

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[min(320px,calc(100vw-24px))] rounded-2xl border border-cyan-400/20 bg-[#0B1424]/95 p-4 text-xs text-slate-300 shadow-2xl shadow-black/40 backdrop-blur-xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="font-bold tracking-widest text-white">
            AURAGEN INTELLIGENCE
          </p>
          <p className="mt-1 text-[10px] text-slate-400">
            Live cognitive-load monitoring
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={clsx(
              'h-2 w-2 rounded-full',
              status === 'connected'
                ? 'animate-pulse bg-emerald-400'
                : 'bg-rose-400'
            )}
          />
          <span className="text-[10px] font-semibold text-slate-300">
            {status === 'connected' ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-2 flex items-end justify-between">
          <div>
            <p className="text-slate-400">Cognitive load</p>
            <p className={clsx('mt-1 text-3xl font-bold', scoreColor)}>
              {Math.round(score)}
              <span className="ml-1 text-xs font-medium text-slate-400">
                / 100
              </span>
            </p>
          </div>

          <span className={clsx('font-bold tracking-wider', scoreColor)}>
            {level}
          </span>
        </div>

        <Bar value={score} color={barColor} />

        <div className="mt-2 flex justify-between text-[9px] text-slate-500">
          <span>LOW 0-34</span>
          <span>MED 35-69</span>
          <span>HIGH 70-100</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {signals.map(({ label, value }) => (
          <div
            key={label}
            className="rounded-xl border border-white/5 bg-slate-900/80 p-3"
          >
            <p className="text-[10px] text-slate-400">{label}</p>
            <p className="mt-1 font-semibold text-white">{value}</p>
          </div>
        ))}
      </div>

      {snapshot.activeField && (
        <div className="mt-3 border-t border-white/10 pt-3">
          <span className="text-slate-400">Active field: </span>
          <span className="font-medium text-cyan-300">
            {snapshot.activeField}
          </span>
        </div>
      )}
    </div>
  )
}
