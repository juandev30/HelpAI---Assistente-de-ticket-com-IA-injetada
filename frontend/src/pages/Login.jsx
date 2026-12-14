import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { api, getToken, setToken } from '../lib/api'
import Logo from '../components/Logo'
import ThemeToggle from '../components/ThemeToggle'
import { ErrorBox, Spinner } from '../components/ui'

/**
 * Destino pós-login vindo de ?next=. Só aceita caminhos internos do painel
 * (evita open redirect: nada de //host, barra invertida, esquema ou caracteres de controle).
 */
function safeNext(raw) {
  if (typeof raw !== 'string' || raw.length > 200) return '/admin'
  if (!/^\/admin(\/[A-Za-z0-9_\-/]*)?$/.test(raw) || raw.includes('//')) return '/admin'
  return raw
}

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const next = safeNext(new URLSearchParams(location.search).get('next'))
  const expired = new URLSearchParams(location.search).get('expirou')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  // Já logado? Vai direto para o painel.
  useEffect(() => {
    if (getToken()) api.auth.me().then(() => navigate(next, { replace: true })).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError({ message: 'Informe e-mail e senha.' })
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await api.auth.login(email.trim(), password)
      setToken(res.token)
      navigate(next, { replace: true })
    } catch (err) {
      setError(err)
      setPassword('')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-theme"><ThemeToggle compact /></div>
      <form className="card login-card" onSubmit={submit} noValidate>
        <div className="login-head">
          <Logo size={36} />
          <h1>Entrar no painel</h1>
          <p>Entre com a sua conta de atendente para acessar o painel de suporte.</p>
        </div>
        {expired && !error && <div className="info-box" role="status"><Lock size={14} /> Sua sessão expirou. Entre novamente.</div>}
        <ErrorBox error={error} />
        <label className="field">
          <span className="field-label">E-mail</span>
          <div className="input-icon">
            <Mail size={15} />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com" autoComplete="username" autoFocus />
          </div>
        </label>
        <label className="field">
          <span className="field-label">Senha</span>
          <div className="input-icon">
            <Lock size={15} />
            <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
            <button type="button" className="input-action" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>
        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={loading}>
          {loading ? <Spinner size={16} /> : <ArrowRight size={16} />} Entrar
        </button>
        <p className="login-foot">
          <ShieldCheck size={13} /> Acesso restrito a pessoas autorizadas. Peça uma conta a um administrador.
        </p>
        <Link to="/" className="link login-back">← Voltar ao portal do cliente</Link>
      </form>
      <p className="login-legal">HelpIA · Atendimento com IA</p>
    </div>
  )
}
