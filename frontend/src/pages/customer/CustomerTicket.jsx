import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, CheckCircle2, Headset, Lock, Send, Sparkles } from 'lucide-react'
import { api } from '../../lib/api'
import { useSocket } from '../../lib/socket'
import { fmtTime } from '../../lib/format'
import { AIModeBadge, Avatar, ErrorBox, Field, Spinner, StatusBadge } from '../../components/ui'
import { PortalHeader, myTickets, rememberTicket } from './CustomerPortal'

const STEPS = [
  { key: 'recebido', label: 'Recebido' },
  { key: 'analise', label: 'Em análise' },
  { key: 'atendimento', label: 'Em atendimento' },
  { key: 'resolvido', label: 'Resolvido' },
]
function stepIndex(status) {
  if (status === 'novo') return 0
  if (status === 'em_analise_ia') return 1
  if (status === 'resolvido' || status === 'encerrado') return 4
  return 2
}

function StatusNotice({ ticket }) {
  if (ticket.status === 'encerrado')
    return (
      <div className="cc-notice cc-notice-closed" role="status">
        <Lock size={16} aria-hidden="true" />
        <div><strong>Ticket encerrado.</strong> Esta conversa foi finalizada e não recebe novas mensagens.</div>
      </div>
    )
  if (ticket.status === 'resolvido')
    return (
      <div className="cc-notice cc-notice-good" role="status">
        <CheckCircle2 size={16} aria-hidden="true" />
        <div><strong>Resolvido.</strong> Se ainda precisar de algo, é só responder abaixo que retomamos o atendimento.</div>
      </div>
    )
  if (ticket.assignee_type === 'human')
    return (
      <div className="cc-notice cc-notice-info" role="status">
        <Headset size={16} aria-hidden="true" />
        <div><strong>Você está falando com nossa equipe.</strong> {ticket.assignee_name ? `${ticket.assignee_name} está cuidando do seu caso.` : 'Um atendente está cuidando do seu caso.'}</div>
      </div>
    )
  if (ticket.assignee_type === 'fila' || ticket.status === 'aguardando_atendente')
    return (
      <div className="cc-notice cc-notice-warning" role="status">
        <Headset size={16} aria-hidden="true" />
        <div><strong>Encaminhado para um atendente.</strong> Seu caso precisa de análise humana; em breve alguém da equipe responde por aqui.</div>
      </div>
    )
  return null
}

function ChatMessage({ m }) {
  if (m.sender_type === 'system')
    return <div className="cc-system" role="note">{m.content} <time>{fmtTime(m.created_at)}</time></div>

  const mine = m.sender_type === 'customer'
  const kind = m.sender_type === 'ai' ? 'ai' : m.sender_type === 'agent' ? 'agent' : 'customer'
  return (
    <div className={`cc-msg cc-msg-${kind}`}>
      {!mine && <Avatar name={m.sender_name} kind={kind} size={30} />}
      <div className="cc-msg-body">
        <div className="cc-msg-head">
          {mine ? (
            <strong>Você</strong>
          ) : kind === 'ai' ? (
            <>
              <strong>Assistente virtual (IA)</strong>
              <AIModeBadge mode={m.ai_mode} compact />
            </>
          ) : (
            <>
              <strong>{m.sender_name || 'Atendente'}</strong>
              <span className="cc-role">Equipe</span>
            </>
          )}
          <time>{fmtTime(m.created_at)}</time>
        </div>
        <div className="cc-bubble">{m.content}</div>
        {kind === 'ai' && m.ai_mode === 'demo' && <div className="cc-msg-note">Resposta automática simulada (modo demonstração).</div>}
      </div>
    </div>
  )
}

