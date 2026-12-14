import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../lib/theme'

const OPTIONS = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Automático (sistema)', icon: Monitor },
]

/** Alternador de tema. `compact` mostra só um botão que cicla claro → escuro → sistema. */
export default function ThemeToggle({ compact = false }) {
  const { pref, setPref } = useTheme()
  if (compact) {
    const i = OPTIONS.findIndex((o) => o.value === pref)
    const cur = OPTIONS[i]
    const next = OPTIONS[(i + 1) % OPTIONS.length]
    const Icon = cur.icon
    return (
      <button type="button" className="icon-btn bordered theme-toggle-btn" onClick={() => setPref(next.value)}
        title={`Tema: ${cur.label}. Clique para ${next.label.toLowerCase()}`} aria-label={`Tema: ${cur.label}. Mudar para ${next.label}`}>
        <Icon size={16} />
      </button>
    )
  }
  return (
    <div className="segmented segmented-sm theme-toggle" role="radiogroup" aria-label="Tema">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button key={value} type="button" role="radio" aria-checked={pref === value} title={label} aria-label={label}
          className={pref === value ? 'active' : ''} onClick={() => setPref(value)}>
          <Icon size={14} />
        </button>
      ))}
    </div>
  )
}
