import { describe, it, expect } from "vitest";
import {
  dateTimeToMaputoIso,
  getMaputoDateParts,
  computeDurationFromTimes,
  formatDurationMinutes,
  getWeekBoundsForDateStr,
  computeReminderScheduleIso,
} from "./dateTimeMaputo";

describe("Utilitários de Fuso Horário Africa/Maputo (UTC+02:00)", () => {
  it("converte data e hora de Maputo para ISO com offset +02:00 e mantém hora UTC correta", () => {
    const iso = dateTimeToMaputoIso("2026-12-10", "14:00");
    expect(iso).toBe("2026-12-10T14:00:00+02:00");
    expect(new Date(iso).toISOString()).toBe("2026-12-10T12:00:00.000Z");

    const parts = getMaputoDateParts(new Date(iso).toISOString());
    expect(parts.dateStr).toBe("2026-12-10");
    expect(parts.timeStr).toBe("14:00");
  });

  it("calcula duração automática e formatação corretamente", () => {
    expect(computeDurationFromTimes("14:00", "15:30")).toBe(90);
    expect(computeDurationFromTimes("14:00", "14:00")).toBe(0);
    expect(computeDurationFromTimes("15:00", "14:00")).toBe(0);
    expect(formatDurationMinutes(90)).toBe("1h 30min");
    expect(formatDurationMinutes(60)).toBe("1h");
    expect(formatDurationMinutes(45)).toBe("45 min");
  });

  it("calcula os 4 lembretes automáticos (24h, 1h, 15m, início) no horário exato", () => {
    const startIso = dateTimeToMaputoIso("2026-12-10", "14:00");
    const reminders = computeReminderScheduleIso(startIso);

    expect(getMaputoDateParts(reminders["24h"])).toMatchObject({ dateStr: "2026-12-09", timeStr: "14:00" });
    expect(getMaputoDateParts(reminders["1h"])).toMatchObject({ dateStr: "2026-12-10", timeStr: "13:00" });
    expect(getMaputoDateParts(reminders["15m"])).toMatchObject({ dateStr: "2026-12-10", timeStr: "13:45" });
    expect(getMaputoDateParts(reminders.start)).toMatchObject({ dateStr: "2026-12-10", timeStr: "14:00" });
  });

  it("calcula limites da semana de domingo a sábado corretamente", () => {
    const bounds = getWeekBoundsForDateStr("2026-12-09"); // Quarta-feira
    expect(bounds.startDateStr).toBe("2026-12-06");
    expect(bounds.endDateStr).toBe("2026-12-12");
    expect(bounds.days).toHaveLength(7);
  });
});
