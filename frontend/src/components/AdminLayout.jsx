import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, BookOpen, ChevronsUpDown, ExternalLink, Inbox, KeyRound, LayoutDashboard, LogOut, Menu, Package, ShieldCheck, Users, X,
} from 'lucide-react'
import { SESSION_EXPIRED, api, clearToken, getToken } from '../lib/api'
import { useSocket } from '../lib/socket'
import { AIModeBadge, Avatar, Spinner } from './ui'
import ChangePasswordModal from './ChangePasswordModal'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'

const AdminCtx = createContext(null)
export const useAdmin = () => useContext(AdminCtx)

/** Assina eventos em tempo real do canal administrativo. */
export function useAdminEvents(handler) {
  const { subscribe } = useAdmin()
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => subscribe((m) => ref.current(m)), [subscribe])
}

const NAV_GROUPS = [
  {
    label: 'Atendimento',
    items: [
      { to: '/admin', end: true, icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/admin/atendimento', icon: Inbox, label: 'Atendimento', counter: 'waiting' },
      { to: '/admin/atividade', icon: Activity, label: 'Atividade da IA' },
    ],
  },
  {
    label: 'Configuração',
    items: [
      { to: '/admin/conhecimento', icon: BookOpen, label: 'Base de conhecimento' },
      { to: '/admin/pedidos', icon: Package, label: 'Pedidos' },
      { to: '/admin/usuarios', icon: Users, label: 'Usuários', adminOnly: true },
    ],
  },
]

const WAITING = 'aguardando_atendente'

/** Nº de tickets aguardando atendente: carga inicial leve + atualização pelos eventos em tempo real. */
function useWaitingCount(subscribe, connected) {
  const [ids, setIds] = useState(null)
  useEffect(() => {
    if (!connected) return undefined
    let alive = true
    api.tickets({ status: WAITING, limit: 500 })
      .then((list) => alive && setIds(new Set(list.map((t) => t.number))))
      .catch(() => alive && setIds(null))
    return () => { alive = false }
  }, [connected]) // recarrega ao (re)conectar para não perder eventos
  useEffect(() => subscribe((m) => {
    if (m?.type !== 'ticket.updated' || !m.ticket) return
    const { number, status } = m.ticket
    setIds((prev) => {
      if (!prev) return prev
      const has = prev.has(number)
      if ((status === WAITING) === has) return prev
      const next = new Set(prev)
      if (has) next.delete(number)
      else next.add(number)
      return next
    })
  }), [subscribe])
  return ids ? ids.size : null
}

/** Guarda de rota: só renderiza o painel com uma sessão válida. */
export default function AdminLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [user, setUser] = useState(undefined) // undefined = verificando; null = sem sessão

  const toLogin = useCallback((expired = false) => {
    clearToken()
    setUser(null)
    const next = encodeURIComponent(location.pathname)
    navigate(`/admin/login?next=${next}${expired ? '&expirou=1' : ''}`, { replace: true })
  }, [location.pathname, navigate])

  useEffect(() => {
    if (!getToken()) { setUser(null); return }
    api.auth.me().then(setUser).catch(() => setUser(null))
  }, [])

  // Qualquer resposta 401 da API (sessão expirada/revogada) volta para o login
  useEffect(() => {
    const onExpired = () => toLogin(true)
    window.addEventListener(SESSION_EXPIRED, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired)
  }, [toLogin])

  if (user === undefined) return <div className="center" style={{ height: '100vh' }}><Spinner size={22} /></div>
  if (user === null) return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname)}`} replace />
  return <AdminShell user={user} onSessionLost={() => toLogin(true)} />
}

function AdminShell({ user, onSessionLost }) {
  const navigate = useNavigate()
  const listeners = useRef(new Set())
  const subscribe = useCallback((fn) => {
    listeners.current.add(fn)
    return () => listeners.current.delete(fn)
  }, [])
  const hello = useMemo(() => ({ token: getToken() }), [])
  const connected = useSocket('/ws/admin', (msg) => listeners.current.forEach((fn) => fn(msg)), true, hello, onSessionLost)
  const [meta, setMeta] = useState(null)
  const [navOpen, setNavOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [changingPw, setChangingPw] = useState(false)
  const isAdmin = user.role === 'admin'
  const waiting = useWaitingCount(subscribe, connected)
  const counters = { waiting }
  const wsName = meta?.restaurant || 'Restaurante Central'
  const wsInitials = wsName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

  useEffect(() => {
    api.meta().then(setMeta).catch(() => setMeta(null))
  }, [])

  const logout = async () => {
    try { await api.auth.logout() } catch { /* sessão já inválida */ }
    clearToken()
    navigate('/admin/login', { replace: true })
  }

  return (
    <AdminCtx.Provider value={{ subscribe, connected, meta, user, agent: user.name, isAdmin }}>
      <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
        <aside className="sidebar">
          <div className="sidebar-top">
            <Logo />
            <button className="icon-btn only-mobile" onClick={() => setNavOpen(false)} aria-label="Fechar menu">
              <X size={18} />
            </button>
          </div>
          <div className="workspace">
            <div className="workspace-icon">{wsInitials}</div>
            <div className="workspace-text">
              <strong>{wsName}</strong>
              <span>Workspace de suporte</span>
            </div>
          </div>
          <nav className="nav" aria-label="Navegação principal">
            {NAV_GROUPS.map((g) => {
              const items = g.items.filter((n) => !n.adminOnly || isAdmin)
              if (!items.length) return null
              return (
                <div key={g.label} className="nav-group">
                  <span className="sidebar-label">{g.label}</span>
                  {items.map(({ to, end, icon: Icon, label, counter }) => {
                    const n = counter ? counters[counter] : null
                    return (
                      <NavLink key={to} to={to} end={end} onClick={() => setNavOpen(false)} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                        <Icon size={17} />
                        <span className="nav-label">{label}</span>
                        {n > 0 && (
                          <span className="nav-count" title={`${n} aguardando atendente`} aria-label={`${n} aguardando atendente`}>
                            {n > 99 ? '99+' : n}
                          </span>
                        )}
                      </NavLink>
                    )
                  })}
                </div>
              )
            })}
            <div className="nav-group">
              <span className="sidebar-label">Área do cliente</span>
              <a className="nav-item" href="/" target="_blank" rel="noreferrer">
                <ExternalLink size={17} />
                <span className="nav-label">Portal de suporte</span>
              </a>
            </div>
          </nav>
          <div className="sidebar-bottom">
            <div className="ai-mode-card">
              <span className="sidebar-label">Motor de IA</span>
              {meta ? <AIModeBadge mode={meta.ai_mode} /> : <span className="muted">—</span>}
              {meta?.ai_mode === 'demo' && <p>Sem GEMINI_API_KEY: eventos e respostas são simulados.</p>}
              {meta?.ai_model && <p className="mono">{meta.ai_model}</p>}
            </div>

            <div className="user-menu">
              {menuOpen && (
                <div className="user-menu-pop" role="menu" onMouseLeave={() => setMenuOpen(false)}>
                  <button role="menuitem" onClick={() => { setMenuOpen(false); setChangingPw(true) }}><KeyRound size={14} /> Alterar senha</button>
                  <button role="menuitem" className="danger" onClick={logout}><LogOut size={14} /> Sair</button>
                </div>
              )}
              <button className="user-chip" onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}>
                <Avatar name={user.name} kind="agent" size={32} />
                <div className="user-chip-text">
                  <strong>{user.name}</strong>
                  <span>{isAdmin ? <><ShieldCheck size={11} /> Administrador</> : 'Atendente'}</span>
                </div>
                <ChevronsUpDown size={14} className="muted" />
              </button>
            </div>

            <div className="sidebar-foot-row">
              <div className={`conn ${connected ? 'on' : ''}`}>
                <span className="conn-dot" /> {connected ? 'Ao vivo' : 'Reconectando…'}
              </div>
              <ThemeToggle />
            </div>
          </div>
        </aside>
        <div className="sidebar-scrim" onClick={() => setNavOpen(false)} />
        <main className="main">
          <button className="icon-btn mobile-menu" onClick={() => setNavOpen(true)} aria-label="Abrir menu">
            <Menu size={18} />
          </button>
          <Outlet />
        </main>
      </div>
      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
    </AdminCtx.Provider>
  )
}

/** Restringe uma página a administradores. */
export function AdminOnly({ children }) {
  const { isAdmin } = useAdmin()
  return isAdmin ? children : <Navigate to="/admin" replace />
}