export default function CustomerTicket() {
  const { number } = useParams()
  const n = Number(number)
  const validNumber = Number.isInteger(n) && n > 0
  const [meta, setMeta] = useState(null)
  const [contact, setContact] = useState(() => myTickets().find((t) => t.number === n)?.contact || '')
  const [contactInput, setContactInput] = useState('')
  const [ticket, setTicket] = useState(null)
  const [error, setError] = useState(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [aiWorking, setAiWorking] = useState(false)
  const endRef = useRef()

  useEffect(() => { api.public.meta().then(setMeta).catch(() => {}) }, [])

  useEffect(() => {
    if (!contact || !validNumber) return undefined
    let alive = true
    api.public.ticket(n, contact)
      .then((t) => { if (alive) { setTicket(t); setError(null) } })
      .catch((e) => { if (alive) { setError(e); setTicket(null) } })
    return () => { alive = false }
  }, [n, contact, validNumber])

  // Memoriza para "Seus tickets recentes" (ou atualiza o contato, se o salvo estava errado)
  const loadedSubject = ticket?.subject
  useEffect(() => {
    if (!loadedSubject || !contact) return
    const saved = myTickets().find((t) => t.number === n)
    if (!saved || saved.contact !== contact) rememberTicket({ number: n, contact, subject: loadedSubject })
  }, [n, contact, loadedSubject])

  const hello = useMemo(() => (contact ? { contact } : null), [contact])
  useSocket(`/ws/public/${n}`, (m) => {
    if (m.type === 'message.created') {
      setTicket((t) => (t && !t.messages.some((x) => x.id === m.message.id) ? { ...t, messages: [...t.messages, m.message] } : t))
      if (m.message.sender_type !== 'customer') setAiWorking(false)
    }
    if (m.type === 'ticket.updated') {
      setTicket((t) => (t ? { ...t, ...m.ticket } : t))
      setAiWorking(m.ticket.ai_state === 'processing' && m.ticket.assignee_type === 'ai')
    }
    if (m.type === 'ai.activity' && m.status === 'running') setAiWorking(true)
  }, !!ticket && validNumber, hello)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [ticket?.messages?.length, aiWorking])

  const send = async (e) => {
    e.preventDefault()
    if (!text.trim() || sending) return
    setSending(true)
    try {
      const msg = await api.public.send(n, contact, text.trim())
      setTicket((t) => (t.messages.some((x) => x.id === msg.id) ? t : { ...t, messages: [...t.messages, msg] }))
      setText('')
    } catch (err) {
      setError(err)
    } finally {
      setSending(false)
    }
  }

  const unlock = (e) => {
    e.preventDefault()
    const c = contactInput.trim()
    setContact(c.includes('@') ? c.toLowerCase() : c)
  }

  if (!validNumber) return <Navigate to="/" replace />

  // Ainda sem contato (ex.: abriu o link em outro dispositivo)
  if (!contact || (error?.status === 404 && !ticket)) {
    return (
      <div className="portal">
        <PortalHeader meta={meta} />
        <form className="card portal-card narrow" onSubmit={unlock}>
          <header className="portal-card-head">
            <span className="portal-card-icon" aria-hidden="true"><Lock size={18} /></span>
            <div>
              <h2>Confirme seu contato</h2>
              <p>Para proteger sua conversa, informe o e-mail ou telefone usado ao abrir o ticket #{n}.</p>
            </div>
          </header>
          <div className="portal-card-body">
            {error && <ErrorBox error={error} />}
            <Field label="E-mail ou telefone"><input value={contactInput} onChange={(e) => setContactInput(e.target.value)} autoFocus /></Field>
            <button className="btn btn-primary btn-block" type="submit">Acessar ticket</button>
            <Link to="/" className="portal-back-link"><ArrowLeft size={14} aria-hidden="true" /> Voltar ao início</Link>
          </div>
        </form>
      </div>
    )
  }

  if (!ticket) {
    return (
      <div className="portal">
        <PortalHeader meta={meta} />
        <div className="center pad portal-loading">{error ? <ErrorBox error={error} /> : <><Spinner size={22} /> <span>Carregando seu atendimento…</span></>}</div>
      </div>
    )
  }

  const step = stepIndex(ticket.status)
  const closed = ticket.status === 'encerrado'
  const human = ticket.assignee_type === 'human'

  return (
    <div className="portal portal-chat-page">
      <PortalHeader meta={meta} />
      <div className="customer-chat card">
        <header className="cc-header">
          <Link to="/" className="icon-btn" aria-label="Voltar ao início"><ArrowLeft size={16} /></Link>
          <div className="cc-title">
            <h2><span className="cc-subject">{ticket.subject}</span> <span className="cc-number mono">#{ticket.number}</span></h2>
            <p>
              {human ? `Atendido por ${ticket.assignee_name}` : ticket.assignee_type === 'fila' ? 'Aguardando um atendente da equipe' : 'Atendimento pela assistente virtual'}
            </p>
          </div>
          <StatusBadge status={ticket.status} />
        </header>

        <ol className="stepper" aria-label="Andamento do ticket">
          {STEPS.map((s, i) => {
            const state = i < step ? 'done' : i === step ? 'current' : 'todo'
            return (
              <li key={s.key} className={`step step-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
                <span className="step-dot" aria-hidden="true">{state === 'done' ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
                <span className="step-label">{s.label}</span>
                <span className="sr-only">{state === 'done' ? ' (concluído)' : state === 'current' ? ' (etapa atual)' : ''}</span>
              </li>
            )
          })}
        </ol>

        <StatusNotice ticket={ticket} />

        <div className="cc-messages" aria-live="polite">
          {ticket.messages.map((m) => <ChatMessage key={m.id} m={m} />)}
          {aiWorking && !human && (
            <div className="cc-msg cc-msg-ai cc-typing-row">
              <Avatar kind="ai" size={30} />
              <div className="cc-typing" role="status">
                <span className="cc-typing-dots" aria-hidden="true"><i /><i /><i /></span>
                <span>A assistente está digitando…</span>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {error && ticket && <div className="cc-error"><ErrorBox error={error} /></div>}
        {closed ? (
          <div className="cc-closed">
            <Lock size={15} aria-hidden="true" /> <span>Este ticket foi encerrado.</span>
            <Link to="/" className="btn btn-primary btn-sm">Abrir novo ticket</Link>
          </div>
        ) : (
          <form className="cc-composer" onSubmit={send}>
            <label className="sr-only" htmlFor="cc-text">Sua mensagem</label>
            <textarea id="cc-text" rows={1} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} placeholder="Escreva sua mensagem…"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }} />
            <button className="btn btn-primary cc-send" type="submit" disabled={!text.trim() || sending} aria-label="Enviar mensagem">
              {sending ? <Spinner size={16} /> : <Send size={16} />}
            </button>
          </form>
        )}
        {!closed && <p className="cc-hint"><Sparkles size={12} aria-hidden="true" /> Enter envia · Shift + Enter quebra linha</p>}
      </div>
    </div>
  )
}
