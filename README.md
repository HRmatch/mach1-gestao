# MACH1 GESTÃO — versão 2.0

Aplicação web independente do Google Apps Script. Frontend responsivo com os sete módulos existentes, autenticação por e-mail/senha via Supabase Auth e persistência compartilhada no PostgreSQL. Não é necessário servidor Node permanentemente ligado: Node/Vite é usado para a compilação; o Supabase fornece Auth e RPC no servidor.

**Estado:** ambiente de homologação Mach1 no Supabase (São Paulo), com migração SQL aplicada. O repositório público contém apenas código; utilize dados fictícios. O build e a autenticação real ainda exigem validação. A interface React compilada da versão anterior foi preservada em `public/assets/workshop.js`.

## 1. Criar o projeto Supabase

1. Entre em https://supabase.com/dashboard e clique em **New project**.
2. Escolha a organização e nome `mach1-gestao`, região próxima aos usuários (São Paulo, se disponível) e uma senha forte para o banco. Guarde-a em gerenciador de senhas. Ela **não** é a senha do sistema.
3. Em **SQL Editor > New query**, cole o conteúdo integral de `supabase/migrations/001_mach1.sql` e clique em **Run**. Execute em projeto novo, sem modificar o banco antigo. O script cria o schema privado, tabelas, funções, controle de acesso e histórico.
4. Confira a resposta de sucesso; em Table Editor, selecione o schema `mach1` para ver `members`, `state`, `records` e `audit`. Se não estiver disponível nessa interface, consulte pelo SQL Editor. Não adicione `mach1` aos schemas expostos da Data API. Mantenha `public` exposto para as duas RPCs.
5. Confira que RLS está ativado em todas as tabelas (SQL de verificação abaixo). Não crie políticas permissivas: a aplicação acessa dados exclusivamente pelas duas funções autorizadas.

```sql
select schemaname, tablename, rowsecurity from pg_tables where schemaname='mach1';
```

## 2. Criar os usuários sem cadastro público

Em **Authentication > Sign In / Providers** (a localização pode variar com a interface), deixe o provedor Email habilitado e desative **Allow new users to sign up** / permitir novos cadastros. Desative provedores não utilizados. Mantenha confirmação de e-mail e defina política de senha forte (recomendado mínimo 12 caracteres). Não habilite Google OAuth.

Em **Authentication > Users > Add user > Create new user**, crie cada conta manualmente, usando seu e-mail e senha forte individual. Use a confirmação administrativa somente depois de confirmar que o endereço pertence ao usuário correto. Não há tela pública de criar conta. Distribua as credenciais por meio seguro. O endereço pode ser Gmail, corporativo ou qualquer outro: não precisa usar login Google.

**Importante:** criar um usuário no Auth não dá acesso ao banco da Mach1. Abra `supabase/02_authorize_users.sql`, substitua os três endereços de exemplo pelos e-mails escolhidos (as três contas usadas na versão anterior, se desejar) e execute no SQL Editor. O segundo SELECT deve listar somente os usuários efetivamente autorizados. Não coloque os endereços reais no repositório público. Usuários autorizados têm o mesmo perfil de acesso à oficina nesta versão.

Para bloquear alguém, use `update mach1.members set enabled=false where user_id=...` com o UUID correto. Para reativar, use `enabled=true`. Isso bloqueia novas chamadas RPC mesmo se o token antigo ainda existir. Uma sessão que já recebeu dados poderá continuar exibindo a cópia em memória até sair/recarregar; revogação não apaga dados já vistos. Para revogar permanentemente, remova a associação e desabilite/remova o usuário no Auth conforme necessário. Não confunda usuários da aplicação com administradores do painel Supabase.

### Senha esquecida

Sem recuperação pública nesta versão: contate o administrador. Opcionalmente, use o script `scripts/manage-users.mjs` após `npm install`. Em um terminal privado, configure `SUPABASE_URL` e `SUPABASE_ADMIN_KEY` (chave **secret** ou legado **service_role** obtida no painel) como variáveis de ambiente, preferencialmente por um gerenciador de segredos ou prompt seguro, sem inserir a chave no histórico do shell. Execute `node scripts/manage-users.mjs reset email@dominio` ou `create email@dominio`. O script gera senha aleatória forte e a exibe somente no terminal; entregue por canal seguro, limpe a variável e o terminal. Não use esse script no navegador ou CI; não registre saídas com senhas. A criação ainda requer a liberação do UUID em `mach1.members`. Uma alteração de senha não substitui a revogação da associação.

## 3. Obter os dois parâmetros públicos

No painel Supabase, clique em **Connect** ou procure **Project Settings > API Keys / Data API**. Copie:

- Project URL: `https://<project-ref>.supabase.co`
- Publishable key: inicia por `sb_publishable_` (ou a chave legada `anon`, se necessário).

