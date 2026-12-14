import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  ArrowDownRight, ArrowUpRight, Bot, CalendarDays, CheckCircle2, Clock, Grid3x3, Inbox, Layers, Minus, Sparkles,
  Timer, UserRoundPlus, Users,
} from 'lucide-react'
import { api } from '../lib/api'
import { fmtMinutes, initials } from '../lib/format'
import { useAdminEvents } from '../components/AdminLayout'
import { Card, ErrorBox, Spinner } from '../components/ui'
import ActivityFeed from '../components/ActivityFeed'
import PageHeader from '../components/PageHeader'

// ---------------------------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------------------------
const PERIODS = [7, 14, 30]


// Cores dos gráficos SVG: lidas dos tokens (styles/tokens.css), nunca hex no código.
// Relidas quando o tema muda (evento 'helpia:theme' ou preferência do sistema).
const TOKEN_NAMES = [
  'series-1', 'series-2', 'grid', 'axis', 'surface', 'surface-2', 'text', 'text-2', 'muted',
  'seq-0', 'seq-1', 'seq-2', 'seq-3', 'seq-4', 'seq-5', 'seq-6', 'seq-7',
]
function readTokens() {
  const cs = getComputedStyle(document.documentElement)
  return Object.fromEntries(TOKEN_NAMES.map((n) => [n, cs.getPropertyValue(`--${n}`).trim()]))
}

function useThemeTokens() {
  const [tk, setTk] = useState(readTokens)
  useEffect(() => {
    // Lê no próximo frame para garantir que o novo data-theme já foi aplicado.
    const update = () => requestAnimationFrame(() => setTk(readTokens()))
    window.addEventListener('helpia:theme', update)
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    mq?.addEventListener?.('change', update)
    return () => {
      window.removeEventListener('helpia:theme', update)
      mq?.removeEventListener?.('change', update)
    }
  }, [])
  return tk
}

/** Converte qualquer cor CSS (hex, rgb, oklch...) em [r, g, b] via canvas. */
let probeCtx
function toRgb(color) {
  if (!color) return null
  probeCtx ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!probeCtx) return null
  probeCtx.clearRect(0, 0, 1, 1)
  probeCtx.fillStyle = color
  probeCtx.fillRect(0, 0, 1, 1)
  const [r, g, b] = probeCtx.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}
function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/**
 * Para cada passo --seq-N, escolhe o token de texto (--text ou --surface) com maior contraste
 * real contra o fundo calculado — funciona no tema claro e no escuro.
 */
function useSeqInk(tk) {
  return useMemo(() => {
    const ink = { text: toRgb(tk.text), surface: toRgb(tk.surface) }
    return Array.from({ length: 8 }, (_, i) => {
      const bg = toRgb(tk[`seq-${i}`])
      if (!bg || !ink.text || !ink.surface) return 'ink-text'
      const lb = luminance(bg)
      return contrast(lb, luminance(ink.text)) >= contrast(lb, luminance(ink.surface)) ? 'ink-text' : 'ink-surface'
    })
  }, [tk])
}

// ---------------------------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------------------------
const nf = new Intl.NumberFormat('pt-BR')
const WEEKDAY = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const parseDay = (iso) => new Date(`${iso}T12:00:00`)
const fmtDay = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const fmtDayLong = (iso) => `${WEEKDAY[parseDay(iso).getDay()]}, ${fmtDay(iso)}`

function fmtSeconds(s) {
  if (s === null || s === undefined) return '—'
  if (s < 60) return `${Math.round(s)} s`
  return fmtMinutes(s / 60)
}
const fmtMin = (m) => (m === null || m === undefined ? '—' : m < 1 ? `${Math.round(m * 60)} s` : fmtMinutes(m))

// ---------------------------------------------------------------------------------------------
// Componentes do dashboard
// ---------------------------------------------------------------------------------------------
function PeriodSwitch({ value, onChange }) {
  return (
    <div className="dash-seg" role="radiogroup" aria-label="Período">
      {PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={value === p}
          className={value === p ? 'active' : ''}
          onClick={() => onChange(p)}
        >
          {p} dias
        </button>
      ))}
    </div>
  )
}

/**
 * Variação contra o período anterior. `goodWhen`: 'up' | 'down' | null (neutro).
 * Sempre ícone + rótulo; a cor só reforça.
 */
