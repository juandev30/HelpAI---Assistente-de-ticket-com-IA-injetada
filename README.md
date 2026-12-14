# HelpIA — Plataforma Inteligente de Atendimento com Tickets e IA

![CI](../../actions/workflows/ci.yml/badge.svg)

Sistema de atendimento ao cliente com IA de primeira linha, usando o **Restaurante Central** (fictício) como cenário.
A IA recebe o ticket, classifica assunto e prioridade, consulta o sistema de pedidos, o cardápio e a base de conhecimento,
decide se consegue resolver e responde ou encaminha para um atendente humano. Tudo isso fica visível em tempo real.

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + Vite 6, React Router 7, Recharts, lucide-react, CSS puro com design tokens (tema claro e escuro) |
| Backend | Python 3.12 + FastAPI, SQLAlchemy 2, WebSocket |
| Banco | MySQL (via PyMySQL). SQLite é aceito para testes |
| IA | Google Gemini (API REST, chamada só pelo backend) |

## Como rodar

**Pré-requisitos:** Python 3.12+, Node.js 20+ e MySQL 8+ (ou MariaDB).

### 1. Banco de dados
Inicie o MySQL. O database `helpia` é **criado automaticamente** na primeira execução.

### 2. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
```
Edite o `backend/.env`:
- `DATABASE_URL` — conexão com o seu MySQL;
- `GEMINI_API_KEY` — opcional; sem ela o sistema roda no modo demonstração (chave grátis no Google AI Studio);
- `ADMIN_EMAIL` e `ADMIN_PASSWORD` — administrador criado na primeira execução (senha com letras e números).

```powershell
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```
Na primeira execução o banco recebe os dados do Restaurante Central e os tickets **#1001–#1004** são processados **ao vivo** pela IA.
Para criar outros administradores pelo terminal: `.\criar-admin.ps1` (na raiz).
Documentação interativa da API: http://localhost:8000/docs

### 3. Frontend
```powershell
cd frontend
npm install
npm run dev
```
- Portal do cliente: http://localhost:5173/
- Painel administrativo: http://localhost:5173/admin

> No Windows, depois da instalação, `.\iniciar-helpia.ps1` sobe MySQL (se necessário), backend e frontend de uma vez.

### 4. Testes
```powershell
cd backend
.\.venv\Scripts\python -m pytest -q
```
Os testes usam um SQLite temporário, no modo demonstração, e simulam o Gemini com mocks — não precisam de MySQL nem de chave.
O GitHub Actions roda os testes, o build do frontend e a auditoria de dependências (`pip-audit` e `npm audit`) a cada push.

## Modo Gemini × Modo demonstração

- **Com `GEMINI_API_KEY`**: o Gemini classifica a mensagem e redige a resposta. Ele recebe **apenas** os dados retornados pelas ferramentas (pedido, cardápio, artigos) e é instruído a não inventar nada.
- **Sem chave**: entra o **modo demonstração**. A classificação é feita por regras e as respostas vêm de modelos predefinidos, preenchidos com dados reais do banco. Esse modo aparece identificado em toda a interface (selo "Demo", aviso "resposta simulada" e eventos marcados como "simulado").
- Se o Gemini falhar (chave inválida, rede), o ticket vai para um humano e o cliente recebe uma mensagem do sistema. Nenhuma resposta é inventada.

A chave fica só no `backend/.env` e nunca chega ao frontend.

## Regras de transferência para humano (sempre aplicadas pelo código)

Estas regras valem nos dois modos. Elas são aplicadas **depois** da resposta do modelo, por isso o modelo não consegue desligá-las:

| Situação | Resultado |
|---|---|
| Pedido de reembolso / estorno | Encaminha (a IA nunca reembolsa) |
| Cliente pede atendente | Encaminha |
| Reclamação grave (saúde, higiene, ameaça legal) | Encaminha com prioridade urgente |
| Pedido errado | Registra reclamação (nota interna) + encaminha |
| Cancelamento | Encaminha (a IA não altera pedidos) |
| Atraso > 30 min além do previsto, ou status divergente | Encaminha |
| Pedido não encontrado | Pede o código; se continuar sem encontrar, encaminha |
| Sem informação na base | Encaminha |

Quando um atendente **assume** o ticket (ou simplesmente responde), a IA é pausada e não responde mais nada.
Se o atendente assumir enquanto a IA está processando, a resposta da IA é descartada.
Para a IA voltar a atender, use **Devolver para IA**.

## Arquitetura

```
backend/app/
  main.py              App FastAPI, WebSockets (/ws/admin, /ws/public/{n}), tratamento de erros
  config.py            Variáveis de ambiente (.env)
  database.py          Engine SQLAlchemy (cria o database MySQL se necessário)
  models.py            Ticket, Message, AIEvent, KnowledgeItem, MenuItem, Order
  schemas.py           Validação Pydantic
  seed.py              Dados do Restaurante Central
  realtime.py          Gerenciador de conexões WebSocket
  routers/             auth (login/usuários), tickets (admin), public (cliente), knowledge (base/cardápio/pedidos), dashboard
  services/
    ai_engine.py       Pipeline da IA + log de atividade + decisão
    classifier.py      Regras (modo demo + camada de segurança)
    tools.py           consultar_pedido, buscar_cardapio, buscar_base_conhecimento, registrar_reclamacao
    gemini_client.py   Cliente REST do Gemini
    broadcast.py       Publicação em tempo real
    auth.py            Senhas, sessões e permissões
    security.py        Cabeçalhos HTTP, limites por IP, normalização de contato
