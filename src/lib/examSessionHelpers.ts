export type StudentAssessmentStatus =
  | "Concluído"
  | "Encerrado"
  | "Em curso"
  | "Repetição Autorizada"
  | "Agendado"
  | "Expirado"
  | "Disponível";

export interface StudentAssessmentState {
  status: StudentAssessmentStatus;
  canEnter: boolean;
  isResume: boolean;
  isLocked: boolean;
  isRetakeAuthorized?: boolean;
}

const COMPLETED_STATUSES = new Set([
  "completed",
  "approved",
  "requires_info",
  "invalidated",
]);

/**
 * Determina o estado real de uma avaliação para o estudante com base em `exam_results` e datas do teste.
 */
export function getStudentAssessmentState(
  test: { start_date?: string | null; end_date?: string | null } | null | undefined,
  result: { status?: string | null; retake_authorized?: boolean | null } | null | undefined,
  nowMs: number = Date.now()
): StudentAssessmentState {
  const resultStatus = (result?.status || "").toLowerCase();
  const hasRetakeAuth = Boolean(result?.retake_authorized) || resultStatus === "retake_authorized";

  if (resultStatus === "terminated") {
    return { status: "Encerrado", canEnter: false, isResume: false, isLocked: true };
  }

  if (COMPLETED_STATUSES.has(resultStatus)) {
    return { status: "Concluído", canEnter: false, isResume: false, isLocked: true };
  }

  if (resultStatus === "retake_authorized") {
    return {
      status: "Repetição Autorizada",
      canEnter: true,
      isResume: false,
      isLocked: false,
      isRetakeAuthorized: true,
    };
  }

  if (resultStatus === "in_progress") {
    if (!hasRetakeAuth && test?.end_date && new Date(test.end_date).getTime() < nowMs) {
      return { status: "Expirado", canEnter: false, isResume: false, isLocked: true };
    }
    return {
      status: "Em curso",
      canEnter: true,
      isResume: true,
      isLocked: false,
      isRetakeAuthorized: hasRetakeAuth,
    };
  }

  if (test?.start_date && new Date(test.start_date).getTime() > nowMs) {
    return { status: "Agendado", canEnter: false, isResume: false, isLocked: false };
  }

  if (test?.end_date && new Date(test.end_date).getTime() < nowMs) {
    return { status: "Expirado", canEnter: false, isResume: false, isLocked: false };
  }

  return { status: "Disponível", canEnter: true, isResume: false, isLocked: false };
}

/**
 * Calcula o tempo restante em segundos quando o estudante retoma uma avaliação `in_progress`.
 */
export function calculateRemainingSeconds(
  durationMinutes: number | null | undefined,
  startedAt: string | null | undefined,
  nowMs: number = Date.now()
): number {
  const totalSeconds = Math.max(60, (durationMinutes || 30) * 60);
  if (!startedAt) return totalSeconds;

  const startMs = new Date(startedAt).getTime();
  if (!Number.isFinite(startMs)) return totalSeconds;

  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  return Math.max(0, totalSeconds - elapsedSeconds);
}

/**
 * Reconstrói o mapa local de respostas a partir de registos gravados em `student_answers`.
 */
export function buildRestoredAnswersMap(
  rows: Array<{
    question_id?: string | null;
    selected_option_id?: string | null;
    text_answer?: string | null;
  }> | null | undefined
): Record<string, string> {
  const restored: Record<string, string> = {};
  if (!Array.isArray(rows)) return restored;

  for (const row of rows) {
    if (!row?.question_id) continue;
    if (typeof row.text_answer === "string" && row.text_answer.trim() !== "") {
      restored[row.question_id] = row.text_answer;
    } else if (typeof row.selected_option_id === "string" && row.selected_option_id.trim() !== "") {
      restored[row.question_id] = row.selected_option_id;
    }
  }

  return restored;
}

/**
 * Resume o estado das questões antes da submissão para o diálogo de confirmação.
 */
export function getSubmissionChecklist(
  questions: Array<{ id: string }>,
  answers: Record<string, string>,
  flaggedIds: Set<string> | string[]
): {
  total: number;
  answeredCount: number;
  unansweredCount: number;
  unansweredNumbers: number[];
  flaggedNumbers: number[];
} {
  const flaggedSet = flaggedIds instanceof Set ? flaggedIds : new Set(flaggedIds);
  const unansweredNumbers: number[] = [];
  const flaggedNumbers: number[] = [];
  let answeredCount = 0;

  questions.forEach((q, idx) => {
    const val = answers[q.id];
    const hasAnswer = typeof val === "string" && val.trim() !== "";
    if (hasAnswer) {
      answeredCount++;
    } else {
      unansweredNumbers.push(idx + 1);
    }
    if (flaggedSet.has(q.id)) {
      flaggedNumbers.push(idx + 1);
    }
  });

  return {
    total: questions.length,
    answeredCount,
    unansweredCount: unansweredNumbers.length,
    unansweredNumbers,
    flaggedNumbers,
  };
}

/**
 * Determina se a perda de foco deve contar como saída de aba na sessão atual.
 */
export function shouldEnforceTabSwitchCheck(options: {
  isFieldwork: boolean;
  isFilePickerOpen: boolean;
}): boolean {
  if (options.isFieldwork || options.isFilePickerOpen) {
    return false;
  }
  return true;
}
