-- Execute APENAS em projeto de testes, depois de 001_mach1.sql e 02_authorize_users.sql.
-- Todos os writes são revertidos ao final. Simula claims de Auth via SQL Editor (não é teste real de JWT).
begin;
select set_config('mach1.test_member',coalesce((select user_id::text from mach1.members where enabled limit 1),''),true);
do $$begin if current_setting('mach1.test_member')='' then raise exception 'Crie e autorize um usuário antes do teste'; end if; end$$;
set local role anon;
do $$begin
  begin perform public.mach1_load(); raise exception 'FALHA: anônimo leu os dados';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
do $$begin
  begin perform public.mach1_load(); raise exception 'FALHA: usuário sem autorização leu os dados';
  exception when insufficient_privilege then null; end;
  begin perform public.mach1_save('0','{}'::jsonb,gen_random_uuid()); raise exception 'FALHA: usuário sem autorização gravou dados';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
select set_config('request.jwt.claim.sub',current_setting('mach1.test_member'),true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('mach1.test_member'),'role','authenticated')::text,true);
set local role authenticated;
do $$declare current_data jsonb; saved jsonb; invalid jsonb; req uuid:=gen_random_uuid(); old_rev text; begin
  current_data:=public.mach1_load(); old_rev:=current_data->>'revision';
  if current_data->'data' is null then raise exception 'FALHA: retorno de leitura'; end if;
  if (public.mach1_save('-1',current_data->'data',gen_random_uuid())->>'conflict') is distinct from 'true' then raise exception 'FALHA: não detectou conflito'; end if;
  invalid:=jsonb_set(current_data->'data','{produtos}','[{"id":"invalid-test","nome":"Teste","qtd":-1}]'::jsonb);
  begin perform public.mach1_save(old_rev,invalid,gen_random_uuid()); raise exception 'FALHA: estoque negativo aceito';
  exception when invalid_parameter_value then null; end;
  if (public.mach1_load()->>'revision') is distinct from old_rev then raise exception 'FALHA: erro alterou revisão'; end if;
  saved:=public.mach1_save(old_rev,current_data->'data',req);
  if (saved->>'revision') is distinct from ((old_rev::bigint+1)::text) then raise exception 'FALHA: gravação não avançou'; end if;
  if (public.mach1_save(old_rev,current_data->'data',req)->>'revision') is distinct from (saved->>'revision') then raise exception 'FALHA: retry não idempotente'; end if;
  if (public.mach1_load()->'data') is distinct from (current_data->'data') then raise exception 'FALHA: conteúdo alterado'; end if;
  begin execute 'select count(*) from mach1.records'; raise exception 'FALHA: tabela diretamente acessível';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS: usuário autorizado, bloqueio, revisão, validação, repetição e isolamento de tabela.';
end$$;
reset role;
rollback;
