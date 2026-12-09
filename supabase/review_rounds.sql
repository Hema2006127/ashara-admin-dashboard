-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — review of suspicious rounds + data quality per person.
-- Run once in Supabase → SQL Editor, AFTER model_admin.sql.
--
-- Every round from the team app now carries the model check made before saving:
--   check_top     the letter the model saw most
--   check_match   share of checked frames the model read as the recorded letter
--   review_status NULL       = older rounds (accepted as before)
--                 'auto_ok'  = model agreed, or the letter can't be checked
--                 'pending'  = model saw another letter → waits for the admin
--                 'approved' / 'rejected' = the admin's decision
-- Pending and rejected rounds are left out of data pulls for training.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.letter_samples add column if not exists review_status text;
alter table public.letter_samples add column if not exists check_top text;
alter table public.letter_samples add column if not exists check_match real;
create index if not exists letter_samples_review_idx on public.letter_samples (review_status);

-- Rounds waiting for (or past) review, with the first 3 samples to draw the hand
create or replace function public.admin_list_review(p_token uuid, p_status text default 'pending', p_limit int default 100)
returns table (id uuid, contributor text, letter text, created_at timestamptz, sample_count int,
               check_top text, check_match real, review_status text, preview jsonb)
language plpgsql security definer set search_path = public as $$
begin
    perform _admin_check(p_token);
    return query
        -- explicit casts: the real table has letter VARCHAR(10), and RETURN QUERY needs exact types
        select s.id::uuid, s.contributor::text, s.letter::text, s.created_at::timestamptz, s.sample_count::int,
               s.check_top::text, s.check_match::real, s.review_status::text,
               (select jsonb_agg(e) from (select e from jsonb_array_elements(s.samples::jsonb) e limit 3) t)
          from letter_samples s
         where s.review_status = p_status
         order by s.created_at desc
         limit least(greatest(p_limit, 1), 500);
end;
$$;

create or replace function public.admin_set_review(p_token uuid, p_id uuid, p_status text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
    perform _admin_check(p_token);
    if p_status not in ('approved', 'rejected', 'pending') then
        return false;
    end if;
    update letter_samples set review_status = p_status where id = p_id;
    return found;
end;
$$;

-- Data quality per person (rounds checked by the model since the check existed)
create or replace function public.admin_quality_by_person(p_token uuid)
returns table (contributor text, rounds bigint, checked bigint, mismatched bigint, pending bigint,
               approved bigint, rejected bigint, avg_match real, bad_letters text)
language plpgsql security definer set search_path = public as $$
begin
    perform _admin_check(p_token);
    return query
        select lower(trim(s.contributor)),
               count(*),
               count(*) filter (where s.check_match is not null),
               count(*) filter (where s.check_match is not null and s.check_top <> s.letter and s.check_match < 0.3),
               count(*) filter (where s.review_status = 'pending'),
               count(*) filter (where s.review_status = 'approved'),
               count(*) filter (where s.review_status = 'rejected'),
               avg(s.check_match)::real,
               string_agg(distinct s.letter || '→' || s.check_top, '، ')
                   filter (where s.check_match is not null and s.check_top <> s.letter and s.check_match < 0.3)
          from letter_samples s
         where s.contributor not like '\_\_%'
         group by 1
         order by 4 desc, 2 desc;
end;
$$;

revoke all on function public.admin_list_review(uuid, text, int) from public;
revoke all on function public.admin_set_review(uuid, uuid, text) from public;
revoke all on function public.admin_quality_by_person(uuid) from public;
grant execute on function public.admin_list_review(uuid, text, int) to anon, authenticated;
grant execute on function public.admin_set_review(uuid, uuid, text) to anon, authenticated;
grant execute on function public.admin_quality_by_person(uuid) to anon, authenticated;
