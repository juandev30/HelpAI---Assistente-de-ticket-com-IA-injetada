export const STATUS = {
  novo: { label: 'Novo', tone: 'info' },
  em_analise_ia: { label: 'Em análise pela IA', tone: 'brand' },
  aguardando_cliente: { label: 'Aguardando cliente', tone: 'warning' },
  aguardando_atendente: { label: 'Aguardando atendente', tone: 'serious' },
  resolvido: { label: 'Resolvido', tone: 'good' },
  encerrado: { label: 'Encerrado', tone: 'neutral' },
}

export const PRIORITY = {
  baixa: { label: 'Baixa', tone: 'neutral' },
  media: { label: 'Média', tone: 'info' },
  alta: { label: 'Alta', tone: 'serious' },
  urgente: { label: 'Urgente', tone: 'critical' },
}

export const CATEGORY = {
  atraso_pedido: 'Atraso de pedido',
  cardapio: 'Cardápio',
  pedido_errado: 'Pedido errado',
  reembolso: 'Reembolso',
  cancelamento: 'Cancelamento',
  horario: 'Horário',
  entrega: 'Entrega e taxas',
  pagamento: 'Pagamento',
  reclamacao: 'Reclamação',
  elogio: 'Elogio',
  outro: 'Outro',
}

export const AI_STATE = {
  idle: { label: 'Em espera', tone: 'neutral' },
  processing: { label: 'IA trabalhando', tone: 'brand' },
  responded: { label: 'Resposta gerada', tone: 'good' },
  waiting_human: { label: 'Aguardando intervenção humana', tone: 'serious' },
  paused: { label: 'IA pausada — atendente responsável', tone: 'warning' },
  error: { label: 'Falha na IA', tone: 'critical' },
}

export const ORDER_STATUS = {
  recebido: 'Recebido',
  em_preparo: 'Em preparo',
  saiu_para_entrega: 'Saiu para entrega',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
}

export function assigneeLabel(t) {
  if (t.assignee_type === 'human') return t.assignee_name || 'Atendente'
  if (t.assignee_type === 'fila') return 'Fila de atendentes'
  return 'HelpIA (IA)'
}

const dtf = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const tf = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const fmtDateTime = (iso) => (iso ? dtf.format(new Date(iso)) : '—')
export const fmtTime = (iso) => (iso ? tf.format(new Date(iso)) : '')

export function timeAgo(iso) {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'agora'
  if (s < 3600) return `${Math.floor(s / 60)} min`
  if (s < 86400) return `${Math.floor(s / 3600)} h`
  return `${Math.floor(s / 86400)} d`
}

export function fmtMinutes(min) {
  if (!min) return '0 min'
  if (min < 60) return `${Math.round(min)} min`
  const h = Math.floor(min / 60)
  return `${h}h ${Math.round(min % 60)}min`
}

/** Iniciais para avatar: ignora o que vem entre parênteses e pega só letras ("Marcos (Suporte)" → "M"). */
export const initials = (name = '') =>
  name
    .replace(/\(.*?\)/g, ' ')
    .split(/\s+/)
    .map((p) => p.match(/\p{L}/u)?.[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()

export const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
