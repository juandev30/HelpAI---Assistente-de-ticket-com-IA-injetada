// Aplica o tema antes de pintar a página (evita piscar branco no modo escuro).
// Fica em arquivo próprio (e não inline no index.html) para a CSP não precisar de 'unsafe-inline' em script-src.
;(function () {
  try {
    var p = localStorage.getItem('helpia.theme')
    if (p !== 'light' && p !== 'dark') p = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    document.documentElement.dataset.theme = p
  } catch (e) {
    /* localStorage indisponível: segue o CSS padrão */
  }
})()
