-- ============================================================================
-- MIGRATION: MOTOR INTELIGENTE DE GESTÃO CURRICULAR E PROGRESSÃO ACADÉMICA
-- Data: 2026-12-08
-- Descrição:
--   Estrutura relacional extensível para instituições, departamentos, períodos
--   académicos, planos curriculares por ano/semestre, pré-requisitos, motor de
--   regras configuráveis, matrículas inteligentes, histórico imutável de
--   disciplinas/tentativas e registo oficial de progressões académicas.
-- ============================================================================

-- 1. Arquitetura futura: Instituições, Departamentos e Períodos Académicos
CREATE TABLE IF NOT EXISTS public.institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;

INSERT INTO public.institutions (name, code)
VALUES ('UniOnline — Instituição Principal', 'UNIONLINE-MAIN')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.academic_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  regime TEXT NOT NULL DEFAULT 'anual' CHECK (regime IN ('anual', 'semestral', 'trimestral', 'modular')),
  start_date DATE,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planned', 'active', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.academic_periods ENABLE ROW LEVEL SECURITY;

INSERT INTO public.academic_periods (institution_id, name, code, regime, status)
SELECT id, 'Ano Letivo 2026', '2026', 'anual', 'active'
FROM public.institutions
WHERE code = 'UNIONLINE-MAIN'
ON CONFLICT (code) DO NOTHING;

-- 2. Estender tabelas existentes (courses e subjects) mantendo compatibilidade total
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS duration_years INTEGER NOT NULL DEFAULT 3 CHECK (duration_years >= 1 AND duration_years <= 10),
  ADD COLUMN IF NOT EXISTS regime TEXT NOT NULL DEFAULT 'anual' CHECK (regime IN ('anual', 'semestral', 'trimestral', 'modular')),
  ADD COLUMN IF NOT EXISTS total_credits NUMERIC NOT NULL DEFAULT 180;

ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS credits NUMERIC NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS workload_hours INTEGER NOT NULL DEFAULT 60;

-- 3. Planos Curriculares Versionados, Disciplinas do Plano e Pré-requisitos
CREATE TABLE IF NOT EXISTS public.curriculum_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  version TEXT NOT NULL DEFAULT 'v1',
  name TEXT NOT NULL,
  regime TEXT NOT NULL DEFAULT 'anual' CHECK (regime IN ('anual', 'semestral', 'trimestral', 'modular')),
  total_years INTEGER NOT NULL DEFAULT 3 CHECK (total_years >= 1 AND total_years <= 10),
  is_active BOOLEAN NOT NULL DEFAULT true,
  effective_from DATE DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, version)
);

ALTER TABLE public.curriculum_plans ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.curriculum_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_plan_id UUID NOT NULL REFERENCES public.curriculum_plans(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  curricular_year INTEGER NOT NULL CHECK (curricular_year >= 1 AND curricular_year <= 10),
  semester INTEGER NOT NULL DEFAULT 0 CHECK (semester IN (0, 1, 2)),
  is_mandatory BOOLEAN NOT NULL DEFAULT true,
  credits NUMERIC NOT NULL DEFAULT 6,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (curriculum_plan_id, subject_id)
);

