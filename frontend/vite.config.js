import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Content-Security-Policy do app. Vai como <meta> só no build: no dev o HMR do Vite
 * injeta scripts/estilos inline que ela bloquearia.
 * - script-src 'self': nenhum script inline (o tema inicial está em public/theme-init.js).
 * - style-src 'unsafe-inline': exigido pelos estilos inline do React/recharts.
 * - Fontes do Google Fonts liberadas explicitamente.
 * Diretivas que não funcionam via <meta> (frame-ancestors, report-uri) devem vir
 * como cabeçalho HTTP do servidor que publica o dist/.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const cspMeta = () => ({
  name: 'helpia-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
})

// Em desenvolvimento, /api e /ws são encaminhados ao backend FastAPI
// (padrão 127.0.0.1:8000; mude com a variável de ambiente HELPIA_API_PORT).
const apiPort = process.env.HELPIA_API_PORT || '8000'

export default defineConfig({
  plugins: [react(), cspMeta()],
  build: {
    sourcemap: false, // não publica o código-fonte junto do bundle
  },
  server: {
    port: Number(process.env.HELPIA_WEB_PORT) || 5173,
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
      '/ws': { target: `ws://127.0.0.1:${apiPort}`, ws: true },
    },
  },
})
