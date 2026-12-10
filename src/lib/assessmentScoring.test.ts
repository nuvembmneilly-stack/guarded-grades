import { describe, expect, it } from "vitest";
import {
  calculateGradedTotalScore,
  calculateInitialSubmissionScore,
  getOptionText,
  getQuestionText,
  isOpenEndedQuestion,
} from "./assessmentScoring";

describe("assessmentScoring", () => {
  const mixedQuestions = [
    {
      id: "q1",
      question_text: "Quanto é 2 + 2?",
      question_type: "multiple_choice",
      points: 2,
      question_options: [
        { id: "o1", option_text: "4", is_correct: true },
        { id: "o2", option_text: "5", is_correct: false },
      ],
    },
    {
      id: "q2",
      title: "Explique o conceito de algoritmo.",
      question_type: "short_answer",
      points: 5,
      question_options: [],
    },
  ];

  it("identifies question types and extracts text compatibly", () => {
    expect(isOpenEndedQuestion(mixedQuestions[0])).toBe(false);
    expect(isOpenEndedQuestion(mixedQuestions[1])).toBe(true);
    expect(getQuestionText(mixedQuestions[0])).toBe("Quanto é 2 + 2?");
    expect(getQuestionText(mixedQuestions[1])).toBe("Explique o conceito de algoritmo.");
    expect(getOptionText(mixedQuestions[0].question_options[0])).toBe("4");
  });

  it("calculates initial autoScore and flags open questions for grading", () => {
    const res = calculateInitialSubmissionScore(mixedQuestions, {
      q1: "o1",
      q2: "Uma sequência finita de instruções.",
    });

    expect(res).toEqual({
      autoScore: 2,
      maxScore: 7,
      hasOpenQuestions: true,
    });
  });

  it("recalculates total score cleanly when teacher grades open-ended answers", () => {
    const res = calculateGradedTotalScore(mixedQuestions, [
      { question_id: "q1", selected_option_id: "o1" },
      { question_id: "q2", text_answer: "Sequência passo a passo", points_awarded: 4.5 },
    ]);

    expect(res).toEqual({
      totalScore: 6.5,
      maxScore: 7,
    });

    // Clamps out-of-range awarded points
    const clamped = calculateGradedTotalScore(mixedQuestions, [
      { question_id: "q1", selected_option_id: "o2" },
      { question_id: "q2", text_answer: "Boa resposta", points_awarded: 99 },
    ]);

    expect(clamped).toEqual({
      totalScore: 5,
      maxScore: 7,
    });
  });
});
