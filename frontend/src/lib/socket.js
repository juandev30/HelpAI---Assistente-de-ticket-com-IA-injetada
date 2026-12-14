import { useEffect, useRef, useState } from 'react'

function wsUrl(path) {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}${path}`
}

/**
 * Conexão WebSocket com reconexão automática.
 * onMessage é chamado com o JSON de cada evento recebido.
 * hello (opcional) é enviado logo após conectar — usado para autenticar sem expor dados na URL.
 */
export function useSocket(path, onMessage, enabled = true, hello = null, onAuthFailed = null) {
  const handler = useRef(onMessage)
  handler.current = onMessage
  const onAuthFail = useRef(onAuthFailed)
  onAuthFail.current = onAuthFailed
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    if (!enabled || !path) return undefined
    let ws
    let retry
    let ping
    let closed = false
    let attempt = 0

    const connect = () => {
      ws = new WebSocket(wsUrl(path))
      ws.onopen = () => {
        attempt = 0
        if (hello) ws.send(JSON.stringify(hello))
        setConnected(true)
        ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000)
      }
      ws.onmessage = (e) => {
        try {
          handler.current?.(JSON.parse(e.data))
        } catch {
          /* ignora mensagens malformadas */
        }
      }
      ws.onclose = (e) => {
        setConnected(false)
        clearInterval(ping)
        if (closed || e.code === 4404) return
        if (e.code === 4401) { onAuthFail.current?.(); return } // token inválido: não insiste
        attempt += 1
        retry = setTimeout(connect, Math.min(1000 * 2 ** attempt, 10000))
      }
    }
    connect()
    return () => {
      closed = true
      clearTimeout(retry)
      clearInterval(ping)
      ws?.close()
    }
  }, [path, enabled, hello ? JSON.stringify(hello) : ''])  // eslint-disable-line react-hooks/exhaustive-deps

  return connected
}