ALTER TABLE public.curriculum_subjects ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.subject_prerequisites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_plan_id UUID NOT NULL REFERENCES public.curriculum_plans(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  prerequisite_subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  requirement_type TEXT NOT NULL DEFAULT 'approved' CHECK (requirement_type IN ('approved', 'completed_frequency')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (subject_id <> prerequisite_subject_id),
  UNIQUE (curriculum_plan_id, subject_id, prerequisite_subject_id)
);

ALTER TABLE public.subject_prerequisites ENABLE ROW LEVEL SECURITY;

-- 4. Motor de Regras Académicas Configuráveis (globais ou por curso)
CREATE TABLE IF NOT EXISTS public.academic_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Regulamento Académico Padrão',
  max_carryover_subjects INTEGER NOT NULL DEFAULT 2 CHECK (max_carryover_subjects >= 0),
  min_passing_grade NUMERIC NOT NULL DEFAULT 10 CHECK (min_passing_grade >= 0 AND min_passing_grade <= 20),
  min_progression_average NUMERIC NOT NULL DEFAULT 10 CHECK (min_progression_average >= 0 AND min_progression_average <= 20),
  min_yearly_approval_rate NUMERIC NOT NULL DEFAULT 60 CHECK (min_yearly_approval_rate >= 0 AND min_yearly_approval_rate <= 100),
  allow_carryover BOOLEAN NOT NULL DEFAULT true,
  block_next_year_if_mandatory_failed BOOLEAN NOT NULL DEFAULT false,
  enforce_prerequisites BOOLEAN NOT NULL DEFAULT true,
  max_retake_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_retake_attempts >= 1),
  require_all_mandatory_for_graduation BOOLEAN NOT NULL DEFAULT true,
  min_graduation_average NUMERIC NOT NULL DEFAULT 10 CHECK (min_graduation_average >= 0 AND min_graduation_average <= 20),
  auto_enroll_carryovers BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.academic_rules ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_rules_global_default
  ON public.academic_rules ((course_id IS NULL))
  WHERE course_id IS NULL AND is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_rules_course_active
  ON public.academic_rules (course_id)
  WHERE course_id IS NOT NULL AND is_active = true;

INSERT INTO public.academic_rules (
  institution_id,
  course_id,
  name,
  max_carryover_subjects,
  min_passing_grade,
  min_progression_average,
  min_yearly_approval_rate,
  allow_carryover,
  block_next_year_if_mandatory_failed,
  enforce_prerequisites,
  max_retake_attempts,
  require_all_mandatory_for_graduation,
  min_graduation_average,
  auto_enroll_carryovers,
  is_active
)
SELECT
  id,
  NULL,
  'Regra Académica Institucional Padrão',
  2,
  10,
  10,
  60,
  true,
  false,
  true,
  3,
  true,
  10,
  true,
  true
FROM public.institutions
WHERE code = 'UNIONLINE-MAIN'
ON CONFLICT DO NOTHING;

-- 5. Matrículas Inteligentes, Registos Históricos de Disciplinas e Progressões
CREATE TABLE IF NOT EXISTS public.student_course_matriculations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  curriculum_plan_id UUID REFERENCES public.curriculum_plans(id) ON DELETE SET NULL,
  academic_period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  current_year INTEGER NOT NULL DEFAULT 1 CHECK (current_year >= 1 AND current_year <= 10),
  status TEXT NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'trancada', 'concluida', 'suspensa')),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_id)
);

ALTER TABLE public.student_course_matriculations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.student_subject_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  matriculation_id UUID NOT NULL REFERENCES public.student_course_matriculations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  curriculum_plan_id UUID REFERENCES public.curriculum_plans(id) ON DELETE SET NULL,
  academic_period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  period_label TEXT NOT NULL DEFAULT '2026',
  curricular_year INTEGER NOT NULL DEFAULT 1 CHECK (curricular_year >= 1 AND curricular_year <= 10),
  enrollment_type TEXT NOT NULL DEFAULT 'regular' CHECK (enrollment_type IN ('regular', 'em_atraso', 'repeticao', 'equivalencia')),
  status TEXT NOT NULL DEFAULT 'em_curso' CHECK (status IN ('em_curso', 'aprovado', 'reprovado', 'em_atraso', 'dispensado')),
  attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  final_grade NUMERIC CHECK (final_grade IS NULL OR (final_grade >= 0 AND final_grade <= 20)),
  frequency_score NUMERIC,
  exam_score NUMERIC,
  retake_score NUMERIC,
  is_mandatory BOOLEAN NOT NULL DEFAULT true,
  credits NUMERIC NOT NULL DEFAULT 6,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_id, subject_id, period_label, attempt_number)
);

