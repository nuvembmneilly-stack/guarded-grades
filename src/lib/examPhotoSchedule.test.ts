import { describe, expect, it } from "vitest";
import { shouldCaptureExamPhoto } from "./examPhotoSchedule";

describe("shouldCaptureExamPhoto", () => {
  it("captures on the first answer, specified question indexes, and on submit", () => {
    expect(shouldCaptureExamPhoto({ answeredCount: 1, questionIndex: 0, photoCount: 0 })).toBe(true);
    expect(shouldCaptureExamPhoto({ answeredCount: 5, questionIndex: 4, photoCount: 1 })).toBe(true);
    expect(shouldCaptureExamPhoto({ answeredCount: 10, questionIndex: 9, photoCount: 2 })).toBe(true);
    expect(shouldCaptureExamPhoto({ answeredCount: 11, questionIndex: 10, photoCount: 15, isSubmitting: true })).toBe(true);
  });

  it("respects custom maxPhotos limit when provided", () => {
    expect(shouldCaptureExamPhoto({ answeredCount: 11, questionIndex: 10, photoCount: 4, maxPhotos: 4 })).toBe(false);
    expect(shouldCaptureExamPhoto({ answeredCount: 6, questionIndex: 5, photoCount: 4, maxPhotos: 4 })).toBe(false);
  });
});
