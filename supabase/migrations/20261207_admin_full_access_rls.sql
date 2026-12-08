-- Migration: Acesso total do Administrador (perfis de estudantes, recursos docentes e storage)
-- Nota: usa verificação resiliente compatível com user_roles.role em TEXT ou app_role ENUM.

-- 1. public.profiles: permitir admins criar/atualizar/eliminar qualquer perfil (incluindo fotos de referência)
DROP POLICY IF EXISTS "Admins can manage all profiles" ON public.profiles;
CREATE POLICY "Admins can manage all profiles"
  ON public.profiles
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role::text = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role::text = 'admin'
    )
  );

-- 2. public.user_roles: permitir admins gerir papéis de utilizadores
DROP POLICY IF EXISTS "Admins can manage user_roles" ON public.user_roles;
CREATE POLICY "Admins can manage user_roles"
  ON public.user_roles
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role::text = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role::text = 'admin'
    )
  );

-- 3. Recursos académicos e do professor: acesso completo para admin
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'courses',
    'subjects',
    'enrollments',
    'course_enrollments',
    'modules',
    'topics',
    'materials',
    'tests',
    'questions',
    'question_options',
    'student_answers',
    'exam_results',
    'exam_photos',
    'self_assessments',
    'grades',
    'forum_posts',
    'forum_replies',
    'activity_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS "Admins full access on %I" ON public.%I;', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "Admins full access on %I" ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = ''admin'')) WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = ''admin''));',
        tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- Tabelas opcionais de autoavaliação e documentos
DO $$
DECLARE
  tbl text;
  opt_tables text[] := ARRAY[
    'self_assessment_questions',
    'self_assessment_options',
    'self_assessment_attempts',
    'assessment_documents',
    'assessment_submissions'
  ];
BEGIN
  FOREACH tbl IN ARRAY opt_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS "Admins full access on %I" ON public.%I;', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "Admins full access on %I" ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = ''admin'')) WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = ''admin''));',
        tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 4. Storage: permitir admins gerir ficheiros nos buckets materials e exam_photos
DROP POLICY IF EXISTS "Admins can manage materials storage" ON storage.objects;
CREATE POLICY "Admins can manage materials storage"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id IN ('materials', 'exam_photos')
    AND EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role::text = 'admin'
    )
  )
  WITH CHECK (
    bucket_id IN ('materials', 'exam_photos')
    AND EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role::text = 'admin'
    )
  );
