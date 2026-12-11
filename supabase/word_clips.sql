-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — WORDS collection (the «الكلمات» tab of the team app, v1.3.0+).
-- Run once in Supabase → SQL Editor. Safe to run again.
--
-- One recording = one row in word_clips + one picture in the Storage bucket
-- "word-clips": 16 frames of 64x64 (the KArSL format) as a 4x4 grid JPEG (~20 KB).
--
-- With the PUBLIC key the app can only:
--   • upload a new picture into word-clips (it cannot read, list, replace or delete pictures),
--   • insert a row, and read rows (to show counts),
--   • mark its OWN recording as deleted (delete_own_word_clip, with the secret token
--     kept on the contributor's device; only its SHA-256 hash is stored).
-- Downloading the pictures needs the secret key (tools/pull_words.py on the admin PC).
--
-- review_status: 'ok' (default), 'approved', 'rejected' (by the admin), 'deleted' (by the
-- contributor). Training pulls take only 'ok' and 'approved'.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.word_clips (
    id            uuid primary key default gen_random_uuid(),
    created_at    timestamptz not null default now(),
    contributor   text not null check (length(contributor) between 1 and 80),
    sign_id       text not null check (sign_id ~ '^[0-9]{4}$'),
    word          text check (length(word) <= 120),
    phase         int,
    storage_path  text not null unique check (storage_path ~ '^p[0-9]+/[0-9]{4}/[0-9a-f]{16,40}\.jpg$'),
    frames        int check (frames between 1 and 64),
    size          int check (size between 16 and 256),
    fps           real,
    duration      real,
    hands_ratio   real,
    app_version   text check (length(app_version) <= 20),
    delete_hash   text check (length(delete_hash) <= 80),
    review_status text not null default 'ok'
                  check (review_status in ('ok', 'approved', 'rejected', 'deleted'))
);
create index if not exists word_clips_contributor_idx on public.word_clips (lower(contributor));
create index if not exists word_clips_sign_idx on public.word_clips (sign_id);
create index if not exists word_clips_created_idx on public.word_clips (created_at);

alter table public.word_clips enable row level security;

drop policy if exists word_clips_insert on public.word_clips;
create policy word_clips_insert on public.word_clips
    for insert to anon, authenticated
    with check (review_status = 'ok');           -- the app can't insert pre-approved rows

drop policy if exists word_clips_read on public.word_clips;
create policy word_clips_read on public.word_clips
    for select to anon, authenticated
    using (true);                                -- counts for the app (no pictures here)

-- The public key reads every column except the delete hash (only used inside
-- delete_own_word_clip). A column REVOKE does nothing while the table-wide grant
-- exists, so: take the table-wide SELECT away, then give the columns back.
revoke select on public.word_clips from anon, authenticated;
grant select (id, created_at, contributor, sign_id, word, phase, storage_path, frames, size,
              fps, duration, hands_ratio, app_version, review_status)
    on public.word_clips to anon, authenticated;
grant insert on public.word_clips to anon, authenticated;

-- ── Storage bucket: private, JPEG only, small files ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('word-clips', 'word-clips', false, 200000, array['image/jpeg'])
on conflict (id) do update
    set public = false, file_size_limit = 200000, allowed_mime_types = array['image/jpeg'];

drop policy if exists "word clips: upload" on storage.objects;
create policy "word clips: upload" on storage.objects
    for insert to anon, authenticated
    with check (bucket_id = 'word-clips' and name ~ '^p[0-9]+/[0-9]{4}/[0-9a-f]{16,40}\.jpg$');

-- ── Delete own recording (within 7 days) ────────────────────────────────────
create or replace function public.delete_own_word_clip(p_id uuid, p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_n int;
begin
    if p_id is null or coalesce(length(p_token), 0) < 16 then
        return false;
    end if;
    update word_clips set review_status = 'deleted'
     where id = p_id
       and review_status <> 'deleted'
       and delete_hash is not null
       and delete_hash = encode(digest(p_token, 'sha256'), 'hex')
       and created_at > now() - interval '7 days';
    get diagnostics v_n = row_count;
    return v_n = 1;
end;
$$;

revoke all on function public.delete_own_word_clip(uuid, text) from public;
grant execute on function public.delete_own_word_clip(uuid, text) to anon, authenticated;
