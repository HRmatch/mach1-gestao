import { createClient } from '@supabase/supabase-js';
import { makeSync, snapshot } from './sync.js';

const $ = id => document.getElementById(id);
const form=$('login-form'), password=$('password'), gateway=$('gateway'), workspace=$('workspace');
let client, sync, activeUser=null, opening=false, generation=0, authBusy=false;
const url=(import.meta.env.VITE_SUPABASE_URL||'').trim();
const key=(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||'').trim();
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
function backup(){ if(!sync?.getData())return;const data={app:'mach1-gestao',versao:3,exportadoEm:new Date().toISOString(),...sync.getData()};const link=document.createElement('a');const blob=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));link.href=blob;link.download='mach1-recuperacao-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(blob),1000); }
function hideWorkspace(){generation++;sync?.stop();sync=null;activeUser=null;window.mach1Stop?.();window.mach1Initial=undefined;window.mach1Queue=()=>{};workspace.hidden=true;gateway.hidden=false;document.title='Mach1 Gestão | Acesso';password.value='';}
async function rpc(name,args){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
async function openWorkspace(session){
  if(!session?.user || opening || activeUser===session.user.id)return;
  opening=true;const seq=++generation;formBusy(true);message('Verificando autorização e carregando dados…');
  try {
    const result=await rpc('mach1_load');
    if(seq!==generation)return;
    const data=snapshot(result.data);
    // Load the existing React interface only after the database authorizes the user.
    const asset=new URL('./assets/workshop.js',document.baseURI).href;
    await import(/* @vite-ignore */ asset);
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
    if(e?.code==='42501' || e?.code==='PGRST301') { await client.auth.signOut({scope:'local'}).catch(()=>{}); message('Acesso não autorizado. Entre com uma conta liberada pelo administrador.',true); }
    else message('Não foi possível acessar o banco. Confira a conexão e a instalação do Supabase, e tente novamente.',true);
  } finally {opening=false;formBusy(false);}
}
async function init(){
  if(!validConfig()){message('Configuração pendente: defina a URL e a chave publicável do Supabase e faça uma nova publicação.',true);formBusy(true);return;}
  client=createClient(url,key,{auth:{persistSession:true,storage:window.sessionStorage,autoRefreshToken:true,detectSessionInUrl:false}});
  client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>{
    if(event==='SIGNED_OUT'){if(sync?.dirty())backup();hideWorkspace();formBusy(false);}
    else if(session && !authBusy && !activeUser)void openWorkspace(session);
    else if(session && activeUser && activeUser!==session.user.id){if(sync?.dirty())backup();hideWorkspace();void openWorkspace(session);}
  },0);});
  const {data,error}=await client.auth.getSession();if(error)message('Entre novamente para continuar.',true);else if(data.session)await openWorkspace(data.session);
}
form.addEventListener('submit',async event=>{
  event.preventDefault();if(!client||authBusy||opening)return;authBusy=true;formBusy(true);message('Autenticando…');
  try {const {data,error}=await client.auth.signInWithPassword({email:$('email').value.trim(),password:password.value});password.value='';if(error||!data.session){message('Não foi possível entrar. Confira seu e-mail e senha ou tente novamente.',true);return;}await openWorkspace(data.session);}
  catch{message('Não foi possível conectar. Verifique a internet e tente novamente.',true);}
  finally{authBusy=false;formBusy(false);}
});
$('retry-save').addEventListener('click',()=>sync?.retry());$('recover-data').addEventListener('click',backup);
$('reload-data').addEventListener('click',()=>{if(sync?.dirty()&&!confirm('Há alterações não confirmadas. Baixe uma cópia antes de atualizar. Descartar alterações locais e atualizar?'))return;location.reload();});
$('logout').addEventListener('click',async()=>{if(sync?.dirty()&&!confirm('Há alterações não confirmadas. Baixe uma cópia antes de sair. Sair mesmo assim?'))return;$('logout').disabled=true;try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;hideWorkspace();}catch{$('sync').textContent='Não foi possível encerrar a sessão. Tente novamente.';}finally{$('logout').disabled=false;}});
window.addEventListener('beforeunload',e=>{if(sync?.dirty()){e.preventDefault();e.returnValue='';}});
window.addEventListener('online',()=>sync?.retry());
init().catch(()=>{message('Falha ao inicializar. Recarregue a página.',true);formBusy(false);});
