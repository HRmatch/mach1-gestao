export const MODULES = ['orcamentos','produtos','lancamentos','fechamentos','despesasFixas'];
export const emptyState = () => Object.fromEntries(MODULES.map(k => [k, []]));
// JSONB can reorder keys; compare the content, not insertion order.
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export function snapshot(value) {
  if (!value || MODULES.some(k => !Array.isArray(value[k]))) throw new Error('Formato de dados inválido.');
  return JSON.parse(JSON.stringify(Object.fromEntries(MODULES.map(k => [k,value[k]]))));
}
export function makeSync({save, notify = ()=>{}, uuid = ()=>crypto.randomUUID()}) {
  let revision, confirmed, desired, inFlight = null, failed = null, stopped = false, running = false;
  function report(kind,message) { notify({kind,message,dirty:dirty(),busy:running,canRetry:failed?.kind==='retry'}); }
  function dirty() { return !!inFlight || (desired !== undefined && canonical(desired)!==canonical(confirmed)); }
  function initialize(result) { revision=String(result.revision); confirmed=snapshot(result.data); desired=confirmed; report('ok','Conectado · dados atualizados'); }
  function enqueue(data) { if(stopped) return; desired=snapshot(data); if(!failed) void pump(); }
  async function pump() {
    if(running || stopped || failed || !dirty()) return;
    if(!inFlight) inFlight={data:desired,expected:revision,id:uuid()};
    running=true; report('busy','Salvando no Supabase…');
    try {
      const result = await save(inFlight.expected,inFlight.data,inFlight.id);
      if(stopped) return;
      if(result?.conflict) {
        failed={kind:'conflict'}; report('error','Conflito: outro usuário gravou antes. Gere uma cópia PDF dos dados locais antes de atualizar.');
        return;
      }
      if(result?.revision===undefined) throw new Error('Resposta inválida do servidor.');
      revision=String(result.revision); confirmed=inFlight.data; inFlight=null;
      report('ok','Salvo no Supabase · '+new Date().toLocaleTimeString('pt-BR'));
    } catch(error) {
      if(stopped) return;
      failed={kind:'retry'}; report('error','Não foi possível confirmar o salvamento. Repita a operação ou gere uma cópia PDF dos dados locais.');
    } finally { running=false; if(!stopped) { if(failed) report('error',failed.kind==='conflict'?'Conflito: gere uma cópia PDF dos dados locais antes de atualizar.':'Falha ao salvar. Repita ou gere uma cópia PDF dos dados locais.'); else if(dirty()) void pump(); else report('ok','Salvo no Supabase · '+new Date().toLocaleTimeString('pt-BR')); } }
  }
  function retry(){ if(failed?.kind==='retry'){failed=null;void pump();} }
  function stop(){stopped=true;}
  return {initialize,enqueue,retry,stop,dirty,busy:()=>running,getData:()=>desired,getRevision:()=>revision};
}
