<div align="center">

<img src="docs/banner.svg" alt="HelpIA — Atendimento com tickets e IA" width="100%">

<br><br>

[![CI](https://github.com/juandev30/HelpAI---Assistente-de-ticket-com-IA-injetada/actions/workflows/ci.yml/badge.svg)](https://github.com/juandev30/HelpAI---Assistente-de-ticket-com-IA-injetada/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12-136B51?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.168.0-136B51?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-136B51?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-136B51?logo=vite&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8-136B51?logo=mysql&logoColor=white)
![Gemini](https://img.shields.io/badge/Google%20Gemini-IA-136B51?logo=googlegemini&logoColor=white)

**Plataforma SaaS de atendimento ao cliente em que uma IA resolve o que pode — com dados reais —
e passa para um humano tudo o que exige autorização.**

[Destaques](#-destaques) · [Telas](#-telas) · [Como a IA decide](#-como-a-ia-decide) · [Arquitetura](#-arquitetura) · [Rodando localmente](#-rodando-localmente) · [Segurança](#-segurança)

</div>

---

## 🍔 O cenário

O **Restaurante Central** (fictício) recebe dúvidas e reclamações o dia todo: pedido atrasado, opções vegetarianas,
pedido errado, reembolso. No HelpIA, o cliente abre um ticket e a IA:

1. **classifica** o assunto e define a prioridade;
2. **consulta** o sistema de pedidos, o cardápio e a base de conhecimento;
3. **decide** se pode resolver sozinha;
4. **responde** com os dados encontrados — ou **encaminha** para a equipe;
5. **registra** cada etapa, visível em tempo real no painel.

> A IA **nunca inventa** preços, pedidos ou políticas: ela só usa o que as ferramentas retornam.
> Reembolsos, reclamações graves e pedidos de atendimento humano **sempre** vão para uma pessoa.

## ✨ Destaques

<table>
<tr>
<td width="50%" valign="top">

### 🤖 IA com regras que não podem ser burladas
Classificação e respostas pelo **Google Gemini**, com uma camada de regras determinísticas aplicada **depois** do modelo.
A saída da IA é validada e promessas de reembolso, estorno ou desconto são bloqueadas — mesmo sob *prompt injection*.

</td>
<td width="50%" valign="top">

### 👩‍💼 Passagem para humano sem atrito
Quando um atendente assume o ticket, a IA **para na hora** — até uma resposta que estava sendo gerada é descartada.
O atendente vê o histórico, o motivo da transferência e as notas internas.

</td>
</tr>
<tr>
<td valign="top">

### ⚡ Tempo real ponta a ponta
WebSocket no painel e no portal do cliente: novos tickets, mensagens, status e cada etapa da IA aparecem
instantaneamente, sem recarregar a página.

</td>
<td valign="top">

### 📊 Dashboard de operação
KPIs com comparação ao período anterior, volume diário (IA × humano), **desempenho por atendente**,
**mapa de calor** dia × hora e assuntos mais frequentes.

</td>
</tr>
<tr>
<td valign="top">

### 🔐 Painel com login e permissões
Perfis **Administrador** e **Atendente**, gestão de usuários, sessões revogáveis, bloqueio contra força bruta
e limites de uso nas rotas públicas.

</td>
<td valign="top">

### 🎨 Design system próprio
Tokens de cor a partir do verde **#136B51**, **tema claro e escuro** (ou automático), paleta de gráficos
validada para daltonismo e layout responsivo.

</td>
</tr>
</table>

## 🖼️ Telas

<p align="center"><b>Dashboard</b> — visão geral da operação</p>

![Dashboard](docs/screenshots/dashboard-claro.png)

<details>
<summary><b>Desempenho por atendente, mapa de calor e assuntos</b></summary>

![Detalhes do dashboard](docs/screenshots/dashboard-detalhes.png)

</details>

<p align="center"><b>Central de atendimento</b> — lista de tickets, conversa e painel da IA (tema escuro)</p>

![Central de atendimento no tema escuro](docs/screenshots/atendimento-escuro.png)

<table>
<tr>
<td width="50%"><p align="center"><b>Atividade da IA</b> — cada etapa, ferramenta e decisão</p><img src="docs/screenshots/atividade-ia.png" alt="Atividade da IA"></td>
<td width="50%"><p align="center"><b>Portal do cliente</b> — abrir e acompanhar tickets</p><img src="docs/screenshots/portal-cliente.png" alt="Portal do cliente"></td>
</tr>
<tr>
<td><p align="center"><b>Atendimento</b> — tema claro</p><img src="docs/screenshots/atendimento-claro.png" alt="Central de atendimento no tema claro"></td>
<td><p align="center"><b>Dashboard</b> — tema escuro</p><img src="docs/screenshots/dashboard-escuro.png" alt="Dashboard no tema escuro"></td>
</tr>
</table>

<sub>Capturas feitas com os dados fictícios de demonstração do Restaurante Central, respondidos pelo Gemini real.</sub>

## 🧠 Como a IA decide

```mermaid
flowchart LR
    A([Mensagem do cliente]) --> B[Classificação<br/>assunto + prioridade]
    B --> C{Ferramentas}
    C --> C1[(Pedidos)]
    C --> C2[(Cardápio)]
    C --> C3[(Base de<br/>conhecimento)]
    C1 & C2 & C3 --> D{Regras<br/>obrigatórias}
    D -- reembolso, reclamação grave,<br/>pedido de humano --> H([Encaminha para<br/>atendente humano])
    D -- pode resolver --> E[Gemini redige<br/>a resposta]
    E --> F{Validação<br/>da saída}
    F -- ok --> R([Responde e resolve])
    F -- promessa proibida<br/>ou formato inválido --> H
```

| Situação | O que acontece |
|---|---|
| Pedido de reembolso / estorno | Encaminha — a IA nunca reembolsa |
| Cliente pede um atendente | Encaminha |
| Reclamação grave (saúde, higiene, ameaça legal) | Encaminha com prioridade **urgente** |
| Pedido errado | Registra reclamação (nota interna) e encaminha |
| Cancelamento | Encaminha — a IA não altera pedidos |
| Atraso muito acima do previsto | Encaminha |
| Pedido de outra pessoa | Não revela nada — só mostra pedidos do mesmo contato do ticket |
| Sem informação na base | Encaminha |

**Modo demonstração:** sem `GEMINI_API_KEY`, a classificação usa regras e as respostas vêm de modelos preenchidos com dados
reais do banco. Tudo fica identificado na interface com o selo **Demo** — nada é apresentado como IA de verdade.

## 🏗️ Arquitetura

```mermaid
flowchart LR
    subgraph Navegador
        P[Portal do cliente]
        A[Painel administrativo]
    end
    subgraph Backend [Backend · FastAPI]
        API[API REST]
        WS[WebSocket]
        ENG[Motor da IA<br/>regras + ferramentas]
    end
    P -- REST / WS --> API
    A -- REST / WS + login --> API
    API --- WS
    API --> ENG
    ENG -- HTTPS --> G[Google Gemini]
    API --> DB[(MySQL)]
```

| Camada | Tecnologia |
|---|---|
| Frontend | React 18, Vite 6, React Router 7, Recharts, lucide-react, CSS com design tokens |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, WebSocket |
| Banco | MySQL 8 (PyMySQL) · SQLite nos testes |
| IA | Google Gemini via API REST — chamada **só** pelo backend |
| Qualidade | 64 testes (pytest), GitHub Actions, `pip-audit`, `npm audit`, Dependabot |

<details>
<summary><b>Estrutura de pastas</b></summary>

```
backend/app/
  main.py              App FastAPI, WebSockets (/ws/admin, /ws/public/{n}), tratamento de erros
  config.py            Variáveis de ambiente (.env)
  database.py          Engine SQLAlchemy (cria o database MySQL se necessário)
  models.py            Ticket, Message, AIEvent, KnowledgeItem, MenuItem, Order, User, AuthSession
  schemas.py           Validação Pydantic
  seed.py              Dados do Restaurante Central
  realtime.py          Gerenciador de conexões WebSocket
  routers/             auth (login/usuários), tickets (admin), public (cliente), knowledge, dashboard
  services/
    ai_engine.py       Pipeline da IA + log de atividade + decisão
    classifier.py      Regras (modo demo + camada de segurança)
    tools.py           consultar_pedido, buscar_cardapio, buscar_base_conhecimento, registrar_reclamacao
    gemini_client.py   Cliente REST do Gemini
    broadcast.py       Publicação em tempo real
    auth.py            Senhas, sessões e permissões
    security.py        Cabeçalhos HTTP, limites por IP, normalização de contato
frontend/src/
  pages/               Dashboard, Inbox (3 colunas), ActivityPage, Knowledge, Orders, Users, Login, customer/*
  components/          AdminLayout, inbox/{TicketList,Conversation,AIPanel}, EventItem, ActivityFeed, ui
  lib/                 api.js (REST), socket.js (WebSocket com reconexão), theme.js, format.js
  styles/              tokens.css (design tokens) + um arquivo por área
```

</details>

## 🚀 Rodando localmente

**Pré-requisitos:** Python 3.12+, Node.js 20+ e MySQL 8+ (ou MariaDB).

**1. Backend**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
```

Edite o `backend/.env`:

| Variável | Para quê |
|---|---|
| `DATABASE_URL` | Conexão com o MySQL (o database `helpia` é criado sozinho) |
| `GEMINI_API_KEY` | Opcional — sem ela roda o modo demonstração. Chave grátis no Google AI Studio |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Administrador criado na primeira execução (senha com letras e números) |

```powershell
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

Na primeira execução o banco recebe os dados do Restaurante Central e os tickets **#1001–#1004** são processados **ao vivo** pela IA.

**2. Frontend**

```powershell
cd frontend
npm install
npm run dev
```

| Endereço | O que é |
|---|---|
| http://localhost:5173/ | Portal do cliente |
| http://localhost:5173/admin | Painel administrativo (login) |
| http://localhost:8000/docs | Documentação interativa da API |

> **Atalhos no Windows:** `.\iniciar-helpia.ps1` sobe MySQL (se necessário), backend e frontend de uma vez — se a porta 5173 ou 8000 estiver ocupada por outro projeto, usa a próxima livre e mostra o endereço;
> `.\criar-admin.ps1` cria ou redefine um administrador pelo terminal.

**3. Testes**

```powershell
cd backend
.\.venv\Scripts\python -m pytest -q
```

Rodam em um SQLite temporário, no modo demonstração, com o Gemini simulado — não precisam de MySQL nem de chave.

## 🔐 Segurança

Detalhes e como reportar uma falha em [SECURITY.md](SECURITY.md).

- **Segredos** só no `backend/.env` (ignorado pelo Git). A chave do Gemini nunca chega ao navegador.
- **Login:** PBKDF2-SHA256 com salt; token de sessão aleatório (no banco só o hash) com expiração; sessões encerradas na hora
  ao desativar o usuário ou trocar a senha; bloqueio por conta e por IP; mesma resposta (e mesmo tempo) para e-mail
  inexistente e senha errada.
- **Portal do cliente:** cada cliente só acessa o próprio ticket confirmando o contato usado na abertura — enviado no corpo
  da requisição, nunca na URL. Notas internas e eventos da IA não chegam ao cliente.
- **Limites contra abuso** por IP nas rotas públicas e no login (spam, enumeração de tickets, custo com a API).
- **IA blindada:** o texto do cliente é tratado como dado, não instrução; a saída do modelo é validada; a IA só revela
  pedidos do mesmo contato do ticket.
- **Cabeçalhos HTTP de segurança** na API e **Content-Security-Policy** no frontend, sem scripts inline.

<details>
<summary><b>Checklist para produção</b></summary>

1. Sirva tudo por **HTTPS** e defina `ENABLE_HSTS=true`.
2. `ENABLE_DOCS=false` para esconder `/docs` e `/openapi.json`.
3. Use um usuário do MySQL com senha e permissões só no database `helpia`.
4. `CORS_ORIGINS` com o domínio real do frontend.
5. Atrás de proxy reverso, rode o uvicorn com `--proxy-headers --forwarded-allow-ips=<ip do proxy>` para os limites por IP
   enxergarem o IP real. Os limites ficam em memória (por processo); com vários workers, limite também no proxy.
6. Publique o `frontend/dist` com `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` e a CSP também como cabeçalho,
   restringindo `connect-src` ao seu domínio (`wss://seu-dominio`).

</details>

## 🗺️ Próximos passos

- [ ] Integração com um sistema de pedidos real (hoje é simulado)
- [ ] Sessão do painel em cookie `HttpOnly`
- [ ] Notificações por e-mail/WhatsApp para o cliente
- [ ] Métricas de satisfação (CSAT) ao encerrar o ticket
