# Registro de validação — Mach1 v2.0

## Executado no ambiente local

- `node --check` nos módulos novos e no bundle React reaproveitado: aprovado.
- `npm run check`: seis testes unitários da fila de sincronização aprovados. Ordem de chaves JSONB, fila concorrente, repetição idempotente, conflito, cancelamento e cópias de estado.
- `python tests/browser-smoke.py`: aprovado com Supabase simulado. Senha inválida, usuário autenticado mas não autorizado, acesso permitido, navegação pelos sete módulos, envio simulado pelo adaptador, nova sessão com recuperação da base, saída, alternância de tema e largura de 390 px sem overflow. Não houve erros JS no cenário executado. A gravação simulada foi disparada pelo adaptador, não pelo formulário de estoque.
- Capturas `login-desktop.png`, `login-mobile.png`, `login-mobile-outro-tema.png`, `sistema-desktop.png` mostram a interface com dados fictícios ou vazios. Fontes externas não foram carregadas no teste.

## Não executado

- Instalação real do SDK npm e compilação Vite: DNS/rede do registro npm indisponível. Não foi gerado lockfile nem `dist/`.
- Instalação/migração SQL em um PostgreSQL real, testes reais de JWT/RLS, login Supabase, políticas de sessão e concorrência no PostgreSQL: projeto não fornecido/provisionado. O script de teste SQL foi fornecido para homologação.
- Todos os fluxos de negócio do formulário de OS/estoque/financeiro, testes de segurança de produção e migração de dados reais: pendentes.

Não confundir validação com mock com homologação de produção. A versão 2.0 reaproveita os módulos compilados v1.2 e não garante que os problemas de negócio anteriores tenham sido todos resolvidos. Execute o checklist do README antes de usar na oficina.
