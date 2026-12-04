// Administração local. NÃO execute no navegador, NÃO configure a chave no VITE_*.
// Uso: node scripts/manage-users.mjs create email@dominio ou reset email@dominio
// Leia a chave administrativa no terminal por variável de ambiente, sem commit.
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
const [action, emailArg]=process.argv.slice(2);
const email=emailArg?.trim().toLowerCase();
const url=process.env.SUPABASE_URL;
const secret=process.env.SUPABASE_ADMIN_KEY;
if(!['create','reset'].includes(action)||!email?.includes('@')||!url||!secret){console.error('Uso: SUPABASE_URL e SUPABASE_ADMIN_KEY configuradas; node scripts/manage-users.mjs create|reset EMAIL');process.exit(1);}
const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const password=randomBytes(24).toString('base64url')+'Aa1!';
try{
 if(action==='create'){
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true});if(error)throw error;
  console.log('Conta criada. Autorize o UUID no SQL Editor: '+data.user.id);
 }else{
  let user;
  for(let page=1;page<=100;page++){const {data,error}=await admin.auth.admin.listUsers({page,perPage:100});if(error)throw error;user=data.users.find(u=>u.email?.toLowerCase()===email);if(user||data.users.length<100)break;}
  if(!user)throw Error('Conta não encontrada.');
  const {error}=await admin.auth.admin.updateUserById(user.id,{password});if(error)throw error;
  console.log('Senha redefinida. Se for revogação de acesso, desabilite também mach1.members.');
 }
 console.log('Senha gerada (entregue ao usuário por canal seguro; não salve em logs): '+password);
}catch(e){console.error('Operação não concluída: '+e.message);process.exitCode=1;}
