import { useCallback, useEffect, useRef, useState } from 'react'
import { getSocket } from '../lib/socket'

export const IS_DEBUG_RECORDER_ENABLED =
  import.meta.env.VITE_DEBUG_RECORDER === 'true'

export type CalibrationLabel = 'unlabeled' | 'calm' | 'confused'

export interface ScoreParts {
  V?: number
  H?: number
  R?: number
  E?: number
}

export interface ScoreUpdatePayload {
  score?: number
  parts?: ScoreParts
}

export interface CalibrationRow {
  label: CalibrationLabel
  ts: number
  score: number
  V: number
  H: number
  R: number
  E: number
}

const MAX_CALIBRATION_ROWS = 20_000
const CSV_HEADER = 'label,time_s,score,V,H,R,E'

function toFiniteNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/**
 * Formats recorded score:update samples into calibration CSV text.
 * Elapsed time starts at 0.000 s from the first recorded sample.
 */
export function formatCalibrationCsv(rows: readonly CalibrationRow[]): string {
  if (rows.length === 0) return `${CSV_HEADER}\n`

  const baseTs = rows[0].ts
  const lines = rows.map((row) => {
    const timeSec = Math.max(0, (row.ts - baseTs) / 1000).toFixed(3)
    const score = Math.round(toFiniteNumber(row.score))
    return [
      row.label,
      timeSec,
      String(score),
      toFiniteNumber(row.V).toFixed(4),
      toFiniteNumber(row.H).toFixed(4),
      toFiniteNumber(row.R).toFixed(4),
      toFiniteNumber(row.E).toFixed(4),
    ].join(',')
  })

  return `${CSV_HEADER}\n${lines.join('\n')}\n`
}

/**
 * Triggers a local browser download of the calibration CSV without network calls.
 */
export function downloadCalibrationCsv(rows: readonly CalibrationRow[]): void {
  const csv = formatCalibrationCsv(rows)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')

  link.href = url
  link.download = `auragen-calibration-${stamp}.csv`
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Dev-only hook that records server score:update telemetry metrics in memory
 * for threshold/weight calibration. Disabled unless VITE_DEBUG_RECORDER=true.
 */
export function useCalibrationRecorder(enabled: boolean = IS_DEBUG_RECORDER_ENABLED) {
  const [label, setLabelState] = useState<CalibrationLabel>('unlabeled')
  const [rowCount, setRowCount] = useState(0)

  const labelRef = useRef<CalibrationLabel>('unlabeled')
  const rowsRef = useRef<CalibrationRow[]>([])

  const markLabel = useCallback((nextLabel: CalibrationLabel) => {
    labelRef.current = nextLabel
    setLabelState(nextLabel)
  }, [])

  const downloadCsv = useCallback(() => {
    if (!enabled) return
    downloadCalibrationCsv(rowsRef.current)
  }, [enabled])

  useEffect(() => {
    if (!enabled) return

    const socket = getSocket()
    const onScoreUpdate = (payload: ScoreUpdatePayload) => {
      if (!payload || typeof payload.score !== 'number' || !Number.isFinite(payload.score)) {
        return
      }

      const parts = payload.parts ?? {}
      const entry: CalibrationRow = {
        label: labelRef.current,
        ts: Date.now(),
        score: toFiniteNumber(payload.score),
        V: toFiniteNumber(parts.V),
        H: toFiniteNumber(parts.H),
        R: toFiniteNumber(parts.R),
        E: toFiniteNumber(parts.E),
      }

      if (rowsRef.current.length >= MAX_CALIBRATION_ROWS) {
        rowsRef.current.shift()
      }
      rowsRef.current.push(entry)
      setRowCount(rowsRef.current.length)
    }

    socket.on<ScoreUpdatePayload>('score:update', onScoreUpdate)
    return () => {
      socket.off<ScoreUpdatePayload>('score:update', onScoreUpdate)
    }
  }, [enabled])

  return {
    enabled,
    label,
    rowCount,
    markLabel,
    downloadCsv,
  }
}
