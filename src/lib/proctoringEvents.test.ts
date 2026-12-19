import { describe, it, expect } from "vitest";
import {
  calculateSuspicionIndex,
  filterAndNormalizeProctoringEvents,
  isProctoringViolationLog,
  parseActivityDetails,
} from "./proctoringEvents";

describe("proctoringEvents filtering and scoring", () => {
  it("excludes events from other tests instead of leaking them via action prefix", () => {
    const logs = [
      {
        id: "1",
        action: "proctoring_mudanca_separador",
        created_at: "2026-12-14T16:00:15.000Z",
        details: { test_id: "test-1", event_type: "mudanca_separador", description: "Saída 1" },
      },
      {
        id: "2",
        action: "proctoring_tentativa_cola",
        created_at: "2026-12-14T16:00:20.000Z",
        details: { test_id: "test-2", event_type: "tentativa_cola", description: "Outro teste" },
      },
      {
        id: "3",
        action: "tab_switch",
        created_at: "2026-12-14T16:00:25.000Z",
        details: { test_id: "test-other" },
      },
    ];

    const { events } = filterAndNormalizeProctoringEvents(logs, "test-1");
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe("1");
    expect(events[0].event_type).toBe("mudanca_separador");
  });

  it("excludes legacy false-positive start markers, neutral session starts, and verdict logs", () => {
    const logs = [
      {
        id: "start-legacy",
        action: "proctoring_saida_modo_exame",
        created_at: "2026-12-14T15:58:07.000Z",
        details: {
          test_id: "test-1",
          event_type: "saida_modo_exame",
          description: "Início de sessão de avaliação supervisionada",
        },
      },
      {
        id: "start-new",
        action: "exam_session_started",
        created_at: "2026-12-14T15:58:08.000Z",
        details: { test_id: "test-1", title: "Início de sessão de avaliação supervisionada" },
      },
      {
        id: "verdict-1",
        action: "teacher_verdict_submitted",
        created_at: "2026-12-14T16:05:00.000Z",
        details: { test_id: "test-1", verdict: "approved" },
      },
    ];

    expect(isProctoringViolationLog(logs[0])).toBe(false);
    expect(isProctoringViolationLog(logs[1])).toBe(false);
    expect(isProctoringViolationLog(logs[2])).toBe(false);

    const { events, previousEvents } = filterAndNormalizeProctoringEvents(logs, "test-1");
    expect(events).toHaveLength(0);
    expect(previousEvents).toHaveLength(0);
    expect(calculateSuspicionIndex(events).score).toBe(0);
  });

  it("separates current attempt events from older attempt events when sessionStartedAt is given", () => {
    const logs = [
      {
        id: "old-1",
        action: "proctoring_tentativa_copia",
        created_at: "2026-12-14T00:32:23.000Z",
        details: { test_id: "test-1", event_type: "tentativa_copia" },
      },
      {
        id: "cur-1",
        action: "proctoring_mudanca_separador",
        created_at: "2026-12-14T15:59:10.000Z",
        details: { test_id: "test-1", event_type: "mudanca_separador" },
      },
    ];

    const { events, previousEvents } = filterAndNormalizeProctoringEvents(logs, "test-1", {
      sessionStartedAt: "2026-12-14T15:58:07.000Z",
    });

    expect(events.map((e) => e.id)).toEqual(["cur-1"]);
    expect(previousEvents.map((e) => e.id)).toEqual(["old-1"]);
  });

  it("deduplicates same-type burst events within the cooldown window while preserving distinct types", () => {
    const logs = [
      {
        id: "paste-1",
        action: "proctoring_tentativa_cola",
        created_at: "2026-12-14T00:32:25.100Z",
        details: JSON.stringify({ test_id: "test-1", event_type: "tentativa_cola" }),
      },
      {
        id: "paste-dup",
        action: "proctoring_tentativa_cola",
        created_at: "2026-12-14T00:32:25.600Z",
        details: JSON.stringify({ test_id: "test-1", event_type: "tentativa_cola" }),
      },
      {
        id: "copy-diff-type",
        action: "proctoring_tentativa_copia",
        created_at: "2026-12-14T00:32:25.700Z",
        details: { test_id: "test-1", event_type: "tentativa_copia" },
      },
      {
        id: "paste-later",
        action: "proctoring_tentativa_cola",
        created_at: "2026-12-14T00:32:30.000Z",
        details: { test_id: "test-1", event_type: "tentativa_cola" },
      },
    ];

    expect(parseActivityDetails(logs[0].details).test_id).toBe("test-1");
    const { events } = filterAndNormalizeProctoringEvents(logs, "test-1");
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.event_type)).toEqual([
      "tentativa_cola",
      "tentativa_copia",
      "tentativa_cola",
    ]);
  });
});
