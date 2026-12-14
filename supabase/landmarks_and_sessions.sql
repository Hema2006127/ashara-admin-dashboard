-- ════════════════════════════════════════════════════════════════════════════
-- Ashara — team app v1.6.0. Run once in Supabase → SQL Editor. Safe to run again.
--
-- 1) WORD POINTS: every word recording now also uploads the body + hand + face points of
--    each camera frame (MediaPipe Holistic on the full camera frame) as a small .npz next to
--    its picture in the "word-clips" bucket:  p<phase>/<sign_id>/<key>.jpg  +  <key>.npz
--    (~30-60 KB). Until this file is run the bucket refuses the .npz: the app keeps them on the
--    laptop and uploads them later by itself — the recordings themselves are not held back.
--
-- 2) COLLEGE SESSION: rounds recorded in the «جلسة الكلية» session (good camera, one laptop)
--    are marked letter_samples.source = 'college'. Normal team rounds leave it empty.
-- ════════════════════════════════════════════════════════════════════════════

-- 1) word-clips bucket: also take the points files (.npz, sent as application/octet-stream)
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'application/octet-stream'],
       file_size_limit = 200000
 where id = 'word-clips';

drop policy if exists "word clips: upload" on storage.objects;
create policy "word clips: upload" on storage.objects
    for insert to anon, authenticated
    with check (bucket_id = 'word-clips' and name ~ '^p[0-9]+/[0-9]{4}/[0-9a-f]{16,40}\.(jpg|npz)$');

-- 2) where a letters round was recorded
alter table public.letter_samples add column if not exists source text
    check (source is null or length(source) <= 20);
