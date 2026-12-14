import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot } from 'lucide-react'
import { api } from '../lib/api'
import { useAdmin, useAdminEvents } from './AdminLayout'
import EventItem from './EventItem'
import { EmptyState, ErrorBox, Spinner } from './ui'

/** Feed global da atividade da IA, atualizado em tempo real. */
export default function ActivityFeed({ limit = 80, compact = false, filter }) {
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)
  const navigate = useNavigate()

  const { connected } = useAdmin()
  const load = () => api.activity(limit).then((ev) => { setEvents(ev); setError(null) }).catch(setError)
  // Carrega ao abrir e recarrega a cada (re)conexão do tempo real, para não perder nem duplicar eventos
  useEffect(() => { load() }, [limit, connected]) // eslint-disable-line react-hooks/exhaustive-deps

  useAdminEvents((m) => {
    // Remove duplicatas: o evento pode já ter vindo na carga inicial.
    if (m.type === 'ai.event') setEvents((ev) => (ev ? [m.event, ...ev.filter((e) => e.id !== m.event.id)].slice(0, limit) : ev))
    if (m.type === 'ai.event.updated') setEvents((ev) => ev?.map((e) => (e.id === m.event.id ? { ...e, ...m.event } : e)))
  })

  if (error) return <ErrorBox error={error} onRetry={load} />
  if (!events) return <div className="center pad"><Spinner /></div>
  const shown = filter ? events.filter(filter) : events
  if (!shown.length) return <EmptyState icon={Bot} title="Nenhuma atividade ainda">Os eventos da IA aparecem aqui em tempo real.</EmptyState>

  return (
    <ul className={`timeline ${compact ? 'timeline-compact' : ''}`}>
      {shown.map((e) => (
        <EventItem key={e.id} event={e} showTicket onTicketClick={(n) => navigate(`/admin/atendimento/${n}`)} />
      ))}
    </ul>
  )
}
