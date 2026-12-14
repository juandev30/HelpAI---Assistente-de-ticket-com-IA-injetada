import { useEffect, useState } from 'react'
import ThemeToggle from '../../components/ThemeToggle'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronRight, Clock, History, MessageCircle, Search, ShieldCheck, Sparkles, Ticket } from 'lucide-react'
import { api } from '../../lib/api'
import TicketForm, { emptyTicket, serverErrors, validateTicket } from '../../components/TicketForm'
import { AIModeBadge, ErrorBox, Field, Spinner } from '../../components/ui'
import Logo from '../../components/Logo'

/*
 * "Seus tickets recentes" — guardados só neste navegador (localStorage).
 * O contato (e-mail/telefone) funciona como a "chave" do ticket no portal público, então
 * fica salvo para reabrir a conversa sem digitá-lo de novo. Guardamos o mínimo:
 * número, contato e assunto (truncado), no máximo 10 tickets e por até 30 dias.
 * O cliente pode apagar tudo pelo botão "Esquecer neste navegador".
 */
const KEY = 'helpia.myTickets'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const clean = (t) =>
  t && Number.isInteger(t.number) && t.number > 0 && typeof t.contact === 'string' && t.contact
    ? { number: t.number, contact: t.contact.slice(0, 160), subject: String(t.subject || '').slice(0, 160), at: Number(t.at) || Date.now() }
    : null
export const myTickets = () => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY))
    if (!Array.isArray(list)) return []
    return list.map(clean).filter((t) => t && Date.now() - t.at < MAX_AGE_MS)
  } catch { return [] }
}
export const rememberTicket = (t) => {
  const item = clean({ ...t, at: Date.now() })
  if (!item) return
  try {
    localStorage.setItem(KEY, JSON.stringify([item, ...myTickets().filter((x) => x.number !== item.number)].slice(0, 10)))
  } catch { /* armazenamento cheio ou bloqueado: só não lembra */ }
}
export const forgetTickets = () => {
  try { localStorage.removeItem(KEY) } catch { /* ignora */ }
}

export function PortalHeader({ meta }) {
  return (
    <header className="portal-header">
      <Link to="/" className="portal-brand" aria-label="Página inicial do suporte">
        <Logo size={26} />
        <span className="portal-sep" aria-hidden="true" />
        <span className="portal-brand-name">{meta?.restaurant || 'Restaurante Central'} · Suporte</span>
      </Link>
      <div className="portal-header-right">
        {meta && <AIModeBadge mode={meta.ai_mode} compact />}
        <ThemeToggle compact />
        <Link to="/admin" className="btn btn-ghost btn-sm">Área administrativa</Link>
      </div>
    </header>
  )
}

export function PortalFooter() {
  return <footer className="portal-footer">HelpIA · Plataforma de atendimento com IA — projeto de demonstração</footer>
}

