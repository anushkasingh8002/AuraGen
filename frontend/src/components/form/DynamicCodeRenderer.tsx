import React, {
  Component,
  ComponentType,
  ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react'
import { Button, Input, Select, Stepper, Card, ProgressBar } from '../ui'

export interface RenderResultPayload {
  componentId: string
  ok: boolean
  error?: string
}

export interface CompiledWizardProps {
  initialValues?: Record<string, string>
  onChange?: (values: Record<string, string>) => void
  onSubmit?: (values?: Record<string, string>) => void
  onCancel?: () => void
}

export interface DynamicCodeRendererProps {
  code: string
  componentId: string
  initialValues: Record<string, string>
  onChange: (values: Record<string, string>) => void
  onSubmit: (values?: Record<string, string>) => void
  onCancel: () => void
  onFail: () => void
  onResult: (result: RenderResultPayload) => void
}

const RESTRICTED_UI_KIT = Object.freeze({
  Button,
  Input,
  Select,
  Stepper,
  Card,
  ProgressBar,
})

function restrictedRequire(moduleId: string): unknown {
  if (moduleId === 'react') return React
  if (moduleId === '@/ui') return RESTRICTED_UI_KIT
  throw new Error(`Disallowed module require: "${moduleId}"`)
}

function truncateError(err: unknown): string {
  const message =
    err instanceof Error && err.message ? err.message : String(err || 'Unknown render error')
  return String(message).slice(0, 200)
}

interface CjsModule {
  exports:
    | ComponentType<CompiledWizardProps>
    | { default?: ComponentType<CompiledWizardProps> }
}

function loadCompiledComponent(code: string): ComponentType<CompiledWizardProps> {
  const mod: CjsModule = { exports: {} }
  const factory = new Function('require', 'module', 'exports', code) as (
    req: (id: string) => unknown,
    moduleArg: CjsModule,
    exportsArg: CjsModule['exports']
  ) => void

  factory(restrictedRequire, mod, mod.exports)

  const exported =
    typeof mod.exports === 'function' ? mod.exports : mod.exports?.default
  if (typeof exported !== 'function') {
    throw new Error('Compiled module did not export a default React component')
  }
  return exported
}

interface BoundaryProps {
  children: ReactNode
  onError: (message: string) => void
}

interface BoundaryState {
  hasError: boolean
}

class CompiledErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false }

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error): void {
    this.props.onError(truncateError(error))
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null
    }
    return this.props.children
  }
}

function MountReporter({ onMounted }: { onMounted: () => void }) {
  useEffect(() => {
    onMounted()
  }, [onMounted])
  return null
}

export default function DynamicCodeRenderer({
  code,
  componentId,
  initialValues,
  onChange,
  onSubmit,
  onCancel,
  onFail,
  onResult,
}: DynamicCodeRendererProps) {
  const attemptKey = `${componentId}:${code}`
  const reportedKeyRef = useRef<string | null>(null)
  const onFailRef = useRef(onFail)
  onFailRef.current = onFail
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  const loadResult = useMemo(() => {
    try {
      return {
        CompiledComponent: loadCompiledComponent(code),
        loadError: null as string | null,
      }
    } catch (err) {
      return {
        CompiledComponent: null,
        loadError: truncateError(err),
      }
    }
  }, [code])

  const reportFailure = useCallback(
    (errorMessage: string) => {
      if (reportedKeyRef.current === attemptKey) return
      reportedKeyRef.current = attemptKey
      onResultRef.current({
        componentId,
        ok: false,
        error: String(errorMessage).slice(0, 200),
      })
      onFailRef.current()
    },
    [attemptKey, componentId]
  )

  const reportSuccess = useCallback(() => {
    if (reportedKeyRef.current === attemptKey) return
    reportedKeyRef.current = attemptKey
    onResultRef.current({
      componentId,
      ok: true,
    })
  }, [attemptKey, componentId])

  useEffect(() => {
    if (loadResult.loadError) {
      reportFailure(loadResult.loadError)
    }
  }, [loadResult.loadError, reportFailure])

  if (!loadResult.CompiledComponent || loadResult.loadError) {
    return null
  }

  const LoadedComponent = loadResult.CompiledComponent

  return (
    <CompiledErrorBoundary key={attemptKey} onError={reportFailure}>
      <Suspense fallback={null}>
        <LoadedComponent
          initialValues={initialValues}
          onChange={onChange}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
        <MountReporter onMounted={reportSuccess} />
      </Suspense>
    </CompiledErrorBoundary>
  )
}
