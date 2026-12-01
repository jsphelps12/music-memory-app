-- The moment-photos write policies had drifted between production and staging.
-- Both versions only let a user write to their own {user_id}/ folder, but they
-- differ in naming and wording:
-- - production: the original "Users can upload their own photos" (INSERT),
--   role public, auth.uid() evaluated per row, UPDATE with a WITH CHECK;
-- - staging: the baseline's "Authenticated users can upload photos",
--   role authenticated, (SELECT auth.uid()), UPDATE without a WITH CHECK.
-- The weekly schema-shape check flags the difference. This sets the same
-- definitions on both projects:
-- - the baseline's names;
-- - role authenticated;
-- - (SELECT auth.uid()), evaluated once per statement;
-- - an explicit WITH CHECK on UPDATE.
-- It runs in one transaction, so there is no moment without an upload policy.
-- The read policy ("Users can view their own photos") is the same on both
-- projects and is left alone. Reads of the public bucket don't go through RLS.

DROP POLICY IF EXISTS "Users can upload their own photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload photos" ON storage.objects;
CREATE POLICY "Authenticated users can upload photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'moment-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text));

DROP POLICY IF EXISTS "Users can update their own photos" ON storage.objects;
CREATE POLICY "Users can update their own photos"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'moment-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text))
  WITH CHECK (bucket_id = 'moment-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text));

DROP POLICY IF EXISTS "Users can delete their own photos" ON storage.objects;
CREATE POLICY "Users can delete their own photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'moment-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text));
