import { supabase } from "@/integrations/supabase/client";
import { dateTimeToMaputoIso, getMaputoDateParts } from "./dateTimeMaputo";

export type ClassType = "online" | "presencial" | "gravada";
export type ClassStatus = "agendada" | "em_andamento" | "concluida" | "cancelada";

export interface ClassSessionRecord {
  id: string;
  title: string;
  description: string | null;
  course_id: string;
  subject_id: string;
  professor_id: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  class_type: ClassType;
  meeting_url: string | null;
  location: string | null;
  module_id?: string | null;
  topic_id?: string | null;
  is_published?: boolean;
  status: ClassStatus;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  course_name?: string;
  subject_name?: string;
  professor_name?: string;
  maputo_date?: string;
  maputo_start_time?: string;
  maputo_end_time?: string;
}

export interface ClassReminderRecord {
  id: string;
  class_session_id: string;
  reminder_type: "24h" | "1h" | "15m" | "start";
  scheduled_for: string;
  status: "pending" | "processing" | "sent" | "cancelled" | "failed";
  sent_at: string | null;
  attempts: number;
  last_error: string | null;
}

export interface ClassFormPayload {
  title: string;
  description?: string;
  course_id: string;
  subject_id: string;
  professor_id: string;
  date: string; // YYYY-MM-DD (Africa/Maputo)
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  class_type: ClassType;
  meeting_url?: string;
  location?: string;
  module_id?: string | null;
  topic_id?: string | null;
  is_published?: boolean;
  status?: ClassStatus;
}

export const CLASS_STATUS_META: Record<
  ClassStatus,
  { label: string; badgeClass: string; calendarChipClass: string }
> = {
  agendada: {
    label: "Agendada",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
    calendarChipClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-l-2 border-l-blue-600",
  },
  em_andamento: {
    label: "Em andamento",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    calendarChipClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-l-2 border-l-emerald-600",
  },
  concluida: {
    label: "Concluída",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
    calendarChipClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-l-2 border-l-slate-500",
  },
  cancelada: {
    label: "Cancelada",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
    calendarChipClass: "bg-destructive/10 text-destructive border-l-2 border-l-destructive line-through opacity-80",
  },
};

export const CLASS_TYPE_LABELS: Record<ClassType, string> = {
  online: "Online (Videoconferência)",
  presencial: "Presencial",
  gravada: "Gravada (Vídeo)",
};

export function getEffectiveClassStatus(session: Pick<ClassSessionRecord, "status" | "starts_at" | "ends_at">): ClassStatus {
  if (session.status === "cancelada" || session.status === "concluida") {
    return session.status;
  }
  const now = Date.now();
  const startMs = new Date(session.starts_at).getTime();
  const endMs = new Date(session.ends_at).getTime();
  if (now >= endMs) return "concluida";
  if (now >= startMs && now < endMs) return "em_andamento";
  return session.status;
}

