export interface AssessmentOptionLike {
  id?: string;
  text?: string | null;
  option_text?: string | null;
  is_correct?: boolean | null;
}

export interface AssessmentQuestionLike {
  id?: string;
  title?: string | null;
  question_text?: string | null;
  question_type?: string | null;
  points?: number | null;
  question_options?: AssessmentOptionLike[] | null;
}

export interface StudentAnswerLike {
  question_id: string;
  selected_option_id?: string | null;
  text_answer?: string | null;
  points_awarded?: number | null;
}

export function getQuestionText(q?: AssessmentQuestionLike | null): string {
  return q?.question_text || q?.title || "";
}

export function getOptionText(o?: AssessmentOptionLike | null): string {
  return o?.option_text || o?.text || "";
}

export function isOpenEndedQuestion(q?: AssessmentQuestionLike | null): boolean {
  return q?.question_type === "short_answer";
}

export function getQuestionPoints(q?: AssessmentQuestionLike | null): number {
  const parsed = Number(q?.points);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function calculateInitialSubmissionScore(
  questions: AssessmentQuestionLike[],
  answers: Record<string, string>
): { autoScore: number; maxScore: number; hasOpenQuestions: boolean } {
  let autoScore = 0;
  let maxScore = 0;
  let hasOpenQuestions = false;

  for (const q of questions) {
    const qPoints = getQuestionPoints(q);
    maxScore += qPoints;

    if (isOpenEndedQuestion(q)) {
      hasOpenQuestions = true;
      continue;
    }

    const qId = q.id;
    if (!qId) continue;
    const selectedId = answers[qId];
    const correctOption = q.question_options?.find((o) => Boolean(o.is_correct));
    if (selectedId && correctOption?.id && selectedId === correctOption.id) {
      autoScore += qPoints;
    }
  }

  return {
    autoScore: parseFloat(autoScore.toFixed(2)),
    maxScore: parseFloat(maxScore.toFixed(2)),
    hasOpenQuestions,
  };
}

export function calculateGradedTotalScore(
  questions: AssessmentQuestionLike[],
  studentAnswers: StudentAnswerLike[]
): { totalScore: number; maxScore: number } {
  const answerMap = new Map(studentAnswers.map((a) => [a.question_id, a]));
  let totalScore = 0;
  let maxScore = 0;

  for (const q of questions) {
    const qPoints = getQuestionPoints(q);
    maxScore += qPoints;

    if (!q.id) continue;
    const ans = answerMap.get(q.id);
    if (!ans) continue;

    if (isOpenEndedQuestion(q)) {
      const awarded = Number(ans.points_awarded);
      if (Number.isFinite(awarded)) {
        totalScore += Math.min(qPoints, Math.max(0, awarded));
      }
      continue;
    }

    const correctOption = q.question_options?.find((o) => Boolean(o.is_correct));
    if (ans.selected_option_id && correctOption?.id && ans.selected_option_id === correctOption.id) {
      totalScore += qPoints;
    }
  }

  return {
    totalScore: parseFloat(totalScore.toFixed(2)),
    maxScore: parseFloat(maxScore.toFixed(2)),
  };
}
