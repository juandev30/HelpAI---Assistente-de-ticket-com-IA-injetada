import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CheckCircle2, CircleSlash, EyeOff, FolderOpen, Leaf, Pencil, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react'
import { api } from '../lib/api'
import { brl } from '../lib/format'
import PageHeader from '../components/PageHeader'
import { EmptyState, ErrorBox, Field, Modal, Spinner, useToast } from '../components/ui'
import { serverErrors } from '../components/TicketForm'

const KB_CATEGORIES = {
  horario: 'Horário de funcionamento',
  cardapio: 'Cardápio',
  entrega: 'Taxa de entrega',
  preparo: 'Tempo de preparo',
  politica: 'Políticas',
  pagamento: 'Pagamento',
  faq: 'Perguntas frequentes',
  geral: 'Geral',
}
const emptyArticle = { category: 'faq', title: '', content: '', tags: '', active: true }
const emptyItem = { name: '', category: '', description: '', price: '', vegetarian: false, vegan: false, available: true }

function ArticleModal({ item, onClose, onSaved }) {
  const [v, setV] = useState(item)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const save = async () => {
    const e = {}
    if (v.title.trim().length < 3) e.title = 'Título muito curto.'
    if (v.content.trim().length < 5) e.content = 'Conteúdo muito curto.'
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    try {
      onSaved(await api.saveKnowledge(v))
    } catch (err) {
      setErrors({ ...serverErrors(err), _: err.message })
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal title={item.id ? 'Editar artigo' : 'Novo artigo'} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={14} />} Salvar</button></>}>
      {errors._ && <ErrorBox error={{ message: errors._ }} />}
      <div className="form-grid">
        <Field label="Categoria">
          <select value={v.category} onChange={set('category')}>
            {Object.entries(KB_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Título" error={errors.title}><input value={v.title} onChange={set('title')} maxLength={200} /></Field>
        <div className="span-2">
          <Field label="Conteúdo (a IA usa exatamente este texto)" error={errors.content}>
            <textarea rows={6} value={v.content} onChange={set('content')} maxLength={8000} />
          </Field>
        </div>
        <div className="span-2">
          <Field label="Palavras-chave" hint="Ajudam a IA a encontrar o artigo. Separe por espaços.">
            <input value={v.tags} onChange={set('tags')} maxLength={300} />
          </Field>
        </div>
        <label className="toggle"><input type="checkbox" checked={v.active} onChange={set('active')} /> Artigo ativo (visível para a IA)</label>
      </div>
    </Modal>
  )
}

function MenuModal({ item, onClose, onSaved }) {
  const [v, setV] = useState({ ...item, price: item.price === '' ? '' : String(item.price) })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const save = async () => {
    const price = Number(String(v.price).replace(',', '.'))
    const e = {}
    if (v.name.trim().length < 2) e.name = 'Informe o nome.'
    if (v.category.trim().length < 2) e.category = 'Informe a categoria.'
    if (!(price > 0)) e.price = 'Preço inválido.'
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    try {
      onSaved(await api.saveMenuItem({ ...v, price }))
    } catch (err) {
      setErrors({ ...serverErrors(err), _: err.message })
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal title={item.id ? 'Editar item do cardápio' : 'Novo item do cardápio'} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={14} />} Salvar</button></>}>
      {errors._ && <ErrorBox error={{ message: errors._ }} />}
      <div className="form-grid">
        <Field label="Nome" error={errors.name}><input value={v.name} onChange={set('name')} maxLength={120} /></Field>
        <Field label="Categoria" error={errors.category}><input value={v.category} onChange={set('category')} placeholder="Ex.: Pizzas" maxLength={60} /></Field>
        <Field label="Preço (R$)" error={errors.price}><input value={v.price} onChange={set('price')} inputMode="decimal" placeholder="0,00" /></Field>
        <div className="toggles">
          <label className="toggle"><input type="checkbox" checked={v.vegetarian} onChange={set('vegetarian')} /> Vegetariano</label>
          <label className="toggle"><input type="checkbox" checked={v.vegan} onChange={set('vegan')} /> Vegano</label>
          <label className="toggle"><input type="checkbox" checked={v.available} onChange={set('available')} /> Disponível</label>
        </div>
        <div className="span-2"><Field label="Descrição"><textarea rows={3} value={v.description} onChange={set('description')} maxLength={1000} /></Field></div>
      </div>
    </Modal>
  )
}

