-- Consultas administrativas no SQL Editor; não são endpoints públicos.
select revision,updated_at from mach1.state;
select module,count(*) from mach1.records group by module order by module;
select payload->>'numero' as numero,payload->>'cliente' as cliente,payload->>'status' as status,payload->>'criadoEm' as data from mach1.records where module='orcamentos' order by (payload->>'numero')::numeric desc;
select payload->>'nome' as produto,(payload->>'qtd')::numeric as quantidade,(payload->>'custo')::numeric as custo from mach1.records where module='produtos' order by produto;
select payload->>'descricao' as descricao,payload->>'tipo' as tipo,payload->>'status' as status,(payload->>'valor')::numeric as valor,payload->>'vencimento' as vencimento from mach1.records where module='lancamentos' order by vencimento;
select a.revision,a.created_at,u.email,a.counts from mach1.audit a left join auth.users u on u.id=a.actor_id order by a.revision desc limit 100;
