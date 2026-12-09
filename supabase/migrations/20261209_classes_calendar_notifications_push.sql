-- ============================================================================
-- MIGRATION: GESTÃO DE AULAS, CALENDÁRIO ACADÉMICO, LEMBRETES & WEB PUSH
-- Data: 2026-12-09
-- Fuso Horário Base: Africa/Maputo (UTC+02:00)
-- ============================================================================

-- 1. Extensões necessárias para tarefas agendadas persistentes offline
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Adaptar tabela existente public.notifications preservando registos
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS link TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
CREATE POLICY "Users view own notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated users can insert notifications" ON public.notifications;
CREATE POLICY "Authenticated users can insert notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

-- 3. Tabela principal de Aulas (class_sessions)
CREATE TABLE IF NOT EXISTS public.class_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  description TEXT,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  professor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER GENERATED ALWAYS AS (
    GREATEST(1, (ROUND(EXTRACT(EPOCH FROM (ends_at - starts_at)) / 60))::integer)
  ) STORED,
  class_type TEXT NOT NULL CHECK (class_type IN ('online', 'presencial', 'gravada')),
  meeting_url TEXT,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada', 'em_andamento', 'concluida', 'cancelada')),
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_class_sessions_time_range CHECK (ends_at > starts_at),
  CONSTRAINT chk_class_sessions_meeting_url CHECK (
    meeting_url IS NULL OR trim(meeting_url) = '' OR meeting_url ~* '^https?://'
  )
);

CREATE INDEX IF NOT EXISTS idx_class_sessions_subject_starts
  ON public.class_sessions (subject_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_class_sessions_course_starts
  ON public.class_sessions (course_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_class_sessions_professor_starts
  ON public.class_sessions (professor_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_class_sessions_status_starts
  ON public.class_sessions (status, starts_at);

ALTER TABLE public.class_sessions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'class_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.class_sessions;
  END IF;
END $$;

-- Políticas RLS rigorosas em public.class_sessions
DROP POLICY IF EXISTS "Admins manage all class sessions" ON public.class_sessions;
CREATE POLICY "Admins manage all class sessions"
  ON public.class_sessions
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Professors view assigned class sessions" ON public.class_sessions;
CREATE POLICY "Professors view assigned class sessions"
  ON public.class_sessions
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'professor')
    AND (
      professor_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.subjects s
        WHERE s.id = class_sessions.subject_id
          AND s.professor_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Professors create assigned class sessions" ON public.class_sessions;
CREATE POLICY "Professors create assigned class sessions"
  ON public.class_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'professor')
    AND EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = class_sessions.subject_id
        AND s.professor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Professors update assigned class sessions" ON public.class_sessions;
CREATE POLICY "Professors update assigned class sessions"
  ON public.class_sessions
  FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'professor')
    AND EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = class_sessions.subject_id
        AND s.professor_id = auth.uid()
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'professor')
    AND EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = class_sessions.subject_id
        AND s.professor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Professors delete assigned class sessions" ON public.class_sessions;
CREATE POLICY "Professors delete assigned class sessions"
  ON public.class_sessions
  FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'professor')
    AND EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = class_sessions.subject_id
        AND s.professor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Students view enrolled class sessions" ON public.class_sessions;
CREATE POLICY "Students view enrolled class sessions"
  ON public.class_sessions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.student_id = auth.uid()
        AND e.subject_id = class_sessions.subject_id
    )
    OR EXISTS (
      SELECT 1 FROM public.course_enrollments ce
      WHERE ce.student_id = auth.uid()
        AND ce.course_id = class_sessions.course_id
    )
    OR EXISTS (
      SELECT 1 FROM public.student_course_matriculations scm
      WHERE scm.student_id = auth.uid()
        AND scm.course_id = class_sessions.course_id
        AND scm.status = 'ativa'
    )
  );

