-- Corrigir repetição de exames/testes mesmo após end_date expirada e manter flag explícita em exam_results

-- 1. Adicionar colunas de controlo de repetição autorizada em public.exam_results
ALTER TABLE public.exam_results
  ADD COLUMN IF NOT EXISTS retake_authorized BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retake_authorized_at TIMESTAMPTZ;

-- 2. Garantir que o CHECK de status em exam_results aceita todos os estados válidos (incluindo retake_authorized e pareceres humanos)
ALTER TABLE public.exam_results
  DROP CONSTRAINT IF EXISTS exam_results_status_check;

ALTER TABLE public.exam_results
  ADD CONSTRAINT exam_results_status_check
  CHECK (status IN ('in_progress', 'completed', 'terminated', 'retake_authorized', 'approved', 'requires_info', 'invalidated'));

-- 3. Atualizar RPC allow_student_assessment_retake para marcar retake_authorized = true em exam_results
-- em vez de apagar a linha (permite repetir mesmo após end_date do exame e aparece em tempo real ao estudante)
CREATE OR REPLACE FUNCTION public.allow_student_assessment_retake(
  p_student_id UUID,
  p_test_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_test_title TEXT;
  v_test_type TEXT;
  v_prev_status TEXT;
  v_prev_score NUMERIC;
  v_link TEXT;
BEGIN
  IF v_caller IS NULL OR NOT (public.is_admin_user() OR public.has_role(v_caller, 'professor')) THEN
    RAISE EXCEPTION 'Sem permissao para autorizar repeticao de avaliacao.';
  END IF;

  SELECT t.title, COALESCE(t.test_type, 'test')
  INTO v_test_title, v_test_type
  FROM public.tests t
  WHERE t.id = p_test_id;

  IF v_test_title IS NULL THEN
    RAISE EXCEPTION 'Avaliacao nao encontrada.';
  END IF;

  SELECT er.status, er.score
  INTO v_prev_status, v_prev_score
  FROM public.exam_results er
  WHERE er.student_id = p_student_id AND er.test_id = p_test_id
  LIMIT 1;

  -- Limpar respostas da tentativa anterior
  DELETE FROM public.student_answers sa
  WHERE sa.student_id = p_student_id
    AND (
      sa.test_id = p_test_id
      OR sa.question_id IN (SELECT q.id FROM public.questions q WHERE q.test_id = p_test_id)
    );

  -- Limpar submissão PDF anterior, caso exista (trabalhos de campo)
  IF to_regclass('public.assessment_submissions') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.assessment_submissions WHERE student_id = $1 AND test_id = $2'
    USING p_student_id, p_test_id;
  END IF;

  -- Repor exam_results com status = 'retake_authorized' e retake_authorized = true
  INSERT INTO public.exam_results (
    student_id,
    test_id,
    score,
    max_score,
    tab_switches,
    started_at,
    finished_at,
    completed_at,
    status,
    manual_grading_pending,
    retake_authorized,
    retake_authorized_at
  )
  VALUES (
    p_student_id,
    p_test_id,
    NULL,
    NULL,
    0,
    now(),
    NULL,
    NULL,
    'retake_authorized',
    false,
    true,
    now()
  )
  ON CONFLICT (student_id, test_id) DO UPDATE SET
    score = NULL,
    max_score = NULL,
    tab_switches = 0,
    started_at = now(),
    finished_at = NULL,
    completed_at = NULL,
    status = 'retake_authorized',
    manual_grading_pending = false,
    retake_authorized = true,
    retake_authorized_at = now();

  -- Registar trilha de auditoria
  INSERT INTO public.activity_logs (user_id, action, details, created_at)
  VALUES (
    p_student_id,
    'assessment_retake_authorized',
    jsonb_build_object(
      'test_id', p_test_id,
      'test_title', v_test_title,
      'authorized_by', v_caller,
      'previous_status', v_prev_status,
      'previous_score', v_prev_score,
      'reason', p_reason,
      'timestamp', now()
    ),
    now()
  );

  v_link := CASE
    WHEN v_test_type = 'exam' THEN '/student/exam/' || p_test_id::text
    ELSE '/student/test/' || p_test_id::text
  END;

  -- Notificar o estudante diretamente na plataforma
  INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
  VALUES (
    p_student_id,
    'Repetição de avaliação autorizada',
    format('Foi autorizada uma nova tentativa para "%s". Já podes aceder e realizar novamente a avaliação.', v_test_title),
    'general',
    v_link,
    jsonb_build_object(
      'test_id', p_test_id,
      'event', 'assessment_retake_authorized',
      'authorized_by', v_caller
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'student_id', p_student_id,
    'test_id', p_test_id,
    'test_title', v_test_title,
    'previous_status', v_prev_status
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.allow_student_assessment_retake(UUID, UUID, TEXT) TO authenticated;
