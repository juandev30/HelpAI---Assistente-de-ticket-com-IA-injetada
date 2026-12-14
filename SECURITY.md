# Segurança

## Reportando uma vulnerabilidade

Encontrou uma falha de segurança? **Não abra uma issue pública.** Use o recurso
[*Report a vulnerability*](../../security/advisories/new) do GitHub (aba **Security**)
para enviar o relato em privado. Inclua os passos para reproduzir e o impacto esperado.

## Boas práticas para quem for rodar o projeto

- **Segredos ficam só no `backend/.env`**, que é ignorado pelo Git. Use o
  `backend/.env.example` como modelo e nunca faça commit de chaves, senhas ou tokens.
- **A chave do Gemini nunca vai para o frontend**: todas as chamadas à IA são feitas
  pelo backend.
- **Troque a senha do administrador inicial** logo após o primeiro login
  (menu do usuário → *Alterar senha*) e crie contas individuais para cada atendente.
- **Em produção**:
  - sirva o sistema por **HTTPS** (o token de sessão trafega no cabeçalho `Authorization`);
  - use um usuário do MySQL **com senha e permissões mínimas** (não use `root` sem senha);
  - restrinja `CORS_ORIGINS` ao domínio real do frontend;
  - desative a documentação interativa da API (`ENABLE_DOCS=false`);
  - mantenha as dependências atualizadas (o repositório tem Dependabot e auditoria no CI).

## O que já está implementado

- Senhas com PBKDF2-SHA256 + salt; sessões com token aleatório (no banco fica só o hash),
  expiração configurável e revogação ao desativar usuários ou trocar senha.
- Bloqueio temporário após tentativas de login erradas e limites de uso nas rotas públicas.
- Toda a API administrativa e o WebSocket do painel exigem login; usuários só são
  gerenciados por administradores.
- Portal do cliente: cada cliente só acessa o próprio ticket, confirmando o contato usado
  na abertura (enviado no corpo da requisição, nunca na URL).
- Regras determinísticas de segurança da IA que o modelo não pode anular (reembolsos,
  reclamações graves e pedidos de atendimento humano sempre vão para uma pessoa).
- Cabeçalhos de segurança HTTP e Content-Security-Policy no frontend de produção.