Nunca use a `service_role`, chave `sb_secret_`, senha de banco ou string de conexão no frontend. A chave publishable é pública por design; quem protege o conteúdo são a autenticação e as permissões do PostgreSQL, não a ocultação dessa chave.

## 4. Executar localmente (Windows, macOS, Linux)

Instale Node.js 22 LTS (22.12 ou superior) e Git. Na pasta que contém o `package.json`:

```bash
npm install
```

Copie `.env.example` para `.env.local`. No PowerShell: `Copy-Item .env.example .env.local`. Em macOS/Linux: `cp .env.example .env.local`. Edite **somente** `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_SUA_CHAVE
```

Substitua os valores de exemplo. `.env.local` está no `.gitignore`. O build rejeita configurações ausentes e chaves privilegiadas identificáveis. Execute:

```bash
npm run dev
```

Abra a URL indicada no terminal, usualmente http://127.0.0.1:5173. Use um dos usuários criados no Supabase. Para testar a compilação de produção:

```bash
npm run check
npm run build
npm run preview
```

A compilação coloca os arquivos em `dist/`. Depois do primeiro `npm install`, versione também o `package-lock.json` gerado; depois pode usar `npm ci` para instalações reproduzíveis. O lock não está neste ZIP porque a rede npm estava indisponível no ambiente de preparação.

## 5. Publicar no GitHub Pages (somente homologação)

O repositório `HRmatch/mach1-gestao` é público. Não inclua dados de clientes, backups, senhas ou chaves administrativas. Em Settings → Pages → Build and deployment → Source, selecione **GitHub Actions**. O workflow `deploy.yml` usa a configuração publicável do projeto Supabase, roda testes, compila e publica `dist/`. O endereço esperado é https://hrmatch.github.io/mach1-gestao/ . Execute manualmente pelo menu Actions se necessário.

O GitHub Pages é destinado aqui somente à validação técnica não comercial, com dados fictícios. Para uso operacional, migre para hospedagem apropriada e configure domínio HTTPS. O arquivo `_headers` se aplica ao Cloudflare, não ao GitHub Pages. Em Authentication → URL Configuration, configure a Site URL com a URL final. Desabilite cadastros públicos e acessos anônimos. O login por senha não depende de OAuth Google.

## 6. Migrar a planilha antiga

- Abra o sistema Google Apps Script usando uma conta que ainda tenha acesso, confirme que todos os dados estão gravados e use **Backup e migração > Baixar backup JSON**. Este arquivo contém dados reais: não o publique no GitHub, não compartilhe por canais públicos.
- Suspenda novas gravações no sistema antigo durante a migração. Guarde o backup original em local protegido.
- No novo sistema, entre com usuário autorizado e confira que todos os módulos estão vazios. No menu **Backup e migração > Restaurar backup JSON**, selecione a cópia. Confira a contagem de registros e confirme apenas se for a base correta. Espere a confirmação `Salvo no Supabase`. A restauração substitui o estado compartilhado; não é uma mesclagem. Não restaure sobre dados novos sem gerar backup antes.
- Recarregue; confira as contagens, OS, peças, contas, fechamento e totais. Compare com o sistema antigo. Se houver rejeição de registro por validação, não tente editar diretamente o banco: revise o backup em ambiente de testes. Não copie os registros de todas as revisões das antigas abas Google Sheets; use apenas o backup do estado atual.
- Depois de validar, passe a usar exclusivamente a versão Supabase. Mantenha backups regulares e verifique o plano de retenção/backups do projeto Supabase.

## 7. Arquitetura e segurança

| Componente | Responsabilidade |
| --- | --- |
| `index.html`, `src/login.css` | Tela de login própria, temas claro/escuro, área de sessão |
| `src/main.js` | Integração Supabase Auth e RPC, sessão, logout, carregamento do sistema |
| `src/sync.js` | Fila serial, controle de revisão e recuperação de alterações |
| `public/assets/workshop.js` | Interface React compilada reaproveitada do HTML v1.2 |
| `public/assets/mach1.css` | Estilo responsivo dos módulos anteriores |
| `supabase/migrations/001_mach1.sql` | Schema e lógica transacional no servidor |
| `supabase/02_authorize_users.sql` | Liberação manual de contas por UUID do Auth |
| `supabase/03_admin_queries.sql` | Consultas administrativas |
| `supabase/tests/security_smoke.sql` | Testes SQL com rollback, para projeto de testes |

### Modelo de dados

- `auth.users`: identidades e senhas gerenciadas pelo Supabase Auth (nunca senhas em tabelas Mach1).
- `mach1.members`: usuários permitidos, por UUID, com revogação.
- `mach1.records`: um registro por entidade (módulo, ID, ordem, payload JSONB); as cinco coleções são `orcamentos`, `produtos`, `lancamentos`, `fechamentos`, `despesasFixas`. Dashboard e clientes são derivados, conforme a interface anterior. É uma modelagem híbrida transitória, não totalmente relacional: evita alterar os contratos existentes. Consultas SQL exemplos em `03_admin_queries.sql`. Não há tabela de clientes separada nesta versão.
- `mach1.state`: revisão única da base, incrementada a cada commit.
- `mach1.audit`: revisão, identificador idempotente, usuário, data/hora e contagens; não é backup histórico de cada campo.

