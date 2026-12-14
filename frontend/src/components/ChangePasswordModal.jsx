import { useState } from 'react'
import { api } from '../lib/api'
import { ErrorBox, Field, Modal, Spinner, useToast } from './ui'

export function passwordProblem(pw) {
  if (pw.length < 8) return 'A senha deve ter pelo menos 8 caracteres.'
  if (/^\d+$/.test(pw) || /^[a-zA-Z]+$/.test(pw)) return 'Use letras e números na senha.'
  return null
}

export default function ChangePasswordModal({ onClose }) {
  const toast = useToast()
  const [v, setV] = useState({ current: '', next: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })

  const save = async () => {
    const e = {}
    if (!v.current) e.current = 'Informe a senha atual.'
    const p = passwordProblem(v.next)
    if (p) e.next = p
    if (v.next !== v.confirm) e.confirm = 'As senhas não conferem.'
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    setError(null)
    try {
      await api.auth.changePassword(v.current, v.next)
      toast('Senha alterada. Outras sessões foram encerradas.', 'success')
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Alterar minha senha" size="sm" onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={14} />} Salvar</button></>}>
      <ErrorBox error={error} />
      <Field label="Senha atual" error={errors.current}><input type="password" value={v.current} onChange={set('current')} autoComplete="current-password" /></Field>
      <Field label="Nova senha" error={errors.next} hint="Mínimo 8 caracteres, com letras e números."><input type="password" value={v.next} onChange={set('next')} autoComplete="new-password" /></Field>
      <Field label="Confirmar nova senha" error={errors.confirm}><input type="password" value={v.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
    </Modal>
  )
}
