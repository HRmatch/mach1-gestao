-- Compatibilidade com proteção contra DELETE sem WHERE.
begin;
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
  foreach k in array v_keys loop
    delete from mach1.records r where r.module=k;
    insert into mach1.records(module,id,position,payload)
    select k, x.value->>'id', (x.ordinality-1)::integer, x.value
      from jsonb_array_elements(p_data->k) with ordinality as x(value,ordinality);
  end loop;
  select jsonb_object_agg(m,jsonb_array_length(p_data->m)) into v_counts from unnest(v_keys) m;
  update mach1.state set revision=v_rev+1,updated_at=now() where singleton;
  insert into mach1.audit(revision,request_id,actor_id,counts) values(v_rev+1,p_request,v_uid,v_counts);
  return jsonb_build_object('revision',(v_rev+1)::text);
end; $$;
revoke all on function public.mach1_save(text,jsonb,uuid) from public, anon;
grant execute on function public.mach1_save(text,jsonb,uuid) to authenticated;
commit;
