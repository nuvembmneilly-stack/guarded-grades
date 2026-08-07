
-- 1. Topics table (Disciplina → Módulo → Tópico → Material)
CREATE TABLE public.topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  order_index integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view topics" ON public.topics FOR SELECT TO authenticated USING (true);
CREATE POLICY "Professors can manage topics" ON public.topics FOR ALL TO authenticated USING (has_role(auth.uid(), 'professor'::app_role));
CREATE POLICY "Admins can manage topics" ON public.topics FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 2. Link materials to topics (optional topic_id)
ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL;

-- 3. Self-assessment tables
CREATE TABLE public.self_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  max_attempts integer NOT NULL DEFAULT 3,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.self_assessments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view self_assessments" ON public.self_assessments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Professors can manage self_assessments" ON public.self_assessments FOR ALL TO authenticated USING (has_role(auth.uid(), 'professor'::app_role));
CREATE POLICY "Admins can manage self_assessments" ON public.self_assessments FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TABLE public.self_assessment_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.self_assessments(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  question_type text NOT NULL DEFAULT 'multiple_choice',
  order_index integer NOT NULL DEFAULT 0
);
ALTER TABLE public.self_assessment_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view sa_questions" ON public.self_assessment_questions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Professors can manage sa_questions" ON public.self_assessment_questions FOR ALL TO authenticated USING (has_role(auth.uid(), 'professor'::app_role));
CREATE POLICY "Admins can manage sa_questions" ON public.self_assessment_questions FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TABLE public.self_assessment_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.self_assessment_questions(id) ON DELETE CASCADE,
  option_text text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  order_index integer NOT NULL DEFAULT 0
);
ALTER TABLE public.self_assessment_options ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view sa_options" ON public.self_assessment_options FOR SELECT TO authenticated USING (true);
CREATE POLICY "Professors can manage sa_options" ON public.self_assessment_options FOR ALL TO authenticated USING (has_role(auth.uid(), 'professor'::app_role));
CREATE POLICY "Admins can manage sa_options" ON public.self_assessment_options FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TABLE public.self_assessment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.self_assessments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  score numeric,
  max_score numeric,
  completed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.self_assessment_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students can manage own sa_attempts" ON public.self_assessment_attempts FOR ALL TO authenticated USING (auth.uid() = student_id);
CREATE POLICY "Professors can view sa_attempts" ON public.self_assessment_attempts FOR SELECT TO authenticated USING (has_role(auth.uid(), 'professor'::app_role));
CREATE POLICY "Admins can view sa_attempts" ON public.self_assessment_attempts FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 4. Notifications table
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own notifications" ON public.notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own notifications" ON public.notifications FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Authenticated can insert notifications" ON public.notifications FOR INSERT TO authenticated WITH CHECK (true);

-- 5. Course enrollments table (auto-enroll in all subjects of a course)
CREATE TABLE public.course_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(student_id, course_id)
);
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students can view own course_enrollments" ON public.course_enrollments FOR SELECT TO authenticated USING (auth.uid() = student_id);
CREATE POLICY "Students can enroll in courses" ON public.course_enrollments FOR INSERT TO authenticated WITH CHECK (auth.uid() = student_id);
CREATE POLICY "Admins can manage course_enrollments" ON public.course_enrollments FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 6. Function to auto-enroll student in all subjects of a course
CREATE OR REPLACE FUNCTION public.auto_enroll_in_course_subjects()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.enrollments (student_id, subject_id)
  SELECT NEW.student_id, s.id
  FROM public.subjects s
  WHERE s.course_id = NEW.course_id
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_course_enrollment
  AFTER INSERT ON public.course_enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_enroll_in_course_subjects();

-- 7. Update default webcam interval to 20 seconds
ALTER TABLE public.tests ALTER COLUMN webcam_interval_seconds SET DEFAULT 20;

-- 8. Add unique constraint to enrollments to prevent duplicates
ALTER TABLE public.enrollments ADD CONSTRAINT enrollments_student_subject_unique UNIQUE (student_id, subject_id);

-- 9. Allow students to self-enroll (insert) in enrollments
CREATE POLICY "Students can enroll themselves" ON public.enrollments FOR INSERT TO authenticated WITH CHECK (auth.uid() = student_id);

-- 10. Admin policies for exam_results viewing
CREATE POLICY "Admins can view all exam_results" ON public.exam_results FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 11. Admin delete policy for subjects
CREATE POLICY "Admins can delete subjects" ON public.subjects FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 12. Admin manage all modules
CREATE POLICY "Admins can manage all modules" ON public.modules FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 13. Allow professors to view enrollments for their subjects
CREATE POLICY "Professors can view enrollments" ON public.enrollments FOR SELECT TO authenticated USING (
  has_role(auth.uid(), 'professor'::app_role) AND EXISTS (
    SELECT 1 FROM public.subjects WHERE subjects.id = enrollments.subject_id AND subjects.professor_id = auth.uid()
  )
);
