import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Play,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Cpu,
  ShieldCheck,
  RefreshCw,
  Info,
} from "lucide-react";
import {
  verifyStudentFaceLogin,
  DEFAULT_VERIFICATION_THRESHOLD,
  LoginFaceVerificationResult,
  loadFaceApiModels,
} from "@/lib/faceVerification";
// @ts-ignore
import * as faceapi from "@vladmandic/face-api/dist/face-api.esm.js";

interface TestCase {
  id: string;
  title: string;
  description: string;
  refImg: string | null;
  capturedType: "sample1" | "sample2" | "covered" | "no_face" | "dark" | "invalid_url";
  expectedResult: "correspondencia" | "nao_correspondencia" | "inconclusivo";
  status: "idle" | "running" | "passed" | "failed";
  result?: LoginFaceVerificationResult;
  error?: string;
}

export function NeuralFaceTestModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [testCases, setTestCases] = useState<TestCase[]>([
    {
      id: "case-1",
      title: "1. Mesmo Rosto (Identidade Correspondente)",
      description: "Compara duas fotos do mesmo indivíduo. Deve confirmar identidade com alta pontuação e baixa distância euclidiana.",
      refImg: "/test-faces/sample1.jpg",
      capturedType: "sample1",
      expectedResult: "correspondencia",
      status: "idle",
    },
    {
      id: "case-2",
      title: "2. Rostos Diferentes (Pessoas Distintas)",
      description: "Compara dois indivíduos distintos. Deve acusar incompatibilidade facial sem pontuação forçada.",
      refImg: "/test-faces/sample1.jpg",
      capturedType: "sample2",
      expectedResult: "nao_correspondencia",
      status: "idle",
    },
    {
      id: "case-3",
      title: "3. Rosto Tapado (Máscara / Oclusão)",
      description: "Rosto com a região da boca e nariz tapada. Deve classificar como INCONCLUSIVO e nunca aprovar.",
      refImg: "/test-faces/sample1.jpg",
      capturedType: "covered",
      expectedResult: "inconclusivo",
      status: "idle",
    },
    {
      id: "case-4",
      title: "4. Imagem Sem Rosto Detetável",
      description: "Padrão de fundo sem qualquer rosto humano. Deve classificar como INCONCLUSIVO sem aprovação.",
      refImg: "/test-faces/sample1.jpg",
      capturedType: "no_face",
      expectedResult: "inconclusivo",
      status: "idle",
    },
    {
      id: "case-5",
      title: "5. Imagem com Baixa Iluminação (Escura)",
      description: "Ambiente muito escuro (brilho < 32). O filtro de qualidade técnica deve rejeitar como INCONCLUSIVO.",
      refImg: "/test-faces/sample1.jpg",
      capturedType: "dark",
      expectedResult: "inconclusivo",
      status: "idle",
    },
    {
      id: "case-6",
      title: "6. Estudante Sem Foto de Referência no Perfil",
      description: "Perfil sem foto cadastrada. Deve retornar INCONCLUSIVO com mensagem institucional clara.",
      refImg: null,
      capturedType: "sample1",
      expectedResult: "inconclusivo",
      status: "idle",
    },
    {
      id: "case-7",
      title: "7. Resiliência a Falha de Rede / URL Inexistente",
      description: "URL de referência inacessível. Deve reportar falha segura como INCONCLUSIVO sem simular aprovações.",
      refImg: "https://invalid-host-unreachable-url.test/foto.jpg",
      capturedType: "sample1",
      expectedResult: "inconclusivo",
      status: "idle",
    },
  ]);

  // Cria dinamicamente imagem com rosto tapado (desenha máscara cinzenta sobre boca e nariz)
  const createCoveredFaceImage = async (): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = async () => {
        const canvas = document.createElement("canvas");
        const w = img.naturalWidth || img.width || 1920;
        const h = img.naturalHeight || img.height || 1280;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          try {
            await loadFaceApiModels();
            const detection = await faceapi.detectSingleFace(
              img,
              new faceapi.SsdMobilenetv1Options({ minConfidence: 0.4 })
            );
            if (detection) {
              const b = detection.box;
              // Desenha máscara opaca cobrindo exatamente do nariz ao queixo do rosto
              ctx.fillStyle = "#1e293b";
              ctx.fillRect(b.x - 15, b.y + b.height * 0.38, b.width + 30, b.height * 0.68);
            } else {
              ctx.fillStyle = "#1e293b";
              ctx.fillRect(0, canvas.height * 0.4, canvas.width, canvas.height * 0.5);
            }
          } catch {
            ctx.fillStyle = "#1e293b";
            ctx.fillRect(0, canvas.height * 0.4, canvas.width, canvas.height * 0.5);
          }
        }
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = () => {
        resolve("/test-faces/sample1.jpg");
      };
      img.src = "/test-faces/sample1.jpg";
    });
  };

  // Cria dinamicamente imagem sem rosto (textura gráfica)
  const createNoFaceImage = (): string => {
    const canvas = document.createElement("canvas");
    canvas.width = 300;
    canvas.height = 300;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#64748b";
      ctx.fillRect(0, 0, 300, 300);
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(150, 150, 60, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas.toDataURL("image/jpeg", 0.9);
  };

  // Cria imagem com iluminação escura
  const createDarkImage = (): string => {
    const canvas = document.createElement("canvas");
    canvas.width = 300;
    canvas.height = 300;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, 300, 300);
    }
    return canvas.toDataURL("image/jpeg", 0.9);
  };

  const runSingleTest = async (testId: string) => {
    setTestCases((prev) =>
      prev.map((t) => (t.id === testId ? { ...t, status: "running", error: undefined } : t))
    );

    const tc = testCases.find((t) => t.id === testId);
    if (!tc) return;

    try {
      let capturedSource: string;
      if (tc.capturedType === "sample1") {
        capturedSource = "/test-faces/sample1.jpg";
      } else if (tc.capturedType === "sample2") {
        capturedSource = "/test-faces/sample2.jpg";
      } else if (tc.capturedType === "covered") {
        capturedSource = await createCoveredFaceImage();
      } else if (tc.capturedType === "no_face") {
        capturedSource = createNoFaceImage();
      } else if (tc.capturedType === "dark") {
        capturedSource = createDarkImage();
      } else {
        capturedSource = "/test-faces/sample1.jpg";
      }

      const result = await verifyStudentFaceLogin(tc.refImg, capturedSource, {
        threshold: DEFAULT_VERIFICATION_THRESHOLD,
      });

      const passed = result.resultado === tc.expectedResult;

      setTestCases((prev) =>
        prev.map((t) =>
          t.id === testId
            ? {
                ...t,
                status: passed ? "passed" : "failed",
                result,
              }
            : t
        )
      );
    } catch (err: any) {
      setTestCases((prev) =>
        prev.map((t) =>
          t.id === testId
            ? {
                ...t,
                status: "failed",
                error: err?.message || String(err),
              }
            : t
        )
      );
    }
  };

  const runAllTests = async () => {
    setIsRunningAll(true);
    for (const tc of testCases) {
      await runSingleTest(tc.id);
    }
    setIsRunningAll(false);
  };

  const passedCount = testCases.filter((t) => t.status === "passed").length;
  const failedCount = testCases.filter((t) => t.status === "failed").length;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 bg-background border border-border text-foreground">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/15 text-primary">
              <Cpu className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold text-foreground flex items-center gap-2 flex-wrap">
                Laboratório de Testes Neurais
                <Badge className="bg-primary text-primary-foreground text-xs">@vladmandic/face-api + TFJS</Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Validação empírica do modelo em tempo real com imagens correspondentes, diferentes, tapadas e sem rosto.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Barra de Controlo e Resumo */}
        <div className="bg-card p-4 rounded-xl border border-border shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <span className="text-muted-foreground">Total de Casos:</span> {testCases.length}
            </div>
            <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> {passedCount} Aprovados
            </div>
            {failedCount > 0 && (
              <div className="flex items-center gap-1 text-destructive font-semibold">
                <XCircle className="w-4 h-4 text-destructive" /> {failedCount} Falhados
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={runAllTests}
              disabled={isRunningAll}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs gap-1.5 shadow-sm"
            >
              {isRunningAll ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  A Executar Casos...
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Executar Todos os Testes
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Lista de Casos de Teste */}
        <div className="space-y-3">
          {testCases.map((tc) => (
            <Card key={tc.id} className="border border-border shadow-sm bg-card overflow-hidden">
              <CardContent className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">{tc.title}</span>
                      <Badge
                        variant="outline"
                        className={`text-[10px] uppercase font-bold ${
                          tc.status === "passed"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                            : tc.status === "failed"
                            ? "bg-destructive/15 text-destructive border-destructive/30"
                            : tc.status === "running"
                            ? "bg-primary/15 text-primary border-primary/30 animate-pulse"
                            : "bg-muted text-muted-foreground border-border"
                        }`}
                      >
                        {tc.status === "passed"
                          ? "Conforme"
                          : tc.status === "failed"
                          ? "Não Conforme"
                          : tc.status === "running"
                          ? "A Testar..."
                          : "Pendente"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{tc.description}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => runSingleTest(tc.id)}
                    disabled={tc.status === "running" || isRunningAll}
                    className="text-xs h-8 px-3 shrink-0"
                  >
                    Testar
                  </Button>
                </div>

                {/* Resultado detalhado se já tiver sido executado */}
                {tc.result && (
                  <div className="mt-2 p-3 rounded-lg bg-muted/50 border border-border text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <div>
                        <span className="text-muted-foreground">Resultado:</span>{" "}
                        <span
                          className={`font-semibold ${
                            tc.result.resultado === "correspondencia"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : tc.result.resultado === "nao_correspondencia"
                              ? "text-destructive"
                              : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {tc.result.resultado.toUpperCase()}
                        </span>
                      </div>
                      {tc.result.pontuacao_similaridade !== null && (
                        <div>
                          <span className="text-muted-foreground">Similaridade:</span>{" "}
                          <span className="font-bold text-foreground">
                            {tc.result.pontuacao_similaridade}%
                          </span>
                        </div>
                      )}
                      {tc.result.metadados?.distancia_euclidiana !== undefined && (
                        <div>
                          <span className="text-muted-foreground">Distância Euclidiana:</span>{" "}
                          <span className="font-mono text-primary font-semibold">
                            {tc.result.metadados.distancia_euclidiana.toFixed(4)}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-muted-foreground">Tempo:</span>{" "}
                        <span className="text-foreground">
                          {tc.result.metadados?.tempo_processamento_ms}ms
                        </span>
                      </div>
                    </div>
                    <div className="text-foreground">
                      <span className="text-muted-foreground">Motivo:</span> {tc.result.motivo}
                    </div>
                  </div>
                )}

                {tc.error && (
                  <div className="p-2.5 rounded bg-destructive/10 border border-destructive/30 text-destructive text-xs">
                    Erro na execução do teste: {tc.error}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Alerta de Limitações Tecnológicas */}
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-foreground text-xs flex gap-3">
          <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 leading-relaxed">
            <span className="font-bold">Aviso de Limitações Tecnológicas:</span>
            <p className="text-muted-foreground">
              O reconhecimento facial biométrico compara descritores matemáticos de 128 dimensões, mas{" "}
              <strong className="text-foreground">não impede ataques de apresentação</strong> (apresentação de fotografias impressas, ecrãs de
              telemóveis ou vídeos reproduzidos diante da webcam). Recomenda-se a auditoria visual contínua pelo
              administrador e a implementação futura de deteção de vivacidade (liveness detection).
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
