import { describe, it, expect } from "vitest";
import {
  buildRestoredAnswersMap,
  calculateRemainingSeconds,
  getStudentAssessmentState,
  getSubmissionChecklist,
  shouldEnforceTabSwitchCheck,
} from "./examSessionHelpers";

describe("examSessionHelpers", () => {
  it("computes real assessment state from exam_results and schedule", () => {
    const now = new Date("2026-12-14T12:00:00Z").getTime();

    expect(getStudentAssessmentState({}, null, now)).toEqual({
      status: "Disponível",
      canEnter: true,
      isResume: false,
      isLocked: false,
    });

    expect(getStudentAssessmentState({}, { status: "in_progress" }, now)).toEqual({
      status: "Em curso",
      canEnter: true,
      isResume: true,
      isLocked: false,
      isRetakeAuthorized: false,
    });

    expect(getStudentAssessmentState({}, { status: "completed" }, now)).toEqual({
      status: "Concluído",
      canEnter: false,
      isResume: false,
      isLocked: true,
    });

    expect(getStudentAssessmentState({}, { status: "approved" }, now)).toEqual({
      status: "Concluído",
      canEnter: false,
      isResume: false,
      isLocked: true,
    });

    expect(getStudentAssessmentState({}, { status: "terminated" }, now)).toEqual({
      status: "Encerrado",
      canEnter: false,
      isResume: false,
      isLocked: true,
    });

    expect(
      getStudentAssessmentState({ start_date: "2026-12-15T12:00:00Z" }, null, now)
    ).toEqual({
      status: "Agendado",
      canEnter: false,
      isResume: false,
      isLocked: false,
    });

    // Repetição autorizada deve permitir repetir mesmo que end_date já tenha expirado
    expect(
      getStudentAssessmentState(
        { end_date: "2026-12-10T12:00:00Z" },
        { status: "retake_authorized", retake_authorized: true },
        now
      )
    ).toEqual({
      status: "Repetição Autorizada",
      canEnter: true,
      isResume: false,
      isLocked: false,
      isRetakeAuthorized: true,
    });

    expect(
      getStudentAssessmentState(
        { end_date: "2026-12-10T12:00:00Z" },
        { status: "in_progress", retake_authorized: true },
        now
      )
    ).toEqual({
      status: "Em curso",
      canEnter: true,
      isResume: true,
      isLocked: false,
      isRetakeAuthorized: true,
    });
  });

  it("calculates remaining seconds cleanly when resuming", () => {
    const start = "2026-12-14T12:00:00Z";
    const tenMinLater = new Date("2026-12-14T12:10:00Z").getTime();
    expect(calculateRemainingSeconds(30, start, tenMinLater)).toBe(1200);

    const fortyMinLater = new Date("2026-12-14T12:40:00Z").getTime();
    expect(calculateRemainingSeconds(30, start, fortyMinLater)).toBe(0);
  });

  it("restores answers from student_answers rows", () => {
    const map = buildRestoredAnswersMap([
      { question_id: "q1", selected_option_id: "opt-a", text_answer: null },
      { question_id: "q2", selected_option_id: null, text_answer: "Resposta dissertativa" },
      { question_id: "q3", selected_option_id: null, text_answer: "   " },
    ]);

    expect(map).toEqual({
      q1: "opt-a",
      q2: "Resposta dissertativa",
    });
  });

  it("summarizes unanswered and flagged questions for confirmation dialog", () => {
    const checklist = getSubmissionChecklist(
      [{ id: "q1" }, { id: "q2" }, { id: "q3" }, { id: "q4" }],
      { q1: "opt-1", q3: "Texto" },
      new Set(["q2", "q3"])
    );

    expect(checklist).toEqual({
      total: 4,
      answeredCount: 2,
      unansweredCount: 2,
      unansweredNumbers: [2, 4],
      flaggedNumbers: [2, 3],
    });
  });

  it("suspends tab-switch penalties for fieldwork or open file picker", () => {
    expect(shouldEnforceTabSwitchCheck({ isFieldwork: false, isFilePickerOpen: false })).toBe(true);
    expect(shouldEnforceTabSwitchCheck({ isFieldwork: true, isFilePickerOpen: false })).toBe(false);
    expect(shouldEnforceTabSwitchCheck({ isFieldwork: false, isFilePickerOpen: true })).toBe(false);
  });
});
