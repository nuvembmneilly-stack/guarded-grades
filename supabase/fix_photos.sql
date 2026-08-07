-- Adicionar coluna photo_path
ALTER TABLE public.exam_photos ADD COLUMN IF NOT EXISTS photo_path TEXT;

-- Tornar bucket exam_photos público
UPDATE storage.buckets SET public = true WHERE id = 'exam_photos';

-- Política DELETE para admins na tabela exam_photos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'exam_photos'
      AND policyname = 'Admins can delete exam photos'
  ) THEN
    CREATE POLICY "Admins can delete exam photos"
      ON public.exam_photos FOR DELETE
      USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'));
  END IF;
END $$;

-- Política DELETE para admins no storage
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Admins can delete exam photos in storage'
  ) THEN
    CREATE POLICY "Admins can delete exam photos in storage"
      ON storage.objects FOR DELETE
      USING (bucket_id = 'exam_photos' AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'));
  END IF;
END $$;
