import { supabase } from "@/integrations/supabase/client";

export interface AuthorizeRetakeInput {
  studentId: string;
  testId: string;
  reason?: string;
}

export interface AuthorizeRetakeResult {
  ok: boolean;
  student_id: string;
  test_id: string;
  test_title?: string;
  previous_status?: string | null;
}

/**
 * Gera a rota correta do estudante para repetir um teste ou exame.
 */
export function getStudentAssessmentRoute(
  testType: string | null | undefined,
  testId: string
): string {
  return testType === "exam" ? `/student/exam/${testId}` : `/student/test/${testId}`;
}

/**
 * Indica se existe uma tentativa que pode receber autorização de repetição.
 */
export function canAuthorizeRetake(status?: string | null): boolean {
  const s = (status || "").toLowerCase();
  if (!s) return true;
  return [
    "completed",
    "terminated",
    "invalidated",
    "requires_info",
    "approved",
    "in_progress",
  ].includes(s);
}

/**
 * Autoriza com 1 clique que um estudante repita uma avaliação (teste, exame ou trabalho).
 * Limpa a tentativa anterior na BD, regista auditoria e notifica o estudante.
 */
export async function authorizeStudentRetake({
  studentId,
  testId,
  reason,
}: AuthorizeRetakeInput): Promise<AuthorizeRetakeResult> {
  if (!studentId || !testId) {
    throw new Error("Identificação do estudante ou avaliação em falta.");
  }

  const { data, error } = await (supabase as any).rpc("allow_student_assessment_retake", {
    p_student_id: studentId,
    p_test_id: testId,
    p_reason: reason?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || "Não foi possível autorizar a repetição da avaliação.");
  }

  try {
    window.localStorage.removeItem(`verdict_${studentId}_${testId}`);
  } catch {
    // Ignorar indisponibilidade de storage local
  }

  return data as AuthorizeRetakeResult;
}
