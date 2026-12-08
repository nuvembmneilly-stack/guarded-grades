-- Migração: Políticas RLS para Parecer do Professor & Logs de Proctoring

-- 1. activity_logs: permitir professor inserir logs de proctoring
DROP POLICY IF EXISTS "Professors can insert proctoring logs" ON public.activity_logs;
CREATE POLICY "Professors can insert proctoring logs"
  ON public.activity_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'professor')
    OR public.has_role(auth.uid(), 'admin')
    OR auth.uid() = user_id
  );

DROP POLICY IF EXISTS "Professors can view all logs" ON public.activity_logs;
CREATE POLICY "Professors can view all logs"
  ON public.activity_logs
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'professor')
    OR public.has_role(auth.uid(), 'admin')
    OR auth.uid() = user_id
  );

-- 2. exam_results: permitir professor UPDATE e INSERT
DROP POLICY IF EXISTS "Professors can update exam results" ON public.exam_results;
CREATE POLICY "Professors can update exam results"
  ON public.exam_results
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'professor') OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Professors can insert exam results" ON public.exam_results;
CREATE POLICY "Professors can insert exam results"
  ON public.exam_results
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'professor') OR public.has_role(auth.uid(), 'admin'));
