-- ============================================================================
-- MIGRATION: FIX STORAGE RLS FOR IDENTITY VERIFICATIONS, REFERENCE PHOTOS,
--            AND STUDENT SUBMISSIONS ON EXAM_PHOTOS & MATERIALS BUCKETS
-- Data: 2026-12-10
-- ============================================================================

-- Garantir buckets públicos (leitura) conforme configuração atual
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('exam_photos', 'exam_photos', true),
  ('materials', 'materials', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 1. Bucket exam_photos: permitir ao utilizador autenticado gravar/atualizar
--    em <uid>/... ou identity_verifications/<uid>/...
DROP POLICY IF EXISTS "Authenticated users can upload own exam photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can manage own exam photos" ON storage.objects;
CREATE POLICY "Authenticated users can manage own exam photos"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'exam_photos'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR (
        (storage.foldername(name))[1] = 'identity_verifications'
        AND auth.uid()::text = (storage.foldername(name))[2]
      )
      OR public.has_role(auth.uid(), 'professor')
      OR public.is_admin_user()
    )
  )
  WITH CHECK (
    bucket_id = 'exam_photos'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR (
        (storage.foldername(name))[1] = 'identity_verifications'
        AND auth.uid()::text = (storage.foldername(name))[2]
      )
      OR public.has_role(auth.uid(), 'professor')
      OR public.is_admin_user()
    )
  );

-- 2. Bucket materials: permitir aos estudantes/utilizadores enviar fotos de referência,
--    verificação de identidade e submissões de trabalho de campo na sua própria pasta
DROP POLICY IF EXISTS "Authenticated users can upload own materials folders" ON storage.objects;
CREATE POLICY "Authenticated users can upload own materials folders"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'materials'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR (
        (storage.foldername(name))[1] IN ('identity_verifications', 'reference_photos')
        AND auth.uid()::text = (storage.foldername(name))[2]
      )
      OR public.has_role(auth.uid(), 'professor')
      OR public.is_admin_user()
    )
  )
  WITH CHECK (
    bucket_id = 'materials'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR (
        (storage.foldername(name))[1] IN ('identity_verifications', 'reference_photos')
        AND auth.uid()::text = (storage.foldername(name))[2]
      )
      OR public.has_role(auth.uid(), 'professor')
      OR public.is_admin_user()
    )
  );

NOTIFY pgrst, 'reload schema';
