import { describe, expect, it } from "vitest";
import {
  calculateAttendanceMetrics,
  calculateDurationBasedAttendanceStatus,
  calculateIntegratedFinalGrade,
  DEFAULT_ATTENDANCE_POLICY,
  resolveEffectiveAttendancePolicy,
  validatePolicyWeights,
} from "./attendanceGrading";

describe("attendanceGrading", () => {
  const baseSessions = [
    {
      id: "s1",
      subject_id: "sub1",
      status: "concluida",
      starts_at: "2026-12-01T10:00:00Z",
      ends_at: "2026-12-01T11:00:00Z",
    },
    {
      id: "s2",
      subject_id: "sub1",
      status: "concluida",
      starts_at: "2026-12-02T10:00:00Z",
      ends_at: "2026-12-02T11:00:00Z",
    },
    {
      id: "s3",
      subject_id: "sub1",
      status: "cancelada",
      starts_at: "2026-12-03T10:00:00Z",
      ends_at: "2026-12-03T11:00:00Z",
    },
    {
      id: "s4",
      subject_id: "sub1",
      status: "agendada",
      starts_at: "2099-12-04T10:00:00Z",
      ends_at: "2099-12-04T11:00:00Z",
    },
  ];

  it("validates that attendance and evaluation weights sum to 100%", () => {
    expect(validatePolicyWeights(0.3, 0.7)).toBe(true);
    expect(validatePolicyWeights(0.25, 0.75)).toBe(true);
    expect(validatePolicyWeights(0.4, 0.7)).toBe(false);
  });

  it("computes 30% attendance + 70% evaluations accurately on 0-20 scale", () => {
    const metrics = calculateAttendanceMetrics(
      baseSessions,
      [
        { class_session_id: "s1", status: "present", verification_source: "teacher_confirmed" },
        { class_session_id: "s2", status: "partial", verification_source: "teacher_confirmed" },
      ],
      DEFAULT_ATTENDANCE_POLICY
    );

    // 2 applicable sessions (s3 cancelled, s4 future): 1.0 + 0.5 = 1.5 / 2.0 -> 15/20
    expect(metrics.applicableSessionsCount).toBe(2);
    expect(metrics.earnedPoints).toBe(1.5);
    expect(metrics.possiblePoints).toBe(2);
    expect(metrics.attendanceScore).toBe(15);

    const integrated = calculateIntegratedFinalGrade({
      evaluationsScore: 14,
      attendanceScore: metrics.attendanceScore,
      hasApplicableSessions: true,
      policy: DEFAULT_ATTENDANCE_POLICY,
    });

    // 15 * 0.30 = 4.5, 14 * 0.70 = 9.8 => 14.3
    expect(integrated.attendanceContribution).toBe(4.5);
    expect(integrated.evaluationsContribution).toBe(9.8);
    expect(integrated.finalScore).toBe(14.3);
  });

  it("never treats a plain join click as confirmed presence", () => {
    const metrics = calculateAttendanceMetrics(
      [baseSessions[0]],
      [
        {
          class_session_id: "s1",
          status: "partial",
          points_awarded: 0,
          verification_source: "pending_join_click",
        },
      ],
      DEFAULT_ATTENDANCE_POLICY
    );

    expect(metrics.pendingConfirmationCount).toBe(1);
    expect(metrics.earnedPoints).toBe(0);
    expect(metrics.attendanceScore).toBe(0);
  });

  it("protects justified absences from automatic zero and reflects approved alternative activities", () => {
    const metricsJustifiedOnly = calculateAttendanceMetrics(
      [baseSessions[0], baseSessions[1]],
      [
        { class_session_id: "s1", status: "present", verification_source: "teacher_confirmed" },
        { class_session_id: "s2", status: "justified_absence", verification_source: "justification_approved" },
      ],
      DEFAULT_ATTENDANCE_POLICY
    );

    expect(metricsJustifiedOnly.justifiedAbsenceCount).toBe(1);
    expect(metricsJustifiedOnly.possiblePoints).toBe(1);
    expect(metricsJustifiedOnly.attendanceScore).toBe(20);

    const metricsRecovered = calculateAttendanceMetrics(
      [baseSessions[0], baseSessions[1]],
      [
        { class_session_id: "s1", status: "present", verification_source: "teacher_confirmed" },
        {
          class_session_id: "s2",
          status: "recovered_alternative",
          points_awarded: 1,
          verification_source: "alternative_activity",
        },
      ],
      DEFAULT_ATTENDANCE_POLICY
    );

    expect(metricsRecovered.recoveredCount).toBe(1);
    expect(metricsRecovered.possiblePoints).toBe(2);
    expect(metricsRecovered.attendanceScore).toBe(20);
  });

  it("falls back to 100% evaluations when subject has no synchronous sessions", () => {
    const metrics = calculateAttendanceMetrics([], [], DEFAULT_ATTENDANCE_POLICY);
    expect(metrics.attendanceScore).toBeNull();

    const integrated = calculateIntegratedFinalGrade({
      evaluationsScore: 15.5,
      attendanceScore: metrics.attendanceScore,
      hasApplicableSessions: false,
      policy: DEFAULT_ATTENDANCE_POLICY,
    });

    expect(integrated.effectiveAttendanceWeight).toBe(0);
    expect(integrated.effectiveEvaluationsWeight).toBe(1);
    expect(integrated.finalScore).toBe(15.5);
  });

  it("derives status from attendance duration and resolves scoped policies", () => {
    expect(calculateDurationBasedAttendanceStatus(50, 60, 5, DEFAULT_ATTENDANCE_POLICY)).toEqual({
      status: "present",
      pointsAwarded: 1,
    });
    expect(calculateDurationBasedAttendanceStatus(50, 60, 20, DEFAULT_ATTENDANCE_POLICY)).toEqual({
      status: "late",
      pointsAwarded: 0.75,
    });
    expect(calculateDurationBasedAttendanceStatus(20, 60, 0, DEFAULT_ATTENDANCE_POLICY)).toEqual({
      status: "partial",
      pointsAwarded: 0.5,
    });

    const policy = resolveEffectiveAttendancePolicy(
      [
        { ...DEFAULT_ATTENDANCE_POLICY, attendance_weight: 0.3, evaluations_weight: 0.7 },
        { ...DEFAULT_ATTENDANCE_POLICY, subject_id: "sub1", attendance_weight: 0.25, evaluations_weight: 0.75 },
      ],
      { subjectId: "sub1" }
    );
    expect(policy.attendance_weight).toBe(0.25);
    expect(policy.evaluations_weight).toBe(0.75);
  });
});
