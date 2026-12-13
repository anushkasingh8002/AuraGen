import { useEffect, useState, useCallback, useRef } from 'react'
import { AuraSocket, getSocket } from '../lib/socket'

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error'

export function useSocketConnection() {
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const [socket, setSocket] = useState<AuraSocket | null>(null)

  useEffect(() => {
    const s = getSocket()
    setSocket(s)
    if (s.connected) setStatus('connected')
    const initialSid = s.getSessionId()
    sessionIdRef.current = initialSid
    setSessionId(initialSid)

    const onConnect = () => setStatus('connected')
    const onDisconnect = () => {
      setStatus('disconnected')
      sessionIdRef.current = null
      setSessionId(null)
    }
    const onError = () => setStatus('error')
    const onSessionChange = (sid: string | null) => {
      sessionIdRef.current = sid
      setSessionId(sid)
    }

    s.on('connect', onConnect)
    s.on('disconnect', onDisconnect)
    s.on('connect_error', onError)
    s.on<string | null>('session:change', onSessionChange)

    return () => {
      s.off('connect', onConnect)
      s.off('disconnect', onDisconnect)
      s.off('connect_error', onError)
      s.off<string | null>('session:change', onSessionChange)
    }
  }, [])

  const emit = useCallback(
    (event: string, data: unknown) => {
      socket?.emit(event, data)
    },
    [socket]
  )

  const on = useCallback(
    <T>(event: string, cb: (data: T) => void) => {
      socket?.on<T>(event, cb)
      return () => {
        socket?.off<T>(event, cb)
      }
    },
    [socket]
  )

  return { status, sessionId, sessionIdRef, socket, emit, on }
}
