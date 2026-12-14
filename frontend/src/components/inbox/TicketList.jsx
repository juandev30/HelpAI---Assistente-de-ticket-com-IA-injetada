import { Bot, Plus, Search, UserRound, Users } from 'lucide-react'
import { CATEGORY, PRIORITY, STATUS, timeAgo } from '../../lib/format'
import { Avatar, EmptyState, PriorityBadge, Spinner, StatusBadge } from '../ui'

const QUICK = [
  { key: '', label: 'Todos' },
  { key: 'open', label: 'Abertos' },
  { key: 'aguardando_atendente', label: 'Precisam de humano' },
  { key: 'resolvido', label: 'Resolvidos' },
]
const OPEN = ['novo', 'em_analise_ia', 'aguardando_cliente', 'aguardando_atendente']

export function filterTickets(tickets, { quick, q, priority, status }) {
  const term = q.trim().toLowerCase().replace('#', '')
  return tickets.filter((t) => {
    if (quick === 'open' && !OPEN.includes(t.status)) return false
    if (quick && quick !== 'open' && t.status !== quick) return false
    if (status && t.status !== status) return false
    if (priority && t.priority !== priority) return false
    if (term && !`${t.number} ${t.customer_name} ${t.subject} ${t.description}`.toLowerCase().includes(term)) return false
    return true
  })
}

export default function TicketList({ tickets, selected, onSelect, filters, setFilters, onNew, loading }) {
  const shown = tickets ? filterTickets(tickets, filters) : []
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }))
  const count = (key) => (tickets ? filterTickets(tickets, { quick: key, q: '', priority: '', status: '' }).length : 0)

  return (
    <div className="col col-list">
      <div className="col-header">
        <h2>Tickets {tickets && <span className="col-count">{shown.length}</span>}</h2>
        <button className="btn btn-primary btn-sm" onClick={onNew}>
          <Plus size={14} /> Novo
        </button>
      </div>
      <div className="list-tools">
        <div className="search">
          <Search size={14} />
          <input placeholder="Buscar por cliente, assunto ou #número" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
        </div>
        <div className="segmented">
          {QUICK.map((f) => (
            <button key={f.key} className={filters.quick === f.key ? 'active' : ''} onClick={() => set({ quick: f.key })}>
              {f.label} <span>{count(f.key)}</span>
            </button>
          ))}
        </div>
        <div className="filter-row">
          <select value={filters.status} onChange={(e) => set({ status: e.target.value })} aria-label="Filtrar status">
            <option value="">Todos os status</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select value={filters.priority} onChange={(e) => set({ priority: e.target.value })} aria-label="Filtrar prioridade">
            <option value="">Todas as prioridades</option>
            {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
      </div>
      <div className="ticket-list">
        {loading && !tickets && <div className="center pad"><Spinner /></div>}
        {tickets && !shown.length && <EmptyState title="Nenhum ticket encontrado">Ajuste os filtros ou a busca.</EmptyState>}
        {shown.map((t) => (
          <button key={t.id} className={`ticket-row ${selected === t.number ? 'selected' : ''} ${t.ai_state === 'processing' ? 'processing' : ''}`} aria-current={selected === t.number ? 'true' : undefined} onClick={() => onSelect(t.number)}>
            <Avatar name={t.customer_name} size={30} />
            <div className="ticket-row-main">
              <div className="ticket-row-top">
                <strong>{t.customer_name}</strong>
                <span className="ticket-row-time">{timeAgo(t.updated_at)}</span>
              </div>
              <div className="ticket-row-subject">
                <span className="ticket-num">#{t.number}</span> <span>{t.subject}</span>
              </div>
              <p className="ticket-row-preview">{t.last_message}</p>
              <div className="ticket-row-badges">
                <StatusBadge status={t.status} />
                <PriorityBadge priority={t.priority} />
                {t.category && <span className="chip">{CATEGORY[t.category] || t.category}</span>}
                <span className={`assignee ${t.ai_state === 'processing' ? 'is-working' : ''}`} title="Responsável">
                  {t.assignee_type === 'human' ? <><UserRound size={12} /> Humano</> : t.assignee_type === 'fila' ? <><Users size={12} /> Fila</> : <><Bot size={12} /> {t.ai_state === 'processing' ? 'IA trabalhando' : 'IA'}</>}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
