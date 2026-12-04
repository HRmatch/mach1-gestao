-- Execute depois de criar os usuários em Authentication > Users.
-- Confirme os e-mails e substitua os exemplos antes de executar.
-- A seleção usa IDs reais do Auth; não cria contas nem senhas.
insert into mach1.members(user_id,enabled)
select id,true from auth.users
where lower(email) in ('usuario1@exemplo.com','usuario2@exemplo.com','usuario3@exemplo.com')
on conflict(user_id) do update set enabled=excluded.enabled;

-- Verifique os usuários efetivamente liberados (esperado: 3 linhas se todos foram criados).
select u.id,u.email,m.enabled,m.created_at
from mach1.members m join auth.users u on u.id=m.user_id order by u.email;

-- Revogação imediata para próximas chamadas ao banco (exemplo; descomente e altere):
-- update mach1.members set enabled=false where user_id=(select id from auth.users where email='email@exemplo.com');