-- 4. Fila Persistente de Lembretes (class_reminders) e Idempotência (class_reminder_deliveries)
CREATE TABLE IF NOT EXISTS public.class_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_session_id UUID NOT NULL REFERENCES public.class_sessions(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL CHECK (reminder_type IN ('24h', '1h', '15m', 'start')),
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'cancelled', 'failed')),
  sent_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (class_session_id, reminder_type)
);

CREATE INDEX IF NOT EXISTS idx_class_reminders_pending_due
  ON public.class_reminders (scheduled_for)
  WHERE status = 'pending';

ALTER TABLE public.class_reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and professors view class reminders" ON public.class_reminders;
CREATE POLICY "Admins and professors view class reminders"
  ON public.class_reminders
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_user()
    OR EXISTS (
      SELECT 1
      FROM public.class_sessions cs
      LEFT JOIN public.subjects s ON s.id = cs.subject_id
      WHERE cs.id = class_reminders.class_session_id
        AND (cs.professor_id = auth.uid() OR s.professor_id = auth.uid())
    )
  );

CREATE TABLE IF NOT EXISTS public.class_reminder_deliveries (
  reminder_id UUID NOT NULL REFERENCES public.class_reminders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_id UUID REFERENCES public.notifications(id) ON DELETE SET NULL,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (reminder_id, user_id)
);

ALTER TABLE public.class_reminder_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own reminder deliveries" ON public.class_reminder_deliveries;
CREATE POLICY "Users view own reminder deliveries"
  ON public.class_reminder_deliveries
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin_user());

-- 5. Subscrições Web Push dos utilizadores
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_enabled
  ON public.push_subscriptions (user_id, enabled);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users manage own push subscriptions"
  ON public.push_subscriptions
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins view push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Admins view push subscriptions"
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

-- Tabela opcional de configuração do webhook de Push para pg_net (acesso restrito ao backend)
CREATE TABLE IF NOT EXISTS public.push_dispatch_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  edge_function_url TEXT,
  webhook_secret TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.push_dispatch_settings ENABLE ROW LEVEL SECURITY;

