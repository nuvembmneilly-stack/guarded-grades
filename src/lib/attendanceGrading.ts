export type AttendanceStatus =
  | "present"
  | "late"
  | "partial"
  | "absent"
  | "justified_absence"
  | "recovered_alternative";

export type VerificationSource =
  | "pending_join_click"
  | "teacher_confirmed"
  | "csv_import"
  | "justification_approved"
  | "alternative_activity"
  | "system_absent";

export interface AttendancePolicyConfig {
  id?: string;
  course_id?: string | null;
  subject_id?: string | null;
  academic_period_id?: string | null;
  attendance_weight: number;
  evaluations_weight: number;
  min_presence_duration_percent: number;
  late_tolerance_minutes: number;
  late_credit_ratio: number;
  partial_credit_ratio: number;
  justified_absence_mode: "neutral_exclude" | "require_alternative" | "zero";
  allow_internet_justifications: boolean;
  no_sessions_fallback_mode: "full_evaluations" | "zero_attendance";
  is_active?: boolean;
}

export const DEFAULT_ATTENDANCE_POLICY: AttendancePolicyConfig = {
  attendance_weight: 0.3,
  evaluations_weight: 0.7,
  min_presence_duration_percent: 75,
  late_tolerance_minutes: 15,
  late_credit_ratio: 0.75,
  partial_credit_ratio: 0.5,
  justified_absence_mode: "require_alternative",
  allow_internet_justifications: true,
  no_sessions_fallback_mode: "full_evaluations",
};

export interface ApplicableSessionLike {
  id: string;
  subject_id: string;
  status: string;
  starts_at: string;
  ends_at: string;
  duration_minutes?: number | null;
}

export interface AttendanceRecordLike {
  id?: string;
  class_session_id: string;
  subject_id?: string;
  student_id?: string;
  status: AttendanceStatus;
  points_awarded?: number | null;
  possible_points?: number | null;
  verification_source?: VerificationSource | string | null;
  duration_minutes?: number | null;
}

export interface AttendanceMetricsSummary {
  applicableSessionsCount: number;
  presentCount: number;
  lateCount: number;
  partialCount: number;
  absentCount: number;
  justifiedAbsenceCount: number;
  recoveredCount: number;
  pendingConfirmationCount: number;
  earnedPoints: number;
  possiblePoints: number;
  attendanceRatePercent: number;
  attendanceScore: number | null;
}

