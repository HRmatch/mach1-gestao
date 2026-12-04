-- Mach1 Gestão 2.0 | Execute uma vez em um projeto Supabase novo.
-- Não contém dados de clientes nem senhas. Cadastro de usuários: ver README.
begin;
create schema if not exists mach1;
revoke all on schema mach1 from public, anon, authenticated;
create table if not exists mach1.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists mach1.state (
  singleton boolean primary key default true check(singleton),
  revision bigint not null default 0 check(revision >= 0),
  updated_at timestamptz not null default now()
);
insert into mach1.state(singleton) values(true) on conflict do nothing;
create table if not exists mach1.records (
  module text not null check(module in ('orcamentos','produtos','lancamentos','fechamentos','despesasFixas')),
  id text not null check(length(id) between 1 and 200),
  position integer not null check(position>=0),
  payload jsonb not null check(jsonb_typeof(payload)='object' and payload->>'id'=id),
  primary key(module,id), unique(module,position)
);
create index if not exists mach1_records_numero_idx on mach1.records ((payload->>'numero')) where module='orcamentos';
create table if not exists mach1.audit (
  revision bigint primary key,
  request_id uuid not null unique,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  counts jsonb not null
);
alter table mach1.members enable row level security;
alter table mach1.state enable row level security;
alter table mach1.records enable row level security;
alter table mach1.audit enable row level security;
revoke all on all tables in schema mach1 from public, anon, authenticated;
-- No permissive direct table policies: access is exclusively through validated RPCs.
create or replace function mach1.require_member() returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists(select 1 from mach1.members m where m.user_id=v_uid and m.enabled) then
    raise exception 'Acesso não autorizado.' using errcode='42501';
  end if;
  return v_uid;
end; $$;
revoke all on function mach1.require_member() from public, anon, authenticated;
create or replace function mach1.nonnegative(v jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v)='number' then (v::text)::numeric between 0 and 1000000000000 else false end;
$$;
create or replace function mach1.validate_data(p_data jsonb) returns void
language plpgsql set search_path = '' as $$
declare k text; r jsonb; i jsonb; n numeric; v_keys text[] := array['orcamentos','produtos','lancamentos','fechamentos','despesasFixas'];
begin
  if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>10000000 then
    raise exception 'Dados inválidos ou tamanho máximo excedido.' using errcode='22023';
  end if;
  foreach k in array v_keys loop
    if jsonb_typeof(p_data->k) is distinct from 'array' then raise exception 'Coleção inválida: %',k using errcode='22023'; end if;
    if jsonb_array_length(p_data->k)>10000 then raise exception 'Limite de registros: %',k using errcode='22023'; end if;
    if exists (select 1 from jsonb_array_elements(p_data->k) x group by x->>'id' having count(*)>1) then raise exception 'ID duplicado: %',k using errcode='22023'; end if;
    for r in select value from jsonb_array_elements(p_data->k) loop
      if jsonb_typeof(r) is distinct from 'object' or jsonb_typeof(r->'id') is distinct from 'string' or length(r->>'id') not between 1 and 200 or octet_length(r::text)>200000 then
        raise exception 'Registro inválido: %',k using errcode='22023';
      end if;
      case k
        when 'orcamentos' then
          if not mach1.nonnegative(r->'numero') then raise exception 'Número de OS inválido.' using errcode='22023'; end if;
          n := (r->>'numero')::numeric;
          if n<1 or n<>trunc(n) or jsonb_typeof(r->'cliente') is distinct from 'string' or coalesce(r->>'status','') not in ('Pendente','Aprovado','Concluido','Recusado') or jsonb_typeof(r->'itens') is distinct from 'array' or not mach1.nonnegative(coalesce(r->'desconto','0'::jsonb)) then
            raise exception 'Orçamento/OS inválido.' using errcode='22023';
          end if;
          for i in select value from jsonb_array_elements(r->'itens') loop
            if jsonb_typeof(i) is distinct from 'object' or jsonb_typeof(i->'nome') is distinct from 'string' or not mach1.nonnegative(i->'qtd') or not mach1.nonnegative(i->'valor') then raise exception 'Item de OS inválido.' using errcode='22023'; end if;
            if (i->>'qtd')::numeric<=0 then raise exception 'Quantidade deve ser positiva.' using errcode='22023'; end if;
          end loop;
        when 'produtos' then
          if jsonb_typeof(r->'nome') is distinct from 'string' or not mach1.nonnegative(r->'qtd') or not mach1.nonnegative(coalesce(r->'minimo','0'::jsonb)) or not mach1.nonnegative(coalesce(r->'custo','0'::jsonb)) or not mach1.nonnegative(coalesce(r->'margem','0'::jsonb)) then raise exception 'Produto ou estoque inválido.' using errcode='22023'; end if;
        when 'lancamentos' then
          if jsonb_typeof(r->'descricao') is distinct from 'string' or not mach1.nonnegative(r->'valor') or coalesce(r->>'tipo','') not in ('pagar','receber') or coalesce(r->>'status','') not in ('Pago','Pendente') or coalesce(r->>'vencimento','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Lançamento inválido.' using errcode='22023'; end if;
          perform (r->>'vencimento')::date;
        when 'despesasFixas' then
          if jsonb_typeof(r->'descricao') is distinct from 'string' or not mach1.nonnegative(r->'valor') or not mach1.nonnegative(coalesce(r->'quantidade','1'::jsonb)) then raise exception 'Despesa fixa inválida.' using errcode='22023'; end if;
        when 'fechamentos' then
          if coalesce(r->>'mes','') !~ '^\d{4}-(0[1-9]|1[0-2])$' or not mach1.nonnegative(r->'entradas') or not mach1.nonnegative(r->'saidas') then raise exception 'Fechamento inválido.' using errcode='22023'; end if;
        else null;
      end case;
    end loop;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_data->'orcamentos') x group by (x->>'numero')::numeric having count(*)>1) then raise exception 'Número de OS duplicado.' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(p_data->'fechamentos') x group by x->>'mes' having count(*)>1) then raise exception 'Fechamento mensal duplicado.' using errcode='22023'; end if;
