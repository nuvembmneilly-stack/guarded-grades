-- ============================================================================
-- MIGRATION: SIDEBAR LMS POR DISCIPLINA, PROGRESSO, AULAS SÍNCRONAS,
--            ASSIDUIDADE, JUSTIFICAÇÕES, ACTIVIDADES ALTERNATIVAS,
--            POLÍTICAS 30/70 E AUDITORIA
-- Data: 2026-12-10
-- ============================================================================

-- Helper de permissão docente numa disciplina (ou admin)
CREATE OR REPLACE FUNCTION public.can_manage_subject(_user_id UUID, _subject_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_admin_user()
    OR (
      public.has_role(_user_id, 'professor')
      AND EXISTS (
        SELECT 1
        FROM public.subjects s
        WHERE s.id = _subject_id
          AND (s.professor_id = _user_id OR s.professor_id IS NULL)
      )
    );
$$;

-- Helper de acesso de estudante inscrito numa disciplina
CREATE OR REPLACE FUNCTION public.is_enrolled_in_subject(_user_id UUID, _subject_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.student_id = _user_id AND e.subject_id = _subject_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.course_enrollments ce
      JOIN public.subjects s ON s.course_id = ce.course_id
      WHERE ce.student_id = _user_id AND s.id = _subject_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.student_course_matriculations scm
      JOIN public.subjects s ON s.course_id = scm.course_id
      WHERE scm.student_id = _user_id AND s.id = _subject_id
    );
$$;

-- 1. Evolução pedagógica de public.subjects, modules, topics, materials
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS introduction TEXT,
  ADD COLUMN IF NOT EXISTS general_objective TEXT,
  ADD COLUMN IF NOT EXISTS expected_outcomes TEXT,
  ADD COLUMN IF NOT EXISTS syllabus_summary TEXT,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.modules
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS objectives TEXT,
  ADD COLUMN IF NOT EXISTS completion_rule TEXT NOT NULL DEFAULT 'manual';

ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS objectives TEXT,
  ADD COLUMN IF NOT EXISTS completion_rule TEXT NOT NULL DEFAULT 'manual';

-- Secções personalizadas da disciplina (Modo de Edição LMS)
CREATE TABLE IF NOT EXISTS public.subject_custom_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  description TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subject_custom_sections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View subject custom sections" ON public.subject_custom_sections;
CREATE POLICY "View subject custom sections"
  ON public.subject_custom_sections FOR SELECT TO authenticated
  USING (
    public.can_manage_subject(auth.uid(), subject_id)
    OR (NOT is_hidden AND public.is_enrolled_in_subject(auth.uid(), subject_id))
  );

DROP POLICY IF EXISTS "Manage subject custom sections" ON public.subject_custom_sections;
CREATE POLICY "Manage subject custom sections"
  ON public.subject_custom_sections FOR ALL TO authenticated
  USING (public.can_manage_subject(auth.uid(), subject_id))
  WITH CHECK (public.can_manage_subject(auth.uid(), subject_id));

ALTER TABLE public.materials
  ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS custom_section_id UUID REFERENCES public.subject_custom_sections(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resource_category TEXT NOT NULL DEFAULT 'recurso_tema',
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS order_index INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completion_required BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.materials
  ALTER COLUMN module_id DROP NOT NULL;

UPDATE public.materials m
SET subject_id = mod.subject_id
FROM public.modules mod
WHERE m.module_id = mod.id
  AND m.subject_id IS NULL;

ALTER TABLE public.materials DROP CONSTRAINT IF EXISTS materials_resource_category_check;
ALTER TABLE public.materials
  ADD CONSTRAINT materials_resource_category_check CHECK (
    resource_category IN (
      'plano_analitico',
      'bibliografia',
      'manual',
      'manual_complementar',
      'recurso_tema',
      'link_externo',
      'video',
      'pdf',
      'documento',
      'imagem',
      'outro'
    )
  );

CREATE OR REPLACE FUNCTION public.sync_material_subject_id()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.subject_id IS NULL AND NEW.module_id IS NOT NULL THEN
    SELECT m.subject_id INTO NEW.subject_id
    FROM public.modules m
    WHERE m.id = NEW.module_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_material_subject_id ON public.materials;
CREATE TRIGGER trg_sync_material_subject_id
  BEFORE INSERT OR UPDATE ON public.materials
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_material_subject_id();

-- Permitir associação de fóruns, autoavaliações e testes a tópicos / secção LMS e visibilidade
ALTER TABLE public.forum_posts
  ADD COLUMN IF NOT EXISTS topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS forum_category TEXT NOT NULL DEFAULT 'discussao';

ALTER TABLE public.tests
  ADD COLUMN IF NOT EXISTS topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.self_assessments
  ADD COLUMN IF NOT EXISTS topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false;

-- 2. Anúncios da disciplina (Secção Geral)
CREATE TABLE IF NOT EXISTS public.subject_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  content TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subject_announcements_subject
  ON public.subject_announcements (subject_id, created_at DESC);

ALTER TABLE public.subject_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View subject announcements" ON public.subject_announcements;
CREATE POLICY "View subject announcements"
  ON public.subject_announcements FOR SELECT TO authenticated
  USING (
    public.can_manage_subject(auth.uid(), subject_id)
    OR (NOT is_hidden AND public.is_enrolled_in_subject(auth.uid(), subject_id))
  );

DROP POLICY IF EXISTS "Manage subject announcements" ON public.subject_announcements;
CREATE POLICY "Manage subject announcements"
  ON public.subject_announcements FOR ALL TO authenticated
  USING (public.can_manage_subject(auth.uid(), subject_id))
  WITH CHECK (public.can_manage_subject(auth.uid(), subject_id));

-- 3. Progresso individual do estudante na Sidebar LMS
CREATE TABLE IF NOT EXISTS public.lms_item_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (
    item_type IN (
      'material',
      'topic',
      'module',
      'self_assessment',
      'test',
      'forum',
      'class_session',
      'custom_activity'
    )
  ),
  item_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_lms_item_progress_student_subject
  ON public.lms_item_progress (student_id, subject_id);

ALTER TABLE public.lms_item_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students manage own lms progress" ON public.lms_item_progress;
CREATE POLICY "Students manage own lms progress"
  ON public.lms_item_progress FOR ALL TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Professors and admins view lms progress" ON public.lms_item_progress;
CREATE POLICY "Professors and admins view lms progress"
  ON public.lms_item_progress FOR SELECT TO authenticated
  USING (public.can_manage_subject(auth.uid(), subject_id));

-- Impedir que avaliações formais (tests) sejam marcadas como concluídas apenas por abertura
CREATE OR REPLACE FUNCTION public.validate_lms_item_progress_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.item_type = 'test' AND NEW.status = 'completed' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.exam_results er
      WHERE er.test_id = NEW.item_id
        AND er.student_id = NEW.student_id
        AND er.status IN ('completed', 'approved')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.assessment_submissions sub
      WHERE sub.test_id = NEW.item_id
        AND sub.student_id = NEW.student_id
    ) THEN
      RAISE EXCEPTION 'Avaliações só podem ser concluídas após submissão efetiva.';
    END IF;
  END IF;

  IF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  ELSIF NEW.status <> 'completed' THEN
    NEW.completed_at := NULL;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_lms_item_progress_write ON public.lms_item_progress;
CREATE TRIGGER trg_validate_lms_item_progress_write
  BEFORE INSERT OR UPDATE ON public.lms_item_progress
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_lms_item_progress_write();

-- 4. Evolução de class_sessions (ligação a módulo/tema + publicação)
ALTER TABLE public.class_sessions
  ADD COLUMN IF NOT EXISTS module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_class_sessions_module_topic
  ON public.class_sessions (module_id, topic_id);

-- 5. Controlo de presenças nas aulas síncronas (public.class_attendance)
CREATE TABLE IF NOT EXISTS public.class_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_session_id UUID NOT NULL REFERENCES public.class_sessions(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ,
  left_at TIMESTAMPTZ,
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  status TEXT NOT NULL DEFAULT 'absent' CHECK (
    status IN (
      'present',
      'late',
      'partial',
      'absent',
      'justified_absence',
      'recovered_alternative'
    )
  ),
  points_awarded NUMERIC NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  possible_points NUMERIC NOT NULL DEFAULT 1 CHECK (possible_points > 0),
  verification_source TEXT NOT NULL DEFAULT 'pending_confirmation' CHECK (
    verification_source IN (
      'pending_join_click',
      'teacher_confirmed',
      'csv_import',
      'justification_approved',
      'alternative_activity',
      'system_absent'
    )
  ),
  confirmed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (class_session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_class_attendance_student_subject
  ON public.class_attendance (student_id, subject_id);

CREATE INDEX IF NOT EXISTS idx_class_attendance_session
  ON public.class_attendance (class_session_id, status);

ALTER TABLE public.class_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students view own attendance" ON public.class_attendance;
CREATE POLICY "Students view own attendance"
  ON public.class_attendance FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

-- Estudante apenas pode registar clique inicial pendente (nunca confirmar presença nem atribuir pontuação cheia)
DROP POLICY IF EXISTS "Students log pending join click" ON public.class_attendance;
CREATE POLICY "Students log pending join click"
  ON public.class_attendance FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'partial'
    AND verification_source = 'pending_join_click'
    AND points_awarded = 0
    AND confirmed_by IS NULL
    AND public.is_enrolled_in_subject(auth.uid(), subject_id)
  );

DROP POLICY IF EXISTS "Professors and admins manage subject attendance" ON public.class_attendance;
CREATE POLICY "Professors and admins manage subject attendance"
  ON public.class_attendance FOR ALL TO authenticated
  USING (public.can_manage_subject(auth.uid(), subject_id))
  WITH CHECK (public.can_manage_subject(auth.uid(), subject_id));

-- 6. Justificações de ausência / internet instável + bucket privado
CREATE TABLE IF NOT EXISTS public.attendance_justifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_session_id UUID NOT NULL REFERENCES public.class_sessions(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason_category TEXT NOT NULL CHECK (
    reason_category IN (
      'sem_internet',
      'energia_eletrica',
      'problema_tecnico',
      'saude',
      'trabalho_forca_maior',
      'outro'
    )
  ),
  connectivity_description TEXT NOT NULL CHECK (char_length(trim(connectivity_description)) >= 5),
  attachment_url TEXT,
  attachment_path TEXT,
  requests_alternative BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_justifications_student
  ON public.attendance_justifications (student_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_justifications_subject
  ON public.attendance_justifications (subject_id, status, created_at DESC);

ALTER TABLE public.attendance_justifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students view own justifications" ON public.attendance_justifications;
CREATE POLICY "Students view own justifications"
  ON public.attendance_justifications FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Students submit own justifications" ON public.attendance_justifications;
CREATE POLICY "Students submit own justifications"
  ON public.attendance_justifications FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND public.is_enrolled_in_subject(auth.uid(), subject_id)
  );

DROP POLICY IF EXISTS "Professors and admins manage justifications" ON public.attendance_justifications;
CREATE POLICY "Professors and admins manage justifications"
  ON public.attendance_justifications FOR ALL TO authenticated
  USING (public.can_manage_subject(auth.uid(), subject_id))
  WITH CHECK (public.can_manage_subject(auth.uid(), subject_id));

-- Bucket privado para comprovativos de justificação e entregas alternativas (NÃO público)
INSERT INTO storage.buckets (id, name, public)
VALUES ('attendance_attachments', 'attendance_attachments', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "Students upload own attendance attachments" ON storage.objects;
CREATE POLICY "Students upload own attendance attachments"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'attendance_attachments'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "View own or authorized attendance attachments" ON storage.objects;
CREATE POLICY "View own or authorized attendance attachments"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'attendance_attachments'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_role(auth.uid(), 'professor')
      OR public.is_admin_user()
    )
  );

DROP POLICY IF EXISTS "Admins delete attendance attachments" ON storage.objects;
CREATE POLICY "Admins delete attendance attachments"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'attendance_attachments' AND public.is_admin_user());

-- 7. Actividades alternativas de compensação (public.alternative_activities)
CREATE TABLE IF NOT EXISTS public.alternative_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  justification_id UUID REFERENCES public.attendance_justifications(id) ON DELETE SET NULL,
  class_session_id UUID NOT NULL REFERENCES public.class_sessions(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL CHECK (
    activity_type IN ('gravacao', 'questoes', 'forum', 'reflexao', 'trabalho', 'questionario')
  ),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  description TEXT NOT NULL,
  evaluation_criteria TEXT,
  due_at TIMESTAMPTZ,
  equivalent_points NUMERIC NOT NULL DEFAULT 1 CHECK (equivalent_points >= 0 AND equivalent_points <= 1),
  submission_text TEXT,
  submission_url TEXT,
  submission_path TEXT,
  submitted_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'submitted', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alternative_activities_student
  ON public.alternative_activities (student_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_alternative_activities_subject
  ON public.alternative_activities (subject_id, status, created_at DESC);

ALTER TABLE public.alternative_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students view own alternative activities" ON public.alternative_activities;
CREATE POLICY "Students view own alternative activities"
  ON public.alternative_activities FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Students submit own alternative activities" ON public.alternative_activities;
CREATE POLICY "Students submit own alternative activities"
  ON public.alternative_activities FOR UPDATE TO authenticated
  USING (auth.uid() = student_id AND status IN ('assigned', 'submitted', 'rejected'))
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'submitted'
    AND reviewed_by IS NULL
  );

DROP POLICY IF EXISTS "Professors and admins manage alternative activities" ON public.alternative_activities;
CREATE POLICY "Professors and admins manage alternative activities"
  ON public.alternative_activities FOR ALL TO authenticated
  USING (public.can_manage_subject(auth.uid(), subject_id))
  WITH CHECK (public.can_manage_subject(auth.uid(), subject_id));

-- Quando actividade alternativa for aprovada pelo docente, refletir automaticamente em class_attendance
CREATE OR REPLACE FUNCTION public.handle_alternative_activity_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session_title TEXT;
BEGIN
  IF NEW.status = 'approved' AND (OLD.status IS DISTINCT FROM 'approved') THEN
    INSERT INTO public.class_attendance (
      class_session_id,
      subject_id,
      student_id,
      status,
      points_awarded,
      possible_points,
      verification_source,
      confirmed_by,
      confirmed_at,
      notes,
      updated_at
    )
    VALUES (
      NEW.class_session_id,
      NEW.subject_id,
      NEW.student_id,
      'recovered_alternative',
      COALESCE(NEW.equivalent_points, 1),
      1,
      'alternative_activity',
      COALESCE(NEW.reviewed_by, auth.uid()),
      now(),
      CONCAT('Compensação aprovada: ', NEW.title),
      now()
    )
    ON CONFLICT (class_session_id, student_id)
    DO UPDATE SET
      status = 'recovered_alternative',
      points_awarded = GREATEST(public.class_attendance.points_awarded, EXCLUDED.points_awarded),
      verification_source = 'alternative_activity',
      confirmed_by = EXCLUDED.confirmed_by,
      confirmed_at = now(),
      notes = EXCLUDED.notes,
      updated_at = now();

    SELECT cs.title INTO v_session_title
    FROM public.class_sessions cs
    WHERE cs.id = NEW.class_session_id;

    INSERT INTO public.notifications (user_id, title, message, type, link)
    VALUES (
      NEW.student_id,
      'Actividade alternativa aprovada',
      CONCAT('A tua actividade "', NEW.title, '" para a aula "', COALESCE(v_session_title, 'Aula'), '" foi aprovada e contabilizada na assiduidade.'),
      'attendance',
      '/student/classes'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_alternative_activity_approval ON public.alternative_activities;
CREATE TRIGGER trg_handle_alternative_activity_approval
  AFTER UPDATE ON public.alternative_activities
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_alternative_activity_approval();

-- 8. Políticas configuráveis de assiduidade & classificação (30% Assiduidade / 70% Avaliações)
CREATE TABLE IF NOT EXISTS public.attendance_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  academic_period_id UUID REFERENCES public.academic_periods(id) ON DELETE CASCADE,
  attendance_weight NUMERIC NOT NULL DEFAULT 0.30 CHECK (attendance_weight >= 0 AND attendance_weight <= 1),
  evaluations_weight NUMERIC NOT NULL DEFAULT 0.70 CHECK (evaluations_weight >= 0 AND evaluations_weight <= 1),
  min_presence_duration_percent INTEGER NOT NULL DEFAULT 75 CHECK (min_presence_duration_percent >= 1 AND min_presence_duration_percent <= 100),
  late_tolerance_minutes INTEGER NOT NULL DEFAULT 15 CHECK (late_tolerance_minutes >= 0 AND late_tolerance_minutes <= 120),
  late_credit_ratio NUMERIC NOT NULL DEFAULT 0.75 CHECK (late_credit_ratio >= 0 AND late_credit_ratio <= 1),
  partial_credit_ratio NUMERIC NOT NULL DEFAULT 0.50 CHECK (partial_credit_ratio >= 0 AND partial_credit_ratio <= 1),
  justified_absence_mode TEXT NOT NULL DEFAULT 'require_alternative' CHECK (
    justified_absence_mode IN ('neutral_exclude', 'require_alternative', 'zero')
  ),
  allow_internet_justifications BOOLEAN NOT NULL DEFAULT true,
  no_sessions_fallback_mode TEXT NOT NULL DEFAULT 'full_evaluations' CHECK (
    no_sessions_fallback_mode IN ('full_evaluations', 'zero_attendance')
  ),
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_attendance_policy_weights_sum_100 CHECK (
    ROUND((attendance_weight + evaluations_weight)::numeric, 4) = 1.0000
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_policies_global
  ON public.attendance_policies ((subject_id IS NULL AND course_id IS NULL AND academic_period_id IS NULL))
  WHERE subject_id IS NULL AND course_id IS NULL AND academic_period_id IS NULL AND is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_policies_scope
  ON public.attendance_policies (
    COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(academic_period_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE is_active = true;

INSERT INTO public.attendance_policies (
  course_id,
  subject_id,
  academic_period_id,
  attendance_weight,
  evaluations_weight,
  min_presence_duration_percent,
  late_tolerance_minutes,
  late_credit_ratio,
  partial_credit_ratio,
  justified_absence_mode,
  allow_internet_justifications,
  no_sessions_fallback_mode,
  is_active
)
VALUES (
  NULL, NULL, NULL,
  0.30, 0.70,
  75, 15, 0.75, 0.50,
  'require_alternative', true, 'full_evaluations', true
)
ON CONFLICT DO NOTHING;

ALTER TABLE public.attendance_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated view attendance policies" ON public.attendance_policies;
CREATE POLICY "Authenticated view attendance policies"
  ON public.attendance_policies FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage attendance policies" ON public.attendance_policies;
CREATE POLICY "Admins manage attendance policies"
  ON public.attendance_policies FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- 9. Extensão de public.grades para detalhar 30% Assiduidade + 70% Avaliações
ALTER TABLE public.grades
  ADD COLUMN IF NOT EXISTS attendance_score NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS attendance_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS evaluations_score NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS attendance_weight NUMERIC DEFAULT 0.30,
  ADD COLUMN IF NOT EXISTS evaluations_weight NUMERIC DEFAULT 0.70,
  ADD COLUMN IF NOT EXISTS calculation_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 10. Tabela e trigger de auditoria de presenças, justificações, actividades, políticas e notas
CREATE TABLE IF NOT EXISTS public.attendance_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID,
  subject_id UUID,
  student_id UUID,
  actor_id UUID,
  action TEXT NOT NULL,
  previous_data JSONB,
  new_data JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_audit_logs_created
  ON public.attendance_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_audit_logs_subject_student
  ON public.attendance_audit_logs (subject_id, student_id, created_at DESC);

ALTER TABLE public.attendance_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and authorized professors view attendance audit" ON public.attendance_audit_logs;
CREATE POLICY "Admins and authorized professors view attendance audit"
  ON public.attendance_audit_logs FOR SELECT TO authenticated
  USING (
    public.is_admin_user()
    OR (subject_id IS NOT NULL AND public.can_manage_subject(auth.uid(), subject_id))
  );

DROP POLICY IF EXISTS "Students view own attendance audit" ON public.attendance_audit_logs;
CREATE POLICY "Students view own attendance audit"
  ON public.attendance_audit_logs FOR SELECT TO authenticated
  USING (auth.uid() = student_id);

CREATE OR REPLACE FUNCTION public.log_attendance_audit_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_id UUID;
  v_student_id UUID;
  v_entity_id UUID;
  v_prev JSONB := NULL;
  v_next JSONB := NULL;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_prev := to_jsonb(OLD);
    v_entity_id := OLD.id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_next := to_jsonb(NEW);
    v_entity_id := NEW.id;
  END IF;

  IF TG_TABLE_NAME IN ('class_attendance', 'attendance_justifications', 'alternative_activities', 'grades') THEN
    v_subject_id := COALESCE((v_next ->> 'subject_id')::uuid, (v_prev ->> 'subject_id')::uuid);
    v_student_id := COALESCE((v_next ->> 'student_id')::uuid, (v_prev ->> 'student_id')::uuid);
  ELSIF TG_TABLE_NAME = 'attendance_policies' THEN
    v_subject_id := COALESCE((v_next ->> 'subject_id')::uuid, (v_prev ->> 'subject_id')::uuid);
  END IF;

  INSERT INTO public.attendance_audit_logs (
    entity_type,
    entity_id,
    subject_id,
    student_id,
    actor_id,
    action,
    previous_data,
    new_data
  )
  VALUES (
    TG_TABLE_NAME,
    v_entity_id,
    v_subject_id,
    v_student_id,
    auth.uid(),
    TG_OP,
    v_prev,
    v_next
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_class_attendance ON public.class_attendance;
CREATE TRIGGER trg_audit_class_attendance
  AFTER INSERT OR UPDATE OR DELETE ON public.class_attendance
  FOR EACH ROW EXECUTE FUNCTION public.log_attendance_audit_event();

DROP TRIGGER IF EXISTS trg_audit_attendance_justifications ON public.attendance_justifications;
CREATE TRIGGER trg_audit_attendance_justifications
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance_justifications
  FOR EACH ROW EXECUTE FUNCTION public.log_attendance_audit_event();

DROP TRIGGER IF EXISTS trg_audit_alternative_activities ON public.alternative_activities;
CREATE TRIGGER trg_audit_alternative_activities
  AFTER INSERT OR UPDATE OR DELETE ON public.alternative_activities
  FOR EACH ROW EXECUTE FUNCTION public.log_attendance_audit_event();

DROP TRIGGER IF EXISTS trg_audit_attendance_policies ON public.attendance_policies;
CREATE TRIGGER trg_audit_attendance_policies
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance_policies
  FOR EACH ROW EXECUTE FUNCTION public.log_attendance_audit_event();

DROP TRIGGER IF EXISTS trg_audit_grades_changes ON public.grades;
CREATE TRIGGER trg_audit_grades_changes
  AFTER INSERT OR UPDATE ON public.grades
  FOR EACH ROW EXECUTE FUNCTION public.log_attendance_audit_event();

-- 11. Realtime & Grants PostgREST
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'subject_announcements',
    'lms_item_progress',
    'class_attendance',
    'attendance_justifications',
    'alternative_activities'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $$;

GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.push_dispatch_settings FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