As funções `public.mach1_load()` e `public.mach1_save(...)` verificam `auth.uid()` e `members` no servidor. São `SECURITY DEFINER` com `search_path` vazio, permissões `EXECUTE` apenas para `authenticated`, e acesso direto às tabelas privadas revogado. Todas as tabelas têm RLS. Não use uma política aberta de SELECT/UPDATE/INSERT. `mach1_save` bloqueia a linha de revisão, valida coleções e IDs, números duplicados, estoque, valores e datas, grava todas as coleções atomicamente, registra auditoria e confirma a nova revisão. Uma falha reverte a transação. Um pedido repetido após queda de internet usa o mesmo ID e não duplica a revisão. A fila do cliente não sobrescreve o estado de outra sessão silenciosamente.

**Limites assumidos:** até 10 mil registros por coleção e 10 MB de JSON por gravação. O sistema ainda transmite o estado inteiro para cada atualização e substitui os registros dentro de uma transação, apropriado para a validação inicial de uma oficina pequena. Para maior escala e edição de vários registros em paralelo, evoluir para CRUD relacional por entidade, políticas por perfil, lançamentos de estoque imutáveis e validação específica de transições OS/financeiro no servidor. As regras operacionais existentes foram preservadas na interface; as validações SQL são básicas, não uma auditoria completa de todas as invariantes contábeis. Não há mesclagem automática nem atualização realtime: ao detectar conflito, baixe o JSON das suas alterações, recarregue a base e reaplique apenas as alterações necessárias; restaurar o JSON inteiro pode apagar mudanças de outro usuário. Não há suporte offline: dados não confirmados ficam em memória e podem ser perdidos ao fechar a página. Sessões ficam no `sessionStorage` da aba; a preferência de tema fica no `localStorage`. Sem MFA na aplicação nesta versão; habilite MFA na conta administrativa Supabase e GitHub. Antes de ampliar o uso, implemente MFA para usuários, políticas de sessão e revisão de segurança.

## 8. Homologação antes de uso real

Use projeto e usuários de teste, sem dados pessoais reais. Execute `npm run check` e `npm run build`; no SQL Editor, execute `supabase/tests/security_smoke.sql` somente no projeto de teste (simula claims e reverte writes). Verifique adicionalmente com o Auth e API reais:

1. Usuário inexistente/senha errada não entra; nenhuma requisição de dados anônima retorna registros.
2. Usuário criado no Auth mas não liberado em `members` não lê ou grava. Conta liberada entra, sai e recarrega. Revogar usuário impede a próxima RPC.
3. Cadastrar produto, orçamento, aprovar e concluir OS; conferir baixa do estoque, conta a receber, estorno/reabertura, pagamento, exclusão e histórico. Testar quantidades insuficientes, duplicidades e valores inválidos. Verificar impressão/WhatsApp e calendário.
4. Testar despesa fixa e fechamento mensal; comparar dashboard e clientes com os registros.
5. Abrir duas sessões com usuários distintos, editar a partir da mesma revisão. A segunda gravação deve ser recusada e permitir recuperação manual, sem substituir silenciosamente a primeira.
6. Simular rede interrompida no momento de salvar, restaurar a conexão e repetir; conferir ausência de gravação duplicada. Fechar aba com alteração pendente deve disparar aviso, se permitido pelo navegador.
7. Importar um backup fictício e confirmar persistência depois de recarregar. Revisar auditoria, recuperação e permissões. Testar celular, modo escuro, impressão e acessibilidade.
8. Verificar backups/retensão, chaves, autenticação, permissões, LGPD e configurar domínio HTTPS. Só migrar dados reais após aceite.

Teste local opcional de navegador: `pip install playwright` + Chromium, `python tests/browser-smoke.py` (configure `CHROMIUM_PATH` se necessário). O teste usa mock; não testa rede, SDK real, PostgreSQL ou políticas do projeto. Consulte `docs/VALIDACAO.md`.

## Referências oficiais

- Supabase Auth: https://supabase.com/docs/guides/auth/passwords
- Configurações Auth: https://supabase.com/docs/guides/auth/general-configuration
- Chaves: https://supabase.com/docs/guides/getting-started/api-keys
- Funções PostgreSQL: https://supabase.com/docs/guides/database/functions
- Segurança: https://supabase.com/docs/guides/security/production-checklist
- Cloudflare Pages + Git: https://developers.cloudflare.com/pages/get-started/git-integration/
- Build Cloudflare: https://developers.cloudflare.com/pages/configuration/build-configuration/
