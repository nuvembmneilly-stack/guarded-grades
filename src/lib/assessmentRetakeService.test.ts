import { describe, it, expect } from "vitest";
import { canAuthorizeRetake, getStudentAssessmentRoute } from "./assessmentRetakeService";

describe("assessmentRetakeService", () => {
  it("routes exams and tests to the proper student path", () => {
    expect(getStudentAssessmentRoute("exam", "t-123")).toBe("/student/exam/t-123");
    expect(getStudentAssessmentRoute("test", "t-123")).toBe("/student/test/t-123");
    expect(getStudentAssessmentRoute("fieldwork", "t-123")).toBe("/student/test/t-123");
    expect(getStudentAssessmentRoute(null, "t-123")).toBe("/student/test/t-123");
  });

  it("allows authorizing retakes for completed, terminated, invalidated, or stuck attempts", () => {
    expect(canAuthorizeRetake("completed")).toBe(true);
    expect(canAuthorizeRetake("terminated")).toBe(true);
    expect(canAuthorizeRetake("invalidated")).toBe(true);
    expect(canAuthorizeRetake("requires_info")).toBe(true);
    expect(canAuthorizeRetake("approved")).toBe(true);
    expect(canAuthorizeRetake("in_progress")).toBe(true);
  });
});
