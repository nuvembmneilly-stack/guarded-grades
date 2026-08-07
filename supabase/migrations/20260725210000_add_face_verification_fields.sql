-- Adicionar colunas similarity_score e match_status à tabela public.exam_photos
ALTER TABLE public.exam_photos ADD COLUMN IF NOT EXISTS similarity_score INTEGER DEFAULT 100;
ALTER TABLE public.exam_photos ADD COLUMN IF NOT EXISTS match_status TEXT DEFAULT 'matched';

-- Adicionar coluna reference_photo_url à tabela public.profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reference_photo_url TEXT;
