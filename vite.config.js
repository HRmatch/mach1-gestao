import { defineConfig, loadEnv } from 'vite';
// Refuse missing config or privileged keys before any production bundle is generated.
export default defineConfig(({command,mode})=>{
  const env={...loadEnv(mode,process.cwd(),'VITE_'),...process.env};
  if(command==='build'){
    const url=String(env.VITE_SUPABASE_URL||'').trim();
    const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||'').trim();
    let valid=false;
    if(key.startsWith('sb_publishable_')&&!key.includes('SUBSTITUA')) valid=true;
    else if(key.split('.').length===3){try{valid=JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='anon';}catch{}}
    if(!valid||!url||url.includes('SEU-PROJETO')||!url.startsWith('https://')) throw Error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (apenas publishable/anon; nunca service_role/secret).');
  }
  const release=process.env.GITHUB_SHA||'dev';
  return {base:'./',build:{target:'es2022'},define:{'import.meta.env.VITE_MACH1_RELEASE':JSON.stringify(release)},
    plugins:[{name:'mach1-release',generateBundle(){this.emitFile({type:'asset',fileName:'version.json',source:JSON.stringify({version:release})});}}]};
});