export default function Knowledge() {
  const toast = useToast()
  const [tab, setTab] = useState('kb')
  const [articles, setArticles] = useState(null)
  const [menu, setMenu] = useState(null)
  const [error, setError] = useState(null)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)

  const load = () => Promise.all([api.knowledge(), api.menu()]).then(([a, m]) => { setArticles(a); setMenu(m); setError(null) }).catch(setError)
  useEffect(() => { load() }, [])

  const term = q.toLowerCase()
  const shownArticles = useMemo(() => (articles || []).filter((a) => `${a.title} ${a.content} ${a.tags}`.toLowerCase().includes(term)), [articles, term])
  const shownMenu = useMemo(() => (menu || []).filter((m) => `${m.name} ${m.category} ${m.description}`.toLowerCase().includes(term)), [menu, term])

  const remove = async (kind, item) => {
    if (!window.confirm(`Excluir "${item.title || item.name}"? Esta ação não pode ser desfeita.`)) return
    try {
      if (kind === 'kb') { await api.deleteKnowledge(item.id); setArticles((a) => a.filter((x) => x.id !== item.id)) }
      else { await api.deleteMenuItem(item.id); setMenu((a) => a.filter((x) => x.id !== item.id)) }
      toast('Excluído', 'success')
    } catch (e) { toast(e.message, 'error') }
  }
  const saved = (kind) => (item) => {
    const setter = kind === 'kb' ? setArticles : setMenu
    setter((list) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]))
    setEditing(null)
    toast('Salvo! A IA já usa a nova informação.', 'success')
  }

  return (
    <div className="page">
      <PageHeader title="Base de conhecimento" subtitle="Informações oficiais que a IA consulta. Ela não inventa preços, pedidos ou políticas — usa apenas o que está aqui.">
        <button className="btn btn-primary" onClick={() => setEditing(tab === 'kb' ? { kind: 'kb', item: emptyArticle } : { kind: 'menu', item: emptyItem })}>
          <Plus size={15} /> {tab === 'kb' ? 'Novo artigo' : 'Novo item'}
        </button>
      </PageHeader>

      <div className="toolbar">
        <div className="segmented">
          <button className={tab === 'kb' ? 'active' : ''} onClick={() => setTab('kb')}><BookOpen size={13} /> Artigos <span>{articles?.length ?? ''}</span></button>
          <button className={tab === 'menu' ? 'active' : ''} onClick={() => setTab('menu')}><UtensilsCrossed size={13} /> Cardápio e preços <span>{menu?.length ?? ''}</span></button>
        </div>
        <div className="search"><Search size={14} /><input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>

      <ErrorBox error={error} onRetry={load} />
      {!articles && !error && <div className="center pad"><Spinner /></div>}

      {tab === 'kb' && articles && (
        shownArticles.length ? (
          <div className="kb-grid">
            {shownArticles.map((a) => (
              <article key={a.id} className={`kb-card ${a.active ? '' : 'inactive'}`}>
                <header>
                  <span className="kb-cat"><FolderOpen size={12} /> {KB_CATEGORIES[a.category] || a.category}</span>
                  {!a.active && <span className="kb-state"><EyeOff size={12} /> Inativo</span>}
                  <div className="kb-actions">
                    <button className="icon-btn" onClick={() => setEditing({ kind: 'kb', item: a })} aria-label="Editar"><Pencil size={14} /></button>
                    <button className="icon-btn danger" onClick={() => remove('kb', a)} aria-label="Excluir"><Trash2 size={14} /></button>
                  </div>
                </header>
                <h3>{a.title}</h3>
                <p>{a.content}</p>
                {a.tags && <footer>{a.tags.split(/\s+/).slice(0, 6).map((t) => <span key={t} className="chip">{t}</span>)}</footer>}
              </article>
            ))}
          </div>
        ) : <EmptyState title="Nenhum artigo encontrado" />
      )}

      {tab === 'menu' && menu && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Item</th><th>Categoria</th><th className="num">Preço</th><th>Restrições</th><th>Status</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>
              {shownMenu.map((m) => (
                <tr key={m.id}>
                  <td><div className="data-cell-title"><strong>{m.name}</strong>{m.description && <span>{m.description}</span>}</div></td>
                  <td>{m.category}</td>
                  <td className="num">{brl(m.price)}</td>
                  <td>{m.vegan ? <span className="chip"><Leaf size={11} /> Vegano</span> : m.vegetarian ? <span className="chip"><Leaf size={11} /> Vegetariano</span> : <span className="muted">—</span>}</td>
                  <td>{m.available ? <span className="state-pill is-on"><CheckCircle2 size={12} /> Disponível</span> : <span className="state-pill is-off"><CircleSlash size={12} /> Indisponível</span>}</td>
                  <td className="row-actions">
                    <button className="icon-btn" onClick={() => setEditing({ kind: 'menu', item: m })} aria-label="Editar"><Pencil size={14} /></button>
                    <button className="icon-btn danger" onClick={() => remove('menu', m)} aria-label="Excluir"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing?.kind === 'kb' && <ArticleModal item={editing.item} onClose={() => setEditing(null)} onSaved={saved('kb')} />}
      {editing?.kind === 'menu' && <MenuModal item={editing.item} onClose={() => setEditing(null)} onSaved={saved('menu')} />}
    </div>
  )
}