function Delta({ cur, prev, goodWhen = 'up', kind = 'pct' }) {
  if (prev === undefined || prev === null) return null
  if (!prev && !cur) return <span className="kpi-delta tone-neutral"><Minus size={12} />sem variação</span>
  if (!prev) return <span className="kpi-delta tone-neutral">sem base anterior</span>
  const diff = cur - prev
  if (Math.abs(diff) < 1e-9) return <span className="kpi-delta tone-neutral"><Minus size={12} />igual ao período anterior</span>
  const up = diff > 0
  const tone = goodWhen ? ((up && goodWhen === 'up') || (!up && goodWhen === 'down') ? 'good' : 'critical') : 'neutral'
  const Icon = up ? ArrowUpRight : ArrowDownRight
  const txt = kind === 'pp' ? `${up ? '+' : '−'}${Math.abs(Math.round(diff))} p.p.` : `${up ? '+' : '−'}${Math.abs(Math.round((100 * diff) / prev))}%`
  return (
    <span className={`kpi-delta tone-${tone}`}>
      <Icon size={12} />
      {txt} <span className="kpi-delta-ref">vs. anterior</span>
    </span>
  )
}

function Kpi({ icon: Icon, label, value, hint, delta, featured = false }) {
  return (
    <div className={`kpi ${featured ? 'kpi-featured' : ''}`}>
      <div className="kpi-head">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon" aria-hidden="true"><Icon size={15} /></span>
      </div>
      <strong className="kpi-value">{value}</strong>
      <div className="kpi-foot">
        {delta}
        {hint && <span className="kpi-hint">{hint}</span>}
      </div>
    </div>
  )
}

function Legend({ items }) {
  return (
    <div className="dash-legend">
      {items.map((it) => (
        <span key={it.label}><i style={{ background: it.color }} />{it.label}</span>
      ))}
    </div>
  )
}

/** Tooltip dos gráficos recharts: valor em destaque, rótulo secundário, chave em traço. */
function ChartTip({ active, payload, label, title, total, fmt = (v) => nf.format(v) }) {
  if (!active || !payload?.length) return null
  const rows = [...payload].reverse()
  return (
    <div className="dash-tip">
      <div className="dash-tip-title">{title ? title(label, payload) : label}</div>
      {total && (
        <div className="dash-tip-row dash-tip-total">
          <strong>{nf.format(total(payload))}</strong><span>no total</span>
        </div>
      )}
      {rows.map((p) => (
        <div className="dash-tip-row" key={p.dataKey}>
          <i style={{ background: p.color }} />
          <strong>{fmt(p.value, p)}</strong>
          <span>{p.name}</span>
        </div>
      ))}
    </div>
  )
}

/** Tooltip HTML posicionado no ponteiro, para heatmap e listas de medidores. */
function useHoverTip() {
  const [tip, setTip] = useState(null)
  const ref = useRef(null)
  const show = useCallback((e, content) => {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return
    const src = e.clientX !== undefined && e.type !== 'focus' ? { x: e.clientX, y: e.clientY } : (() => {
      const r = e.currentTarget.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top }
    })()
    setTip({ x: src.x - box.left, y: src.y - box.top, content })
  }, [])
  const hide = useCallback(() => setTip(null), [])
  const node = tip && (
    <div className="dash-tip dash-tip-float" style={{ left: tip.x, top: tip.y }} role="status">
      {tip.content}
    </div>
  )
  return { ref, show, hide, node }
}

// Barras empilhadas com 2px de respiro entre segmentos e topo arredondado (4px) só no último segmento.
const STACK = ['resolvidos_ia', 'com_humano', 'outros']
function StackSegment({ x, y, width, height, fill, dataKey, payload }) {
  if (!height || height <= 0) return null
  const idx = STACK.indexOf(dataKey)
  const isBottom = STACK.slice(0, idx).every((k) => !payload[k])
  const isTop = STACK.slice(idx + 1).every((k) => !payload[k])
  const gap = isBottom ? 0 : 2
  const h = Math.max(0, height - gap)
  if (h <= 0) return null
  const r = isTop ? Math.min(4, width / 2, h) : 0
  const d = `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + h} Z`
  return <path d={d} fill={fill} />
}