export function isValidExternalMeetingUrl(url?: string | null): boolean {
  if (!url || url.trim() === "") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function fetchClassSessions(): Promise<ClassSessionRecord[]> {
  const { data: rows, error } = await (supabase as any)
    .from("class_sessions")
    .select("*")
    .order("starts_at", { ascending: true });

  if (error) throw error;
  if (!rows || rows.length === 0) return [];

  const courseIds = Array.from(new Set(rows.map((r: any) => r.course_id).filter(Boolean))) as string[];
  const subjectIds = Array.from(new Set(rows.map((r: any) => r.subject_id).filter(Boolean))) as string[];
  const profIds = Array.from(new Set(rows.map((r: any) => r.professor_id).filter(Boolean))) as string[];

  const [coursesRes, subjectsRes, profsRes] = await Promise.all([
    courseIds.length
      ? supabase.from("courses").select("id, name").in("id", courseIds)
      : Promise.resolve({ data: [] as any[] }),
    subjectIds.length
      ? supabase.from("subjects").select("id, name").in("id", subjectIds)
      : Promise.resolve({ data: [] as any[] }),
    profIds.length
      ? supabase.from("profiles").select("id, full_name").in("id", profIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const courseMap = Object.fromEntries((coursesRes.data || []).map((c: any) => [c.id, c.name]));
  const subjectMap = Object.fromEntries((subjectsRes.data || []).map((s: any) => [s.id, s.name]));
  const profMap = Object.fromEntries((profsRes.data || []).map((p: any) => [p.id, p.full_name]));

  return rows.map((r: any) => {
    const startParts = getMaputoDateParts(r.starts_at);
    const endParts = getMaputoDateParts(r.ends_at);
    const effectiveStatus = getEffectiveClassStatus(r);
    return {
      ...r,
      status: effectiveStatus,
      course_name: courseMap[r.course_id] || "Curso",
      subject_name: subjectMap[r.subject_id] || "Disciplina",
      professor_name: profMap[r.professor_id] || "Docente",
      maputo_date: startParts.dateStr,
      maputo_start_time: startParts.timeStr,
      maputo_end_time: endParts.timeStr,
    } as ClassSessionRecord;
  });
}

export async function fetchClassSessionById(id: string): Promise<ClassSessionRecord | null> {
  const { data: row, error } = await (supabase as any)
    .from("class_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!row) return null;

  const [courseRes, subjectRes, profRes] = await Promise.all([
    supabase.from("courses").select("name").eq("id", row.course_id).maybeSingle(),
    supabase.from("subjects").select("name").eq("id", row.subject_id).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", row.professor_id).maybeSingle(),
  ]);

  const startParts = getMaputoDateParts(row.starts_at);
  const endParts = getMaputoDateParts(row.ends_at);

  return {
    ...row,
    status: getEffectiveClassStatus(row),
    course_name: courseRes.data?.name || "Curso",
    subject_name: subjectRes.data?.name || "Disciplina",
    professor_name: profRes.data?.full_name || "Docente",
    maputo_date: startParts.dateStr,
    maputo_start_time: startParts.timeStr,
    maputo_end_time: endParts.timeStr,
  };
}

export async function fetchClassReminders(sessionId: string): Promise<ClassReminderRecord[]> {
  const { data, error } = await (supabase as any)
    .from("class_reminders")
    .select("*")
    .eq("class_session_id", sessionId)
    .order("scheduled_for", { ascending: true });

  if (error) return [];
  return data || [];
}

function buildClassSessionDbPayload(payload: ClassFormPayload, createdBy?: string) {
  if (!payload.title.trim()) throw new Error("O título da aula é obrigatório.");
  if (!payload.course_id) throw new Error("Seleciona o curso associado.");
  if (!payload.subject_id) throw new Error("Seleciona a disciplina associada.");
  if (!payload.professor_id) throw new Error("Seleciona o docente responsável.");

  const startsAt = dateTimeToMaputoIso(payload.date, payload.start_time);
  const endsAt = dateTimeToMaputoIso(payload.date, payload.end_time);

  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    throw new Error("A hora de término deve ser posterior à hora de início.");
  }

  if ((payload.class_type === "online" || payload.class_type === "gravada") && !isValidExternalMeetingUrl(payload.meeting_url)) {
    throw new Error("Indica um link HTTP/HTTPS válido para a aula (ex.: Google Meet, Zoom, Teams ou vídeo).");
  }

  return {
    title: payload.title.trim(),
    description: payload.description?.trim() || null,
    course_id: payload.course_id,
    subject_id: payload.subject_id,
    professor_id: payload.professor_id,
    starts_at: startsAt,
    ends_at: endsAt,
    class_type: payload.class_type,
    meeting_url: payload.meeting_url?.trim() || null,
    location: payload.location?.trim() || null,
    module_id: payload.module_id || null,
    topic_id: payload.topic_id || null,
    is_published: payload.is_published ?? true,
    status: payload.status || "agendada",
    ...(createdBy ? { created_by: createdBy } : {}),
  };
}

export async function createClassSession(payload: ClassFormPayload, createdBy?: string): Promise<ClassSessionRecord> {
  const dbPayload = buildClassSessionDbPayload(payload, createdBy);
  const { data, error } = await (supabase as any)
    .from("class_sessions")
    .insert(dbPayload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateClassSession(id: string, payload: ClassFormPayload): Promise<ClassSessionRecord> {
  const dbPayload = buildClassSessionDbPayload(payload);
  const { data, error } = await (supabase as any)
    .from("class_sessions")
    .update(dbPayload)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function cancelClassSession(id: string, reason?: string): Promise<void> {
  const { error } = await (supabase as any)
    .from("class_sessions")
    .update({
      status: "cancelada",
      cancel_reason: reason?.trim() || null,
      cancelled_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function rescheduleClassSession(
  id: string,
  date: string,
  startTime: string,
  endTime: string
): Promise<void> {
  const startsAt = dateTimeToMaputoIso(date, startTime);
  const endsAt = dateTimeToMaputoIso(date, endTime);
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    throw new Error("A hora de término deve ser posterior à hora de início.");
  }

  const { error } = await (supabase as any)
    .from("class_sessions")
    .update({
      starts_at: startsAt,
      ends_at: endsAt,
      status: "agendada",
      cancel_reason: null,
      cancelled_at: null,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteClassSession(id: string): Promise<void> {
  const { error } = await (supabase as any).from("class_sessions").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchClassCatalogOptions(userId: string, isAdmin: boolean) {
  const [coursesRes, subjectsRes, rolesRes] = await Promise.all([
    supabase.from("courses").select("id, name").order("name"),
    isAdmin
      ? supabase.from("subjects").select("id, name, course_id, professor_id").order("name")
      : supabase.from("subjects").select("id, name, course_id, professor_id").eq("professor_id", userId).order("name"),
    supabase.from("user_roles").select("user_id, role").in("role", ["professor", "admin"]),
  ]);

  const profUserIds = Array.from(new Set((rolesRes.data || []).map((r: any) => r.user_id)));
  const { data: profProfiles } = profUserIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", profUserIds).order("full_name")
    : { data: [] as any[] };

  const subjects = subjectsRes.data || [];
  const allowedCourseIds = isAdmin
    ? null
    : new Set(subjects.map((s: any) => s.course_id).filter(Boolean));
  const courses = (coursesRes.data || []).filter((c: any) =>
    allowedCourseIds ? allowedCourseIds.has(c.id) : true
  );

  return {
    courses,
    subjects,
    professors: profProfiles || [],
  };
}
