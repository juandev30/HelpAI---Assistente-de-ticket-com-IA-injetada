/** Marca HelpIA: balão de conversa com faísca, na cor da marca (sem gradiente). */
export function LogoMark({ size = 28 }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" className="logo-mark-bg" />
      <path
        d="M9 10.5A2.5 2.5 0 0 1 11.5 8h9A2.5 2.5 0 0 1 23 10.5v7a2.5 2.5 0 0 1-2.5 2.5H15l-4.2 3.4c-.5.4-1.3 0-1.3-.6V20A2.5 2.5 0 0 1 9 17.5z"
        className="logo-mark-fg"
      />
      <path d="M16 10.8l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" className="logo-mark-spark" />
    </svg>
  )
}

export default function Logo({ size = 28, showText = true }) {
  return (
    <div className="logo">
      <LogoMark size={size} />
      {showText && (
        <span className="logo-text">
          Help<b>IA</b>
        </span>
      )}
    </div>
  )
}