function VolumeChart({ rows, tk, showTotals }) {
  const data = rows.map((d) => ({ ...d, dia: fmtDay(d.date) }))
  const series = [
    { key: 'resolvidos_ia', name: 'Resolvidos pela IA', color: tk['series-1'] },
    { key: 'com_humano', name: 'Com atendimento humano', color: tk['series-2'] },
    { key: 'outros', name: 'Em andamento / outros', color: tk.axis },
  ]
  const totalLabel = ({ x, y, width, index }) => {
    const v = data[index]?.criados
    if (!v) return null
    return (
      <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fill={tk['text-2']} className="tnum">{v}</text>
    )
  }
  return (
    <>
      <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
      <ResponsiveContainer width="100%" height={268}>
        <BarChart data={data} margin={{ top: 18, right: 4, left: -18, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid stroke={tk.grid} vertical={false} />
          <XAxis dataKey="dia" stroke={tk.axis} fontSize={11} tickLine={false} axisLine={{ stroke: tk.grid }} interval="preserveStartEnd" minTickGap={8} />
          <YAxis stroke={tk.axis} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: tk['surface-2'] }}
            content={
              <ChartTip
                title={(_l, p) => fmtDayLong(p[0].payload.date)}
                total={(p) => p[0].payload.criados}
              />
            }
          />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="v" fill={s.color} maxBarSize={24} shape={<StackSegment />} isAnimationActive={false}>
              {showTotals && i === series.length - 1 && <LabelList dataKey="criados" content={totalLabel} />}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </>
  )
}

function CategoryChart({ rows, tk }) {
  if (!rows.length) return <p className="dash-empty">Nenhum ticket no período.</p>
  const height = rows.length * 30 + 12
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 36, left: 0, bottom: 0 }} barCategoryGap="30%">
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" stroke={tk['text-2']} fontSize={12} tickLine={false} axisLine={false} width={128} />
        <Tooltip cursor={{ fill: tk['surface-2'] }} content={<ChartTip fmt={(v) => `${nf.format(v)} ticket${v === 1 ? '' : 's'}`} />} />
        <Bar dataKey="count" name="Tickets" fill={tk['series-1']} radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false}>
          <LabelList dataKey="count" position="right" fontSize={12} fill={tk.text} className="tnum" />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Lista de medidores: % de resolução automática por categoria. */
function AiPerformance({ rows, overall }) {
  const tip = useHoverTip()
  if (!rows.length) return <p className="dash-empty">Nenhum ticket no período.</p>
  return (
    <div className="meter-wrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <div className="meter-summary">
        <strong>{overall}%</strong>
        <span>dos tickets resolvidos no período foram fechados pela IA, sem intervenção humana.</span>
      </div>
      <ul className="meter-list">
        {rows.map((r) => {
          const content = (
            <>
              <div className="dash-tip-title">{r.label}</div>
              <div className="dash-tip-row"><i className="key-brand" /><strong>{r.taxa}%</strong><span>resolução automática</span></div>
              <div className="dash-tip-row"><strong>{r.resolvidos_ia ?? '—'} de {r.total}</strong><span>tickets</span></div>
            </>
          )
          return (
            <li
              key={r.label}
              tabIndex={0}
              aria-label={`${r.label}: ${r.taxa}% resolvidos pela IA, ${r.total} tickets`}
              onMouseMove={(e) => tip.show(e, content)}
              onFocus={(e) => tip.show(e, content)}
              onBlur={tip.hide}
            >
              <span className="meter-name">{r.label}</span>
              <span className="meter-track"><span className="meter-fill" style={{ width: `${r.taxa}%` }} /></span>
              <span className="meter-value">{r.taxa}%</span>
            </li>
          )
        })}
      </ul>
      {tip.node}
    </div>
  )
}

function AgentAvatar({ row }) {
  if (row.tipo === 'ia') return <span className="dash-avatar is-ai" aria-hidden="true"><Sparkles size={14} /></span>
  if (row.tipo === 'fila') return <span className="dash-avatar is-queue" aria-hidden="true"><Users size={14} /></span>
  return <span className="dash-avatar" aria-hidden="true">{initials(row.nome) || '?'}</span>
}

