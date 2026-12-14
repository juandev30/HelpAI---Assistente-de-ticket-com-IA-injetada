import { useState } from 'react'
import { Bot, Cpu, Loader2, UserRoundPlus, Wrench } from 'lucide-react'
import ActivityFeed from '../components/ActivityFeed'
import PageHeader from '../components/PageHeader'
import { useAdmin, useAdminEvents } from '../components/AdminLayout'
import { AIModeBadge, Card } from '../components/ui'

const FILTERS = [
  { key: '', label: 'Tudo' },
  { key: 'tools', label: 'Ferramentas', fn: (e) => ['tool', 'kb'].includes(e.kind) },
  { key: 'decisions', label: 'Decisões', fn: (e) => ['decision', 'resolved', 'escalated'].includes(e.kind) },
  { key: 'human', label: 'Humanos', fn: (e) => e.kind === 'human' },
  { key: 'errors', label: 'Erros', fn: (e) => e.status === 'error' },
]

export default function ActivityPage() {
  const { meta } = useAdmin()
  const [filter, setFilter] = useState('')
  const [live, setLive] = useState({ running: new Set(), sent: 0, escalated: 0, tools: 0 })

  // Indicadores ao vivo desde que a página foi aberta
  useAdminEvents((m) => {
    if (m.type !== 'ai.event' && m.type !== 'ai.event.updated') return
    const e = m.event
    setLive((s) => {
      const running = new Set(s.running)
      if (e.status === 'running') running.add(e.ticket_id)
      if (['sent', 'resolved', 'escalated', 'info'].includes(e.kind) || e.status === 'error') running.delete(e.ticket_id)
      return {
        running,
        sent: s.sent + (m.type === 'ai.event' && e.kind === 'sent' ? 1 : 0),
        escalated: s.escalated + (m.type === 'ai.event' && e.kind === 'escalated' ? 1 : 0),
        tools: s.tools + (m.type === 'ai.event' && ['tool', 'kb'].includes(e.kind) ? 1 : 0),
      }
    })
  })

  const f = FILTERS.find((x) => x.key === filter)
  return (
    <div className="page">
      <PageHeader title="Atividade da IA" subtitle="Acompanhe em tempo real cada etapa do processamento: eventos, ferramentas, resultados e justificativas.">
        {meta && <AIModeBadge mode={meta.ai_mode} />}
      </PageHeader>

      <div className="live-grid">
        <div className={`live-card ${live.running.size ? 'is-working' : ''}`}>
          <span className="live-icon ev-brand"><Loader2 size={17} className={live.running.size ? 'spin' : ''} /></span>
          <span>IA trabalhando agora</span>
          <strong>{live.running.size}</strong>
        </div>
        <div className="live-card">
          <span className="live-icon ev-info"><Wrench size={17} /></span>
          <span>Consultas a ferramentas</span>
          <strong>{live.tools}</strong>
        </div>
        <div className="live-card">
          <span className="live-icon ev-good"><Bot size={17} /></span>
          <span>Respostas enviadas</span>
          <strong>{live.sent}</strong>
        </div>
        <div className="live-card">
          <span className="live-icon ev-serious"><UserRoundPlus size={17} /></span>
          <span>Encaminhados a humanos</span>
          <strong>{live.escalated}</strong>
        </div>
      </div>
      <p className="live-note">Contadores desde que esta página foi aberta.</p>

      <Card
        title="Linha do tempo"
        bodyClass="no-pad"
        icon={Cpu}
        actions={
          <div className="dash-seg dash-seg-sm" role="radiogroup" aria-label="Filtrar eventos">
            {FILTERS.map((x) => (
              <button
                key={x.key}
                type="button"
                role="radio"
                aria-checked={filter === x.key}
                className={filter === x.key ? 'active' : ''}
                onClick={() => setFilter(x.key)}
              >
                {x.label}
              </button>
            ))}
          </div>
        }
      >
        <ActivityFeed limit={200} filter={f?.fn} />
      </Card>
    </div>
  )
}
