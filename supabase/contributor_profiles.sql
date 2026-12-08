-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — optional, anonymous info about each contributor (no real names needed):
-- age range, gender, writing hand, and whether it's their first time.
-- Used to see whether the data is diverse. Run once in Supabase → SQL Editor.
--
-- Safety: the table is not readable with the public key. The app can only
--   • upsert its own row through upsert_contributor_profile(), and
--   • read totals (no names) through contributor_profile_stats().
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.contributor_profiles (
    name        text primary key,
    age_range   text,
    gender      text,
    handedness  text,
    first_time  boolean,
    updated_at  timestamptz not null default now()
);
alter table public.contributor_profiles enable row level security;

create or replace function public.upsert_contributor_profile(
    p_name text, p_age_range text, p_gender text, p_handedness text, p_first_time boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_name text := left(lower(trim(coalesce(p_name, ''))), 80);
begin
    if v_name = '' or v_name like '\_\_%' then
        return false;
    end if;
    insert into contributor_profiles (name, age_range, gender, handedness, first_time, updated_at)
    values (v_name, left(p_age_range, 20), left(p_gender, 20), left(p_handedness, 20), p_first_time, now())
    on conflict (name) do update set
        age_range = excluded.age_range, gender = excluded.gender,
        handedness = excluded.handedness, first_time = coalesce(contributor_profiles.first_time, excluded.first_time),
        updated_at = now();
    return true;
end;
$$;

create or replace function public.contributor_profile_stats()
returns jsonb
language sql
security definer
set search_path = public
as $$
    select jsonb_build_object(
        'people', (select count(*) from contributor_profiles),
        'age', coalesce((select jsonb_object_agg(k, n) from (select coalesce(age_range, '—') k, count(*) n from contributor_profiles group by 1) s), '{}'::jsonb),
        'gender', coalesce((select jsonb_object_agg(k, n) from (select coalesce(gender, '—') k, count(*) n from contributor_profiles group by 1) s), '{}'::jsonb),
        'hand', coalesce((select jsonb_object_agg(k, n) from (select coalesce(handedness, '—') k, count(*) n from contributor_profiles group by 1) s), '{}'::jsonb)
    );
$$;

revoke all on function public.upsert_contributor_profile(text, text, text, text, boolean) from public;
revoke all on function public.contributor_profile_stats() from public;
grant execute on function public.upsert_contributor_profile(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.contributor_profile_stats() to anon, authenticated;