ALTER TABLE public.student_subject_records ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_subject_record_per_period
  ON public.student_subject_records (student_id, course_id, subject_id, period_label)
  WHERE status = 'em_curso';

CREATE TABLE IF NOT EXISTS public.academic_progressions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  matriculation_id UUID NOT NULL REFERENCES public.student_course_matriculations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  from_year INTEGER NOT NULL,
  to_year INTEGER NOT NULL,
  academic_period_from TEXT,
  academic_period_to TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('aprovado_avanca', 'avanca_com_atraso', 'retido', 'concluiu_curso')),
  average_grade NUMERIC NOT NULL DEFAULT 0,
  approved_subjects_count INTEGER NOT NULL DEFAULT 0,
  failed_subjects_count INTEGER NOT NULL DEFAULT 0,
  carryover_subject_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  rule_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  processed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.academic_progressions ENABLE ROW LEVEL SECURITY;

-- 6. Segurança e Integridade na Base de Dados (Triggers)

CREATE OR REPLACE FUNCTION public.validate_subject_record_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_course_id UUID;
  v_in_plan BOOLEAN := false;
BEGIN
  SELECT course_id INTO v_subject_course_id
  FROM public.subjects
  WHERE id = NEW.subject_id;

  IF NEW.curriculum_plan_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.curriculum_subjects cs
      JOIN public.curriculum_plans cp ON cp.id = cs.curriculum_plan_id
      WHERE cs.curriculum_plan_id = NEW.curriculum_plan_id
        AND cp.course_id = NEW.course_id
        AND cs.subject_id = NEW.subject_id
    ) INTO v_in_plan;
  END IF;

  IF NOT v_in_plan AND v_subject_course_id IS NOT NULL AND v_subject_course_id <> NEW.course_id THEN
    RAISE EXCEPTION 'Integridade curricular violada: a disciplina (%) não pertence ao curso (%).', NEW.subject_id, NEW.course_id;
  END IF;

  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_subject_record_integrity ON public.student_subject_records;
CREATE TRIGGER trg_validate_subject_record_integrity
  BEFORE INSERT OR UPDATE ON public.student_subject_records
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_subject_record_integrity();

CREATE OR REPLACE FUNCTION public.protect_evaluated_academic_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status IN ('aprovado', 'reprovado', 'em_atraso', 'dispensado') THEN
    IF EXISTS (SELECT 1 FROM public.student_course_matriculations WHERE id = OLD.matriculation_id) THEN
      RAISE EXCEPTION 'Segurança académica: não é permitido apagar registos históricos avaliados (%).', OLD.id;
    END IF;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_evaluated_academic_history ON public.student_subject_records;
CREATE TRIGGER trg_protect_evaluated_academic_history
  BEFORE DELETE ON public.student_subject_records
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_evaluated_academic_history();

CREATE OR REPLACE FUNCTION public.sync_grade_to_subject_record()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min_grade NUMERIC := 10;
  v_course_id UUID;
BEGIN
  SELECT course_id INTO v_course_id FROM public.subjects WHERE id = NEW.subject_id;

  SELECT COALESCE(ar.min_passing_grade, 10) INTO v_min_grade
  FROM public.academic_rules ar
  WHERE ar.is_active = true
    AND (ar.course_id = v_course_id OR ar.course_id IS NULL)
  ORDER BY (ar.course_id IS NOT NULL) DESC, ar.updated_at DESC
  LIMIT 1;

  UPDATE public.student_subject_records ssr
  SET
    frequency_score = NEW.frequency_score,
    exam_score = NEW.exam_score,
    retake_score = NEW.retake_score,
    final_grade = NEW.final_score,
    status = CASE
      WHEN NEW.final_score IS NULL THEN ssr.status
      WHEN NEW.final_score >= v_min_grade THEN 'aprovado'
      ELSE 'reprovado'
    END,
    completed_at = CASE
      WHEN NEW.final_score IS NOT NULL THEN now()
      ELSE ssr.completed_at
    END,
    updated_at = now()
  WHERE ssr.student_id = NEW.student_id
    AND ssr.subject_id = NEW.subject_id
    AND ssr.status IN ('em_curso', 'em_atraso', 'reprovado')
    AND ssr.attempt_number = (
      SELECT MAX(s2.attempt_number)
      FROM public.student_subject_records s2
      WHERE s2.student_id = NEW.student_id
        AND s2.subject_id = NEW.subject_id
    );

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.grades') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_sync_grade_to_subject_record ON public.grades;
    CREATE TRIGGER trg_sync_grade_to_subject_record
      AFTER INSERT OR UPDATE ON public.grades
      FOR EACH ROW
      EXECUTE FUNCTION public.sync_grade_to_subject_record();
  END IF;
