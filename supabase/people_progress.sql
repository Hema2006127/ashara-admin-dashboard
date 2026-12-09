-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — who recorded in a collection phase, how far each person got, and when.
-- Run once in Supabase → SQL Editor, AFTER model_admin.sql (uses _admin_check).
--
-- admin_people_progress(token, since) → one row per person who recorded since `since`:
--   is_new        their very first round ever is after `since` (a new hand for the model)
--   letters       {letter: samples} in the period (rejected rounds not counted)
--   days          {"2026-12-09": {rounds, from, to, letters}} — each day they recorded (Cairo time)
--   age/gender/hand/first_time  from the optional profile in the team app
-- ════════════════════════════════════════════════════════════════════════════

-- Same table as contributor_profiles.sql (in case that file wasn't run yet)
create table if not exists public.contributor_profiles (
    name        text primary key,
    age_range   text,
    gender      text,
    handedness  text,
    first_time  boolean,
    updated_at  timestamptz not null default now()
);
alter table public.contributor_profiles enable row level security;

create or replace function public.admin_people_progress(p_token uuid, p_since timestamptz)
returns table (contributor text, first_ever timestamptz, is_new boolean, first_round timestamptz,
               last_round timestamptz, rounds bigint, samples bigint, pending bigint, rejected bigint,
               letters jsonb, days jsonb, age_range text, gender text, handedness text,
               first_time boolean, profile_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
    perform _admin_check(p_token);
    return query
        with base as (
            select lower(trim(s.contributor))::text c, s.letter::text l, s.sample_count::int n,
                   s.created_at::timestamptz t, s.review_status::text rs
              from letter_samples s
             where s.contributor not like '\_\_%'),
        firsts as (select b.c, min(b.t) fe from base b group by b.c),
        ph as (select * from base b where b.t >= p_since),
        per as (
            select p.c, min(p.t) f, max(p.t) la, count(*) r, sum(p.n) sm,
                   count(*) filter (where p.rs = 'pending') pe,
                   count(*) filter (where p.rs = 'rejected') rj
              from ph p group by p.c),
        lets as (
            select x.c, jsonb_object_agg(x.l, x.n) js
              from (select p.c, p.l, sum(p.n) n from ph p where coalesce(p.rs, '') <> 'rejected' group by p.c, p.l) x
             group by x.c),
        dys as (
            select x.c, jsonb_object_agg(x.d, jsonb_build_object('rounds', x.r, 'from', x.f, 'to', x.la, 'letters', x.ls)) js
              from (select p.c, (p.t at time zone 'Africa/Cairo')::date::text d, count(*) r, min(p.t) f, max(p.t) la,
                           string_agg(distinct p.l, ' ') ls
                      from ph p group by p.c, 2) x
             group by x.c)
        select per.c, firsts.fe, firsts.fe >= p_since, per.f, per.la, per.r::bigint, per.sm::bigint,
               per.pe::bigint, per.rj::bigint, coalesce(lets.js, '{}'::jsonb), coalesce(dys.js, '{}'::jsonb),
               pr.age_range::text, pr.gender::text, pr.handedness::text, pr.first_time, pr.updated_at::timestamptz
          from per
          join firsts on firsts.c = per.c
          left join lets on lets.c = per.c
          left join dys on dys.c = per.c
          left join contributor_profiles pr on pr.name = per.c
         order by firsts.fe >= p_since desc, per.la desc;
end;
$$;

revoke all on function public.admin_people_progress(uuid, timestamptz) from public;
grant execute on function public.admin_people_progress(uuid, timestamptz) to anon, authenticated;