-- 6. Funções de Destinatários, Agendamento e Processamento Persistente
CREATE OR REPLACE FUNCTION public.get_class_session_recipients(p_session_id UUID)
RETURNS TABLE (user_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH target AS (
    SELECT cs.course_id, cs.subject_id, cs.professor_id
    FROM public.class_sessions cs
    WHERE cs.id = p_session_id
  )
  SELECT DISTINCT recipient_id AS user_id
  FROM (
    SELECT t.professor_id AS recipient_id
    FROM target t
    WHERE t.professor_id IS NOT NULL

    UNION

    SELECT e.student_id AS recipient_id
    FROM public.enrollments e
    JOIN target t ON t.subject_id = e.subject_id
    WHERE e.student_id IS NOT NULL

    UNION

    SELECT ce.student_id AS recipient_id
    FROM public.course_enrollments ce
    JOIN target t ON t.course_id = ce.course_id
    WHERE ce.student_id IS NOT NULL

    UNION

    SELECT scm.student_id AS recipient_id
    FROM public.student_course_matriculations scm
    JOIN target t ON t.course_id = scm.course_id
    WHERE scm.student_id IS NOT NULL
      AND scm.status = 'ativa'
  ) r;
$$;

CREATE OR REPLACE FUNCTION public.dispatch_push_notification_batch(p_payload JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
  v_headers JSONB;
BEGIN
  SELECT edge_function_url, webhook_secret
  INTO v_url, v_secret
  FROM public.push_dispatch_settings
  WHERE id = 1;

  IF v_url IS NULL OR trim(v_url) = '' THEN
    RETURN;
  END IF;

  v_headers := jsonb_build_object('Content-Type', 'application/json');
  IF v_secret IS NOT NULL AND trim(v_secret) <> '' THEN
    v_headers := v_headers || jsonb_build_object('x-push-secret', v_secret);
  END IF;

  PERFORM net.http_post(
    url := v_url,
    headers := v_headers,
    body := p_payload
  );
EXCEPTION WHEN OTHERS THEN
  -- Falha de rede nunca deve reverter transações de aulas ou lembretes in-app
  NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_class_session_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_course_id UUID;
  v_subject_professor_id UUID;
BEGIN
  NEW.title := trim(NEW.title);

  IF NEW.meeting_url IS NOT NULL AND trim(NEW.meeting_url) = '' THEN
    NEW.meeting_url := NULL;
  END IF;

  IF NEW.location IS NOT NULL AND trim(NEW.location) = '' THEN
    NEW.location := NULL;
  END IF;

  IF NEW.class_type IN ('online', 'gravada') AND (NEW.meeting_url IS NULL OR trim(NEW.meeting_url) = '') THEN
    RAISE EXCEPTION 'Para aulas do tipo %, é obrigatório indicar um link de acesso válido.', NEW.class_type;
  END IF;

  SELECT s.course_id, s.professor_id
  INTO v_subject_course_id, v_subject_professor_id
  FROM public.subjects s
  WHERE s.id = NEW.subject_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Disciplina inválida (%).', NEW.subject_id;
  END IF;

  IF v_subject_course_id IS NOT NULL AND v_subject_course_id <> NEW.course_id THEN
    RAISE EXCEPTION 'A disciplina selecionada não pertence ao curso indicado.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_admin_user() THEN
    IF NOT public.has_role(auth.uid(), 'professor') OR v_subject_professor_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Sem permissão para gerir aulas desta disciplina.';
    END IF;
  END IF;

  IF NEW.status = 'cancelada' AND NEW.cancelled_at IS NULL THEN
    NEW.cancelled_at := now();
  ELSIF NEW.status <> 'cancelada' THEN
    NEW.cancelled_at := NULL;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_class_session_before_write ON public.class_sessions;
CREATE TRIGGER trg_validate_class_session_before_write
  BEFORE INSERT OR UPDATE ON public.class_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_class_session_before_write();

CREATE OR REPLACE FUNCTION public.schedule_reminders_for_class(p_session_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session RECORD;
  v_item RECORD;
  v_status TEXT;
BEGIN
  SELECT id, starts_at, status
  INTO v_session
  FROM public.class_sessions
  WHERE id = p_session_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_session.status IN ('cancelada', 'concluida') THEN
    UPDATE public.class_reminders
    SET status = 'cancelled', updated_at = now()
    WHERE class_session_id = p_session_id
      AND status IN ('pending', 'processing');
    RETURN;
  END IF;

  FOR v_item IN
    SELECT * FROM (
      VALUES
        ('24h', v_session.starts_at - interval '24 hours'),
        ('1h', v_session.starts_at - interval '1 hour'),
        ('15m', v_session.starts_at - interval '15 minutes'),
        ('start', v_session.starts_at)
    ) AS t(reminder_type, scheduled_for)
  LOOP
    -- Janela de 2 minutos para ainda enviar se agendada para o momento imediato
    IF v_item.scheduled_for < (now() - interval '2 minutes') THEN
      v_status := 'cancelled';
    ELSE
      v_status := 'pending';
    END IF;

    INSERT INTO public.class_reminders (
      class_session_id,
      reminder_type,
      scheduled_for,
      status,
      sent_at,
      last_error,
      updated_at
    )
    VALUES (
      p_session_id,
      v_item.reminder_type,
      v_item.scheduled_for,
      v_status,
      NULL,
      NULL,
      now()
    )
    ON CONFLICT (class_session_id, reminder_type)
    DO UPDATE SET
      scheduled_for = EXCLUDED.scheduled_for,
      status = CASE
        WHEN class_reminders.scheduled_for IS DISTINCT FROM EXCLUDED.scheduled_for
          OR class_reminders.status = 'cancelled'
          THEN EXCLUDED.status
        ELSE class_reminders.status
      END,
      sent_at = CASE
        WHEN class_reminders.scheduled_for IS DISTINCT FROM EXCLUDED.scheduled_for
          OR class_reminders.status = 'cancelled'
          THEN NULL
        ELSE class_reminders.sent_at
      END,
      last_error = NULL,
      updated_at = now();
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_class_session_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_name TEXT;
  v_maputo_str TEXT;
  v_notif_title TEXT;
  v_notif_msg TEXT;
  v_notif_type TEXT;
  v_link TEXT;
  v_recipient RECORD;
  v_user_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  SELECT name INTO v_subject_name FROM public.subjects WHERE id = NEW.subject_id;
  v_subject_name := COALESCE(v_subject_name, 'Disciplina');
  v_maputo_str := to_char(NEW.starts_at AT TIME ZONE 'Africa/Maputo', 'DD/MM/YYYY "às" HH24:MI');
  v_link := '/aulas/' || NEW.id::text;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.schedule_reminders_for_class(NEW.id);

    IF NEW.status = 'agendada' THEN
      v_notif_title := 'Nova aula agendada: ' || v_subject_name;
      v_notif_msg := 'Aula "' || NEW.title || '" marcada para ' || v_maputo_str || ' (Hora de Maputo).';
      v_notif_type := 'class_scheduled';

      FOR v_recipient IN SELECT user_id FROM public.get_class_session_recipients(NEW.id) LOOP
        INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
        VALUES (
          v_recipient.user_id,
          v_notif_title,
          v_notif_msg,
          v_notif_type,
          v_link,
          jsonb_build_object('class_session_id', NEW.id, 'starts_at', NEW.starts_at)
        );
        v_user_ids := array_append(v_user_ids, v_recipient.user_id);
      END LOOP;

      IF array_length(v_user_ids, 1) > 0 THEN
        PERFORM public.dispatch_push_notification_batch(
          jsonb_build_object(
            'userIds', v_user_ids,
            'title', v_notif_title,
            'body', v_notif_msg,
            'url', v_link,
            'type', v_notif_type,
            'classSessionId', NEW.id
          )
        );
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- UPDATE
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelada' THEN
    UPDATE public.class_reminders
    SET status = 'cancelled', updated_at = now()
    WHERE class_session_id = NEW.id
      AND status IN ('pending', 'processing');

    v_notif_title := 'Aula cancelada: ' || v_subject_name;
    v_notif_msg := 'A aula "' || NEW.title || '" prevista para ' || v_maputo_str || ' foi cancelada.'
      || CASE WHEN NEW.cancel_reason IS NOT NULL AND trim(NEW.cancel_reason) <> '' THEN ' Motivo: ' || NEW.cancel_reason ELSE '' END;
    v_notif_type := 'class_cancelled';

    FOR v_recipient IN SELECT user_id FROM public.get_class_session_recipients(NEW.id) LOOP
      INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
      VALUES (
        v_recipient.user_id,
        v_notif_title,
        v_notif_msg,
        v_notif_type,
        v_link,
        jsonb_build_object('class_session_id', NEW.id, 'cancelled_at', NEW.cancelled_at)
      );
      v_user_ids := array_append(v_user_ids, v_recipient.user_id);
    END LOOP;

    IF array_length(v_user_ids, 1) > 0 THEN
      PERFORM public.dispatch_push_notification_batch(
        jsonb_build_object(
          'userIds', v_user_ids,
          'title', v_notif_title,
          'body', v_notif_msg,
          'url', v_link,
          'type', v_notif_type,
          'classSessionId', NEW.id
        )
      );
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status <> 'cancelada' AND (
    OLD.starts_at IS DISTINCT FROM NEW.starts_at
    OR OLD.ends_at IS DISTINCT FROM NEW.ends_at
    OR OLD.status IS DISTINCT FROM NEW.status
  ) THEN
    -- Limpar entregas anteriores apenas se o horário mudou, para permitir reenvio nos novos horários
    IF OLD.starts_at IS DISTINCT FROM NEW.starts_at THEN
      DELETE FROM public.class_reminder_deliveries d
      USING public.class_reminders r
      WHERE d.reminder_id = r.id
        AND r.class_session_id = NEW.id;
    END IF;

    PERFORM public.schedule_reminders_for_class(NEW.id);

    IF OLD.starts_at IS DISTINCT FROM NEW.starts_at OR OLD.ends_at IS DISTINCT FROM NEW.ends_at THEN
      v_notif_title := 'Aula reagendada: ' || v_subject_name;
      v_notif_msg := 'Uma aula foi reagendada. Consulta o novo horário: "' || NEW.title || '" em ' || v_maputo_str || '.';
      v_notif_type := 'class_rescheduled';

      FOR v_recipient IN SELECT user_id FROM public.get_class_session_recipients(NEW.id) LOOP
        INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
        VALUES (
          v_recipient.user_id,
          v_notif_title,
          v_notif_msg,
          v_notif_type,
          v_link,
          jsonb_build_object('class_session_id', NEW.id, 'starts_at', NEW.starts_at)
        );
        v_user_ids := array_append(v_user_ids, v_recipient.user_id);
      END LOOP;

      IF array_length(v_user_ids, 1) > 0 THEN
        PERFORM public.dispatch_push_notification_batch(
          jsonb_build_object(
            'userIds', v_user_ids,
            'title', v_notif_title,
            'body', v_notif_msg,
            'url', v_link,
            'type', v_notif_type,
            'classSessionId', NEW.id
          )
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_class_session_lifecycle ON public.class_sessions;
CREATE TRIGGER trg_handle_class_session_lifecycle
  AFTER INSERT OR UPDATE ON public.class_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_class_session_lifecycle();

-- Atualização automática de estados conforme o horário atual
CREATE OR REPLACE FUNCTION public.sync_class_session_statuses()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INTEGER := 0;
  v_count INTEGER := 0;
BEGIN
  UPDATE public.class_sessions
  SET status = 'em_andamento', updated_at = now()
  WHERE status = 'agendada'
    AND starts_at <= now()
    AND ends_at > now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_updated := v_updated + v_count;

  UPDATE public.class_sessions
  SET status = 'concluida', updated_at = now()
  WHERE status IN ('agendada', 'em_andamento')
    AND ends_at <= now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_updated := v_updated + v_count;

  RETURN v_updated;
END;
$$;

-- Processador persistente de lembretes vencidos (idempotente)
CREATE OR REPLACE FUNCTION public.process_due_class_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rem RECORD;
  v_recipient RECORD;
  v_title TEXT;
  v_message TEXT;
  v_notif_type TEXT;
  v_time_str TEXT;
  v_link TEXT;
  v_notif_id UUID;
  v_processed INTEGER := 0;
  v_user_ids UUID[];
BEGIN
  PERFORM public.sync_class_session_statuses();

  FOR v_rem IN
    SELECT
      r.id AS reminder_id,
      r.reminder_type,
      r.scheduled_for,
      cs.id AS session_id,
      cs.title AS class_title,
      cs.starts_at,
      cs.ends_at,
      cs.status AS class_status,
      s.name AS subject_name
    FROM public.class_reminders r
    JOIN public.class_sessions cs ON cs.id = r.class_session_id
    JOIN public.subjects s ON s.id = cs.subject_id
    WHERE r.status = 'pending'
      AND r.scheduled_for <= now()
    ORDER BY r.scheduled_for ASC
    FOR UPDATE OF r SKIP LOCKED
  LOOP
    IF v_rem.class_status IN ('cancelada', 'concluida') THEN
      UPDATE public.class_reminders
      SET status = 'cancelled', updated_at = now()
      WHERE id = v_rem.reminder_id;
      CONTINUE;
    END IF;

    v_time_str := to_char(v_rem.starts_at AT TIME ZONE 'Africa/Maputo', 'HH24:MI');
    v_link := '/aulas/' || v_rem.session_id::text;

    IF v_rem.reminder_type = '24h' THEN
      v_title := 'Lembrete: Aula amanhã (' || v_rem.subject_name || ')';
      v_message := 'Atenção! Terás uma aula de ' || v_rem.subject_name || ' ("' || v_rem.class_title || '") dentro de 24 horas (' || to_char(v_rem.starts_at AT TIME ZONE 'Africa/Maputo', 'DD/MM/YYYY "às" HH24:MI') || ').';
      v_notif_type := 'class_reminder_24h';
    ELSIF v_rem.reminder_type = '1h' THEN
      v_title := 'Aula dentro de 1 hora: ' || v_rem.subject_name;
      v_message := 'Atenção! Terás uma aula de ' || v_rem.subject_name || ' dentro de 1 hora (' || v_time_str || ').';
      v_notif_type := 'class_reminder_1h';
    ELSIF v_rem.reminder_type = '15m' THEN
      v_title := 'Aula começa em 15 minutos';
      v_message := 'A tua aula de ' || v_rem.subject_name || ' começa dentro de 15 minutos (' || v_time_str || ').';
      v_notif_type := 'class_reminder_15m';
    ELSE
      v_title := 'A aula de ' || v_rem.subject_name || ' já começou';
      v_message := 'A aula de ' || v_rem.subject_name || ' já começou. Clica aqui para participar.';
      v_notif_type := 'class_started';
    END IF;

    v_user_ids := ARRAY[]::UUID[];

    FOR v_recipient IN SELECT user_id FROM public.get_class_session_recipients(v_rem.session_id) LOOP
      -- Garantir idempotência estrita por (reminder_id, user_id)
      IF NOT EXISTS (
        SELECT 1 FROM public.class_reminder_deliveries d
        WHERE d.reminder_id = v_rem.reminder_id
          AND d.user_id = v_recipient.user_id
      ) THEN
        INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
        VALUES (
          v_recipient.user_id,
          v_title,
          v_message,
          v_notif_type,
          v_link,
          jsonb_build_object(
            'class_session_id', v_rem.session_id,
            'reminder_id', v_rem.reminder_id,
            'reminder_type', v_rem.reminder_type,
            'starts_at', v_rem.starts_at
          )
        )
        RETURNING id INTO v_notif_id;

        INSERT INTO public.class_reminder_deliveries (reminder_id, user_id, notification_id)
        VALUES (v_rem.reminder_id, v_recipient.user_id, v_notif_id)
        ON CONFLICT (reminder_id, user_id) DO NOTHING;

        v_user_ids := array_append(v_user_ids, v_recipient.user_id);
      END IF;
    END LOOP;

    UPDATE public.class_reminders
    SET
      status = 'sent',
      sent_at = now(),
      attempts = attempts + 1,
      updated_at = now()
    WHERE id = v_rem.reminder_id;

    IF array_length(v_user_ids, 1) > 0 THEN
      PERFORM public.dispatch_push_notification_batch(
        jsonb_build_object(
          'userIds', v_user_ids,
          'title', v_title,
          'body', v_message,
          'url', v_link,
          'type', v_notif_type,
          'classSessionId', v_rem.session_id
        )
      );
    END IF;

    v_processed := v_processed + 1;
  END LOOP;

  RETURN v_processed;
END;
$$;

-- 7. Configurar tarefa recorrente no pg_cron a cada minuto (executa mesmo com navegador fechado)
DO $$
DECLARE
  v_existing_job_id BIGINT;
BEGIN
  SELECT jobid INTO v_existing_job_id
  FROM cron.job
  WHERE jobname = 'process_class_reminders_every_minute';

  IF v_existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing_job_id);
  END IF;

  PERFORM cron.schedule(
    'process_class_reminders_every_minute',
    '* * * * *',
    $cron$SELECT public.process_due_class_reminders();$cron$
  );
END $$;
