// @ts-ignore
import * as faceapi from "@vladmandic/face-api/dist/face-api.esm.js";
import { describe, it, expect } from "vitest";
import {
  verifyStudentFaceLogin,
  checkImageQuality,
  loadFaceApiModels,
  DEFAULT_VERIFICATION_THRESHOLD,
} from "../lib/faceVerification";

describe("Testes de Verificação Facial - UniOnline", () => {
  // Helper para criar canvas simulado com cor sólida ou padrão facial
  function createTestCanvas(width: number, height: number, fillRgb: [number, number, number]): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = `rgb(${fillRgb[0]}, ${fillRgb[1]}, ${fillRgb[2]})`;
      ctx.fillRect(0, 0, width, height);
    }
    return canvas;
  }

  // Cenário 3: Estudante sem fotografia de referência
  it("Cenário 3: Estudante sem fotografia de referência retorna inconclusivo com mensagem institucional obrigatória", async () => {
    const canvas = createTestCanvas(160, 160, [180, 140, 120]);
    const result = await verifyStudentFaceLogin(null, canvas);

    expect(result.resultado).toBe("inconclusivo");
    expect(result.pontuacao_similaridade).toBeNull();
    expect(result.mensagem_usuario).toBe(
      "Não é possível verificar a tua identidade porque não existe uma fotografia de referência no teu perfil. Contacta o administrador ou segue o procedimento institucional de registo."
    );
  });

  it("Cenário 3 (b): Fotografia de referência vazia retorna inconclusivo", async () => {
    const canvas = createTestCanvas(160, 160, [180, 140, 120]);
    const result = await verifyStudentFaceLogin("", canvas);

    expect(result.resultado).toBe("inconclusivo");
    expect(result.mensagem_usuario).toContain("não existe uma fotografia de referência no teu perfil");
  });

  // Cenário 7: Imagem com qualidade insuficiente (muito escura / sem iluminação)
  it("Cenário 7: Imagem escura (iluminação insuficiente) é rejeitada pela verificação de qualidade", () => {
    const darkCanvas = createTestCanvas(160, 160, [10, 10, 10]); // quase preto
    const quality = checkImageQuality(darkCanvas);

    expect(quality.ok).toBe(false);
    expect(quality.brightness).toBeLessThan(32);
    expect(quality.reason).toContain("Iluminação insuficiente");
  });

  // Cenário 6: Imagem sem rosto detetável
  it("Cenário 6: Imagem uniforme sem estrutura de pele/rosto é rejeitada", () => {
    const flatCanvas = createTestCanvas(160, 160, [240, 240, 240]); // branco plano
    const quality = checkImageQuality(flatCanvas);

    expect(quality.ok).toBe(false);
    expect(quality.hasFace).toBe(false);
  });

  // Cenário 8: Tratamento resiliente de falhas
  it("Cenário 8: Resiliência a fontes de imagem inválidas sem quebrar a execução", async () => {
    const result = await verifyStudentFaceLogin("https://invalid-host-unreachable-url.test/foto.jpg", "invalid-src");

    expect(result.resultado).toBe("inconclusivo");
    expect(result.pontuacao_similaridade).toBeNull();
    expect(result.mensagem_usuario).toContain("Não foi possível concluir a verificação");
  });

  // Limiar configurável
  it("Limiar configurável padrão é 68%", () => {
    expect(DEFAULT_VERIFICATION_THRESHOLD).toBe(68);
  });

  // Diagnóstico claro ao falhar carregamento de modelos neurais
  it("Reporta origem e motivo técnico ao falhar carregamento de modelos", async () => {
    await expect(
      loadFaceApiModels("http://127.0.0.1:59999/models-inexistentes")
    ).rejects.toThrow(/Falha ao carregar modelos neurais/);

    const env = (faceapi as any).env?.getEnv?.();
    expect(env).toBeDefined();
    expect(() => env.createCanvasElement()).not.toThrow();
    expect(env.createCanvasElement()).toBeInstanceOf(HTMLCanvasElement);
  });
});