END $$;

-- 7. Políticas RLS
DO $$
DECLARE
  tbl TEXT;
  catalog_tables TEXT[] := ARRAY[
    'institutions',
    'departments',
    'academic_periods',
    'curriculum_plans',
    'curriculum_subjects',
    'subject_prerequisites',
    'academic_rules'
  ];
BEGIN
  FOREACH tbl IN ARRAY catalog_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Authenticated can view %I" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Authenticated can view %I" ON public.%I FOR SELECT TO authenticated USING (true);',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "Admins manage %I" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Admins manage %I" ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = ''admin'')) WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = ''admin''));',
      tbl, tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Students view own matriculations" ON public.student_course_matriculations;
CREATE POLICY "Students view own matriculations"
  ON public.student_course_matriculations FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Students create own initial matriculation" ON public.student_course_matriculations;
CREATE POLICY "Students create own initial matriculation"
  ON public.student_course_matriculations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = student_id AND current_year = 1 AND status = 'ativa');

DROP POLICY IF EXISTS "Admins manage all matriculations" ON public.student_course_matriculations;
CREATE POLICY "Admins manage all matriculations"
  ON public.student_course_matriculations FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin'));

DROP POLICY IF EXISTS "Students view own subject records" ON public.student_subject_records;
CREATE POLICY "Students view own subject records"
  ON public.student_subject_records FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Students can insert own subject records" ON public.student_subject_records;
CREATE POLICY "Students can insert own subject records"
  ON public.student_subject_records FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'em_curso'
    AND final_grade IS NULL
  );

DROP POLICY IF EXISTS "Professors manage records of own subjects" ON public.student_subject_records;
CREATE POLICY "Professors manage records of own subjects"
  ON public.student_subject_records FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = subject_id AND s.professor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Professors grade own subjects" ON public.student_subject_records;
CREATE POLICY "Professors grade own subjects"
  ON public.student_subject_records FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = subject_id AND s.professor_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = subject_id AND s.professor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins manage all subject records" ON public.student_subject_records;
CREATE POLICY "Admins manage all subject records"
  ON public.student_subject_records FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin'));

DROP POLICY IF EXISTS "Students view own progressions" ON public.academic_progressions;
CREATE POLICY "Students view own progressions"
  ON public.academic_progressions FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Admins manage all progressions" ON public.academic_progressions;
CREATE POLICY "Admins manage all progressions"
  ON public.academic_progressions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'admin'));

-- 8. Índices de performance
CREATE INDEX IF NOT EXISTS idx_curriculum_plans_course ON public.curriculum_plans(course_id, is_active);
CREATE INDEX IF NOT EXISTS idx_curriculum_subjects_plan_year ON public.curriculum_subjects(curriculum_plan_id, curricular_year);
CREATE INDEX IF NOT EXISTS idx_matriculations_student ON public.student_course_matriculations(student_id, status);
CREATE INDEX IF NOT EXISTS idx_subject_records_student_course ON public.student_subject_records(student_id, course_id, curricular_year);
CREATE INDEX IF NOT EXISTS idx_progressions_student_course ON public.academic_progressions(student_id, course_id, processed_at DESC);

