import { describe, it, expect } from "vitest";
import { sortSubjectsByLastAccess, getUpcomingTimelineItems } from "./studentDashboard";

describe("studentDashboard helpers", () => {
  describe("sortSubjectsByLastAccess", () => {
    it("sorts subjects by lastAccessedAt in descending order", () => {
      const subjects = [
        { id: "1", name: "Matemática", lastAccessedAt: "2026-01-01T10:00:00Z" },
        { id: "2", name: "Física", lastAccessedAt: "2026-01-03T10:00:00Z" },
        { id: "3", name: "Química", lastAccessedAt: "2026-01-02T10:00:00Z" },
      ];

      const sorted = sortSubjectsByLastAccess(subjects);
      expect(sorted[0].name).toBe("Física");
      expect(sorted[1].name).toBe("Química");
      expect(sorted[2].name).toBe("Matemática");
    });

    it("handles subjects without lastAccessedAt gracefully", () => {
      const subjects = [
        { id: "1", name: "A", lastAccessedAt: null },
        { id: "2", name: "B", lastAccessedAt: "2026-02-01T10:00:00Z" },
      ];

      const sorted = sortSubjectsByLastAccess(subjects);
      expect(sorted[0].name).toBe("B");
      expect(sorted[1].name).toBe("A");
    });
  });

  describe("getUpcomingTimelineItems", () => {
    it("filters and sorts upcoming events within the 7-day window", () => {
      const now = new Date();
      const inTwoDays = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
      const inFourDays = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000).toISOString();
      const inTenDays = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000).toISOString();

      const items = [
        { title: "Prova 2", start_date: inFourDays, type: "assessment", subjects: { name: "Redes" } },
        { title: "Prova 1", start_date: inTwoDays, type: "activity", subjects: { name: "Algoritmos" } },
        { title: "Prova Longe", start_date: inTenDays, type: "assessment", subjects: { name: "Bancos de Dados" } },
      ];

      const result = getUpcomingTimelineItems(items);
      expect(result.length).toBe(2);
      expect(result[0].title).toBe("Prova 1");
      expect(result[0].kind).toBe("Atividade");
      expect(result[1].title).toBe("Prova 2");
      expect(result[1].kind).toBe("Avaliação");
    });
  });
});