export default function CustomerPortal() {
  const navigate = useNavigate()
  const [meta, setMeta] = useState(null)
  const [value, setValue] = useState(emptyTicket)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [sending, setSending] = useState(false)
  const [lookup, setLookup] = useState({ number: '', contact: '' })
  const [lookupErr, setLookupErr] = useState(null)
  const [looking, setLooking] = useState(false)
  const [recent, setRecent] = useState(myTickets)

  useEffect(() => { api.public.meta().then(setMeta).catch(() => {}) }, [])

  const submit = async (e) => {
    e.preventDefault()
    const v = validateTicket(value)
    setErrors(v)
    if (Object.keys(v).length) return
    setSending(true)
    setError(null)
    try {
      const res = await api.public.open({ ...value, order_number: value.order_number || null })
      rememberTicket({ number: res.number, contact: res.contact, subject: value.subject })
      navigate(`/suporte/${res.number}`)
    } catch (err) {
      setErrors(serverErrors(err))
      setError(err)
    } finally {
      setSending(false)
    }
  }

  const find = async (e) => {
    e.preventDefault()
    const n = Number(String(lookup.number).replace('#', ''))
    if (!n || lookup.contact.trim().length < 5) { setLookupErr({ message: 'Informe o número do ticket e o contato usado na abertura.' }); return }
    setLooking(true)
    setLookupErr(null)
    try {
      const t = await api.public.ticket(n, lookup.contact.trim())
      rememberTicket({ number: t.number, contact: lookup.contact.trim().toLowerCase().includes('@') ? lookup.contact.trim().toLowerCase() : lookup.contact.trim(), subject: t.subject })
      navigate(`/suporte/${t.number}`)
    } catch (err) {
      setLookupErr(err)
    } finally {
      setLooking(false)
    }
  }

  return (
    <div className="portal">
      <PortalHeader meta={meta} />

      <section className="portal-hero">
        <span className="eyebrow"><Sparkles size={13} aria-hidden="true" /> Atendimento inteligente 24h</span>
        <h1>Como podemos ajudar?</h1>
        <p>Abra um ticket e nossa assistente virtual responde na hora usando as informações oficiais do restaurante. Casos que exigem autorização vão direto para nossa equipe.</p>
        <ul className="hero-points">
          <li><Clock size={15} aria-hidden="true" /> Resposta em segundos</li>
          <li><ShieldCheck size={15} aria-hidden="true" /> Reembolsos sempre analisados por pessoas</li>
          <li><MessageCircle size={15} aria-hidden="true" /> Acompanhe tudo em tempo real</li>
        </ul>
      </section>

      <main className="portal-grid">
        <form className="card portal-card portal-form" onSubmit={submit} noValidate>
          <header className="portal-card-head">
            <span className="portal-card-icon" aria-hidden="true"><Ticket size={18} /></span>
            <div>
              <h2>Abrir um ticket</h2>
              <p>Conte o que aconteceu. Quanto mais detalhes, mais rápida a solução.</p>
            </div>
          </header>
          <div className="portal-card-body">
            <ErrorBox error={error} />
            <TicketForm value={value} onChange={setValue} errors={errors} />
            <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={sending}>
              {sending ? <Spinner size={16} /> : <ArrowRight size={16} />} Enviar e conversar com a IA
            </button>
            <p className="portal-form-note">
              <ShieldCheck size={14} aria-hidden="true" /> Usamos seu contato apenas para este atendimento.
            </p>
          </div>
        </form>

        <aside className="portal-side">
          <form className="card portal-card" onSubmit={find} noValidate>
            <header className="portal-card-head">
              <span className="portal-card-icon" aria-hidden="true"><Search size={18} /></span>
              <div>
                <h2>Consultar ticket existente</h2>
                <p>Acompanhe o andamento de um atendimento já aberto.</p>
              </div>
            </header>
            <div className="portal-card-body">
              <ErrorBox error={lookupErr} />
              <Field label="Número do ticket"><input value={lookup.number} onChange={(e) => setLookup({ ...lookup, number: e.target.value })} placeholder="#1001" inputMode="numeric" /></Field>
              <Field label="E-mail ou telefone usado"><input value={lookup.contact} onChange={(e) => setLookup({ ...lookup, contact: e.target.value })} placeholder="voce@email.com" /></Field>
              <button className="btn btn-ghost btn-block" type="submit" disabled={looking}>
                {looking ? <Spinner size={14} /> : <Search size={14} />} Consultar
              </button>
            </div>
          </form>

          {recent.length > 0 && (
            <section className="card portal-card">
              <header className="portal-card-head">
                <span className="portal-card-icon" aria-hidden="true"><History size={18} /></span>
                <div>
                  <h2>Seus tickets recentes</h2>
                  <p>Salvos apenas neste navegador.</p>
                </div>
              </header>
              <ul className="recent-list">
                {recent.map((t) => (
                  <li key={t.number}>
                    <Link to={`/suporte/${t.number}`} className="recent-item">
                      <span className="recent-number mono">#{t.number}</span>
                      <span className="recent-subject">{t.subject || 'Ticket sem assunto'}</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="recent-foot">
                <button type="button" className="link" onClick={() => { forgetTickets(); setRecent([]) }}>
                  Esquecer neste navegador
                </button>
              </div>
            </section>
          )}
        </aside>
      </main>
      <PortalFooter />
    </div>
  )
}
