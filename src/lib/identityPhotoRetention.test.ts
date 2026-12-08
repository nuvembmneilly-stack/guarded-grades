import { describe, it, expect } from "vitest";
import {
  formatCountdown,
  computeInitialDeleteAt,
  extractStorageLocationFromUrl,
} from "./identityPhotoRetention";

describe("identityPhotoRetention", () => {
  it("formata corretamente o cronómetro decrescente para segundos, minutos, horas e dias", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(45_000)).toBe("00:45");
    expect(formatCountdown(299_000)).toBe("04:59");
    expect(formatCountdown(3_661_000)).toBe("01:01:01");
    expect(formatCountdown(90_061_000)).toBe("1d 01:01:01");
  });

  it("calcula prazo inicial a partir da captura quando recente ou a partir de agora quando antigo", () => {
    const now = 1_700_000_000_000;
    const recentIso = new Date(now - 10_000).toISOString();
    expect(computeInitialDeleteAt(recentIso, 60, now)).toBe(now + 50_000);

    const oldIso = new Date(now - 120_000).toISOString();
    expect(computeInitialDeleteAt(oldIso, 60, now)).toBe(now + 60_000);
  });

  it("extrai bucket e caminho de ficheiro de URLs do Supabase Storage e ignora dataURLs", () => {
    expect(extractStorageLocationFromUrl("data:image/jpeg;base64,abc")).toBeNull();
    expect(extractStorageLocationFromUrl(null)).toBeNull();
    expect(
      extractStorageLocationFromUrl(
        "http://127.0.0.1:54321/storage/v1/object/public/exam_photos/identity_verifications/stu1/123.jpg"
      )
    ).toEqual({
      bucket: "exam_photos",
      path: "identity_verifications/stu1/123.jpg",
    });
  });
});
