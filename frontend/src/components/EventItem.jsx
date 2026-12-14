import {
  AlertTriangle, BookOpen, CheckCircle2, Database, Inbox, Info, Scale, ScanSearch, Send, Sparkles, Tag, UserRound,
  UserRoundPlus, UtensilsCrossed, Wrench,
} from 'lucide-react'
import { fmtTime } from '../lib/format'
import { Spinner } from './ui'

// Tom do ícone → classes .ev-* em dashboard.css (fundos -bg dos tokens de status/marca)
const KIND = {
  received: { icon: Inbox, tone: 'info' },
  analyzing: { icon: ScanSearch, tone: 'brand' },
  classified: { icon: Tag, tone: 'brand' },
  tool: { icon: Wrench, tone: 'neutral' },
  kb: { icon: BookOpen, tone: 'neutral' },
  generating: { icon: Sparkles, tone: 'brand' },
  decision: { icon: Scale, tone: 'info' },
  sent: { icon: Send, tone: 'good' },
  resolved: { icon: CheckCircle2, tone: 'good' },
  escalated: { icon: UserRoundPlus, tone: 'serious' },
  human: { icon: UserRound, tone: 'warning' },
  info: { icon: Info, tone: 'neutral' },
}
const TOOL_ICON = { consultar_pedido: Database, buscar_cardapio: UtensilsCrossed, buscar_base_conhecimento: BookOpen }

export default function EventItem({ event, showTicket = false, onTicketClick }) {
  const k = KIND[event.kind] || KIND.info
  const Icon = (event.tool && TOOL_ICON[event.tool]) || k.icon
  const tone = event.status === 'error' ? 'critical' : k.tone
  return (
    <li className={`event event-${event.status}`}>
      <div className={`event-icon ev-${tone}`} aria-hidden="true">{event.status === 'running' ? <Spinner size={13} /> : event.status === 'error' ? <AlertTriangle size={13} /> : <Icon size={13} />}</div>
      <div className="event-body">
        <div className="event-title">
          <span>{event.title}</span>
          <time dateTime={event.created_at}>{fmtTime(event.created_at)}</time>
        </div>
        {event.detail && <p className="event-detail">{event.detail}</p>}
        <div className="event-meta">
          {showTicket && event.ticket_number && (
            <button className="chip chip-link" onClick={() => onTicketClick?.(event.ticket_number)}>
              #{event.ticket_number} · {event.customer_name}
            </button>
          )}
          {event.tool && <span className="chip mono">{event.tool}</span>}
          {event.ai_mode === 'demo' && event.kind !== 'human' && <span className="chip chip-amber">simulado</span>}
        </div>
      </div>
    </li>
  )
}
