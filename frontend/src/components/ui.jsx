import { createContext, useCallback, useContext, useState } from 'react'
import { AlertTriangle, CheckCircle2, FlaskConical, Info, Loader2, Sparkles, X } from 'lucide-react'
import { PRIORITY, STATUS, initials } from '../lib/format'

/**
 * Tons semânticos (tokens --good/--warning/--serious/--critical/--info, marca e neutro).
 * Os nomes antigos (green, amber, red...) continuam aceitos e são mapeados para eles.
 */
const TONE_ALIAS = {
  gray: 'neutral', blue: 'info', cyan: 'info', violet: 'brand', green: 'good',
  amber: 'warning', pink: 'serious', orange: 'serious', red: 'critical',
}
export const toneOf = (tone) => TONE_ALIAS[tone] || tone || 'neutral'

export function Badge({ tone = 'neutral', children, dot = false, size, className = '', title }) {
  const t = toneOf(tone)
  return (
    <span className={`badge badge-${tone} tone-${t} ${size ? `badge-${size}` : ''} ${className}`} title={title}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  )
}

// Status de ticket → tom semântico (sempre acompanhado do rótulo)
const STATUS_TONE = {
  novo: 'info',
  em_analise_ia: 'brand',
  aguardando_cliente: 'warning',
  aguardando_atendente: 'serious',
  resolvido: 'good',
  encerrado: 'neutral',
}
const PRIORITY_TONE = { baixa: 'neutral', media: 'info', alta: 'serious', urgente: 'critical' }

export const StatusBadge = ({ status }) => {
  const s = STATUS[status] || { label: status, tone: 'gray' }
  return (
    <Badge tone={STATUS_TONE[status] || s.tone} dot>
      {s.label}
    </Badge>
  )
}

export const PriorityBadge = ({ priority }) => {
  const p = PRIORITY[priority] || { label: priority, tone: 'gray' }
  return (
    <Badge tone={PRIORITY_TONE[priority] || p.tone} className={`priority-${priority}`}>
      {p.label}
    </Badge>
  )
}

/** Identifica claramente se o conteúdo veio do Gemini ou do modo demonstração. */
export function AIModeBadge({ mode, compact = false }) {
  if (mode === 'gemini')
    return (
      <Badge tone="brand">
        <Sparkles size={11} /> {compact ? 'Gemini' : 'IA real · Gemini'}
      </Badge>
    )
  if (mode === 'demo')
    return (
      <Badge tone="warning">
        <FlaskConical size={11} /> {compact ? 'Demo' : 'Modo demonstração · simulado'}
      </Badge>
    )
  return null
}

export function Avatar({ name, kind = 'customer', size = 32 }) {
  return (
    <div className={`avatar avatar-${kind}`} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {kind === 'ai' ? <Sparkles size={size * 0.48} /> : initials(name) || '?'}
    </div>
  )
}

export const Card = ({ title, icon: Icon, actions, children, className = '', bodyClass = '' }) => (
  <section className={`card ${className}`}>
    {(title || actions) && (
      <header className="card-header">
        <h3>
          {Icon && <Icon size={15} />} {title}
        </h3>
        {actions}
      </header>
    )}
    <div className={`card-body ${bodyClass}`}>{children}</div>
  </section>
)

export const Spinner = ({ size = 16 }) => <Loader2 size={size} className="spin" />

export const EmptyState = ({ icon: Icon = Info, title, children }) => (
  <div className="empty">
    <div className="empty-icon">
      <Icon size={22} />
    </div>
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>
)

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="error-box" role="alert">
      <AlertTriangle size={16} />
      <span>{error.message || String(error)}</span>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          Tentar novamente
        </button>
      )}
    </div>
  )
}

// Toasts ---------------------------------------------------------------------------
const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const push = useCallback((message, tone = 'info') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            {t.tone === 'error' ? <AlertTriangle size={16} /> : t.tone === 'success' ? <CheckCircle2 size={16} /> : <Info size={16} />}
            <span>{t.message}</span>
            <button onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Fechar">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function Modal({ title, onClose, children, footer, size }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${size ? `modal-${size}` : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <header className="modal-header">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={16} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>
  )
}

export function Field({ label, error, hint, children }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}
