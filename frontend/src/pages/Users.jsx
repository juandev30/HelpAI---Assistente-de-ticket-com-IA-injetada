import { useEffect, useState } from 'react'
import { KeyRound, Plus, ShieldCheck, UserRound, Users as UsersIcon } from 'lucide-react'
import { api } from '../lib/api'
import { fmtDateTime } from '../lib/format'
import PageHeader from '../components/PageHeader'
import { useAdmin } from '../components/AdminLayout'
import { passwordProblem } from '../components/ChangePasswordModal'
import { serverErrors } from '../components/TicketForm'
import { Avatar, Badge, EmptyState, ErrorBox, Field, Modal, Spinner, useToast } from '../components/ui'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function UserModal({ onClose, onSaved }) {
  const [v, setV] = useState({ name: '', email: '', role: 'agente', password: '' })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })

  const save = async () => {
    const e = {}
    if (v.name.trim().length < 2) e.name = 'Informe o nome.'
    if (!EMAIL.test(v.email.trim())) e.email = 'E-mail inválido.'
    const p = passwordProblem(v.password)
    if (p) e.password = p
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await api.users.create({ ...v, name: v.name.trim(), email: v.email.trim() }))
    } catch (err) {
      setErrors(serverErrors(err))
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Novo usuário" onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={14} />} Criar usuário</button></>}>
      <ErrorBox error={error} />
      <div className="form-grid">
        <Field label="Nome" error={errors.name}><input value={v.name} onChange={set('name')} maxLength={120} autoComplete="off" /></Field>
        <Field label="E-mail (login)" error={errors.email}><input type="email" value={v.email} onChange={set('email')} maxLength={160} autoComplete="off" /></Field>
        <Field label="Permissão">
          <select value={v.role} onChange={set('role')}>
            <option value="agente">Atendente — atende tickets e edita a base</option>
            <option value="admin">Administrador — tudo + gerenciar usuários</option>
          </select>
        </Field>
        <Field label="Senha inicial" error={errors.password} hint="Mínimo 8 caracteres, com letras e números. Passe para a pessoa trocar depois.">
          <input type="password" value={v.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
      </div>
    </Modal>
  )
}

function ResetPasswordModal({ user, onClose, onDone }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState(null)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    const p = passwordProblem(pw)
    if (p) { setErr({ message: p }); return }
    setSaving(true)
    try {
      await api.users.update(user.id, { password: pw })
      onDone()
    } catch (e) {
      setErr(e)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal title={`Redefinir senha de ${user.name}`} size="sm" onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={14} />} Redefinir</button></>}>
      <ErrorBox error={err} />
      <p className="muted small" style={{ marginBottom: 12 }}>A pessoa será desconectada de todas as sessões e precisará entrar com a nova senha.</p>
      <Field label="Nova senha"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus /></Field>
    </Modal>
  )
}

export default function Users() {
  const toast = useToast()
  const { user: me } = useAdmin()
  const [users, setUsers] = useState(null)
  const [error, setError] = useState(null)
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState(null)

  const load = () => api.users.list().then(setUsers).catch(setError)
  useEffect(() => { load() }, [])

  const patch = async (u, body, msg) => {
    try {
      const updated = await api.users.update(u.id, body)
      setUsers((list) => list.map((x) => (x.id === u.id ? updated : x)))
      toast(msg, 'success')
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <div className="page">
      <PageHeader title="Usuários e permissões" subtitle="Somente as pessoas cadastradas aqui conseguem entrar na área administrativa.">
        <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={15} /> Novo usuário</button>
      </PageHeader>

      <div className="roles-info">
        <div className="role-card">
          <span className="role-icon"><ShieldCheck size={16} /></span>
          <span><b>Administrador</b>Acesso total, inclusive gerenciar usuários.</span>
        </div>
        <div className="role-card">
          <span className="role-icon"><UserRound size={16} /></span>
          <span><b>Atendente</b>Atende tickets, edita base de conhecimento, cardápio e pedidos.</span>
        </div>
      </div>

      <ErrorBox error={error} onRetry={load} />
      {!users && !error && <div className="center pad"><Spinner /></div>}
      {users && !users.length && <EmptyState icon={UsersIcon} title="Nenhum usuário" />}
      {users && users.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Usuário</th><th>Permissão</th><th>Status</th><th>Último acesso</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === me?.id
                return (
                  <tr key={u.id} className={u.active ? '' : 'row-muted'}>
                    <td>
                      <div className="user-cell">
                        <Avatar name={u.name} kind="agent" size={32} />
                        <div className="user-cell-text"><strong>{u.name}{self && <span className="you-tag">você</span>}</strong><div className="muted small">{u.email}</div></div>
                      </div>
                    </td>
                    <td>
                      <select className="select-pill select-sm" aria-label={`Permissão de ${u.name}`} value={u.role} disabled={self}
                        onChange={(e) => patch(u, { role: e.target.value }, `${u.name} agora é ${e.target.value === 'admin' ? 'administrador' : 'atendente'}`)}>
                        <option value="agente">Atendente</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </td>
                    <td>{u.active ? <Badge tone="good" dot>Ativo</Badge> : <Badge tone="neutral" dot>Desativado</Badge>}</td>
                    <td className="small">{u.last_login_at ? fmtDateTime(u.last_login_at) : <span className="muted">nunca</span>}</td>
                    <td className="row-actions">
                      <button className="btn btn-ghost btn-xs" onClick={() => setResetting(u)}><KeyRound size={12} /> Senha</button>{' '}
                      {!self && (u.active ? (
                        <button className="btn btn-danger btn-xs" onClick={() => window.confirm(`Desativar ${u.name}? A pessoa perde o acesso imediatamente.`) && patch(u, { active: false }, `${u.name} foi desativado`)}>Desativar</button>
                      ) : (
                        <button className="btn btn-ghost btn-xs" onClick={() => patch(u, { active: true }, `${u.name} foi reativado`)}>Reativar</button>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <UserModal onClose={() => setCreating(false)} onSaved={(u) => { setUsers((l) => [...l, u]); setCreating(false); toast(`${u.name} pode entrar agora com o e-mail ${u.email}`, 'success') }} />
      )}
      {resetting && (
        <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} onDone={() => { toast(`Senha de ${resetting.name} redefinida`, 'success'); setResetting(null) }} />
      )}
    </div>
  )
}
