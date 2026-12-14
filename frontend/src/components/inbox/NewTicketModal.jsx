import { useState } from 'react'
import { api } from '../../lib/api'
import TicketForm, { emptyTicket, serverErrors, validateTicket } from '../TicketForm'
import { ErrorBox, Modal, Spinner } from '../ui'

export default function NewTicketModal({ onClose, onCreated }) {
  const [value, setValue] = useState(emptyTicket)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    const e = validateTicket(value)
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    setError(null)
    try {
      onCreated(await api.createTicket({ ...value, order_number: value.order_number || null }))
    } catch (err) {
      setErrors(serverErrors(err))
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Abrir ticket em nome do cliente"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}>
            {saving && <Spinner size={14} />} Criar ticket
          </button>
        </>
      }
    >
      <ErrorBox error={error} />
      <TicketForm value={value} onChange={setValue} errors={errors} />
    </Modal>
  )
}
