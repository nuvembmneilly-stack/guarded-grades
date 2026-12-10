import { supabase } from "@/integrations/supabase/client";
import {
  AttendancePolicyConfig,
  AttendanceRecordLike,
  AttendanceStatus,
  calculateAttendanceMetrics,
  calculateDurationBasedAttendanceStatus,
  calculateIntegratedFinalGrade,
  DEFAULT_ATTENDANCE_POLICY,
  resolveEffectiveAttendancePolicy,
  validatePolicyWeights,
} from "./attendanceGrading";

export interface ClassAttendanceRow {
  id: string;
  class_session_id: string;
  subject_id: string;
  student_id: string;
  joined_at: string | null;
  left_at: string | null;
  duration_minutes: number | null;
  status: AttendanceStatus;
  points_awarded: number;
  possible_points: number;
  verification_source: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceJustificationRow {
  id: string;
  class_session_id: string;
  subject_id: string;
  student_id: string;
  reason_category:
    | "sem_internet"
    | "energia_eletrica"
    | "problema_tecnico"
    | "saude"
    | "trabalho_forca_maior"
    | "outro";
  connectivity_description: string;
  attachment_url: string | null;
  attachment_path: string | null;
  requests_alternative: boolean;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AlternativeActivityRow {
  id: string;
  justification_id: string | null;
  class_session_id: string;
  subject_id: string;
  student_id: string;
  assigned_by: string | null;
  activity_type: "gravacao" | "questoes" | "forum" | "reflexao" | "trabalho" | "questionario";
  title: string;
  description: string;
  evaluation_criteria: string | null;
  due_at: string | null;
  equivalent_points: number;
  submission_text: string | null;
  submission_url: string | null;
  submission_path: string | null;
  submitted_at: string | null;
  status: "assigned" | "submitted" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_notes: string | null;
  created_at: string;
  updated_at: string;
}

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; badgeClass: string }
> = {
  present: {
    label: "Presente",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  late: {
    label: "Atrasado",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  partial: {
    label: "Participação Parcial",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  },
  absent: {
    label: "Ausente",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
  },
  justified_absence: {
    label: "Ausência Justificada",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
  },
  recovered_alternative: {
    label: "Recuperada (Act. Alternativa)",
    badgeClass: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30",
  },
};

export const JUSTIFICATION_REASON_LABELS: Record<AttendanceJustificationRow["reason_category"], string> = {
  sem_internet: "Sem acesso / queda de Internet",
  energia_eletrica: "Falta de energia elétrica",
  problema_tecnico: "Falha técnica no dispositivo",
  saude: "Motivo de saúde",
  trabalho_forca_maior: "Motivo laboral / força maior",
  outro: "Outro motivo documentado",
};

export const ALTERNATIVE_ACTIVITY_TYPE_LABELS: Record<AlternativeActivityRow["activity_type"], string> = {
  gravacao: "Assistir à gravação da aula",
  questoes: "Responder a questões sobre o conteúdo",
  forum: "Participar num fórum",
  reflexao: "Elaborar uma reflexão",
  trabalho: "Realizar pequeno trabalho",
  questionario: "Responder a questionário",
};

export async function fetchAttendancePolicies(): Promise<AttendancePolicyConfig[]> {
  const { data, error } = await (supabase as any)
    .from("attendance_policies")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  if (error) {
    console.warn("Aviso ao carregar políticas de assiduidade:", error.message);
    return [DEFAULT_ATTENDANCE_POLICY];
  }

  return data && data.length > 0 ? data : [DEFAULT_ATTENDANCE_POLICY];
}

export async function saveAttendancePolicy(policy: AttendancePolicyConfig, actorId: string) {
  if (!validatePolicyWeights(policy.attendance_weight, policy.evaluations_weight)) {
    throw new Error("A soma dos pesos de Assiduidade e Avaliações deve ser exatamente 100%.");
  }

  const payload = {
    course_id: policy.course_id || null,
    subject_id: policy.subject_id || null,
    academic_period_id: policy.academic_period_id || null,
    attendance_weight: policy.attendance_weight,
    evaluations_weight: policy.evaluations_weight,
    min_presence_duration_percent: policy.min_presence_duration_percent,
    late_tolerance_minutes: policy.late_tolerance_minutes,
    late_credit_ratio: policy.late_credit_ratio,
    partial_credit_ratio: policy.partial_credit_ratio,
    justified_absence_mode: policy.justified_absence_mode,
    allow_internet_justifications: policy.allow_internet_justifications,
    no_sessions_fallback_mode: policy.no_sessions_fallback_mode,
    is_active: true,
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  };

  if (policy.id) {
    const { error } = await (supabase as any)
      .from("attendance_policies")
      .update(payload)
      .eq("id", policy.id);
    if (error) throw error;
    return;
  }

  const { error } = await (supabase as any).from("attendance_policies").insert(payload);
  if (error) throw error;
}

export async function logPendingClassJoinClick(params: {
  classSessionId: string;
  subjectId: string;
  studentId: string;
}) {
  // Verifica se já existe registo confirmado pelo docente para não sobrescrever presença confirmada
  const { data: existing } = await (supabase as any)
    .from("class_attendance")
    .select("id, verification_source")
    .eq("class_session_id", params.classSessionId)
    .eq("student_id", params.studentId)
    .maybeSingle();

  if (existing && existing.verification_source !== "pending_join_click") {
    return;
  }

  if (existing) return;

  await (supabase as any).from("class_attendance").insert({
    class_session_id: params.classSessionId,
    subject_id: params.subjectId,
    student_id: params.studentId,
    joined_at: new Date().toISOString(),
    status: "partial",
    points_awarded: 0,
    possible_points: 1,
    verification_source: "pending_join_click",
    notes: "Acesso ao link registado — aguarda confirmação de duração/participação pelo docente.",
  });
}

export async function confirmStudentSessionAttendance(params: {
  classSessionId: string;
  subjectId: string;
  studentId: string;
  status: AttendanceStatus;
  durationMinutes?: number | null;
  joinedAt?: string | null;
  leftAt?: string | null;
  notes?: string | null;
  confirmedBy: string;
  source?: "teacher_confirmed" | "csv_import";
  policy?: AttendancePolicyConfig;
}) {
  const policy = params.policy || DEFAULT_ATTENDANCE_POLICY;
  let pointsAwarded = 0;

  if (params.status === "present" || params.status === "recovered_alternative") {
    pointsAwarded = 1;
  } else if (params.status === "late") {
    pointsAwarded = policy.late_credit_ratio;
  } else if (params.status === "partial") {
    pointsAwarded = Math.min(0.95, policy.partial_credit_ratio);
  } else {
    pointsAwarded = 0;
  }

  const { error } = await (supabase as any)
    .from("class_attendance")
    .upsert(
      {
        class_session_id: params.classSessionId,
        subject_id: params.subjectId,
        student_id: params.studentId,
        status: params.status,
        duration_minutes: params.durationMinutes ?? null,
        joined_at: params.joinedAt ?? null,
        left_at: params.leftAt ?? null,
        points_awarded: pointsAwarded,
        possible_points: 1,
        verification_source: params.source || "teacher_confirmed",
        confirmed_by: params.confirmedBy,
        confirmed_at: new Date().toISOString(),
        notes: params.notes || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "class_session_id,student_id" }
    );

  if (error) throw error;

  // Notificar estudante pelo sistema atual de notificações
  await (supabase as any)
    .from("notifications")
    .insert({
      user_id: params.studentId,
      title: "Registo de assiduidade atualizado",
      message: `A tua participação foi registada como "${ATTENDANCE_STATUS_META[params.status].label}".`,
      type: "attendance",
      link: "/student/classes",
    })
    .then(undefined, () => undefined);
}

export async function importVideoconferenceCsvAttendance(params: {
  classSessionId: string;
  subjectId: string;
  sessionStartsAt: string;
  sessionDurationMinutes: number;
  csvText: string;
  confirmedBy: string;
  policy?: AttendancePolicyConfig;
}): Promise<{ matchedCount: number; unmatchedNames: string[] }> {
  const policy = params.policy || DEFAULT_ATTENDANCE_POLICY;
  const lines = params.csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("O ficheiro CSV precisa de cabeçalho e pelo menos uma linha de participante.");
  }

  const sep = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
  const headers = lines[0].split(sep).map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());

  const nameIdx = headers.findIndex((h) => h.includes("nome") || h.includes("name") || h.includes("participant"));
  const emailIdx = headers.findIndex((h) => h.includes("email") || h.includes("e-mail") || h.includes("mail"));
  const durationIdx = headers.findIndex(
    (h) => h.includes("dura") || h.includes("duration") || h.includes("minutos") || h.includes("minutes")
  );
  const joinIdx = headers.findIndex((h) => h.includes("entrada") || h.includes("join") || h.includes("start"));

  const { data: enrolls } = await (supabase as any)
    .from("enrollments")
    .select("student_id")
    .eq("subject_id", params.subjectId);
  const studentIds = (enrolls || []).map((e: any) => e.student_id);
  const { data: profiles } = studentIds.length
    ? await (supabase as any).from("profiles").select("id, full_name, email").in("id", studentIds)
    : { data: [] };

  const startMs = new Date(params.sessionStartsAt).getTime();
  let matchedCount = 0;
  const unmatchedNames: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
    const rawEmail = emailIdx >= 0 ? cols[emailIdx]?.toLowerCase() : "";
    const rawName = nameIdx >= 0 ? cols[nameIdx]?.toLowerCase() : cols[0]?.toLowerCase() || "";
    const rawDuration = durationIdx >= 0 ? parseFloat(cols[durationIdx]?.replace(/[^\d.]/g, "") || "0") : 0;
    const rawJoin = joinIdx >= 0 ? cols[joinIdx] : "";

    const matchedProfile = (profiles || []).find((p: any) => {
      if (rawEmail && p.email?.toLowerCase() === rawEmail) return true;
      if (rawName && p.full_name?.toLowerCase() === rawName) return true;
      return false;
    });

    if (!matchedProfile) {
      unmatchedNames.push(rawEmail || rawName || `Linha ${i + 1}`);
      continue;
    }

    let minutesLate = 0;
    if (rawJoin && Number.isFinite(startMs)) {
      const joinMs = new Date(rawJoin).getTime();
      if (Number.isFinite(joinMs)) {
        minutesLate = Math.max(0, Math.round((joinMs - startMs) / 60000));
      }
    }

    const durationMins = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : params.sessionDurationMinutes;
    const derived = calculateDurationBasedAttendanceStatus(
      durationMins,
      params.sessionDurationMinutes,
      minutesLate,
      policy
    );

    await confirmStudentSessionAttendance({
      classSessionId: params.classSessionId,
      subjectId: params.subjectId,
      studentId: matchedProfile.id,
      status: derived.status,
      durationMinutes: durationMins,
      joinedAt: rawJoin && !isNaN(new Date(rawJoin).getTime()) ? new Date(rawJoin).toISOString() : null,
      notes: `Importado via relatório CSV (${durationMins} min)`,
      confirmedBy: params.confirmedBy,
      source: "csv_import",
      policy,
    });

    matchedCount += 1;
  }