function AgentTable({ rows }) {
  if (!rows.length) return <p className="dash-empty">Nenhum atendimento no período.</p>
  return (
    <div className="dash-table-wrap">
      <table className="dash-table">
        <thead>
          <tr>
            <th scope="col">Atendente</th>
            <th scope="col" className="num">Atendidos</th>
            <th scope="col" className="num">Resolvidos</th>
            <th scope="col">Taxa de resolução</th>
            <th scope="col" className="num" title="Da abertura do ticket até a primeira resposta deste atendente">1ª resposta</th>
            <th scope="col" className="num" title="Da abertura do ticket até a resolução">Resolução</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <div className="agent-cell">
                  <AgentAvatar row={r} />
                  <div>
                    <strong>{r.nome}</strong>
                    <span>{r.tipo === 'ia' ? 'Agente de IA' : r.tipo === 'fila' ? 'Aguardando atribuição' : 'Atendente humano'}</span>
                  </div>
                </div>
              </td>
              <td className="num">{nf.format(r.atendidos)}</td>
              <td className="num">{nf.format(r.resolvidos)}</td>
              <td>
                <div className="rate-cell">
                  <span className="meter-track thin"><span className="meter-fill" style={{ width: `${r.taxa_resolucao}%` }} /></span>
                  <span className="num">{r.taxa_resolucao}%</span>
                </div>
              </td>
              <td className="num">{fmtSeconds(r.tempo_medio_primeira_resposta_s)}</td>
              <td className="num">{fmtMin(r.tempo_medio_resolucao_min)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const DAY_FULL = { Seg: 'Segunda', Ter: 'Terça', Qua: 'Quarta', Qui: 'Quinta', Sex: 'Sexta', 'Sáb': 'Sábado', Dom: 'Domingo' }

/** Heatmap dia da semana × hora (horário de Brasília), escala sequencial --seq-0..7. */
function Heatmap({ data, tk }) {
  const tip = useHoverTip()
  const ink = useSeqInk(tk)
  const { dias, horas, valores, max } = data
  const level = (v) => (v <= 0 || !max ? 0 : Math.max(1, Math.ceil((v / max) * 7)))
  return (
    <div className="heat-wrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <div className="heat" style={{ gridTemplateColumns: `40px repeat(${horas.length}, minmax(22px, 1fr))` }} role="table" aria-label="Tickets recebidos por dia da semana e hora">
        <span role="columnheader" />
        {horas.map((h) => (
          <span key={h} className="heat-hour" role="columnheader">{h}h</span>
        ))}
        {dias.map((d, i) => (
          <div key={d} className="heat-row" role="row">
            <span className="heat-day" role="rowheader">{d}</span>
            {horas.map((h, j) => {
              const v = valores[i][j]
              const lv = level(v)
              const content = (
                <>
                  <div className="dash-tip-title">{DAY_FULL[d] || d}, {h}h–{h + 1}h</div>
                  <div className="dash-tip-row"><strong>{v}</strong><span>ticket{v === 1 ? '' : 's'} recebido{v === 1 ? '' : 's'}</span></div>
                </>
              )
              return (
                <span
                  key={h}
                  role="cell"
                  tabIndex={v ? 0 : -1}
                  aria-label={`${DAY_FULL[d] || d}, ${h}h: ${v} tickets`}
                  className={`heat-cell lv-${lv} ${ink[lv]}`}
                  onMouseMove={(e) => tip.show(e, content)}
                  onFocus={(e) => tip.show(e, content)}
                  onBlur={tip.hide}
                >
                  {v > 0 ? v : ''}
                </span>
              )
            })}
          </div>
        ))}
      </div>
      <div className="heat-foot">
        <div className="heat-scale" aria-hidden="true">
          <span>Menos</span>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <i key={n} className={`lv-${n}`} />)}
          <span>Mais{max ? ` (máx. ${max})` : ''}</span>
        </div>
        {data.fora_da_faixa > 0 && (
          <span className="muted small">
            {data.fora_da_faixa} ticket{data.fora_da_faixa === 1 ? '' : 's'} fora do intervalo {horas[0]}h–{horas[horas.length - 1] + 1}h não aparece{data.fora_da_faixa === 1 ? '' : 'm'} no mapa.
          </span>
        )}
      </div>
      {tip.node}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------------------------
export default function Dashboard() {
  const [dias, setDias] = useState(14)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const timer = useRef()
  const diasRef = useRef(dias)
  diasRef.current = dias
  const tk = useThemeTokens()

  const load = useCallback(() => {
    const want = diasRef.current
    setLoading(true)
    api.dashboard(want)
      .then((d) => { if (diasRef.current === want) { setData(d); setError(null) } })
      .catch(setError)
      .finally(() => setLoading(false))
  }, [])
  useEffect(load, [load, dias])
  useEffect(() => () => clearTimeout(timer.current), [])

  // Atualiza métricas quando tickets mudam (com debounce)
  useAdminEvents((m) => {
    if (m.type === 'ticket.updated') {
      clearTimeout(timer.current)
      timer.current = setTimeout(load, 700)
    }
  })

  if (error && !data) return <div className="page"><ErrorBox error={error} onRetry={load} /></div>
  if (!data) return <div className="page center"><Spinner size={22} /></div>

  const p = data.periodo
  const k = p.kpis
  const prev = p.anterior
  const range = `${fmtDay(p.inicio)} a ${fmtDay(p.fim)}`

  return (
    <div className="page dash">
      <PageHeader title="Dashboard" subtitle={`Visão geral do atendimento · ${range} (horário de Brasília)`}>
        {data.inclui_dados_demo && <span className="badge badge-amber">Inclui histórico de demonstração</span>}
        <PeriodSwitch value={dias} onChange={setDias} />
        <Link to="/admin/atendimento" className="btn btn-primary">
          <Inbox size={15} /> Abrir atendimento
        </Link>
      </PageHeader>

      {error && <ErrorBox error={error} onRetry={load} />}

      <div className={`dash-body ${loading ? 'is-refreshing' : ''}`} aria-busy={loading}>
        <div className="kpi-grid">
          <Kpi
            featured
            icon={Layers}
            label="Tickets recebidos"
            value={nf.format(k.recebidos)}
            delta={<Delta cur={k.recebidos} prev={prev.recebidos} goodWhen={null} />}
          />
          <Kpi
            icon={Bot}
            label="Resolvidos pela IA"
            value={nf.format(k.resolvidos_ia)}
            delta={<Delta cur={k.taxa_resolucao_automatica} prev={prev.resolvidos ? prev.taxa_resolucao_automatica : null} kind="pp" />}
            hint={`${k.taxa_resolucao_automatica}% das resoluções`}
          />
          <Kpi
            icon={UserRoundPlus}
            label="Encaminhados a humanos"
            value={nf.format(k.encaminhados_humano)}
            delta={<Delta cur={k.encaminhados_humano} prev={prev.encaminhados_humano} goodWhen="down" />}
          />
          <Kpi
            icon={Timer}
            label="1ª resposta (média)"
            value={fmtSeconds(k.tempo_medio_primeira_resposta_s)}
            delta={<Delta cur={k.tempo_medio_primeira_resposta_s} prev={prev.recebidos ? prev.tempo_medio_primeira_resposta_s : null} goodWhen="down" />}
          />
          <Kpi
            icon={Clock}
            label="Resolução (média)"
            value={fmtMin(k.tempo_medio_resolucao_min)}
            delta={<Delta cur={k.tempo_medio_resolucao_min} prev={prev.resolvidos ? prev.tempo_medio_resolucao_min : null} goodWhen="down" />}
          />
          <Kpi
            icon={Inbox}
            label="Abertos agora"
            value={nf.format(k.abertos_agora)}
            hint={`${k.em_atendimento_agora} em atendimento`}
          />
        </div>

        <div className="dash-grid dash-grid-2-1">
          <Card title="Volume de tickets por dia" icon={CalendarDays}>
            <VolumeChart rows={p.por_dia} tk={tk} showTotals={p.dias <= 14} />
          </Card>
          <Card title="Desempenho da IA por categoria" icon={CheckCircle2}>
            <AiPerformance rows={p.desempenho_ia} overall={k.taxa_resolucao_automatica} />
          </Card>
        </div>

        <Card title="Desempenho por atendente" icon={Users} bodyClass="no-pad">
          <AgentTable rows={data.por_atendente} />
        </Card>

        <div className="dash-grid dash-grid-1-1">
          <Card title="Tickets recebidos por dia e hora" icon={Grid3x3}>
            <Heatmap data={data.heatmap} tk={tk} />
          </Card>
          <Card title="Problemas mais frequentes" icon={Layers}>
            <CategoryChart rows={p.por_categoria} tk={tk} />
          </Card>
        </div>

        <Card title="Atividade da IA ao vivo" icon={Bot} bodyClass="no-pad" actions={<Link className="link" to="/admin/atividade">Ver tudo</Link>}>
          <div className="dash-feed">
            <ActivityFeed limit={12} compact />
          </div>
        </Card>
      </div>
    </div>
  )
}
