import { useEffect, useRef, useState } from 'react'
import { Bot, CheckCircle2, Hand, Info, Lock, Mail, MessageSquareText, Reply, Send, Sparkles, StickyNote, Undo2, UserRound, XCircle } from 'lucide-react'
import { PRIORITY, STATUS, assigneeLabel, fmtDateTime, fmtTime } from '../../lib/format'
import { AIModeBadge, Avatar, EmptyState, Spinner } from '../ui'

function MessageBubble({ m }) {
  // Mensagens do sistema (não internas) aparecem como uma linha centralizada e discreta
  if (m.sender_type === 'system' && !m.internal)
    return (
      <div className="msg-system-line" role="note">
        <Info size={12} /> <span>{m.content}</span> <time>{fmtTime(m.created_at)}</time>
      </div>
    )
  const own = m.sender_type !== 'customer'
  const kind = m.internal ? 'internal' : m.sender_type
  return (
    <div className={`msg msg-${kind} ${own ? 'msg-own' : ''}`}>
      <Avatar name={m.sender_name} kind={m.sender_type === 'ai' ? 'ai' : m.sender_type === 'agent' ? 'agent' : m.sender_type === 'system' ? 'system' : 'customer'} size={28} />
      <div className="msg-content">
        <div className="msg-head">
          <strong>{m.sender_name}</strong>
          {m.sender_type === 'ai' && <span className="msg-tag msg-tag-ai"><Sparkles size={10} /> IA</span>}
          {m.sender_type === 'ai' && <AIModeBadge mode={m.ai_mode} compact />}
          {m.sender_type === 'agent' && !m.internal && <span className="msg-tag msg-tag-agent"><UserRound size={10} /> Atendente</span>}
          {m.internal && <span className="msg-tag msg-tag-internal"><Lock size={10} /> Nota interna</span>}
          <time>{fmtTime(m.created_at)}</time>
        </div>
        <div className="msg-text">{m.content}</div>
      </div>
    </div>
  )
}

