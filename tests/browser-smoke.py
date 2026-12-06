"""Optional smoke test: renders the HTML and the actual application JS with a fake Supabase SDK.
No external services or production credentials. Requires Python playwright + Chromium.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
ROOT=Path(__file__).resolve().parents[1]
mock='''
const testStorage = new Map();
const realFetch=window.fetch.bind(window);
window.fetch=async (input,opts={})=>{
  const path=String(input);
  if(!path.startsWith('https://test.supabase.co/rest/v1/rpc/'))return realFetch(input,opts);
  const token=new Headers(opts.headers).get('Authorization')||'';
  if(!token.startsWith('Bearer test-token:'))return new Response(JSON.stringify({code:'42501',message:'Missing test token'}),{status:401});
  const email=token.slice('Bearer test-token:'.length);
  const result=await window.mockRpc(path.split('/').pop(),JSON.parse(opts.body||'{}'),email);
  return new Response(JSON.stringify(result.error||result.data),{status:result.error?403:200,headers:{'Content-Type':'application/json'}});
};
const createClient=(url,key,options)=>{if(options.auth.storageKey!=='mach1-auth-v2-test.supabase.co')throw Error('Unexpected auth namespace');options.auth.storage.setItem(options.auth.storageKey,'test');if(options.auth.storage.getItem(options.auth.storageKey)!=='test')throw Error('Storage failed');options.auth.storage.removeItem(options.auth.storageKey);return {auth:{
  async getSession(){return {data:{session:testStorage.get('session')||null}}},
  onAuthStateChange(cb){window.__auth=cb;return {data:{subscription:{unsubscribe(){}}}}},
  async signInWithPassword({email,password}){if(password!=='teste-123456'){return {error:{message:'bad'}}}; const session={user:{email,id:email},access_token:'test-token:'+email};testStorage.set('session',session);return{data:{session}}},
  async signOut(){testStorage.delete('session');window.__auth?.('SIGNED_OUT',null);return{error:null}}
},async rpc(name,args){return window.mockRpc(name,args||{},testStorage.get('session')?.user?.email)}};};
'''
main=(ROOT/'src/main.js').read_text().replace("import { createClient } from '@supabase/supabase-js';",mock).replace("import { makeSync, snapshot } from './sync.js';",(ROOT/'src/sync.js').read_text().replace('export ','')).replace('import.meta.env.VITE_SUPABASE_URL',"'https://test.supabase.co'").replace('import.meta.env.VITE_MACH1_RELEASE',"'dev'").replace('import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY',"'sb_publishable_test'").replace("storage:window.sessionStorage","storage:null").replace("const asset=new URL('./assets/workshop.js?v='+encodeURIComponent(release),document.baseURI).href;",'').replace("await withDeadline(import(/* @vite-ignore */ asset),'Tempo limite ao carregar a interface.');",'')
main=main.replace('notify:setCloud});','notify:setCloud,uuid:()=>`test-${Math.random()}`});')
pdf=(ROOT/'src/pdf.js').read_text()+'\nwindow.__mach1Pdf={quotePdf,reportPdf,reportNames,pdfFile,downloadPdf,sharePdf,openPdf};'
ui=(ROOT/'src/pdf-ui.js').read_text().replace("import {quotePdf,reportPdf,reportNames,pdfFile,downloadPdf,sharePdf,openPdf} from './pdf.js';","const {quotePdf,reportPdf,reportNames,pdfFile,downloadPdf,sharePdf,openPdf}=window.__mach1Pdf;")+'\nwindow.__installPdfUI=installPdfUI;'
main=main.replace("import { installPdfUI } from './pdf-ui.js';","const installPdfUI=window.__installPdfUI;")
state={k:[] for k in ['orcamentos','produtos','lancamentos','fechamentos','despesasFixas']};revision=0

def fake_rpc(name,args,email):
    global state,revision
    if email!='teste@example.com':return {'error':{'code':'42501','message':'Acesso não autorizado'}}
    if name=='mach1_load':return {'data':{'revision':str(revision),'data':state}}
    if name=='mach1_save':
        if args['p_expected']!=str(revision):return {'data':{'conflict':True,'revision':str(revision)}}
        state=args['p_data'];revision+=1;return {'data':{'revision':str(revision)}}
    raise ValueError(name)
html=(ROOT/'index.html').read_text()
html=re.sub(r'<link[^>]+>|<script[^>]*>.*?</script>','',html,flags=re.S)
css=re.sub(r'@import[^;]+;','',(ROOT/'public/assets/mach1.css').read_text())+(ROOT/'src/login.css').read_text()
html=html.replace('</head>', '<style>'+css+'</style></head>')
with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox'])
  page=browser.new_page(viewport={'width':1366,'height':900},accept_downloads=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.expose_function('mockRpc',fake_rpc)
  page.set_content(html,wait_until='domcontentloaded')
  page.evaluate("document.documentElement.dataset.theme='light'")
  page.add_script_tag(content=(ROOT/'public/assets/workshop.js').read_text(),type='module')
  page.wait_for_function('typeof window.mach1Start === "function"')
  page.add_script_tag(content=pdf,type='module')
  page.wait_for_function('!!window.__mach1Pdf')
  page.add_script_tag(content=ui,type='module')
  page.wait_for_function('!!window.__installPdfUI')
  page.add_script_tag(content=main,type='module')
  page.wait_for_function("document.querySelector('.gateway-footer span').textContent.includes('dev')")
  page.get_by_role('button',name='Reiniciar acesso').wait_for()
  page.wait_for_timeout(350);page.screenshot(path=str(ROOT/'docs/login-desktop.png'))
  def login(email,password):
      page.locator('#email').fill(email);page.locator('#password').fill(password);page.locator('#login-button').click()
  login('teste@example.com','errada');page.wait_for_function("document.getElementById('auth-message').textContent.includes('Não foi possível entrar')")
  login('outro@example.com','teste-123456');page.wait_for_function("document.getElementById('auth-message').textContent.includes('Acesso não autorizado')")
  login('teste@example.com','teste-123456');page.locator('#root nav').wait_for(timeout=10000)
  assert revision==0,revision
  for btn in ['ESTOQUE','FINANCEIRO','DESPESAS FIXAS','FECHAMENTO','DASHBOARD','CLIENTES','ORÇAMENTOS / OS']:
      page.locator('#root nav button').filter(has_text=re.compile(re.escape(btn),re.I)).first.click(timeout=3000);page.wait_for_timeout(70)
  page.screenshot(path=str(ROOT/'docs/sistema-desktop.png'))
  page.locator('#root nav button').filter(has_text=re.compile('ESTOQUE',re.I)).first.click()
  print('Inventory inputs:',page.locator('#root input').evaluate_all('(items)=>items.map(i=>[i.placeholder,i.type])'))
  page.evaluate('window.mach1Queue({orcamentos:[],produtos:[{id:"teste-p1",nome:"Produto teste",categoria:"Teste",localizacao:"A1",qtd:5,minimo:1,custo:10,margem:20}],lancamentos:[],fechamentos:[],despesasFixas:[]})')
  page.wait_for_function("document.getElementById('sync').textContent.includes('Salvo no Supabase')")
  assert revision==1 and state['produtos'][0]['qtd']==5
  assert page.get_by_text('Backup e migração',exact=True).count()==0
  page.get_by_role('button',name='Gerar relatório PDF',exact=True).click()
  page.locator('.mach1-report-dialog').wait_for()
  assert page.locator('.mach1-report-dialog select[name=type]').input_value()=='estoque'
  with page.expect_download() as event:
      page.get_by_role('button',name='Baixar PDF',exact=True).click()
  download=event.value
  assert download.suggested_filename.endswith('.pdf')
  assert Path(download.path()).read_bytes().startswith(b'%PDF-1.4')
  page.get_by_role('button',name='Fechar relatório').click()
  page.set_viewport_size({'width':390,'height':844})
  page.get_by_role('button',name='Gerar relatório PDF',exact=True).click()
  assert page.locator('.mach1-report-dialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
  page.get_by_role('button',name='Fechar relatório').click()
  page.set_viewport_size({'width':1366,'height':900})

  page.locator('#logout').click();page.locator('#login-form').wait_for();login('teste@example.com','teste-123456');page.locator('#root nav').wait_for();page.locator('#root nav button').filter(has_text=re.compile('ESTOQUE',re.I)).first.click();page.get_by_text('Produto teste',exact=True).first.wait_for()
  page.locator('#logout').click();page.locator('#login-form').wait_for();page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(ROOT/'docs/login-mobile.png'),full_page=True)
  page.locator('#theme-toggle').click();page.screenshot(path=str(ROOT/'docs/login-mobile-outro-tema.png'),full_page=True)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'overflow mobile'
  assert not errors, errors
  print('PASS: login inválido, usuário não autorizado, login válido, 7 módulos, salvamento simulado, nova sessão, logout e responsividade.');browser.close()