export interface IntegratedGradeResult {
  attendanceScore: number;
  evaluationsScore: number;
  effectiveAttendanceWeight: number;
  effectiveEvaluationsWeight: number;
  attendanceContribution: number;
  evaluationsContribution: number;
  finalScore: number;
  hasApplicableSessions: boolean;
  explanation: string;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function validatePolicyWeights(attendanceWeight: number, evaluationsWeight: number): boolean {
  if (!Number.isFinite(attendanceWeight) || !Number.isFinite(evaluationsWeight)) return false;
  if (attendanceWeight < 0 || evaluationsWeight < 0) return false;
  return Math.round((attendanceWeight + evaluationsWeight) * 10000) === 10000;
}

export function resolveEffectiveAttendancePolicy(
  policies: AttendancePolicyConfig[] | undefined | null,
  scope: { subjectId?: string | null; courseId?: string | null; academicPeriodId?: string | null }
): AttendancePolicyConfig {
  const active = (policies || []).filter((p) => p.is_active !== false);
  const { subjectId, courseId, academicPeriodId } = scope;

  const matched =
    active.find(
      (p) =>
        subjectId &&
        academicPeriodId &&
        p.subject_id === subjectId &&
        p.academic_period_id === academicPeriodId
    ) ||
    active.find((p) => subjectId && p.subject_id === subjectId && !p.academic_period_id) ||
    active.find(
      (p) =>
        courseId &&
        academicPeriodId &&
        p.course_id === courseId &&
        !p.subject_id &&
        p.academic_period_id === academicPeriodId
    ) ||
    active.find((p) => courseId && p.course_id === courseId && !p.subject_id) ||
    active.find((p) => !p.subject_id && !p.course_id && !p.academic_period_id);

  if (!matched) return DEFAULT_ATTENDANCE_POLICY;

  const attWeight = Number(matched.attendance_weight);
  const evalWeight = Number(matched.evaluations_weight);
  const validWeights = validatePolicyWeights(attWeight, evalWeight);

  return {
    ...DEFAULT_ATTENDANCE_POLICY,
    ...matched,
    attendance_weight: validWeights ? attWeight : DEFAULT_ATTENDANCE_POLICY.attendance_weight,
    evaluations_weight: validWeights ? evalWeight : DEFAULT_ATTENDANCE_POLICY.evaluations_weight,
    late_credit_ratio: Number(matched.late_credit_ratio ?? DEFAULT_ATTENDANCE_POLICY.late_credit_ratio),
    partial_credit_ratio: Number(matched.partial_credit_ratio ?? DEFAULT_ATTENDANCE_POLICY.partial_credit_ratio),
  };
}

export function isSessionApplicableForAttendance(
  session: ApplicableSessionLike,
  nowMs = Date.now()
): boolean {
  if (session.status === "cancelada") return false;
  if (session.status === "concluida" || session.status === "em_andamento") return true;
  const startMs = new Date(session.starts_at).getTime();
  return Number.isFinite(startMs) && startMs <= nowMs;
}

export function computeSessionScoreContribution(
  record: AttendanceRecordLike | undefined,
  policy: AttendancePolicyConfig
): { earned: number; possible: number; pendingConfirmation: boolean } {
  if (!record) {
    return { earned: 0, possible: 1, pendingConfirmation: false };
  }

  const possible = Number(record.possible_points) > 0 ? Number(record.possible_points) : 1;

  if (record.verification_source === "pending_join_click") {
    // Clique simples no link não prova presença efetiva nem concede pontuação automática
    return { earned: 0, possible, pendingConfirmation: true };
  }

  switch (record.status) {
    case "present":
      return { earned: possible, possible, pendingConfirmation: false };

    case "recovered_alternative": {
      const awarded =
        record.points_awarded !== null && record.points_awarded !== undefined
          ? Math.min(possible, Math.max(0, Number(record.points_awarded)))
          : possible;
      return { earned: awarded, possible, pendingConfirmation: false };
    }

    case "late": {
      const fallback = possible * policy.late_credit_ratio;
      const awarded =
        record.points_awarded !== null && record.points_awarded !== undefined && Number(record.points_awarded) > 0
          ? Math.min(possible, Math.max(0, Number(record.points_awarded)))
          : fallback;
      return { earned: awarded, possible, pendingConfirmation: false };
    }

    case "partial": {
      const fallback = possible * policy.partial_credit_ratio;
      const raw =
        record.points_awarded !== null && record.points_awarded !== undefined && Number(record.points_awarded) > 0
          ? Number(record.points_awarded)
          : fallback;
      // Participação incompleta não recebe nota máxima automaticamente
      const capped = Math.min(possible * 0.95, Math.max(0, raw));
      return { earned: capped, possible, pendingConfirmation: false };
    }

    case "justified_absence": {
      // Ausência justificada nunca recebe zero automático quando política protege conectividade/força maior
      if (policy.justified_absence_mode === "zero") {
        return { earned: 0, possible, pendingConfirmation: false };
      }
      return { earned: 0, possible: 0, pendingConfirmation: false };
    }

    case "absent":
    default:
      return { earned: 0, possible, pendingConfirmation: false };
  }
}

export function calculateAttendanceMetrics(
  sessions: ApplicableSessionLike[],
  attendanceRecords: AttendanceRecordLike[],
  policy: AttendancePolicyConfig = DEFAULT_ATTENDANCE_POLICY,
  nowMs = Date.now()
): AttendanceMetricsSummary {
  const recordBySession = new Map<string, AttendanceRecordLike>();
  for (const r of attendanceRecords) {
    recordBySession.set(r.class_session_id, r);
  }

  const applicableSessions = sessions.filter(
    (s) => s.status !== "cancelada" && (isSessionApplicableForAttendance(s, nowMs) || recordBySession.has(s.id))
  );

  let presentCount = 0;
  let lateCount = 0;
  let partialCount = 0;
  let absentCount = 0;
  let justifiedAbsenceCount = 0;
  let recoveredCount = 0;
  let pendingConfirmationCount = 0;
  let earnedPoints = 0;
  let possiblePoints = 0;

  for (const s of applicableSessions) {
    const rec = recordBySession.get(s.id);
    if (!rec) {
      absentCount += 1;
    } else if (rec.status === "present") {
      presentCount += 1;
    } else if (rec.status === "late") {
      lateCount += 1;
    } else if (rec.status === "partial") {
      partialCount += 1;
    } else if (rec.status === "justified_absence") {
      justifiedAbsenceCount += 1;
    } else if (rec.status === "recovered_alternative") {
      recoveredCount += 1;
    } else {
      absentCount += 1;
    }

    const contrib = computeSessionScoreContribution(rec, policy);
    earnedPoints += contrib.earned;
    possiblePoints += contrib.possible;
    if (contrib.pendingConfirmation) pendingConfirmationCount += 1;
  }

  const hasDenominator = possiblePoints > 0;
  const attendanceRatePercent = hasDenominator ? round2((earnedPoints / possiblePoints) * 100) : 0;
  const attendanceScore = hasDenominator ? round2((earnedPoints / possiblePoints) * 20) : null;

  return {
    applicableSessionsCount: applicableSessions.length,
    presentCount,
    lateCount,
    partialCount,
    absentCount,
    justifiedAbsenceCount,
    recoveredCount,
    pendingConfirmationCount,
    earnedPoints: round2(earnedPoints),
    possiblePoints: round2(possiblePoints),
    attendanceRatePercent,
    attendanceScore,
  };
}

export function calculateIntegratedFinalGrade(params: {
  evaluationsScore: number;
  attendanceScore: number | null;
  hasApplicableSessions: boolean;
  policy?: AttendancePolicyConfig;
}): IntegratedGradeResult {
  const policy = params.policy ?? DEFAULT_ATTENDANCE_POLICY;
  const evalScore = Math.min(20, Math.max(0, Number(params.evaluationsScore) || 0));

  if (
    (!params.hasApplicableSessions || params.attendanceScore === null) &&
    policy.no_sessions_fallback_mode === "full_evaluations"
  ) {
    return {
      attendanceScore: 0,
      evaluationsScore: round2(evalScore),
      effectiveAttendanceWeight: 0,
      effectiveEvaluationsWeight: 1,
      attendanceContribution: 0,
      evaluationsContribution: round2(evalScore),
      finalScore: round2(evalScore),
      hasApplicableSessions: false,
      explanation:
        "Disciplina sem sessões síncronas computáveis: classificação calculada a 100% pelas avaliações.",
    };
  }

  const attScore = Math.min(20, Math.max(0, Number(params.attendanceScore ?? 0)));
  const attWeight = policy.attendance_weight;
  const evalWeight = policy.evaluations_weight;
  const attContrib = round2(attScore * attWeight);
  const evalContrib = round2(evalScore * evalWeight);
  const finalScore = round2(attContrib + evalContrib);

  return {
    attendanceScore: round2(attScore),
    evaluationsScore: round2(evalScore),
    effectiveAttendanceWeight: attWeight,
    effectiveEvaluationsWeight: evalWeight,
    attendanceContribution: attContrib,
    evaluationsContribution: evalContrib,
    finalScore,
    hasApplicableSessions: params.hasApplicableSessions,
    explanation: `Assiduidade (${Math.round(attWeight * 100)}%: ${attContrib}) + Avaliações (${Math.round(
      evalWeight * 100
    )}%: ${evalContrib}) = ${finalScore}/20`,
  };
}

export function calculateDurationBasedAttendanceStatus(
  attendedMinutes: number,
  sessionDurationMinutes: number,
  minutesLate: number,
  policy: AttendancePolicyConfig = DEFAULT_ATTENDANCE_POLICY
): { status: AttendanceStatus; pointsAwarded: number } {
  const safeDuration = Math.max(1, sessionDurationMinutes);
  const ratio = Math.max(0, attendedMinutes) / safeDuration;
  const requiredRatio = Math.max(0.1, Math.min(1, policy.min_presence_duration_percent / 100));

  if (ratio >= requiredRatio) {
    if (minutesLate > policy.late_tolerance_minutes) {
      return { status: "late", pointsAwarded: policy.late_credit_ratio };
    }
    return { status: "present", pointsAwarded: 1 };
  }

  if (attendedMinutes >= 5 || ratio >= 0.2) {
    return { status: "partial", pointsAwarded: Math.min(0.95, policy.partial_credit_ratio) };
  }

  return { status: "absent", pointsAwarded: 0 };
}
