import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAdmin, useAdminEvents } from '../components/AdminLayout'
import TicketList from '../components/inbox/TicketList'
import Conversation from '../components/inbox/Conversation'
import AIPanel from '../components/inbox/AIPanel'
import NewTicketModal from '../components/inbox/NewTicketModal'
import { ErrorBox, useToast } from '../components/ui'

const upsertById = (list, item) => {
  if (list.some((x) => x.id === item.id)) return list.map((x) => (x.id === item.id ? { ...x, ...item } : x))
  return [...list, item]
}

export default function Inbox() {
  const { number } = useParams()
  const selected = number ? Number(number) : null
  const navigate = useNavigate()
  const toast = useToast()
  const { agent } = useAdmin()

  const [tickets, setTickets] = useState(null)
  const [listError, setListError] = useState(null)
  const [ticket, setTicket] = useState(null)
  const [loadingTicket, setLoadingTicket] = useState(false)
  const [busy, setBusy] = useState(false)
  const [filters, setFilters] = useState({ quick: '', q: '', status: '', priority: '' })
  const [showNew, setShowNew] = useState(false)
  const [mobilePane, setMobilePane] = useState('list')

  const loadList = useCallback(() => {
    api.tickets().then((t) => { setTickets(t); setListError(null) }).catch(setListError)
  }, [])
  useEffect(loadList, [loadList])

  // Seleciona o primeiro ticket que precisa de atenção se nenhum estiver aberto (desktop)
  useEffect(() => {
    if (!selected && tickets?.length && window.innerWidth > 1100) {
      const pick = tickets.find((t) => t.number === 1001) || tickets[0]
      navigate(`/admin/atendimento/${pick.number}`, { replace: true })
    }
  }, [selected, tickets, navigate])

  useEffect(() => {
    if (!selected) { setTicket(null); return }
    let alive = true
    setLoadingTicket(true)
    api.ticket(selected)
      .then((t) => alive && setTicket(t))
      .catch((e) => { if (alive) { setTicket(null); toast(e.message, 'error') } })
      .finally(() => alive && setLoadingTicket(false))
    return () => { alive = false }
  }, [selected, toast])

  // Tempo real -------------------------------------------------------------------
  useAdminEvents((m) => {
    if (m.type === 'ticket.updated') {
      setTickets((list) => {
        if (!list) return list
        const exists = list.some((t) => t.id === m.ticket.id)
        const next = exists ? list.map((t) => (t.id === m.ticket.id ? m.ticket : t)) : [m.ticket, ...list]
        return [...next].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
      })
      setTicket((t) => (t && t.id === m.ticket.id ? { ...t, ...m.ticket, messages: t.messages, events: t.events } : t))
    }
    if (m.type === 'message.created') {
      setTicket((t) => (t && t.id === m.message.ticket_id ? { ...t, messages: upsertById(t.messages, m.message) } : t))
    }
    if (m.type === 'ai.event' || m.type === 'ai.event.updated') {
      setTicket((t) => (t && t.id === m.event.ticket_id ? { ...t, events: upsertById(t.events, m.event) } : t))
    }
  })

  const run = async (fn, okMsg) => {
    setBusy(true)
    try {
      const res = await fn()
      if (okMsg) toast(okMsg, 'success')
      return res ?? true
    } catch (e) {
      toast(e.message, 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  const select = (n) => {
    navigate(`/admin/atendimento/${n}`)
    setMobilePane('chat')
  }

  return (
    <div className={`inbox mobile-${mobilePane}`}>
      {listError && !tickets ? (
        <div className="col col-list pad"><ErrorBox error={listError} onRetry={loadList} /></div>
      ) : (
        <TicketList tickets={tickets} selected={selected} onSelect={select} filters={filters} setFilters={setFilters} onNew={() => setShowNew(true)} loading={!tickets} />
      )}
      <Conversation
        ticket={ticket}
        loading={loadingTicket}
        agent={agent}
        busy={busy}
        onSend={(content, internal) => run(() => api.sendAgentMessage(ticket.number, { content, internal }))}
        onUpdate={(patch) => run(() => api.updateTicket(ticket.number, patch), 'Ticket atualizado')}
        onAssign={() => run(() => api.assign(ticket.number), `Você assumiu o ticket #${ticket.number}. A IA foi pausada.`)}
        onRelease={() => run(() => api.release(ticket.number), 'Ticket devolvido para a IA')}
      />
      <AIPanel ticket={ticket} busy={busy} onReprocess={() => run(() => api.reprocess(ticket.number), 'Pipeline da IA iniciado')} />

      <nav className="inbox-tabs">
        {[['list', 'Tickets'], ['chat', 'Conversa'], ['ai', 'Painel da IA']].map(([k, l]) => (
          <button key={k} className={mobilePane === k ? 'active' : ''} onClick={() => setMobilePane(k)}>{l}</button>
        ))}
      </nav>

      {showNew && (
        <NewTicketModal
          onClose={() => setShowNew(false)}
          onCreated={(t) => {
            setShowNew(false)
            toast(`Ticket #${t.number} criado — a IA iniciou o atendimento`, 'success')
            select(t.number)
          }}
        />
      )}
    </div>
  )
}
