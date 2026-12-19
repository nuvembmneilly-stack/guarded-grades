-- Migration: Configurações centralizadas, banco de questões reutilizáveis e baralhamento por estudante

-- 1. Tabela centralizada de configurações da plataforma (platformSettings & retenção de fotos)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can view platform_settings" ON public.platform_settings;
CREATE POLICY "Authenticated can view platform_settings"
  ON public.platform_settings
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage platform_settings" ON public.platform_settings;
CREATE POLICY "Admins manage platform_settings"
  ON public.platform_settings
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- 2. Banco de questões reutilizáveis para docentes e administradores
CREATE TABLE IF NOT EXISTS public.question_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  question_type TEXT NOT NULL DEFAULT 'multiple_choice' CHECK (question_type IN ('multiple_choice', 'short_answer')),
  points NUMERIC NOT NULL DEFAULT 1,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_bank_subject ON public.question_bank(subject_id);
CREATE INDEX IF NOT EXISTS idx_question_bank_owner ON public.question_bank(owner_id);

ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Professors and admins manage question_bank" ON public.question_bank;
CREATE POLICY "Professors and admins manage question_bank"
  ON public.question_bank
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.has_role(auth.uid(), 'professor'))
  WITH CHECK (public.is_admin_user() OR public.has_role(auth.uid(), 'professor'));

-- 3. Opções de ordenação aleatória de perguntas e opções por estudante em tests
ALTER TABLE public.tests
  ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shuffle_options BOOLEAN NOT NULL DEFAULT false;