end; $$;
revoke all on function mach1.nonnegative(jsonb), mach1.validate_data(jsonb) from public, anon, authenticated;

create or replace function public.mach1_load() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid; v_result jsonb;
begin
  v_uid := mach1.require_member();
  select jsonb_build_object('revision',s.revision::text,'data',
    (select jsonb_object_agg(k,coalesce((select jsonb_agg(r.payload order by r.position) from mach1.records r where r.module=k),'[]'::jsonb))
     from unnest(array['orcamentos','produtos','lancamentos','fechamentos','despesasFixas']) k))
  into v_result from mach1.state s where s.singleton;
  return v_result;
end; $$;

create or replace function public.mach1_save(p_expected text,p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_rev bigint; v_prev bigint; v_prev_actor uuid; k text;
        v_keys text[] := array['orcamentos','produtos','lancamentos','fechamentos','despesasFixas']; v_counts jsonb;
begin
  v_uid := mach1.require_member();
  if p_request is null or p_expected is null then raise exception 'Requisição inválida.' using errcode='22023'; end if;
  select revision into v_rev from mach1.state where singleton for update;
  -- Recheck membership after obtaining the lock, before any writes.
  v_uid := mach1.require_member();
  select revision,actor_id into v_prev,v_prev_actor from mach1.audit where request_id=p_request;
  if found then
    if v_prev_actor=v_uid and v_prev=v_rev then return jsonb_build_object('revision',v_rev::text); end if;
    return jsonb_build_object('conflict',true,'revision',v_rev::text);
  end if;
  if p_expected<>v_rev::text then return jsonb_build_object('conflict',true,'revision',v_rev::text); end if;
  perform mach1.validate_data(p_data);
  -- Atomic replace of the five collections; rollback automatically on any error.
  -- Only current rows are kept; audit records retain actor/time/counts, not a full historical backup.
  delete from mach1.records;
  foreach k in array v_keys loop
    insert into mach1.records(module,id,position,payload)
    select k, x.value->>'id', (x.ordinality-1)::integer, x.value
      from jsonb_array_elements(p_data->k) with ordinality as x(value,ordinality);
  end loop;
  select jsonb_object_agg(m,jsonb_array_length(p_data->m)) into v_counts from unnest(v_keys) m;
  update mach1.state set revision=v_rev+1,updated_at=now() where singleton;
  insert into mach1.audit(revision,request_id,actor_id,counts) values(v_rev+1,p_request,v_uid,v_counts);
  return jsonb_build_object('revision',(v_rev+1)::text);
end; $$;
-- PostgreSQL grants EXECUTE to PUBLIC by default: remove it explicitly.
revoke all on function public.mach1_load(), public.mach1_save(text,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.mach1_load(), public.mach1_save(text,jsonb,uuid) to authenticated;
commit;