frontend/src/
  pages/               Dashboard, Inbox (3 colunas), ActivityPage, Knowledge, Orders, customer/*
  components/          AdminLayout, inbox/{TicketList,Conversation,AIPanel}, EventItem, ActivityFeed, ui
  lib/                 api.js (REST), socket.js (WebSocket com reconexão), theme.js (claro/escuro), format.js
  styles/              tokens.css (design tokens) + um arquivo por área
```

**Privacidade e segurança:** o cliente só acessa o próprio ticket informando o contato usado na abertura. A consulta é feita
por POST e o WebSocket se autentica na primeira mensagem, então nenhum dado pessoal vai na URL. Notas internas e eventos
da IA não são enviados ao cliente. O painel mostra só eventos, ferramentas, resultados e justificativas resumidas,
nunca o raciocínio interno do modelo.

## Login da área administrativa

Só usuários cadastrados entram em `/admin`. Toda a API administrativa (`/api/tickets`, `/api/knowledge`, `/api/orders`, `/api/dashboard`, `/api/users`…) e o WebSocket `/ws/admin` exigem login; o portal do cliente (`/api/public/*`) continua público, protegido pelo contato do ticket.

- **Primeiro administrador:** criado na primeira execução a partir de `ADMIN_EMAIL` / `ADMIN_PASSWORD` do `backend/.env` (só quando ainda não há usuários). Troque a senha após o 1º login (menu do usuário → *Alterar senha*).
- **Permissões:** `admin` (acesso total + tela *Usuários*) e `agente` (atende tickets, edita base, cardápio e pedidos).
- **Gestão:** em *Usuários*, o administrador cria contas, muda permissões, redefine senhas e desativa pessoas — quem é desativado perde o acesso na hora.
- **Segurança:** senhas com PBKDF2-SHA256 + salt; sessão por token aleatório (no banco só o hash), expira em `SESSION_HOURS` e é encerrada na hora ao desativar o usuário ou trocar a senha (inclusive o tempo real); bloqueio por conta e por IP após senhas erradas; mesma resposta (e mesmo tempo) para e-mail inexistente e senha errada; sempre há pelo menos um admin ativo. O nome do atendente nas mensagens vem do login.

## Segurança

Veja também o [SECURITY.md](SECURITY.md).

- **Segredos** só no `backend/.env` (ignorado pelo Git). A chave do Gemini nunca chega ao navegador.
- **Limites contra abuso** por IP nas rotas públicas (abrir ticket, consultar, enviar mensagem) e no login — protegem contra spam, enumeração de tickets e gasto com a API do Gemini. Ajustáveis no `.env` (`PUBLIC_*_PER_IP`, `LOGIN_FAILURES_PER_IP`; `0` desliga).
- **IA blindada:** o texto do cliente é tratado como dado, não como instrução; a saída do modelo é validada (formato, tamanho, campos) e respostas que prometem reembolso, estorno, cancelamento ou desconto são descartadas. A IA só revela um pedido se o contato do ticket for o mesmo do pedido.
- **Cabeçalhos HTTP de segurança** na API (`nosniff`, `X-Frame-Options`, CSP, `Referrer-Policy`, `no-store`) e **Content-Security-Policy** no build do frontend, sem scripts inline.
- **Erros** não expõem stack trace nem SQL; logs não registram chaves, senhas, tokens nem o conteúdo das consultas.

### Colocando em produção
1. Sirva tudo por **HTTPS** e defina `ENABLE_HSTS=true`.
2. `ENABLE_DOCS=false` para esconder `/docs` e `/openapi.json`.
3. Use um usuário do MySQL com senha e permissões só no database `helpia`.
4. `CORS_ORIGINS` com o domínio real do frontend.
5. Atrás de proxy reverso (nginx, Caddy, Cloudflare), rode o uvicorn com `--proxy-headers --forwarded-allow-ips=<ip do proxy>` para os limites por IP enxergarem o IP real. Os limites ficam em memória (por processo); com vários workers, limite também no proxy.
6. Publique o `frontend/dist` com os cabeçalhos `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` e a CSP também como cabeçalho, restringindo `connect-src` ao seu domínio (`wss://seu-dominio`).

**Limitações conhecidas (próximos passos):** o sistema de pedidos é simulado; o token do painel fica no `localStorage` (mitigado pela CSP; cookie `HttpOnly` seria o próximo passo).
