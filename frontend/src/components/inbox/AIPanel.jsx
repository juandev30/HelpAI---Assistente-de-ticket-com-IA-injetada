import { Fragment, useEffect, useMemo, useRef } from 'react'
import { AlertTriangle, BookOpen, Bot, CheckCircle2, Cpu, FileText, Gauge, RotateCcw, Scale, Tag, Wrench, XCircle } from 'lucide-react'
import { AI_STATE, CATEGORY } from '../../lib/format'
import EventItem from '../EventItem'
import { AIModeBadge, EmptyState, PriorityBadge } from '../ui'

export default function AIPanel({ ticket, onReprocess, busy }) {
  const endRef = useRef()
  const events = ticket?.events || []

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [events.length])

  const info = useMemo(() => {
    const kbArticles = new Set()
    const tools = new Map()
    let decision = null
    for (const e of events) {
      if (e.kind === 'kb' && e.data?.artigos) e.data.artigos.forEach((a) => kbArticles.add(a))
      if (e.tool && e.kind !== 'human') tools.set(e.tool, e.status)
      if (e.kind === 'decision') decision = e
    }
    return { kbArticles: [...kbArticles], tools: [...tools.entries()], decision }
  }, [events])

  if (!ticket)
    return (
      <aside className="col col-ai">
        <EmptyState icon={Bot} title="Painel da IA">Selecione um ticket para acompanhar o que a IA está fazendo.</EmptyState>
      </aside>
    )

  const state = AI_STATE[ticket.ai_state] || AI_STATE.idle
  let lastRun = null

  return (
    <aside className="col col-ai">
      <div className="col-header">
        <h2><Cpu size={15} /> Painel da IA</h2>
        <AIModeBadge mode={ticket.ai_mode} compact />
      </div>

      <div className="ai-scroll">
        <div className={`ai-status tone-${state.tone} ${ticket.ai_state === 'processing' ? 'is-working' : ''}`}>
          <div className="ai-orb"><Bot size={18} /></div>
          <div>
            <span className="ai-status-label">Status atual</span>
            <strong>{state.label}</strong>
          </div>
        </div>

        {ticket.ai_mode === 'demo' && (
          <div className="demo-note">
            <AlertTriangle size={13} /> Modo demonstração: eventos e respostas são simulados (sem chamada a um modelo de IA). Os dados consultados (pedidos, cardápio, base) são reais do banco.
          </div>
        )}

        <dl className="ai-facts">
          <div>
            <dt><Tag size={12} /> Categoria identificada</dt>
            <dd>{ticket.category ? CATEGORY[ticket.category] || ticket.category : '—'}</dd>
          </div>
          <div>
            <dt><Gauge size={12} /> Prioridade detectada</dt>
            <dd><PriorityBadge priority={ticket.priority} /></dd>
          </div>
          <div className="full">
            <dt><BookOpen size={12} /> Base de conhecimento consultada</dt>
            <dd>{info.kbArticles.length ? info.kbArticles.map((a) => <span key={a} className="chip">{a}</span>) : <span className="muted">Nenhum artigo</span>}</dd>
          </div>
          <div className="full">
            <dt><Wrench size={12} /> Ferramentas executadas</dt>
            <dd>
              {info.tools.length ? info.tools.map(([t, st]) => (
                <span key={t} className={`chip mono tool-chip ${st === 'error' ? 'is-error' : 'is-ok'}`} title={st === 'error' ? 'Falhou' : 'Executada'}>
                  {st === 'error' ? <XCircle size={11} /> : <CheckCircle2 size={11} />} {t}
                </span>
              )) : <span className="muted">—</span>}
            </dd>
          </div>
          {ticket.ai_summary && (
            <div className="full">
              <dt><FileText size={12} /> Resumo da análise</dt>
              <dd className="text">{ticket.ai_summary}</dd>
            </div>
          )}
          {(info.decision || ticket.ai_result) && (
            <div className="full decision">
              <dt><Scale size={12} /> Resultado da análise</dt>
              <dd className="text">{info.decision?.data?.motivo || ticket.ai_result}</dd>
            </div>
          )}
          {ticket.escalated && ticket.escalation_reason && (
            <div className="full escalation">
              <dt><AlertTriangle size={12} /> Motivo da transferência para humano</dt>
              <dd className="text">{ticket.escalation_reason}</dd>
            </div>
          )}
        </dl>

        <div className="ai-events-head">
          <h3>Etapas do processamento</h3>
          {ticket.assignee_type !== 'human' && ticket.status !== 'encerrado' && (
            <button className="btn btn-ghost btn-xs" onClick={onReprocess} disabled={busy || ticket.ai_state === 'processing'} title="Executar o pipeline da IA novamente">
              <RotateCcw size={12} /> Reprocessar
            </button>
          )}
        </div>
        {events.length === 0 ? (
          <p className="muted small pad-x">Nenhum evento registrado.</p>
        ) : (
          <ul className="timeline">
            {events.map((e) => {
              const sep = lastRun !== null && e.run_id !== lastRun
              lastRun = e.run_id
              return (
                <Fragment key={e.id}>
                  {sep && <li className="run-sep"><span>nova execução</span></li>}
                  <EventItem event={e} />
                </Fragment>
              )
            })}
            <li ref={endRef} aria-hidden="true" />
          </ul>
        )}
        <p className="privacy-note">Exibimos apenas eventos, ferramentas, resultados e justificativas resumidas — nunca o raciocínio interno do modelo.</p>
      </div>
    </aside>
  )
}
