-- ============================================================================
-- MIGRATION: FIX ASSESSMENTS/EXAMS/GRADES SCHEMA & SUPPORT OPEN-ENDED QUESTIONS
-- Data: 2026-12-10
-- ============================================================================

-- 1. public.tests: alinhar colunas usadas pelo frontend (title/name, assessment_type, assessment_number, questions_count)
ALTER TABLE public.tests
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS assessment_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS assessment_type TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS questions_count INTEGER NOT NULL DEFAULT 0;

UPDATE public.tests
SET
  title = COALESCE(title, name),
  name = COALESCE(name, title)
WHERE title IS NULL OR name IS NULL;

ALTER TABLE public.tests DROP CONSTRAINT IF EXISTS tests_test_type_check;
ALTER TABLE public.tests
  ADD CONSTRAINT tests_test_type_check
  CHECK (test_type IN ('test', 'exam', 'fieldwork'));

CREATE OR REPLACE FUNCTION public.sync_tests_title_name()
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

DROP TRIGGER IF EXISTS trg_sync_tests_title_name ON public.tests;
CREATE TRIGGER trg_sync_tests_title_name
  BEFORE INSERT OR UPDATE ON public.tests
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_tests_title_name();

-- 2. public.questions: sincronizar title <-> question_text e suportar tipos de pergunta (multipla escolha & aberta)
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS question_text TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS question_type TEXT NOT NULL DEFAULT 'multiple_choice',
  ADD COLUMN IF NOT EXISTS points NUMERIC NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS order_index INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.questions
  ALTER COLUMN question_text DROP NOT NULL;

UPDATE public.questions
SET
  question_text = COALESCE(question_text, title),
  title = COALESCE(title, question_text)
WHERE question_text IS NULL OR title IS NULL;

ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_question_type_check;
ALTER TABLE public.questions
  ADD CONSTRAINT questions_question_type_check
  CHECK (question_type IN ('multiple_choice', 'true_false', 'short_answer'));

CREATE OR REPLACE FUNCTION public.sync_questions_text_title()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.question_text IS NULL AND NEW.title IS NOT NULL THEN
    NEW.question_text := NEW.title;
  ELSIF NEW.title IS NULL AND NEW.question_text IS NOT NULL THEN
    NEW.title := NEW.question_text;
  END IF;
  IF NEW.question_type IS NULL THEN
    NEW.question_type := 'multiple_choice';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_questions_text_title ON public.questions;
CREATE TRIGGER trg_sync_questions_text_title
  BEFORE INSERT OR UPDATE ON public.questions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_questions_text_title();

-- 3. public.question_options: sincronizar text <-> option_text
ALTER TABLE public.question_options
  ADD COLUMN IF NOT EXISTS option_text TEXT,
  ADD COLUMN IF NOT EXISTS text TEXT,
  ADD COLUMN IF NOT EXISTS is_correct BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS order_index INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.question_options
  ALTER COLUMN option_text DROP NOT NULL;

UPDATE public.question_options
SET
  option_text = COALESCE(option_text, text),
  text = COALESCE(text, option_text)
WHERE option_text IS NULL OR text IS NULL;

CREATE OR REPLACE FUNCTION public.sync_question_options_text()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.option_text IS NULL AND NEW.text IS NOT NULL THEN
    NEW.option_text := NEW.text;
  ELSIF NEW.text IS NULL AND NEW.option_text IS NOT NULL THEN
    NEW.text := NEW.option_text;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_question_options_text ON public.question_options;
CREATE TRIGGER trg_sync_question_options_text
  BEFORE INSERT OR UPDATE ON public.question_options
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_question_options_text();

-- 4. public.student_answers: suportar respostas abertas, cotacao manual e upsert por (student_id, question_id)
ALTER TABLE public.student_answers
  ADD COLUMN IF NOT EXISTS test_id UUID REFERENCES public.tests(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS points_awarded NUMERIC,
  ADD COLUMN IF NOT EXISTS teacher_feedback TEXT,
  ADD COLUMN IF NOT EXISTS graded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS graded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS answered_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.student_answers sa
SET test_id = q.test_id
FROM public.questions q
WHERE sa.question_id = q.id
  AND sa.test_id IS NULL;

-- Remover eventuais duplicados mantendo a resposta mais recente antes do indice unico
DELETE FROM public.student_answers a
USING public.student_answers b
WHERE a.ctid < b.ctid
  AND a.student_id = b.student_id
  AND a.question_id = b.question_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_answers_student_question
  ON public.student_answers (student_id, question_id);

CREATE INDEX IF NOT EXISTS idx_student_answers_test_student
  ON public.student_answers (test_id, student_id);

DROP POLICY IF EXISTS "Professors can grade answers" ON public.student_answers;
CREATE POLICY "Professors can grade answers"
  ON public.student_answers
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.is_admin_user())
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.is_admin_user());

-- 5. public.exam_results: indicar se ha perguntas abertas por corrigir e permitir atualizacao por docentes
ALTER TABLE public.exam_results
  ADD COLUMN IF NOT EXISTS manual_grading_pending BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS exam_id UUID,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;

DROP POLICY IF EXISTS "Professors can update exam results" ON public.exam_results;
CREATE POLICY "Professors can update exam results"
  ON public.exam_results
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.is_admin_user())
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.is_admin_user());

-- 6. public.grades: garantir existencia da tabela de pauta na Supabase Cloud
CREATE TABLE IF NOT EXISTS public.grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  test1_score NUMERIC DEFAULT 0,
  test2_score NUMERIC DEFAULT 0,
  fieldwork_score NUMERIC DEFAULT 0,
  frequency_score NUMERIC DEFAULT 0,
  exam_score NUMERIC DEFAULT 0,
  retake_score NUMERIC DEFAULT 0,
  final_score NUMERIC DEFAULT 0,
  status TEXT DEFAULT 'pending',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, subject_id)
);

ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students view own grades" ON public.grades;
CREATE POLICY "Students view own grades"
  ON public.grades FOR SELECT
  TO authenticated
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Professors manage grades" ON public.grades;
CREATE POLICY "Professors manage grades"
  ON public.grades FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.is_admin_user())
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.is_admin_user());

-- 7. Grants de schema para garantir que novas tabelas (ex: grades) estejam acessiveis ao PostgREST
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.push_dispatch_settings FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
