-- Adicionar colunas test_id e captured_at à tabela public.exam_photos
ALTER TABLE public.exam_photos ADD COLUMN IF NOT EXISTS test_id UUID;
ALTER TABLE public.exam_photos ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ DEFAULT now();

-- Função e Trigger para manter test_id/exam_id e captured_at/taken_at sincronizados automaticamente
CREATE OR REPLACE FUNCTION public.sync_exam_photos_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.test_id IS NULL AND NEW.exam_id IS NOT NULL THEN
    NEW.test_id := NEW.exam_id;
  ELSIF NEW.exam_id IS NULL AND NEW.test_id IS NOT NULL THEN
    NEW.exam_id := NEW.test_id;
  END IF;

  IF NEW.captured_at IS NULL AND NEW.taken_at IS NOT NULL THEN
    NEW.captured_at := NEW.taken_at;
  ELSIF NEW.taken_at IS NULL AND NEW.captured_at IS NOT NULL THEN
    NEW.taken_at := NEW.captured_at;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_exam_photos_columns ON public.exam_photos;
CREATE TRIGGER trg_sync_exam_photos_columns
  BEFORE INSERT OR UPDATE ON public.exam_photos
  FOR EACH ROW EXECUTE FUNCTION public.sync_exam_photos_columns();
