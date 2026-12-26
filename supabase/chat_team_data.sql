-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — what the team writes in the «الشات بوت» tab of the team app (v1.7.0+),
-- to teach «مساعد إشارة»:
--   kind = 'try'       a message sent to the assistant, its reply, and whether it was right;
--                      when wrong, the right question (question) or the right answer (answer)
--   kind = 'wordings'  other ways to ask a question (wordings = ["…", "…"])
--   kind = 'answer'    an answer for a question that had none
-- Run once in Supabase → SQL Editor. Until then the app keeps the rows on the device.
--
-- Safety: the public key can only ADD rows (with size limits); nobody can read them
-- with it. The AI team reads them with the secret key (tools/pull_chat_team.py).
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.chat_team_data (
    id           bigint generated always as identity primary key,
    created_at   timestamptz not null default now(),
    client_id    text unique,
    contributor  text,
    kind         text not null check (kind in ('try', 'wordings', 'answer')),
    message      text,
    reply        text,
    verdict      text check (verdict is null or verdict in ('right', 'wrong')),
    question     text,
    answer       text,
    wordings     jsonb,
    app_version  text
);
alter table public.chat_team_data enable row level security;

drop policy if exists "chat team data: add" on public.chat_team_data;
create policy "chat team data: add" on public.chat_team_data
    for insert to anon, authenticated
    with check (
        length(coalesce(contributor, '')) <= 80
        and length(coalesce(message, '')) <= 1000
        and length(coalesce(reply, '')) <= 3000
        and length(coalesce(question, '')) <= 300
        and length(coalesce(answer, '')) <= 2000
        and length(coalesce(wordings::text, '')) <= 3000
        and length(coalesce(client_id, '')) <= 64
        and length(coalesce(app_version, '')) <= 20
    );

grant insert on public.chat_team_data to anon, authenticated;