  return { matchedCount, unmatchedNames };
}

export async function submitAttendanceJustification(params: {
  classSessionId: string;
  subjectId: string;
  studentId: string;
  reasonCategory: AttendanceJustificationRow["reason_category"];
  connectivityDescription: string;
  requestsAlternative: boolean;
  attachmentFile?: File | null;
}) {
  let attachmentPath: string | null = null;
  if (params.attachmentFile) {
    const safeName = params.attachmentFile.name.replace(/\s+/g, "_");
    const path = `${params.studentId}/justifications/${params.classSessionId}/${Date.now()}-${safeName}`;
    const { error: upErr } = await supabase.storage
      .from("attendance_attachments")
      .upload(path, params.attachmentFile, {
        contentType: params.attachmentFile.type || "application/octet-stream",
      });
    if (upErr) throw upErr;
    attachmentPath = path;
  }

  const { data, error } = await (supabase as any)
    .from("attendance_justifications")
    .insert({
      class_session_id: params.classSessionId,
      subject_id: params.subjectId,
      student_id: params.studentId,
      reason_category: params.reasonCategory,
      connectivity_description: params.connectivityDescription.trim(),
      attachment_path: attachmentPath,
      attachment_url: null,
      requests_alternative: params.requestsAlternative,
      status: "pending",
    })
    .select()
    .single();

  if (error) throw error;

  // Notificar docente responsável pela disciplina
  try {
    const { data: sub } = await (supabase as any)
      .from("subjects")
      .select("name, professor_id")
      .eq("id", params.subjectId)
      .maybeSingle();
    if (sub?.professor_id) {
      await (supabase as any).from("notifications").insert({
        user_id: sub.professor_id,
        title: "Nova justificação de ausência",
        message: `Um estudante submeteu uma justificação em ${sub.name || "disciplina"}.`,
        type: "attendance",
        link: "/professor/classes",
      });
    }
  } catch {
    // non-fatal
  }

  return data;
}

export async function getPrivateAttachmentSignedUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("attendance_attachments")
    .createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function reviewAttendanceJustification(params: {
  justification: AttendanceJustificationRow;
  decision: "approved" | "rejected";
  reviewerId: string;
  reviewerNotes?: string;
  alternativeActivity?: {
    activityType: AlternativeActivityRow["activity_type"];
    title: string;
    description: string;
    evaluationCriteria?: string;
    dueAt?: string;
    equivalentPoints?: number;
  };
}) {
  const { error: revErr } = await (supabase as any)
    .from("attendance_justifications")
    .update({
      status: params.decision,
      reviewed_by: params.reviewerId,
      reviewed_at: new Date().toISOString(),
      reviewer_notes: params.reviewerNotes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.justification.id);

  if (revErr) throw revErr;

  if (params.decision === "approved") {
    // Ausência justificada nunca é confundida com presença efetiva nem recebe 0 automático
    await (supabase as any)
      .from("class_attendance")
      .upsert(
        {
          class_session_id: params.justification.class_session_id,
          subject_id: params.justification.subject_id,
          student_id: params.justification.student_id,
          status: "justified_absence",
          points_awarded: 0,
          possible_points: 1,
          verification_source: "justification_approved",
          confirmed_by: params.reviewerId,
          confirmed_at: new Date().toISOString(),
          notes: params.reviewerNotes?.trim() || "Ausência justificada aprovada pelo docente.",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "class_session_id,student_id" }
      );

    if (params.alternativeActivity && params.alternativeActivity.title.trim()) {
      const { error: actErr } = await (supabase as any)
        .from("alternative_activities")
        .insert({
          justification_id: params.justification.id,
          class_session_id: params.justification.class_session_id,
          subject_id: params.justification.subject_id,
          student_id: params.justification.student_id,
          assigned_by: params.reviewerId,
          activity_type: params.alternativeActivity.activityType,
          title: params.alternativeActivity.title.trim(),
          description: params.alternativeActivity.description.trim(),
          evaluation_criteria: params.alternativeActivity.evaluationCriteria?.trim() || null,
          due_at: params.alternativeActivity.dueAt ? new Date(params.alternativeActivity.dueAt).toISOString() : null,
          equivalent_points: params.alternativeActivity.equivalentPoints ?? 1,
          status: "assigned",
        });
      if (actErr) throw actErr;
    }
  }

  await (supabase as any)
    .from("notifications")
    .insert({
      user_id: params.justification.student_id,
      title: params.decision === "approved" ? "Justificação aprovada" : "Justificação rejeitada",
      message:
        params.decision === "approved"
          ? params.alternativeActivity?.title
            ? `A tua justificação foi aprovada e foi atribuída a actividade alternativa "${params.alternativeActivity.title}".`
            : "A tua justificação de ausência foi aprovada pelo docente."
          : `A tua justificação foi analisada e rejeitada.${params.reviewerNotes ? ` Motivo: ${params.reviewerNotes}` : ""}`,
      type: "attendance",
      link: "/student/classes",
    })
    .then(undefined, () => undefined);
}

export async function assignAlternativeActivity(params: {
  classSessionId: string;
  subjectId: string;
  studentId: string;
  assignedBy: string;
  activityType: AlternativeActivityRow["activity_type"];
  title: string;
  description: string;
  evaluationCriteria?: string;
  dueAt?: string;
  equivalentPoints?: number;
}) {
  const { error } = await (supabase as any).from("alternative_activities").insert({
    class_session_id: params.classSessionId,
    subject_id: params.subjectId,
    student_id: params.studentId,
    assigned_by: params.assignedBy,
    activity_type: params.activityType,
    title: params.title.trim(),
    description: params.description.trim(),
    evaluation_criteria: params.evaluationCriteria?.trim() || null,
    due_at: params.dueAt ? new Date(params.dueAt).toISOString() : null,
    equivalent_points: params.equivalentPoints ?? 1,
    status: "assigned",
  });
  if (error) throw error;

  await (supabase as any)
    .from("notifications")
    .insert({
      user_id: params.studentId,
      title: "Nova actividade alternativa atribuída",
      message: `Recebeste a actividade de compensação "${params.title.trim()}".`,
      type: "attendance",
      link: "/student/classes",
    })
    .then(undefined, () => undefined);
}

export async function submitAlternativeActivityResponse(params: {
  activityId: string;
  studentId: string;
  submissionText: string;
  attachmentFile?: File | null;
}) {
  let submissionPath: string | null = null;
  if (params.attachmentFile) {
    const safeName = params.attachmentFile.name.replace(/\s+/g, "_");
    const path = `${params.studentId}/alternative_activities/${params.activityId}/${Date.now()}-${safeName}`;
    const { error: upErr } = await supabase.storage
      .from("attendance_attachments")
      .upload(path, params.attachmentFile, {
        contentType: params.attachmentFile.type || "application/octet-stream",
      });
    if (upErr) throw upErr;
    submissionPath = path;
  }

  const { error } = await (supabase as any)
    .from("alternative_activities")
    .update({
      submission_text: params.submissionText.trim(),
      submission_path: submissionPath,
      submitted_at: new Date().toISOString(),
      status: "submitted",
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.activityId);

  if (error) throw error;
}

export async function reviewAlternativeActivity(params: {
  activity: AlternativeActivityRow;
  decision: "approved" | "rejected";
  reviewerId: string;
  reviewerNotes?: string;
}) {
  const { error } = await (supabase as any)
    .from("alternative_activities")
    .update({
      status: params.decision,
      reviewed_by: params.reviewerId,
      reviewed_at: new Date().toISOString(),
      reviewer_notes: params.reviewerNotes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.activity.id);

  if (error) throw error;

  if (params.decision === "rejected") {
    await (supabase as any)
      .from("notifications")
      .insert({
        user_id: params.activity.student_id,
        title: "Actividade alternativa necessita revisão",
        message: `A tua submissão em "${params.activity.title}" foi devolvida pelo docente.${params.reviewerNotes ? ` Nota: ${params.reviewerNotes}` : ""}`,
        type: "attendance",
        link: "/student/classes",
      })
      .then(undefined, () => undefined);
  }
}

export async function fetchStudentAttendanceSummaryForSubject(params: {
  studentId: string;
  subjectId: string;
  courseId?: string | null;
  policies?: AttendancePolicyConfig[];
}) {
  const policies = params.policies || (await fetchAttendancePolicies());
  const policy = resolveEffectiveAttendancePolicy(policies, {
    subjectId: params.subjectId,
    courseId: params.courseId,
  });

  const [{ data: sessions }, { data: records }] = await Promise.all([
    (supabase as any)
      .from("class_sessions")
      .select("id, subject_id, status, starts_at, ends_at, duration_minutes")
      .eq("subject_id", params.subjectId),
    (supabase as any)
      .from("class_attendance")
      .select("*")
      .eq("subject_id", params.subjectId)
      .eq("student_id", params.studentId),
  ]);

  const metrics = calculateAttendanceMetrics(
    sessions || [],
    (records || []) as AttendanceRecordLike[],
    policy
  );

  return { policy, metrics, sessions: sessions || [], records: records || [] };
}

export function buildIntegratedSubjectGrade(params: {
  evaluationsScore: number;
  sessions: any[];
  records: AttendanceRecordLike[];
  policy: AttendancePolicyConfig;
}) {
  const metrics = calculateAttendanceMetrics(params.sessions, params.records, params.policy);
  const integrated = calculateIntegratedFinalGrade({
    evaluationsScore: params.evaluationsScore,
    attendanceScore: metrics.attendanceScore,
    hasApplicableSessions: metrics.applicableSessionsCount > 0 && metrics.possiblePoints > 0,
    policy: params.policy,
  });
  return { metrics, integrated };
}
