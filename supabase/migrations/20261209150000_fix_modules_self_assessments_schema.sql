-- ============================================================================
-- MIGRATION: SINCRONIZAR COLUNAS DE MODULES, MATERIALS E SELF_ASSESSMENTS
--            E CRIAR TABELAS DE AUTOAVALIAÇÃO EM FALTA
-- Data: 2026-12-09
-- ============================================================================

-- 1. public.modules: garantir colunas title e name sincronizadas
ALTER TABLE public.modules
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT;

ALTER TABLE public.modules
  ALTER COLUMN name DROP NOT NULL;

UPDATE public.modules
SET
  title = COALESCE(title, name),
  name = COALESCE(name, title)
WHERE title IS NULL OR name IS NULL;

CREATE OR REPLACE FUNCTION public.sync_name_title_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.title IS NULL AND NEW.name IS NOT NULL THEN
    NEW.title := NEW.name;
  ELSIF NEW.name IS NULL AND NEW.title IS NOT NULL THEN
    NEW.name := NEW.title;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_modules_name_title ON public.modules;
CREATE TRIGGER trg_sync_modules_name_title
  BEFORE INSERT OR UPDATE ON public.modules
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_name_title_columns();

-- 2. public.topics e public.materials: garantir topic_id e sincronização name/title
ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT;

ALTER TABLE public.materials
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL;

UPDATE public.materials
SET
  title = COALESCE(title, name),
  name = COALESCE(name, title)
WHERE title IS NULL OR name IS NULL;

UPDATE public.topics
SET
  title = COALESCE(title, name),
  name = COALESCE(name, title)
WHERE title IS NULL OR name IS NULL;

DROP TRIGGER IF EXISTS trg_sync_materials_name_title ON public.materials;
CREATE TRIGGER trg_sync_materials_name_title
  BEFORE INSERT OR UPDATE ON public.materials
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_name_title_columns();

DROP TRIGGER IF EXISTS trg_sync_topics_name_title ON public.topics;
CREATE TRIGGER trg_sync_topics_name_title
  BEFORE INSERT OR UPDATE ON public.topics
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_name_title_columns();

-- 3. public.self_assessments: garantir title, name, module_id, subject_id, max_attempts e sincronização
ALTER TABLE public.self_assessments
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS module_id UUID REFERENCES public.modules(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;

ALTER TABLE public.self_assessments
  ALTER COLUMN name DROP NOT NULL;

UPDATE public.self_assessments
SET
  title = COALESCE(title, name),
  name = COALESCE(name, title)
WHERE title IS NULL OR name IS NULL;

CREATE OR REPLACE FUNCTION public.sync_self_assessments_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.title IS NULL AND NEW.name IS NOT NULL THEN
    NEW.title := NEW.name;
  ELSIF NEW.name IS NULL AND NEW.title IS NOT NULL THEN
    NEW.name := NEW.title;
  END IF;

  IF NEW.subject_id IS NULL AND NEW.module_id IS NOT NULL THEN
    SELECT m.subject_id INTO NEW.subject_id
    FROM public.modules m
    WHERE m.id = NEW.module_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_self_assessments_columns ON public.self_assessments;
CREATE TRIGGER trg_sync_self_assessments_columns
  BEFORE INSERT OR UPDATE ON public.self_assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_self_assessments_columns();

-- 4. Tabelas de perguntas, opções e tentativas de autoavaliação
CREATE TABLE IF NOT EXISTS public.self_assessment_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID NOT NULL REFERENCES public.self_assessments(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  question_type TEXT NOT NULL DEFAULT 'multiple_choice',
  order_index INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.self_assessment_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Everyone can view sa_questions" ON public.self_assessment_questions;
CREATE POLICY "Everyone can view sa_questions"
  ON public.self_assessment_questions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Professors can manage sa_questions" ON public.self_assessment_questions;
CREATE POLICY "Professors can manage sa_questions"
  ON public.self_assessment_questions FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.is_admin_user())
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.is_admin_user());

CREATE TABLE IF NOT EXISTS public.self_assessment_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.self_assessment_questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT false,
  order_index INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.self_assessment_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Everyone can view sa_options" ON public.self_assessment_options;
CREATE POLICY "Everyone can view sa_options"
  ON public.self_assessment_options FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Professors can manage sa_options" ON public.self_assessment_options;
CREATE POLICY "Professors can manage sa_options"
  ON public.self_assessment_options FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.is_admin_user())
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.is_admin_user());

CREATE TABLE IF NOT EXISTS public.self_assessment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID NOT NULL REFERENCES public.self_assessments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  score NUMERIC,
  max_score NUMERIC,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.self_assessment_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students can manage own sa_attempts" ON public.self_assessment_attempts;
CREATE POLICY "Students can manage own sa_attempts"
  ON public.self_assessment_attempts FOR ALL TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Professors and admins can view sa_attempts" ON public.self_assessment_attempts;
CREATE POLICY "Professors and admins can view sa_attempts"
  ON public.self_assessment_attempts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.is_admin_user());
