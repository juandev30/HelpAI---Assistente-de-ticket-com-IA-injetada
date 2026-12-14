import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { Field } from './ui'

const FALLBACK_SUBJECTS = ['Pedido atrasado', 'Dúvida sobre cardápio', 'Pedido errado ou incompleto', 'Reembolso', 'Outro']
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const PHONE = /^\+?[\d\s().-]{8,20}$/

export const emptyTicket = { customer_name: '', customer_contact: '', subject: '', description: '', order_number: '' }

export function validateTicket(v) {
  const e = {}
  if (v.customer_name.trim().length < 2) e.customer_name = 'Informe seu nome.'
  if (!EMAIL.test(v.customer_contact.trim()) && !PHONE.test(v.customer_contact.trim())) e.customer_contact = 'Informe um e-mail ou telefone válido.'
  if (!v.subject) e.subject = 'Selecione um assunto.'
  if (v.description.trim().length < 5) e.description = 'Descreva o problema (mínimo 5 caracteres).'
  if (v.order_number && v.order_number.length > 40) e.order_number = 'Código muito longo.'
  return e
}

/** Converte erros 422 do backend em erros por campo. */
export function serverErrors(err) {
  const out = {}
  for (const e of err?.errors || []) out[e.field] = e.message
  return out
}

export default function TicketForm({ value, onChange, errors }) {
  const [subjects, setSubjects] = useState(FALLBACK_SUBJECTS)
  useEffect(() => {
    api.public.meta().then((m) => setSubjects(m.subjects)).catch(() => {})
  }, [])
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value })

  return (
    <div className="form-grid">
      <Field label="Nome" error={errors.customer_name}>
        <input value={value.customer_name} onChange={set('customer_name')} placeholder="Seu nome" maxLength={120} autoComplete="name" />
      </Field>
      <Field label="E-mail ou telefone" error={errors.customer_contact} hint="Usado para consultar o andamento do ticket.">
        <input value={value.customer_contact} onChange={set('customer_contact')} placeholder="voce@email.com" maxLength={160} autoComplete="email" />
      </Field>
      <Field label="Assunto" error={errors.subject}>
        <select value={value.subject} onChange={set('subject')}>
          <option value="">Selecione…</option>
          {subjects.map((s) => <option key={s}>{s}</option>)}
        </select>
      </Field>
      <Field label="Código do pedido (opcional)" error={errors.order_number} hint="Ex.: RC-5501">
        <input value={value.order_number} onChange={set('order_number')} placeholder="RC-0000" maxLength={40} />
      </Field>
      <div className="span-2">
        <Field label="Descreva o problema" error={errors.description}>
          <textarea value={value.description} onChange={set('description')} rows={4} maxLength={4000} placeholder="Conte o que aconteceu…" />
        </Field>
      </div>
    </div>
  )
}
