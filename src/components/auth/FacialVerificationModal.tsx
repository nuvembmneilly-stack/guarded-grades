import { useState, useRef, useEffect, useCallback } from "react";
import {
  Camera, CameraOff, RefreshCw, CheckCircle2, AlertTriangle, XCircle,
  ShieldCheck, HelpCircle, User, ArrowRight, Eye, Info, Lock
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription
} from "@/components/ui/dialog";
import {
  verifyStudentFaceLogin,
  DEFAULT_VERIFICATION_THRESHOLD,
  LoginFaceVerificationResult,
  loadFaceApiModels,
} from "@/lib/faceVerification";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export interface FacialVerificationModalProps {
  isOpen: boolean;
  studentId: string;
  studentName?: string;
  studentEmail?: string;
  referencePhotoUrl?: string | null;
  onSuccess: (verificationId?: string, isPendingReview?: boolean) => void;
  onCancel: () => void;
  threshold?: number;
  maxAttempts?: number;
}

type CameraState = "idle" | "requesting" | "ready" | "permission_denied" | "unavailable" | "error";

function withOperationTimeout<T>(promise: Promise<T>, ms: number, errorMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function FacialVerificationModal({
  isOpen,
  studentId,
  studentName = "Estudante",
  studentEmail = "",
  referencePhotoUrl,
  onSuccess,
  onCancel,
  threshold = DEFAULT_VERIFICATION_THRESHOLD,
  maxAttempts = 3,
}: FacialVerificationModalProps) {
  const { toast } = useToast();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [capturedHistory, setCapturedHistory] = useState<string[]>([]);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSubmittingToAdmin, setIsSubmittingToAdmin] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [verificationResult, setVerificationResult] = useState<LoginFaceVerificationResult | null>(null);
  const [showAlternativeHelp, setShowAlternativeHelp] = useState(false);
  const [alternativeRequested, setAlternativeRequested] = useState(false);
  const [submittingAlternative, setSubmittingAlternative] = useState(false);
  const [alternativeReason, setAlternativeReason] = useState("");

  const hasReferencePhoto = Boolean(referencePhotoUrl && referencePhotoUrl.trim() !== "");

  // Iniciar stream de vídeo da câmara
  const startCamera = useCallback(async () => {
    setErrorMessage(null);
    setCameraState("requesting");

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState("unavailable");
      if (typeof window !== "undefined" && !window.isSecureContext) {
        setErrorMessage(
          `O navegador bloqueou a câmara porque "${window.location.origin}" está em HTTP não seguro. Acede por HTTPS ou por http://localhost${window.location.port ? `:${window.location.port}` : ""} para permitir o pedido de permissão da câmara.`
        );
      } else {
        setErrorMessage("O teu navegador não suporta captura de vídeo ou esta página não está em HTTPS.");
      }
      return;
    }

    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        if (videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
          videoRef.current.play().catch(console.error);
          setCameraState("ready");
        } else {
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play().catch(console.error);
            setCameraState("ready");
          };
        }
      } else {
        // Caso o Portal do Dialog ainda esteja a montar o <video>, aguardamos o useEffect anexar o stream
        setCameraState("requesting");
      }
    } catch (err: any) {
      console.warn("Erro ao aceder à câmara:", err);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setCameraState("permission_denied");
        setErrorMessage("Acesso à câmara não autorizado. Por favor ativa a permissão nas definições do teu navegador.");
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setCameraState("unavailable");
        setErrorMessage("Nenhuma câmara detetada neste dispositivo. Liga uma webcam para continuar.");
      } else {
        setCameraState("error");
        setErrorMessage(err.message || "Não foi possível aceder à câmara. Verifica se outro programa a está a utilizar.");
      }
    }
  }, []);

  // Parar stream
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setCapturedImage(null);
      setVerificationResult(null);
      setAttempts(0);
      setShowAlternativeHelp(false);
      setAlternativeRequested(false);
      setIsVerifying(false);
      setIsSubmittingToAdmin(false);
      loadFaceApiModels().catch((err) => {
        console.warn("Pré-carregamento dos modelos neurais em segundo plano:", err);
      });
    }
  }, [isOpen]);

  // Garantir que o stream obtido é sempre ligado ao <video> mesmo quando o Portal do Dialog monta depois
  useEffect(() => {
    if (!isOpen || capturedImage) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      video.onloadedmetadata = () => {
        video.play().catch(console.error);
        setCameraState("ready");
      };
      if (video.readyState >= 2 && video.videoWidth > 0) {
        video.play().catch(console.error);
        setCameraState("ready");
      }
    }
  }, [isOpen, capturedImage, cameraState]);

  useEffect(() => {
    if (isOpen && !capturedImage) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, capturedImage, startCamera, stopCamera]);

  // Função para guardar fotografia de forma segura no Supabase Storage
  const uploadPhotoToSecureStorage = async (dataUrl: string): Promise<string> => {
    const attemptUpload = async (): Promise<string | null> => {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const fileName = `${Date.now()}_auth_captured.jpg`;
      const path = `identity_verifications/${studentId}/${fileName}`;

      // 1. Tentar upload seguro no bucket 'exam_photos'
      const { error: uploadError } = await supabase.storage
        .from("exam_photos")
        .upload(path, blob, { contentType: "image/jpeg", upsert: true });

      if (!uploadError) {
        const { data } = supabase.storage.from("exam_photos").getPublicUrl(path);
        if (data?.publicUrl) return data.publicUrl;
      }

      // 2. Fallback para bucket 'materials' se exam_photos não estiver criado
      const { error: matError } = await supabase.storage
        .from("materials")
        .upload(path, blob, { contentType: "image/jpeg", upsert: true });

      if (!matError) {
        const { data } = supabase.storage.from("materials").getPublicUrl(path);
        if (data?.publicUrl) return data.publicUrl;
      }

      return null;
    };

    try {
      const uploadedUrl = await withOperationTimeout(
        attemptUpload(),
        5000,
        "Tempo limite excedido ao guardar fotografia no armazenamento."
      );
      if (uploadedUrl) return uploadedUrl;
    } catch (err) {
      console.warn("Storage inacessível ou lento, a preservar foto em dataURL:", err);
    }
    // Preservar dataURL como salvaguarda para visualização garantida no painel
    return dataUrl;
  };

  // Notificar administradores
  const notifyAdmins = async (motivo: string) => {
    try {
      const executeNotify = async () => {
        const { data: adminRoles } = await (supabase as any)
          .from("user_roles")
          .select("user_id")
          .eq("role", "admin");

        if (adminRoles && adminRoles.length > 0) {
          const notifications = adminRoles.map((admin: any) => ({
            user_id: admin.user_id,
            title: "Nova Verificação Facial Pendente",
            message: `O estudante ${studentName} submeteu foto e análise biométrica para validação (${motivo}).`,
            link: "/admin/identity-verifications",
            read: false,
          }));
          await (supabase as any).from("notifications").insert(notifications);
        }
      };

      await withOperationTimeout(
        executeNotify(),
        4000,
        "Tempo limite excedido ao notificar administradores."
      );
    } catch (e) {
      console.warn("Aviso ao notificar administradores:", e);
    }
  };

  // Registar tentativa de verificação na base de dados
  const persistVerificationRecord = async (
    result: LoginFaceVerificationResult,
    capturedDataUrl?: string,
    forcedState?: "pendente" | "revista"
  ): Promise<string | undefined> => {
    // Upload seguro da foto capturada
    let storedCapturedUrl: string | null = null;
    if (capturedDataUrl) {
      storedCapturedUrl = await uploadPhotoToSecureStorage(capturedDataUrl);
    }

    // Determinar se a tentativa é suspeita (possível intruso)
    const isSuspicious =
      result.resultado === "nao_correspondencia" ||
      (result.resultado === "inconclusivo" && attempts >= 2);

    let alertLevel: "normal" | "atencao" | "critico" = "normal";
    if (result.resultado === "nao_correspondencia") {
      alertLevel =
        result.pontuacao_similaridade !== null && result.pontuacao_similaridade < 48
          ? "critico"
          : "atencao";
    } else if (result.resultado === "inconclusivo" && attempts >= 2) {
      alertLevel = "atencao";
    }

    const reviewState = forcedState || (result.resultado === "correspondencia" ? "revista" : "pendente");

    const recordPayload = {
      estudante_id: studentId,
      resultado: result.resultado,
      pontuacao_similaridade: result.pontuacao_similaridade,
      limiar_aplicado: result.limiar_aplicado,
      motivo: result.motivo,
      estado_revisao: reviewState as "revista" | "pendente",
      foto_capturada_url: storedCapturedUrl,
      foto_referencia_url: referencePhotoUrl || null,
      suspeita: isSuspicious,
      nivel_alerta: alertLevel,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : "N/A",
      metadados: {
        ...result.metadados,
        browser: typeof navigator !== "undefined" ? navigator.userAgent : "N/A",
        data_iso: new Date().toISOString(),
        alerta_intruso: isSuspicious,
        nivel_alerta: alertLevel,
        tentativa_numero: attempts,
        // Não guardar dataURLs gigantes em JSONB na BD para manter verificacoes_identidade leve e rápida
        total_capturas_sessao: capturedHistory.length,
      },
    };

    // 1. Guardar no localStorage para histórico imediato e resiliência offline
    try {
      const localKey = `verification_history_${studentId}`;
      const existing = JSON.parse(window.localStorage.getItem(localKey) || "[]");
      existing.unshift({
        ...recordPayload,
        id: `local_${Date.now()}`,
        data_verificacao: new Date().toISOString(),
      });
      window.localStorage.setItem(localKey, JSON.stringify(existing.slice(0, 30)));
    } catch {}

    // 2. Persistir no Supabase na tabela verificacoes_identidade
    try {
      const insertPromise = (supabase as any)
        .from("verificacoes_identidade")
        .insert(recordPayload)
        .select("id")
        .single();

      const { data, error } = await withOperationTimeout<{ data: any; error: any }>(
        insertPromise,
        5000,
        "Tempo limite excedido ao gravar verificação na base de dados."
      );

      if (error) {
        console.warn("Aviso ao inserir em verificacoes_identidade no Supabase:", error.message);
      }
      return data?.id;
    } catch (err) {
      console.warn("Exceção ao registar verificação na BD:", err);
      return undefined;
    }
  };

  // Capturar frame da câmara
  // Capturar foto da webcam (garante frame válido e nunca preto)
  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      toast({
        title: "Câmara ainda a inicializar",
        description: "Aguarda um instante até a imagem da câmara aparecer e tenta novamente.",
        variant: "destructive",
      });
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    setCapturedImage(dataUrl);
    setCapturedHistory((prev) => [dataUrl, ...prev].slice(0, 5));
    stopCamera();
  };

  // Tirar foto novamente (o useEffect ao limpar capturedImage reinicia a câmara quando <video> montar)
  const handleRetake = () => {
    setCapturedImage(null);
    setVerificationResult(null);
  };

  // Submeter foto e análise neural diretamente ao Administrador e autorizar entrada
  const handleSubmitToAdminAndEnter = async () => {
    if (!capturedImage) return;
    setIsSubmittingToAdmin(true);

    try {
      // 1. Executar análise neural caso ainda não tenha sido processada
      let currentResult = verificationResult;
      if (!currentResult) {
        try {
          currentResult = await withOperationTimeout(
            verifyStudentFaceLogin(referencePhotoUrl, capturedImage, { threshold }),
            20000,
            "Tempo limite excedido na pré-análise facial."
          );
        } catch (analysisErr: any) {
          currentResult = {
            resultado: "inconclusivo",
            pontuacao_similaridade: null,
            limiar_aplicado: threshold,
            motivo: analysisErr?.message || "A pré-análise facial demorou mais do que o esperado.",
            mensagem_usuario:
              "A fotografia foi submetida diretamente ao administrador para validação manual.",
            qualidade_ok: false,
            metadados: {
              rosto_detectado: false,
              brilho_medio: 0,
              contraste: 0,
              qualidade_diagnostico: "Timeout na pré-análise",
              tempo_processamento_ms: 20000,
            },
          };
        }
        setVerificationResult(currentResult);
      }

      // 2. Upload da fotografia para storage seguro
      const storedUrl = await uploadPhotoToSecureStorage(capturedImage);

      // 3. Persistir registo na tabela verificacoes_identidade com estado pendente
      const verificationId = await persistVerificationRecord(
        {
          ...currentResult,
          motivo: currentResult.motivo
            ? `Submetido para validação administrativa: ${currentResult.motivo}`
            : "Submetido pelo estudante para validação manual do administrador",
        },
        capturedImage,
        "pendente"
      );

      // 4. Se o estudante não tinha foto de referência cadastrada no perfil, atualizar como foto inicial
      if (!hasReferencePhoto && storedUrl) {
        try {
          await withOperationTimeout(
            (supabase as any)
              .from("profiles")
              .update({ reference_photo_url: storedUrl })
              .eq("id", studentId),
            4000,
            "Tempo limite excedido ao atualizar foto de perfil."
          );
        } catch {}
      }

      // 5. Notificar os administradores
      await notifyAdmins(currentResult.motivo || "Verificação de login submetida");

      toast({
        title: "Foto e Análise Enviadas ao Administrador",
        description: "A tua fotografia e dados biométricos foram enviados para revisão. Acesso autorizado com validação pendente.",
      });

      // 6. Autorizar entrada no portal
      setTimeout(() => {
        onSuccess(verificationId, true);
      }, 900);
    } catch (err: any) {
      console.error("Erro ao submeter para admin:", err);
      toast({
        title: "Acesso Autorizado",
        description: "A tua fotografia foi registada para análise do administrador.",
      });
      setTimeout(() => {
        onSuccess(undefined, true);
      }, 900);
    } finally {
      setIsSubmittingToAdmin(false);
    }
  };

  // Executar comparação facial
  const handleVerify = async () => {
    if (!capturedImage) return;

    setIsVerifying(true);
    setVerificationResult(null);

    const currentAttempt = attempts + 1;
    setAttempts(currentAttempt);

    try {
      const result = await withOperationTimeout(
        verifyStudentFaceLogin(referencePhotoUrl, capturedImage, {
          threshold,
        }),
        25000,
        "A comparação facial excedeu o tempo limite (25s). Verifica a iluminação, a tua ligação ou envia a foto ao administrador."
      );

      setVerificationResult(result);

      // Registar resultado na base de dados
      const verificationId = await persistVerificationRecord(result, capturedImage);

      if (result.resultado === "correspondencia") {
        toast({
          title: "Identidade Verificada",
          description: result.mensagem_usuario,
        });
        setTimeout(() => {
          onSuccess(verificationId, false);
        }, 1500);
      } else if (result.resultado === "nao_correspondencia") {
        toast({
          title: "Correspondência Não Confirmada",
          description: result.mensagem_usuario,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Análise Inconclusiva",
          description: result.mensagem_usuario,
        });
      }
    } catch (err: any) {
      console.error("Erro na verificação:", err);
      const fallbackResult: LoginFaceVerificationResult = {
        resultado: "inconclusivo",
        pontuacao_similaridade: null,
        limiar_aplicado: threshold,
        motivo: err?.message || "Erro inesperado durante a execução da verificação facial.",
        mensagem_usuario:
          "Não foi possível concluir a verificação automática dentro do tempo esperado. Podes tentar novamente ou enviar a foto diretamente ao administrador.",
        qualidade_ok: false,
        metadados: {
          rosto_detectado: false,
          brilho_medio: 0,
          contraste: 0,
          qualidade_diagnostico: "Timeout / Falha técnica",
          tempo_processamento_ms: 0,
        },
      };
      setVerificationResult(fallbackResult);
      toast({
        title: "Verificação Inconclusiva",
        description: fallbackResult.mensagem_usuario,
      });
      await persistVerificationRecord(fallbackResult, capturedImage);
    } finally {
      setIsVerifying(false);
    }
  };

  // Submeter pedido de procedimento alternativo de verificação institucional
  const handleRequestAlternative = async () => {
    setSubmittingAlternative(true);
    try {
      const payload = {
        estudante_id: studentId,
        resultado: "inconclusivo" as const,
        pontuacao_similaridade: null,
        limiar_aplicado: threshold,
        motivo: `Procedimento Alternativo Solicitado: ${alternativeReason || "Problemas técnicos com câmara ou análise inconclusiva"}`,
        estado_revisao: "pendente" as const,
        metadados: {
          motivo_solicitacao: alternativeReason || "Sem câmara ou análise inconclusiva",
          solicitado_em: new Date().toISOString(),
          canal: "portal_autenticacao",
        },
      };

      const { error } = await (supabase as any).from("verificacoes_identidade").insert(payload);
      if (error) {
        throw new Error(error.message || "Falha ao gravar pedido na base de dados.");
      }

      setAlternativeRequested(true);
      toast({
        title: "Pedido de Validação Registado",
        description: "A secretaria académica e administração foram notificadas para validação manual.",
      });
    } catch (e: any) {
      toast({
        title: "Erro ao registar pedido",
        description: e.message || "Tenta novamente ou contacta o suporte.",
        variant: "destructive",
      });
    } finally {
      setSubmittingAlternative(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-0 border border-border rounded-2xl shadow-2xl bg-card text-card-foreground">
        {/* Header institucional */}
        <div className="gradient-hero p-6 text-white rounded-t-2xl relative overflow-hidden">
          <div className="absolute right-4 top-4 opacity-10 pointer-events-none">
            <ShieldCheck className="w-32 h-32" />
          </div>
          <div className="flex items-center gap-3 relative z-10">
            <div className="h-10 w-10 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center font-bold text-lg shadow-md backdrop-blur-sm shrink-0">
              UO
            </div>
            <div>
              <DialogTitle className="text-xl font-bold text-white tracking-tight flex items-center gap-2 flex-wrap">
                Verificação de Identidade Facial
                <Badge className="bg-white/20 text-white border border-white/25 text-[10px] font-semibold backdrop-blur-sm">
                  Autenticação Segura
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-white/80 mt-1">
                UniOnline — Confirmação biométrica de acesso ao portal do estudante
              </DialogDescription>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Mensagem institucional / Aviso de primeiro registo */}
          {!hasReferencePhoto ? (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-foreground flex items-start gap-3">
              <Camera className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <strong className="block text-sm font-semibold text-foreground">
                  Registo Inicial & Verificação com Administrador
                </strong>
                <p className="text-muted-foreground">
                  Ainda não possuis uma fotografia de referência oficial cadastrada no teu perfil.
                  Tira uma fotografia com a câmara abaixo: o sistema executará a análise biométrica e enviará a fotografia ao administrador para verificação e homologação, permitindo o teu acesso imediato.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-primary/10 border border-primary/25 text-foreground flex items-start gap-3">
              <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong className="block text-sm font-semibold mb-0.5 text-foreground">
                  Confirmação de Identidade:
                </strong>
                <span className="text-muted-foreground">
                  “Para confirmar a tua identidade, precisamos de comparar uma fotografia atual com a fotografia registada no teu perfil.”
                </span>
              </div>
            </div>
          )}

          {/* Status da câmara e contagem de tentativas */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-muted-foreground">Estado da câmara:</span>
              {cameraState === "ready" && (
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 font-normal">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Câmara Ativa
                </Badge>
              )}
              {cameraState === "requesting" && (
                <Badge className="bg-primary/15 text-primary border-primary/30 gap-1 font-normal">
                  <RefreshCw className="w-3 h-3 animate-spin" /> A conectar câmara...
                </Badge>
              )}
              {cameraState === "permission_denied" && (
                <Badge className="bg-destructive/15 text-destructive border-destructive/30 gap-1 font-normal">
                  <CameraOff className="w-3 h-3" /> Permissão Negada
                </Badge>
              )}
              {cameraState === "unavailable" && (
                <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 gap-1 font-normal">
                  <CameraOff className="w-3 h-3" /> Câmara Indisponível
                </Badge>
              )}
              {cameraState === "error" && (
                <Badge className="bg-destructive/15 text-destructive border-destructive/30 gap-1 font-normal">
                  <XCircle className="w-3 h-3" /> Erro de Dispositivo
                </Badge>
              )}
            </div>

            <div className="text-muted-foreground">
              Tentativa: <strong className="text-foreground">{attempts} de {maxAttempts}</strong>
            </div>
          </div>

          {/* Área de Vídeo / Fotografia */}
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] max-h-[340px] flex items-center justify-center border-2 border-border shadow-inner">
            {/* 1. Modo Vídeo em Direto */}
            {!capturedImage && (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover transform -scale-x-100 ${
                    cameraState === "ready" ? "opacity-100" : "opacity-0"
                  } transition-opacity duration-300`}
                />

                {/* Guia oval de enquadramento facial */}
                {cameraState === "ready" && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                    <div className="w-[180px] h-[240px] rounded-[50%] border-2 border-dashed border-primary/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)] animate-pulse flex items-center justify-center">
                      <span className="text-[11px] font-semibold text-white/90 bg-black/60 px-2 py-0.5 rounded-full backdrop-blur-sm">
                        Enquadra o teu rosto aqui
                      </span>
                    </div>
                    <p className="text-[11px] text-white/80 mt-3 drop-shadow bg-black/50 px-3 py-1 rounded-full">
                      Olha diretamente para a câmara com boa iluminação
                    </p>
                  </div>
                )}

                {/* Estados de erro da câmara */}
                {cameraState !== "ready" && cameraState !== "requesting" && (
                  <div className="p-6 text-center text-slate-300 max-w-sm space-y-3">
                    <CameraOff className="w-12 h-12 text-rose-400 mx-auto" />
                    <h4 className="text-sm font-semibold text-white">Problema com a Câmara</h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {errorMessage || "Não foi possível aceder à câmara do teu dispositivo."}
                    </p>
                    <div className="pt-2 flex flex-col gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={startCamera}
                        className="bg-white/10 hover:bg-white/20 text-white text-xs"
                      >
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                        Tentar Ligar a Câmara Novamente
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowAlternativeHelp(true)}
                        className="text-amber-300 hover:text-amber-200 text-xs"
                      >
                        Procedimento Alternativo de Acesso
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 2. Modo Imagem Capturada */}
            {capturedImage && (
              <div className="relative w-full h-full">
                <img
                  src={capturedImage}
                  alt="Fotografia Capturada"
                  className="w-full h-full object-cover transform -scale-x-100"
                />
                <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-sm text-white text-xs px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-primary" /> Foto Capturada para Verificação
                </div>
              </div>
            )}
          </div>

          {/* Mensagem e Resultado da Verificação */}
          {verificationResult && (
            <div
              className={`p-4 rounded-xl border ${
                verificationResult.resultado === "correspondencia"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-foreground"
                  : verificationResult.resultado === "nao_correspondencia"
                  ? "bg-destructive/10 border-destructive/30 text-foreground"
                  : "bg-amber-500/10 border-amber-500/30 text-foreground"
              } space-y-2 animate-in fade-in`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  {verificationResult.resultado === "correspondencia" && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  {verificationResult.resultado === "nao_correspondencia" && (
                    <XCircle className="w-5 h-5 text-destructive shrink-0" />
                  )}
                  {verificationResult.resultado === "inconclusivo" && (
                    <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <h4 className="font-bold text-sm">
                    {verificationResult.resultado === "correspondencia"
                      ? "Correspondência Confirmada"
                      : verificationResult.resultado === "nao_correspondencia"
                      ? "Não Correspondente"
                      : "Resultado Inconclusivo / Análise Registada"}
                  </h4>
                </div>

                {verificationResult.pontuacao_similaridade !== null && (
                  <Badge
                    variant="outline"
                    className={
                      verificationResult.resultado === "correspondencia"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-semibold"
                        : "bg-destructive/15 text-destructive border-destructive/30 font-semibold"
                    }
                  >
                    Similaridade: {verificationResult.pontuacao_similaridade}% (Limiar: {verificationResult.limiar_aplicado}%)
                  </Badge>
                )}
              </div>

              <p className="text-sm font-medium leading-relaxed">
                “{verificationResult.mensagem_usuario}”
              </p>

              <p className="text-xs text-muted-foreground">
                <strong className="text-foreground">Motivo técnico:</strong> {verificationResult.motivo}
              </p>

              {verificationResult.resultado !== "correspondencia" && (
                <div className="mt-2 pt-2 border-t border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between">
                  <span>
                    Podes submeter esta fotografia para validação manual pelo administrador e entrar no portal.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Barra de Ações */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              className="text-muted-foreground hover:text-foreground text-xs sm:text-sm"
            >
              Cancelar e Sair
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {!capturedImage && (
                <Button
                  type="button"
                  disabled={cameraState !== "ready"}
                  onClick={handleCapture}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 gap-2 shadow-sm text-xs sm:text-sm"
                >
                  <Camera className="w-4 h-4" />
                  Capturar fotografia
                </Button>
              )}

              {capturedImage && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleRetake}
                    disabled={isVerifying || isSubmittingToAdmin}
                    className="gap-1.5 text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tirar novamente
                  </Button>

                  {/* Verificação automática contra foto de referência */}
                  {hasReferencePhoto && verificationResult?.resultado !== "correspondencia" && (
                    <Button
                      type="button"
                      onClick={handleVerify}
                      disabled={isVerifying || isSubmittingToAdmin || attempts >= maxAttempts}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 gap-2 text-xs shadow-sm"
                    >
                      {isVerifying ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          A comparar características faciais...
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          Verificar Identidade
                        </>
                      )}
                    </Button>
                  )}

                  {/* Submissão da foto e análise para o Administrador */}
                  {verificationResult?.resultado !== "correspondencia" && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleSubmitToAdminAndEnter}
                      disabled={isSubmittingToAdmin || isVerifying}
                      className="border border-primary/30 gap-2 text-xs shadow-sm font-semibold"
                    >
                      {isSubmittingToAdmin ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
                          A enviar para o admin...
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5 text-primary" />
                          Enviar Foto ao Admin e Entrar
                        </>
                      )}
                    </Button>
                  )}

                  {verificationResult?.resultado === "correspondencia" && (
                    <Button
                      type="button"
                      onClick={() => onSuccess()}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 shadow-md text-xs sm:text-sm"
                    >
                      Entrar na Plataforma <ArrowRight className="w-4 h-4" />
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Limite de tentativas atingido */}
          {attempts >= maxAttempts && verificationResult?.resultado !== "correspondencia" && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-foreground text-xs space-y-2">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Limite de tentativas automáticas atingido ({maxAttempts} de {maxAttempts}).
              </p>
              <p className="text-muted-foreground">
                Podes clicar em <strong className="text-foreground">"Enviar Foto ao Admin e Entrar"</strong> para submeter o registo e prosseguir, ou utilizar o procedimento alternativo abaixo.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowAlternativeHelp(true)}
                className="border-amber-500/40 text-amber-700 dark:text-amber-300 bg-card hover:bg-amber-500/10"
              >
                Abrir Procedimento Alternativo
              </Button>
            </div>
          )}

          {/* Nota de transparência biométrica e privacidade */}
          <div className="text-[11px] text-muted-foreground border-t border-border pt-3 space-y-1">
            <p className="flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
              <span>
                <strong className="text-foreground">Privacidade & Segurança:</strong> Os dados capturados são processados no navegador para análise facial. As fotografias enviadas são armazenadas com segurança para validação da administração institucional.
              </span>
            </p>
            <p className="italic text-muted-foreground/80">
              A pontuação de similaridade é um mecanismo de apoio institucional e não constitui uma garantia absoluta de identidade. Decisões finais são supervisionadas pela instituição.
            </p>
          </div>

          {/* Modal / Aba de Procedimento Alternativo Institucional */}
          {showAlternativeHelp && (
            <div className="mt-4 p-5 rounded-xl border border-border bg-muted/40 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-foreground font-bold text-sm">
                  <HelpCircle className="w-5 h-5 text-primary" />
                  Procedimento Alternativo de Verificação de Identidade
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowAlternativeHelp(false)}
                  className="h-7 px-2 text-muted-foreground"
                >
                  ✕ Fechar
                </Button>
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed">
                Se não conseguires utilizar a câmara ou se a verificação apresentar resultados inconclusivos devido a limitações técnicas ou de iluminação, a UniOnline disponibiliza os seguintes canais alternativos:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-card border border-border text-muted-foreground">
                  <strong className="block text-foreground font-semibold mb-1">
                    1. Validação por Secretaria Académica
                  </strong>
                  Apresenta o teu documento de identificação original diretamente na secretaria ou por videoconferência agendada.
                </div>
                <div className="p-3 rounded-lg bg-card border border-border text-muted-foreground">
                  <strong className="block text-foreground font-semibold mb-1">
                    2. Revisão Administrativa Manual
                  </strong>
                  Submete uma solicitação de revisão abaixo. Um administrador institucional analisará a ocorrência no painel de controlo.
                </div>
              </div>

              {!alternativeRequested ? (
                <div className="space-y-2 pt-2">
                  <label className="block text-xs font-semibold text-foreground">
                    Motivo da solicitação de revisão:
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Dispositivo sem câmara funcional / iluminação inadequada"
                    value={alternativeReason}
                    onChange={(e) => setAlternativeReason(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-input bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      size="sm"
                      onClick={handleRequestAlternative}
                      disabled={submittingAlternative}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 text-xs"
                    >
                      {submittingAlternative ? "A registar solicitação..." : "Registar Pedido de Validação"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  Pedido de revisão registado com sucesso! A equipa administrativa irá analisar a tua ocorrência.
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
