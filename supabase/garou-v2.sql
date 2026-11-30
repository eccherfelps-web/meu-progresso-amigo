-- Apply as project administrator. Additive: does not alter or delete kv_store.
begin;
create table if not exists public.garou_kv (
 user_id uuid not null references auth.users(id), key text not null,
 value jsonb not null, revision bigint not null default 1,
 updated_at timestamptz not null default now(), primary key(user_id,key)
);
alter table public.garou_kv enable row level security;
revoke all on public.garou_kv from anon, authenticated;
grant select on public.garou_kv to authenticated;
drop policy if exists garou_read_own on public.garou_kv;
create policy garou_read_own on public.garou_kv for select to authenticated using (user_id = (select auth.uid()));
-- All writes use an atomic compare-and-swap; no silent last-writer-wins.
create or replace function public.garou_put(p_user_id uuid, p_key text, p_value jsonb, p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); actual bigint; result_revision bigint;
begin
 if uid is null or uid <> p_user_id then raise exception 'Account changed or authentication required'; end if;
 if p_key is null or p_key not like 'hlt\_%' escape '\' or length(p_key)>100
    or p_expected_revision is null or p_expected_revision<0
    or (p_value is null and p_key <> 'hlt_active_workout') then
   raise exception 'Invalid input';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_key,0));
 select revision into actual from public.garou_kv where user_id=uid and key=p_key;
 if coalesce(actual,0) <> p_expected_revision then return jsonb_build_object('ok',false,'revision',coalesce(actual,0)); end if;
 insert into public.garou_kv(user_id,key,value,revision) values(uid,p_key,coalesce(p_value,'null'::jsonb),1)
 on conflict(user_id,key) do update set value=excluded.value, revision=garou_kv.revision+1, updated_at=now()
 returning revision into result_revision;
 return jsonb_build_object('ok',true,'revision',result_revision);
end; $$;
revoke all on function public.garou_put(uuid,text,jsonb,bigint) from public, anon;
grant execute on function public.garou_put(uuid,text,jsonb,bigint) to authenticated;
insert into storage.buckets(id,name,public) values('garou-backups','garou-backups',false) on conflict(id) do nothing;
drop policy if exists garou_backup_own on storage.objects;
create policy garou_backup_own on storage.objects for all to authenticated
 using(bucket_id='garou-backups' and (storage.foldername(name))[1]=(select auth.uid()::text))
 with check(bucket_id='garou-backups' and (storage.foldername(name))[1]=(select auth.uid()::text));
-- Restrictive guard also applies when older permissive Storage policies exist.
drop policy if exists garou_backup_guard on storage.objects;
create policy garou_backup_guard on storage.objects as restrictive for all to public
 using(bucket_id <> 'garou-backups' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text))
 with check(bucket_id <> 'garou-backups' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text));
-- Protect legacy records without deleting or transferring them.
do $$ begin
 if to_regclass('public.kv_store') is not null then
   execute 'alter table public.kv_store enable row level security';
   execute 'revoke all on public.kv_store from anon, authenticated';
 end if;
end; $$;
commit;