export default function Conversation({ ticket, loading, agent, onSend, onUpdate, onAssign, onRelease, busy }) {
  const [text, setText] = useState('')
  const [internal, setInternal] = useState(false)
  const endRef = useRef()

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [ticket?.messages?.length, ticket?.ai_state])
  useEffect(() => { setText(''); setInternal(false) }, [ticket?.number])

  if (!ticket)
    return (
      <div className="col col-chat">
        {loading ? <div className="center pad grow"><Spinner size={20} /></div> : (
          <EmptyState icon={MessageSquareText} title="Selecione um ticket">Escolha um ticket na lista para ver a conversa completa e a atividade da IA.</EmptyState>
        )}
      </div>
    )

  const closed = ticket.status === 'encerrado'
  const humanOwns = ticket.assignee_type === 'human'
  const submit = async (e) => {
    e?.preventDefault()
    if (!text.trim() || busy) return
    const ok = await onSend(text.trim(), internal)
    if (ok) setText('')
  }

  return (
    <div className="col col-chat">
      <header className="chat-header">
        <div className="chat-title">
          <Avatar name={ticket.customer_name} size={38} />
          <div>
            <h2>
              {ticket.customer_name} <span className="ticket-num">#{ticket.number}</span>
            </h2>
            <p>
              <Mail size={12} /> {ticket.customer_contact} · {fmtDateTime(ticket.created_at)}
              {ticket.order_number && <> · Pedido <span className="mono">{ticket.order_number}</span></>}
            </p>
          </div>
        </div>
        <div className="chat-actions">
          {!humanOwns && !closed && (
            <button className="btn btn-primary btn-sm" onClick={onAssign} disabled={busy}>
              <Hand size={14} /> Assumir atendimento
            </button>
          )}
          {humanOwns && !closed && (
            <button className="btn btn-ghost btn-sm" onClick={onRelease} disabled={busy} title="A IA volta a responder novas mensagens">
              <Undo2 size={14} /> Devolver para IA
            </button>
          )}
          {!['resolvido', 'encerrado'].includes(ticket.status) && (
            <button className="btn btn-ghost btn-sm" onClick={() => onUpdate({ status: 'resolvido' })} disabled={busy}>
              <CheckCircle2 size={14} /> Resolver
            </button>
          )}
          {!closed && (
            <button className="btn btn-danger btn-sm" onClick={() => onUpdate({ status: 'encerrado' })} disabled={busy}>
              <XCircle size={14} /> Encerrar
            </button>
          )}
        </div>
      </header>

      <div className="chat-meta">
        <div className="meta-item">
          <span>Assunto</span>
          <strong>{ticket.subject}</strong>
        </div>
        <div className="meta-item">
          <span>Status</span>
          <select className={`select-pill tone-${STATUS[ticket.status]?.tone}`} value={ticket.status} onChange={(e) => onUpdate({ status: e.target.value })} disabled={busy}>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
        <div className="meta-item">
          <span>Prioridade</span>
          <select className={`select-pill tone-${PRIORITY[ticket.priority]?.tone}`} value={ticket.priority} onChange={(e) => onUpdate({ priority: e.target.value })} disabled={busy}>
            {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
        <div className="meta-item">
          <span>Responsável</span>
          <strong className="assignee-name">
            {ticket.assignee_type === 'ai' ? <Bot size={13} /> : <Hand size={13} />} {assigneeLabel(ticket)}
          </strong>
        </div>
      </div>

      <div className="messages">
        <div className="msg-day">Ticket aberto em {fmtDateTime(ticket.created_at)}</div>
        {ticket.messages.map((m) => <MessageBubble key={m.id} m={m} />)}
        {ticket.ai_state === 'processing' && !humanOwns && (
          <div className="msg msg-ai msg-own typing-row">
            <Avatar kind="ai" size={28} />
            <div className="typing"><span /><span /><span /> <em>HelpIA está trabalhando no ticket…</em></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form className={`composer ${internal ? 'composer-internal' : ''}`} onSubmit={submit}>
        {closed ? (
          <div className="composer-closed"><Lock size={14} /> Ticket encerrado. Altere o status para reabrir.</div>
        ) : (
          <>
            <div className="composer-tabs" role="tablist" aria-label="Tipo de mensagem">
              <button type="button" role="tab" aria-selected={!internal} className={!internal ? 'active' : ''} onClick={() => setInternal(false)}>
                <Reply size={13} /> Responder ao cliente
              </button>
              <button type="button" role="tab" aria-selected={internal} className={internal ? 'active is-internal' : ''} onClick={() => setInternal(true)}>
                <StickyNote size={13} /> Nota interna
              </button>
            </div>
            {!humanOwns && !internal && (
              <div className="composer-hint">
                <Hand size={12} /><span>Ao responder, você assume o ticket como <b>{agent}</b> e a IA deixa de enviar respostas automáticas.</span>
              </div>
            )}
            {internal && (
              <div className="composer-hint">
                <Lock size={12} /> Notas internas ficam visíveis só para a equipe — o cliente não as vê.
              </div>
            )}
            <div className="composer-box">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={internal ? 'Escreva uma nota interna (o cliente não verá)…' : `Responder a ${ticket.customer_name.split(' ')[0]}…`}
                rows={3}
                maxLength={4000}
                aria-label={internal ? 'Nota interna' : 'Resposta ao cliente'}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e)
                }}
              />
              <div className="composer-bar">
                <span className="muted small">Ctrl + Enter para enviar</span>
                <button className="btn btn-primary btn-sm" type="submit" disabled={!text.trim() || busy}>
                  {busy ? <Spinner size={14} /> : <Send size={14} />} {internal ? 'Salvar nota' : 'Enviar'}
                </button>
              </div>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
