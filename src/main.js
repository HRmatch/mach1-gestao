import { createClient } from '@supabase/supabase-js';
import { makeSync, snapshot } from './sync.js';
import { installPdfUI } from './pdf-ui.js';

const $ = id => document.getElementById(id);
const form=$('login-form'), password=$('password'), gateway=$('gateway'), workspace=$('workspace');
let client, sync, activeUser=null, opening=false, generation=0, authBusy=false, sessionToken=null, sessionUser=null;
const url=(import.meta.env.VITE_SUPABASE_URL||'').trim();
const key=(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||'').trim();
const release=import.meta.env.VITE_MACH1_RELEASE||'dev';
const storageKey='mach1-auth-v2-'+(url.split('/')[2]||'local');
const volatileStorage=new Map();
const authStorage={
  getItem(k){try{return sessionStorage.getItem(k)??volatileStorage.get(k)??null;}catch{return volatileStorage.get(k)??null;}},
  setItem(k,v){volatileStorage.set(k,v);try{sessionStorage.setItem(k,v);}catch{}},
  removeItem(k){volatileStorage.delete(k);try{sessionStorage.removeItem(k);}catch{}}
};
function resetAccess(){
  for(const suffix of ['', '-code-verifier','-user'])authStorage.removeItem(storageKey+suffix);
  const target=new URL(location.href);target.searchParams.set('v',release);target.searchParams.set('reset',String(Date.now()));location.replace(target.href);
}
const reset=document.createElement('button');
reset.type='button';reset.textContent='Reiniciar acesso';reset.className='help';reset.style.cssText='display:block;text-decoration:underline;cursor:pointer;background:transparent;border:0;text-align:left';
reset.addEventListener('click',resetAccess);$('auth-message').after(reset);
const versionLabel=document.querySelector('.gateway-footer span');
if(versionLabel)versionLabel.textContent='V2.0 · '+release.slice(0,8);
async function checkRelease(){
  if(release==='dev'||location.protocol!=='https:')return false;
  try{
    const manifest=new URL('./version.json',document.baseURI);
    const response=await timedFetch(manifest.href,{cache:'no-store'});
    if(!response.ok)return false;
    const {version}=await response.json();
    if(!/^[a-f0-9]{40}$/.test(version)||version===release)return false;
    const target=new URL(location.href);
    if(target.searchParams.get('v')===version)return false;
    target.searchParams.set('v',version);location.replace(target.href);return true;
  }catch{return false;}
}
function message(text='',error=false){$('auth-message').textContent=text;$('auth-message').dataset.error=String(error);}
function formBusy(b){$('login-button').disabled=b;$('email').disabled=b;password.disabled=b;}
function validConfig(){
  if(!url || !key || url.includes('SEU-PROJETO') || key.includes('SUBSTITUA') || key.startsWith('sb_secret_')) return false;
  try { const u=new URL(url); if(u.protocol!=='https:' && !['localhost','127.0.0.1'].includes(u.hostname)) return false; }
  catch {return false;}
  // Refuse a legacy service_role JWT if accidentally pasted into the browser config.
  if(key.split('.').length===3){try{let payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role!=='anon')return false;}catch{return false;}}
  else if(!key.startsWith('sb_publishable_')) return false;
  return true;
}
$('theme-toggle').addEventListener('click',()=>{let t=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=t;try{localStorage.setItem('mach1-theme',t);}catch{}});
$('show-password').addEventListener('click',()=>{let show=password.type==='password';password.type=show?'text':'password';$('show-password').textContent=show?'Ocultar':'Mostrar';$('show-password').setAttribute('aria-pressed',String(show));$('show-password').setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha');});
function setCloud({kind,message:msg,dirty,busy,canRetry}){ $('sync').textContent=msg;$('sync').dataset.kind=kind;$('recover-data').hidden=!dirty;$('retry-save').hidden=!canRetry;$('reload-data').disabled=busy;$('logout').disabled=busy; }
const pdfUI=installPdfUI({getData:()=>sync?.getData(),isDirty:()=>!!sync?.dirty()});
function backup(){try{pdfUI.recovery();}catch{alert('Não foi possível gerar a cópia em PDF. Mantenha esta página aberta e tente salvar novamente.');}}
function hideWorkspace(){pdfUI.close();generation++;sessionToken=null;sessionUser=null;sync?.stop();sync=null;activeUser=null;window.mach1Stop?.();window.mach1Initial=undefined;window.mach1Queue=()=>{};workspace.hidden=true;gateway.hidden=false;document.title='Mach1 Gestão | Acesso';password.value='';}
function rememberSession(session){
  sessionToken=session?.access_token||null;sessionUser=session?.user?.id||null;
}
async function timedFetch(input, options={}){
  const controller=new AbortController();
  const upstream=options.signal;
  const abort=()=>controller.abort();
  if(upstream?.aborted)abort();else upstream?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,15000);
  try{return await fetch(input,{...options,signal:controller.signal});}
  finally{clearTimeout(timer);upstream?.removeEventListener('abort',abort);}
}
async function rpc(name,args,token=sessionToken){
  if(!token)throw Object.assign(new Error('Sessão ausente. Entre novamente.'),{code:'SESSION_MISSING'});
  const response=await timedFetch(url.replace(/\/$/,'')+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args||{})
  });
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data?.message||'Erro de comunicação com o banco.'),{code:data?.code,status:response.status});
  return data;
}
function withDeadline(promise,label,ms=20000){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error(label),{code:'TIMEOUT'})),ms);})]).finally(()=>clearTimeout(timer));
}
async function openWorkspace(session){
  if(!session?.user || opening || activeUser===session.user.id)return;
  opening=true;rememberSession(session);const seq=++generation;formBusy(true);message('Verificando autorização e carregando dados…');
  try {
    const result=await withDeadline(rpc('mach1_load',{},session.access_token),'Tempo limite ao consultar o banco.');
    if(seq!==generation)return;
    const data=snapshot(result.data);message('Acesso autorizado. Carregando a interface…');
    // Load the existing React interface only after the database authorizes the user.
    const asset=new URL('./assets/workshop.js?v='+encodeURIComponent(release),document.baseURI).href;
    await withDeadline(import(/* @vite-ignore */ asset),'Tempo limite ao carregar a interface.');
    if(typeof window.mach1Start!=='function')throw Object.assign(new Error('Interface indisponível.'),{code:'INTERFACE'});
    if(seq!==generation)return;
    sync=makeSync({save:(expected,body,id)=>rpc('mach1_save',{p_expected:expected,p_data:body,p_request:id}),notify:setCloud});
    window.mach1Initial={email:session.user.email,revision:result.revision,data};
    window.mach1Queue=value=>sync?.enqueue(value);
    sync.initialize(result);activeUser=session.user.id;
    $('current-user').textContent=session.user.email||'Usuário autorizado';
    gateway.hidden=true;workspace.hidden=false;document.title='Mach1 Gestão';
    window.mach1Start();message('');
  } catch(e) {
    if(seq!==generation)return;
    hideWorkspace();
    if(e?.code==='42501') { message('Acesso não autorizado. Entre com uma conta liberada pelo administrador.',true); }
    else if(e?.status===401 || e?.code==='PGRST301'||e?.code==='SESSION_MISSING')message('Sessão inválida ou expirada. Entre novamente.',true);
    else if(e?.code==='TIMEOUT'||e?.name==='AbortError')message('O carregamento excedeu o tempo limite. Tente novamente.',true);
    else message('Não foi possível concluir o acesso. Recarregue a página e tente novamente.',true);
    console.warn('Mach1: falha no carregamento',e?.code||e?.name||'UNKNOWN');
  } finally {opening=false;formBusy(false);}
}
async function init(){
  if(!validConfig()){message('Configuração pendente: defina a URL e a chave publicável do Supabase e faça uma nova publicação.',true);formBusy(true);return;}
  client=createClient(url,key,{global:{fetch:timedFetch},auth:{persistSession:true,storage:authStorage,storageKey,autoRefreshToken:true,detectSessionInUrl:false}});
  client.auth.onAuthStateChange((event,session)=>{
    // Never initiate network calls inside the SDK's auth callback.
    if(session && (!sessionUser||sessionUser===session.user.id))rememberSession(session);
    if(event==='SIGNED_OUT'){setTimeout(()=>{if(sync?.dirty())backup();hideWorkspace();message('Sessão encerrada. Entre novamente.');formBusy(false);},0);}
    else if(session && activeUser && activeUser!==session.user.id){setTimeout(()=>{if(sync?.dirty())backup();hideWorkspace();void openWorkspace(session);},0);}
  });
  authBusy=true;formBusy(true);
  try{if(await withDeadline(checkRelease(),'Verificação de versão',3000).catch(()=>false))return;
    const {data,error}=await withDeadline(client.auth.getSession(),'Tempo limite ao recuperar a sessão.');
    if(error){authStorage.removeItem(storageKey);message('Entre novamente para continuar.',true);}else if(data.session)await openWorkspace(data.session);
  }finally{authBusy=false;formBusy(false);}
}
form.addEventListener('submit',async event=>{
  event.preventDefault();if(!client||authBusy||opening)return;authBusy=true;formBusy(true);message('Autenticando…');
  try {const {data,error}=await withDeadline(client.auth.signInWithPassword({email:$('email').value.trim(),password:password.value}),'Tempo limite ao autenticar.');password.value='';if(error||!data.session){const unavailable=error?.status>=500||error?.status===0||error?.name==='AuthRetryableFetchError';message(unavailable?'Servidor temporariamente indisponível. Tente novamente.':error?.code==='invalid_credentials'?'E-mail ou senha não reconhecidos. Confira os dados.':'Não foi possível entrar. Confira a disponibilidade do serviço ou tente novamente.',true);return;}await openWorkspace(data.session);}
  catch(e){message(e?.code==='TIMEOUT'?'A autenticação demorou demais. Tente novamente ou use Reiniciar acesso.':'Não foi possível conectar. Verifique a internet e tente novamente.',true);}
  finally{authBusy=false;formBusy(false);}
});
$('retry-save').addEventListener('click',()=>sync?.retry());$('recover-data').addEventListener('click',backup);
$('reload-data').addEventListener('click',()=>{if(sync?.dirty()&&!confirm('Há alterações ainda não salvas. Gere uma cópia PDF dos dados locais e tente salvar novamente. Atualizar agora descartará as alterações locais. Continuar?'))return;location.reload();});
$('logout').addEventListener('click',async()=>{if(sync?.dirty()&&!confirm('Há alterações ainda não salvas. Gere uma cópia PDF dos dados locais e tente salvar novamente. Sair agora descartará as alterações locais. Continuar?'))return;$('logout').disabled=true;try{const {error}=await withDeadline(client.auth.signOut({scope:'local'}),'Tempo limite ao sair.');if(error)throw error;hideWorkspace();}catch{$('sync').textContent='Não foi possível encerrar a sessão. Tente novamente.';}finally{$('logout').disabled=false;}});
window.addEventListener('beforeunload',e=>{if(sync?.dirty()){e.preventDefault();e.returnValue='';}});
window.addEventListener('online',()=>sync?.retry());
init().catch(()=>{message('Falha ao inicializar. Use Reiniciar acesso e entre novamente.',true);formBusy(false);});
