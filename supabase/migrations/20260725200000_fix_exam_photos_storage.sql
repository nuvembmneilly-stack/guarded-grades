-- Adicionar coluna photo_path para guardar o caminho no storage (além da URL)
ALTER TABLE public.exam_photos ADD COLUMN IF NOT EXISTS photo_path TEXT;

-- Tornar o bucket exam_photos público para que os admins/professores possam ver as fotos diretamente
-- (As políticas RLS na tabela continuam a proteger quem pode ver os registos)
UPDATE storage.buckets SET public = true WHERE id = 'exam_photos';

-- Adicionar política de SELECT para estudantes verem as suas próprias fotos (se necessário)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Students can view own exam photos'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Students can view own exam photos"
        ON storage.objects FOR SELECT
        USING (bucket_id = 'exam_photos' AND auth.uid()::text = (storage.foldername(name))[1])
    $policy$;
  END IF;
END $$;

-- Adicionar política de DELETE para admins no storage
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Admins can delete exam photos'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Admins can delete exam photos"
        ON storage.objects FOR DELETE
        USING (bucket_id = 'exam_photos' AND public.has_role(auth.uid(), 'admin'))
    $policy$;
  END IF;
END $$;

-- Adicionar política de DELETE para admins na tabela exam_photos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'exam_photos'
      AND policyname = 'Admins can delete exam photos'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Admins can delete exam photos"
        ON public.exam_photos FOR DELETE
        USING (public.has_role(auth.uid(), 'admin'))
    $policy$;
  END IF;
END $$;
