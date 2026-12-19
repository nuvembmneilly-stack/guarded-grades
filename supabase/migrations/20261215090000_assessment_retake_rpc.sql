-- RPC para Administrador ou Docente autorizar a repetição de uma avaliação (teste, exame ou trabalho) com 1 clique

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

  -- Limpar respostas anteriores da tentativa anterior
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

  -- Remover o bloqueio da tentativa anterior em exam_results
  DELETE FROM public.exam_results er
  WHERE er.student_id = p_student_id AND er.test_id = p_test_id;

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
