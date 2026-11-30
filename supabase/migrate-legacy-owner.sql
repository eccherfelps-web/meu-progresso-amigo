-- Administrator only. Replace the UUID below with the verified owner from Auth > Users.
-- This copies legacy records into an authenticated namespace without overwriting v2 rows.
-- No executable migration runs until the placeholder UUID is replaced.
begin;
do $$
declare owner_id uuid := '00000000-0000-0000-0000-000000000000';
begin
 if not exists(select 1 from auth.users where id=owner_id) then raise exception 'Set verified owner UUID before running'; end if;
 insert into public.garou_kv(user_id,key,value,revision,updated_at)
 select owner_id,key,value,1,updated_at from public.kv_store
 where device_id='felps-principal' and key like 'hlt\_%' escape '\' and value is not null
 on conflict(user_id,key) do nothing;
end; $$;
commit;
