-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — let a contributor delete THEIR OWN round (e.g. recorded by mistake).
-- Run once in Supabase → SQL Editor.
--
-- How it stays safe with the public key:
--   • The team app makes a random secret token per round and keeps it on the
--     contributor's device. Only its SHA-256 hash is stored in letter_samples.
--   • delete_own_round(id, token) deletes the row only if the token's hash
--     matches and the round is less than 7 days old.
--   • Seeing the hash (the table is publicly readable) doesn't help: the token
--     can't be derived from it. Old rounds without a hash can't be deleted.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

alter table public.letter_samples add column if not exists delete_hash text;

create or replace function public.delete_own_round(p_id uuid, p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_deleted int;
begin
    if p_id is null or coalesce(length(p_token), 0) < 16 then
        return false;
    end if;
    delete from letter_samples
     where id = p_id
       and delete_hash is not null
       and delete_hash = encode(digest(p_token, 'sha256'), 'hex')
       and created_at > now() - interval '7 days';
    get diagnostics v_deleted = row_count;
    return v_deleted = 1;
end;
$$;

revoke all on function public.delete_own_round(uuid, text) from public;
grant execute on function public.delete_own_round(uuid, text) to anon, authenticated;
