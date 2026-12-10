-- ============================================================================
-- MIGRATION: FIX EXAM_PHOTOS COLUMNS & STORAGE POLICIES FOR CLOUD & ADMIN VIEW
-- Data: 2026-12-10
-- ============================================================================

-- 1. Garantir colunas em public.exam_photos compatíveis com frontend e monitorização
ALTER TABLE public.exam_photos
  ADD COLUMN IF NOT EXISTS exam_id UUID,
  ADD COLUMN IF NOT EXISTS photo_path TEXT,
  ADD COLUMN IF NOT EXISTS similarity_score INTEGER DEFAULT 100,
  ADD COLUMN IF NOT EXISTS match_status TEXT DEFAULT 'matched',
  ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.exam_photos
SET
  test_id = COALESCE(test_id, exam_id),
  exam_id = COALESCE(exam_id, test_id)
WHERE test_id IS NULL OR exam_id IS NULL;

-- 2. Garantir bucket exam_photos público e políticas de upload/leitura para todos os utilizadores autenticados na sua pasta
INSERT INTO storage.buckets (id, name, public)
VALUES ('exam_photos', 'exam_photos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Authenticated users can upload own exam photos" ON storage.objects;
CREATE POLICY "Authenticated users can upload own exam photos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'exam_photos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Admins and professors can view exam photos table" ON public.exam_photos;
CREATE POLICY "Admins and professors can view exam photos table"
  ON public.exam_photos
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = student_id
    OR public.has_role(auth.uid(), 'professor')
    OR public.is_admin_user()
  );

DROP POLICY IF EXISTS "Authenticated users can insert own exam photos" ON public.exam_photos;
CREATE POLICY "Authenticated users can insert own exam photos"
  ON public.exam_photos
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = student_id);

NOTIFY pgrst, 'reload schema';
