import { describe, it, expect } from "vitest";
import { applyAssessmentShuffling, deterministicShuffle } from "./assessmentShuffling";

describe("assessmentShuffling", () => {
  it("produces deterministic order for the same student/test seed and differs across students", () => {
    const items = ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"];
    const s1a = deterministicShuffle(items, "student-a_test-1");
    const s1b = deterministicShuffle(items, "student-a_test-1");
    const s2 = deterministicShuffle(items, "student-b_test-1");

    expect(s1a).toEqual(s1b);
    expect(s1a).toHaveLength(items.length);
    expect(new Set(s1a)).toEqual(new Set(items));
    expect(s1a).not.toEqual(s2);
  });

  it("applies question and option shuffling only when enabled", () => {
    const questions = [
      { id: "q1", question_options: [{ id: "o1" }, { id: "o2" }, { id: "o3" }, { id: "o4" }] },
      { id: "q2", question_options: [{ id: "o5" }, { id: "o6" }, { id: "o7" }, { id: "o8" }] },
      { id: "q3", question_options: [{ id: "o9" }, { id: "o10" }] },
    ];

    const unchanged = applyAssessmentShuffling(questions, {
      shuffleQuestions: false,
      shuffleOptions: false,
      seed: "s1_t1",
    });
    expect(unchanged.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);
    expect(unchanged[0].question_options?.map((o) => o.id)).toEqual(["o1", "o2", "o3", "o4"]);

    const shuffled = applyAssessmentShuffling(questions, {
      shuffleQuestions: true,
      shuffleOptions: true,
      seed: "s1_t1",
    });
    expect(shuffled).toHaveLength(3);
    expect(shuffled.find((q) => q.id === "q1")?.question_options).toHaveLength(4);
  });
});
