-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — «معلومات عامة» in the «الشات بوت» tab of the team app (v1.8.0+).
-- The team collects general knowledge (Egypt, food, health, ...) for «مساعد إشارة».
--
--   knowledge_topics_taken  who took which topic. A topic can be taken ONCE (primary key):
--                           whoever takes it first keeps it. Everyone can see who took what.
--   knowledge_team_data     kind = 'fact'    a question, other wordings of it, the answer, and its sources
--                           kind = 'source'  research for the topic: links and/or PDF files, with a note
--   bucket knowledge-files  the PDF files (private, PDF only, 10 MB each)
--
-- Run once in Supabase → SQL Editor. Running it again is safe.
-- Safety: the public key can only ADD rows and files (with size limits), and read only the
-- topic list. The AI team reads the rest with the secret key (tools/pull_knowledge_team.py).
-- To free a topic someone took by mistake:  delete from public.knowledge_topics_taken where topic = '...';
-- ════════════════════════════════════════════════════════════════════════════

-- ── Topics: one person each ─────────────────────────────────────────────────
create table if not exists public.knowledge_topics_taken (
    topic        text primary key,
    contributor  text not null,
    client_id    text unique,
    created_at   timestamptz not null default now()
);
alter table public.knowledge_topics_taken enable row level security;

drop policy if exists "knowledge topics: take" on public.knowledge_topics_taken;
create policy "knowledge topics: take" on public.knowledge_topics_taken
    for insert to anon, authenticated
    with check (
        length(topic) between 2 and 120
        and length(contributor) between 1 and 80
        and length(coalesce(client_id, '')) <= 64
    );

drop policy if exists "knowledge topics: see" on public.knowledge_topics_taken;
create policy "knowledge topics: see" on public.knowledge_topics_taken
    for select to anon, authenticated using (true);

grant select (topic, contributor, created_at), insert on public.knowledge_topics_taken to anon, authenticated;

-- ── What the team writes ────────────────────────────────────────────────────
create table if not exists public.knowledge_team_data (
    id           bigint generated always as identity primary key,
    created_at   timestamptz not null default now(),
    client_id    text unique,
    contributor  text,
    topic        text,
    kind         text not null check (kind in ('fact', 'source')),
    question     text,
    wordings     jsonb,
    answer       text,
    links        jsonb,
    files        jsonb,          -- ["k/<client_id>_0.pdf", ...] in the bucket knowledge-files
    file_names   jsonb,          -- the names the files had on the person's computer
    note         text,
    app_version  text
);
alter table public.knowledge_team_data enable row level security;

drop policy if exists "knowledge team data: add" on public.knowledge_team_data;
create policy "knowledge team data: add" on public.knowledge_team_data
    for insert to anon, authenticated
    with check (
        length(coalesce(contributor, '')) <= 80
        and length(coalesce(topic, '')) <= 120
        and length(coalesce(question, '')) <= 400
        and length(coalesce(wordings::text, '')) <= 3000
        and length(coalesce(answer, '')) <= 4000
        and length(coalesce(links::text, '')) <= 6000
        and length(coalesce(files::text, '')) <= 1000
        and length(coalesce(file_names::text, '')) <= 2000
        and length(coalesce(note, '')) <= 4000
        and length(coalesce(client_id, '')) <= 64
        and length(coalesce(app_version, '')) <= 20
    );

grant insert on public.knowledge_team_data to anon, authenticated;

-- ── PDF files: private bucket, PDF only, 10 MB each ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('knowledge-files', 'knowledge-files', false, 10485760, array['application/pdf'])
on conflict (id) do update
    set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf'];

drop policy if exists "knowledge files: upload" on storage.objects;
create policy "knowledge files: upload" on storage.objects
    for insert to anon, authenticated
    with check (bucket_id = 'knowledge-files' and name ~ '^k/[0-9a-f]{32}_[0-9]\.pdf$');
