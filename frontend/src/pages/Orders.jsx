import { useEffect, useState } from 'react'
import { Bike, CheckCircle2, ChefHat, Inbox, Package, XCircle } from 'lucide-react'
import { api } from '../lib/api'
import { ORDER_STATUS, brl, fmtDateTime, timeAgo } from '../lib/format'
import PageHeader from '../components/PageHeader'
import { EmptyState, ErrorBox, Spinner, useToast } from '../components/ui'

// Status do pedido → tom + ícone (sempre exibidos junto com o rótulo)
const STATUS_LOOK = {
  recebido: { tone: 'blue', icon: Inbox },
  em_preparo: { tone: 'amber', icon: ChefHat },
  saiu_para_entrega: { tone: 'violet', icon: Bike },
  entregue: { tone: 'green', icon: CheckCircle2 },
  cancelado: { tone: 'red', icon: XCircle },
}
const look = (status) => STATUS_LOOK[status] || { tone: 'gray', icon: Package }

export default function Orders() {
  const toast = useToast()
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState(null)
  const load = () => api.orders().then(setOrders).catch(setError)
  useEffect(() => { load() }, [])

  const change = async (code, status) => {
    try {
      const o = await api.updateOrder(code, status)
      setOrders((list) => list.map((x) => (x.code === code ? o : x)))
      toast(`Pedido ${code}: ${ORDER_STATUS[status]}`, 'success')
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <div className="page">
      <PageHeader title="Pedidos" subtitle="Sistema de pedidos (simulado) consultado pela IA através da ferramenta consultar_pedido. Altere um status e a IA passará a informar o novo valor." />
      <ErrorBox error={error} onRetry={load} />
      {!orders && !error && <div className="center pad"><Spinner /></div>}
      {orders && !orders.length && <EmptyState icon={Package} title="Nenhum pedido" />}
      {orders && orders.length > 0 && (
        <>
          <div className="orders-summary" aria-label="Resumo por status">
            {Object.entries(ORDER_STATUS).map(([k, l]) => {
              const { tone, icon: Icon } = look(k)
              return (
                <span key={k} className={`tone-${tone}`}>
                  <Icon size={13} /> {l} <b>{orders.filter((o) => o.status === k).length}</b>
                </span>
              )
            })}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Pedido</th><th>Cliente</th><th>Itens</th><th className="num">Total</th><th>Feito</th><th>Status</th></tr></thead>
              <tbody>
                {orders.map((o) => {
                  const { tone, icon: Icon } = look(o.status)
                  return (
                    <tr key={o.code}>
                      <td><span className="order-code"><span className="order-code-icon"><Package size={14} /></span>{o.code}</span></td>
                      <td><div className="data-cell-title"><strong>{o.customer_name}</strong><span>{o.customer_contact}</span></div></td>
                      <td><div className="order-items">{o.items.map((i, idx) => <span key={idx} className="chip">{i.qty}x {i.name}</span>)}</div></td>
                      <td className="num"><strong>{brl(o.total)}</strong></td>
                      <td title={fmtDateTime(o.created_at)}><div className="data-cell-title"><strong>há {timeAgo(o.created_at)}</strong><span>estimado {o.estimated_minutes} min</span></div></td>
                      <td>
                        <div className={`order-status tone-${tone}`}>
                          <Icon size={13} aria-hidden="true" />
                          <select className={`select-pill tone-${tone}`} value={o.status} onChange={(e) => change(o.code, e.target.value)} aria-label={`Status do pedido ${o.code}`}>
                            {Object.entries(ORDER_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
