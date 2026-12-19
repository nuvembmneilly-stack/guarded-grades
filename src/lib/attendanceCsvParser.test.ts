import { describe, it, expect } from "vitest";
import { parseVideoconferenceCsv } from "./attendanceCsvParser";

describe("attendanceCsvParser", () => {
  const students = [
    { id: "s1", full_name: "João Manuel", email: "joao@uni.ac.mz" },
    { id: "s2", full_name: "Ana Catarina", email: "ana@uni.ac.mz" },
  ];

  it("parses Zoom/Meet CSV with semicolons, quoted values, and hh:mm:ss durations and merges reconnects", () => {
    const csv = [
      '"Nome Completo";"User Email";"Duration (Minutes)";"Join Time"',
      '"Joao Manuel";"joao@uni.ac.mz";"00:35:00";"2026-12-15T14:02:00Z"',
      '"Joao Manuel";"joao@uni.ac.mz";"25 min";"2026-12-15T14:38:00Z"',
      '"Ana Catarina";"ana@uni.ac.mz";"15";"2026-12-15T14:25:00Z"',
      '"Convidado Externo";"guest@other.com";"60";"2026-12-15T14:00:00Z"',
    ].join("\n");

    const preview = parseVideoconferenceCsv({
      csvText: csv,
      students,
      sessionStartsAt: "2026-12-15T14:00:00Z",
      sessionDurationMinutes: 60,
    });

    expect(preview.totalRows).toBe(4);
    expect(preview.unmatchedNames).toEqual(["guest@other.com"]);
    expect(preview.matched).toHaveLength(2);
    expect(preview.matched[0]).toMatchObject({
      studentId: "s1",
      durationMinutes: 60,
      derivedStatus: "present",
    });
    expect(preview.matched[1]).toMatchObject({
      studentId: "s2",
      durationMinutes: 15,
      derivedStatus: "partial",
    });
  });
});
