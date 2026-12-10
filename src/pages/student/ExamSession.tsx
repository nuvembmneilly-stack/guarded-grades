import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { AlertTriangle, Clock, Shield, Send, Camera, CameraOff, User, Eye, Upload, FileText, CheckCircle2, Sparkles, AlignLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { getTabSwitchAction, shouldCountTabSwitch, type TabSwitchTrackerState } from "@/lib/examAntiCheat";
import { shouldCaptureExamPhoto } from "@/lib/examPhotoSchedule";
import { compareFaces, detectFaceCountAndGeometry } from "@/lib/faceVerification";
import { logProctoringEvent } from "@/lib/proctoringEvents";
import { getPlatformSettings } from "@/lib/platformSettings";
import {
  calculateInitialSubmissionScore,
  getOptionText,
  getQuestionPoints,
  getQuestionText,
  isOpenEndedQuestion,
} from "@/lib/assessmentScoring";

export default function ExamSession() {
  const { testId, id } = useParams<{ testId: string; id: string }>();
  const examId = testId || id;
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [step, setStep] = useState<"camera-check" | "exam">("camera-check");
  const [cameraStatus, setCameraStatus] = useState<"idle" | "checking" | "granted" | "denied">("idle");
  const [cameraMessage, setCameraMessage] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [questions, setQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentQ, setCurrentQ] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [submittedHasOpen, setSubmittedHasOpen] = useState(false);
  const [terminated, setTerminated] = useState(false);
  const [testInfo, setTestInfo] = useState<any>(null);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [webcamActive, setWebcamActive] = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const [lastPhotoTime, setLastPhotoTime] = useState<string>("");
  const [isFieldwork, setIsFieldwork] = useState(false);
  const [assessmentDocuments, setAssessmentDocuments] = useState<any[]>([]);
  const [submissionFile, setSubmissionFile] = useState<File | null>(null);
  const [submittingDocument, setSubmittingDocument] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [submissionUrl, setSubmissionUrl] = useState<string | null>(null);
  const globalSettings = getPlatformSettings();
  const [maxTabSwitches, setMaxTabSwitches] = useState(globalSettings.maxTabSwitches || 3);
  const [photoIntervalSeconds, setPhotoIntervalSeconds] = useState(globalSettings.photoIntervalSeconds || 30);
  const [photoCount, setPhotoCount] = useState(0);
  const [photoStatus, setPhotoStatus] = useState<"idle" | "capturing" | "saved">("idle");
  const [motionLevel, setMotionLevel] = useState<number>(0);
  const [motionText, setMotionText] = useState<string>("Estável");
  const [referencePhotoUrl, setReferencePhotoUrl] = useState<string | null>(null);
  const referencePhotoUrlRef = useRef<string | null>(null);
  const [faceMatchScore, setFaceMatchScore] = useState<number | null>(null);
  const [faceMatchStatus, setFaceMatchStatus] = useState<"matched" | "warning" | "mismatch" | "no_face">("matched");
  const [faceMatchLabel, setFaceMatchLabel] = useState<string>("Validação Facial Ativa");
  const tabSwitchesRef = useRef(0);
  const tabAwayStateRef = useRef<TabSwitchTrackerState>({ isAway: false, lastSwitchAt: 0 });
  const photoCaptureRef = useRef(0);
  const prevFrameDataRef = useRef<Uint8ClampedArray | null>(null);
  const capturePhotoRef = useRef<(reason?: string, force?: boolean) => Promise<void>>(async () => {});

  // Callback Ref para ligar a transmissão ao elemento <video> imediatamente assim que ele é montado na DOM
  const setVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && streamRef.current) {
      if (node.srcObject !== streamRef.current) {
        node.srcObject = streamRef.current;
      }
      node.play().catch((err) => console.warn("Aviso ao reproduzir vídeo:", err));
    }
  }, []);

  // Iniciar câmera com suporte flexível a qualquer webcam e fallback para testes
  const startCamera = useCallback(async () => {
    setCameraStatus("checking");
    setCameraMessage("A solicitar acesso à câmera...");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Acesso à câmera não suportado neste endereço. Utiliza http://localhost:8080 ou HTTPS.");
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
        });
      } catch (err: any) {
        console.warn("Falha nas restrições ideais da câmera, a tentar restrição de câmera frontal genérica:", err);
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: true });
          } catch (basicErr: any) {
            throw basicErr;
          }
        }
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => undefined);
      }

      setWebcamActive(true);
      setCameraStatus("granted");
      setCameraReady(true);
      setCameraMessage("Câmera conectada com sucesso.");
    } catch (e: any) {
      console.error("Erro ao obter stream da câmera:", e);
      
      let msg = "Não foi possível abrir a câmera.";
      if (e?.name === "NotAllowedError" || e?.name === "PermissionDeniedError") {
        msg = "Permissão negada. Clica no ícone de câmera/cadeado na barra de endereço do Chrome para Permitir.";
      } else if (e?.name === "NotFoundError" || e?.name === "DevicesNotFoundError") {
        msg = "Nenhuma câmera física detetada neste computador.";
      } else if (e?.name === "NotReadableError" || e?.name === "TrackStartError") {
        msg = "A câmera está a ser utilizada por outra aplicação (Zoom, Teams, etc.). Fecha as outras aplicações e tenta novamente.";
      } else if (e?.message) {
        msg = e.message;
      }

      // Fallback para modo de simulação/teste caso não haja câmera física instalada
      if (e?.name === "NotFoundError" || e?.name === "DevicesNotFoundError" || e?.name === "NotReadableError") {
        console.log("Ativando modo de simulação de câmera animada para testes localmente");
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext("2d");
        
        // Loop contínuo de simulação visual de webcam
        const animTimer = setInterval(() => {
          if (!ctx) return;
          const timeStr = new Date().toLocaleTimeString("pt-PT");
          const t = Date.now();
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(0, 0, 640, 480);
          
          const offsetX = Math.sin(t / 400) * 35;
          const offsetY = Math.cos(t / 600) * 15;
          
          // Silhueta do estudante
          ctx.fillStyle = "#38bdf8";
          ctx.beginPath();
          ctx.arc(320 + offsetX, 190 + offsetY, 75, 0, Math.PI * 2);
          ctx.fill();
          
          ctx.beginPath();
          ctx.ellipse(320 + offsetX, 360 + offsetY, 150, 85, 0, 0, Math.PI * 2);
          ctx.fill();

          // Detalhes da silhueta
          ctx.fillStyle = "#0f172a";
          ctx.beginPath();
          ctx.arc(300 + offsetX, 180 + offsetY, 7, 0, Math.PI * 2);
          ctx.arc(340 + offsetX, 180 + offsetY, 7, 0, Math.PI * 2);
          ctx.fill();
          
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 18px sans-serif";
          ctx.fillText("MONITORIZAÇÃO EM TEMPO REAL (SIMULAÇÃO)", 110, 45);
          ctx.fillStyle = "#4ade80";
          ctx.font = "14px monospace";
          ctx.fillText(`REC: ${timeStr} | MOVIMENTO: ACTIVO`, 170, 75);
        }, 80);

        const mockStream = canvas.captureStream(12);
        streamRef.current = mockStream;
        if (videoRef.current) {
          videoRef.current.srcObject = mockStream;
          videoRef.current.play().catch(() => undefined);
        }
        setWebcamActive(true);
        setCameraStatus("granted");
        setCameraReady(true);
        setCameraMessage("Câmera virtual de teste ativada.");
        return;
      }

      setCameraStatus("denied");
      setCameraReady(false);
      setCameraMessage(msg);
    }
  }, []);

  const stopWebcam = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    setWebcamActive(false);
    setCameraReady(false);
  }, []);

  const lastCaptureTimeRef = useRef<number>(0);

  // Manter a transmissão de vídeo ligada ao elemento HTMLVideoElement independentemente da transição de passos
  useEffect(() => {
    const bindStream = async () => {
      if (videoRef.current && streamRef.current) {
        if (videoRef.current.srcObject !== streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
        }
        try {
          if (videoRef.current.paused) {
            await videoRef.current.play();
          }
        } catch (err) {
          console.warn("Aviso ao reproduzir vídeo:", err);
        }
      }
    };
    bindStream();
    const timeout = setTimeout(bindStream, 150);
    return () => clearTimeout(timeout);
  }, [step, cameraStatus, webcamActive]);

  // Análise de movimento em tempo real na câmera (Motion detection loop)
  useEffect(() => {
    if (!webcamActive) return;

    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = 80;
    sampleCanvas.height = 60;
    const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !sampleCtx) return;

      try {
        sampleCtx.drawImage(video, 0, 0, 80, 60);
        const currentFrame = sampleCtx.getImageData(0, 0, 80, 60).data;

        if (prevFrameDataRef.current && prevFrameDataRef.current.length === currentFrame.length) {
          let diffSum = 0;
          const prev = prevFrameDataRef.current;
          for (let i = 0; i < currentFrame.length; i += 8) {
            const rDiff = Math.abs(currentFrame[i] - prev[i]);
            const gDiff = Math.abs(currentFrame[i + 1] - prev[i + 1]);
            const bDiff = Math.abs(currentFrame[i + 2] - prev[i + 2]);
            diffSum += (rDiff + gDiff + bDiff) / 3;
          }

          const avgDiff = diffSum / (currentFrame.length / 8);
          const normalizedMotion = Math.min(100, Math.round(avgDiff * 3.5));
          setMotionLevel(normalizedMotion);

          if (normalizedMotion > 35) {
            setMotionText("Movimento Elevado");
          } else if (normalizedMotion > 12) {
            setMotionText("Movimento Ligeiro");
          } else {
            setMotionText("Estável");
          }
        }

        prevFrameDataRef.current = new Uint8ClampedArray(currentFrame);
      } catch (err) {
        // Ignorar erros ocasionais de amostragem
      }
    }, 200);

    return () => clearInterval(interval);
  }, [webcamActive, step]);

  // Capturar foto e guardar no Supabase (com fallback dataURL)
  const capturePhoto = useCallback(async (reason?: string, force = false) => {
    if (!videoRef.current || !user || !examId) return;
    const video = videoRef.current;
    if (video.readyState < 2 || video.videoWidth === 0) {
      console.log("Vídeo não está pronto");
      return;
    }

    const nowTime = Date.now();
    if (!force && nowTime - lastCaptureTimeRef.current < 4000) {
      return;
    }
    lastCaptureTimeRef.current = nowTime;

    setPhotoStatus("capturing");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Fallback local caso o storage falhe
      const localDataUrl = canvas.toDataURL("image/jpeg", 0.72);

      let photoUrl = "";
      let photoPath = "";
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", 0.82);
      });

      if (blob) {
        const path = `${user.id}/${examId}/${Date.now()}.jpg`;
        const { error } = await supabase.storage.from("exam_photos").upload(path, blob, {
          contentType: "image/jpeg",
          upsert: false,
        });

        if (!error) {
          // Bucket exam_photos é público — usar publicUrl permanente
          const { data: { publicUrl } } = supabase.storage.from("exam_photos").getPublicUrl(path);
          photoUrl = publicUrl || localDataUrl;
          photoPath = path;
        } else {
          console.warn("Upload de imagem falhou, a utilizar fallback local dataURL:", error.message);
          photoUrl = localDataUrl;
        }
      } else {
        photoUrl = localDataUrl;
      }

      // Comparar traços faciais com a foto de referência do perfil do estudante
      const currentRefUrl = referencePhotoUrlRef.current || referencePhotoUrl;
      const faceComparison = await compareFaces(currentRefUrl, canvas);
      setFaceMatchScore(faceComparison.score);
      setFaceMatchStatus(faceComparison.status);
      setFaceMatchLabel(faceComparison.label);

      // Verificação de contagem de rostos no fotograma (Rosto Desaparecido vs Vários Rostos)
      const faceSummary = detectFaceCountAndGeometry(canvas);
      if (faceSummary.status === "no_face") {
        await logProctoringEvent(user.id, examId, "rosto_desaparecido", faceSummary.label, photoUrl);
      } else if (faceSummary.status === "multiple_faces") {
        await logProctoringEvent(user.id, examId, "varios_rostos", faceSummary.label, photoUrl);
      }

      if (photoUrl) {
        const insertPayload: Record<string, any> = {
          student_id: user.id,
          test_id: examId,
          photo_url: photoUrl,
          similarity_score: faceComparison.score,
          match_status: faceComparison.status,
          ...(photoPath ? { photo_path: photoPath } : {}),
        };
        const { error: insertErr } = await (supabase as any)
          .from("exam_photos")
          .insert(insertPayload);
        if (insertErr) {
          console.warn("Erro ao registar foto no BD:", insertErr.message);
        }
      }

      const timestamp = new Date().toLocaleTimeString("pt-PT");
      const nextCount = photoCaptureRef.current + 1;
      photoCaptureRef.current = nextCount;
      setPhotoCount(nextCount);
      setLastPhotoTime(timestamp);
      setPhotoStatus("saved");
      if (force || reason?.includes("manual")) {
        toast({ title: "Foto Capturada", description: `Foto #${nextCount} registada com sucesso!` });
      }
      window.setTimeout(() => setPhotoStatus("idle"), 2200);
      console.log(`Foto registada às ${timestamp} (${reason || "evento"})`);
    } catch (e) {
      console.error("Erro ao capturar foto:", e);
      setPhotoStatus("idle");
    }
  }, [user, examId, toast, referencePhotoUrl]);

  useEffect(() => {
    capturePhotoRef.current = capturePhoto;
  }, [capturePhoto]);

  useEffect(() => {
    if (step === "camera-check" && cameraStatus === "idle") {
      startCamera();
    }
  }, [cameraStatus, startCamera, step]);

  // Carregar foto de referência do perfil do estudante para validação facial
  useEffect(() => {
    if (!user?.id) return;
    const fetchProfile = async () => {
      const { data } = await supabase
        .from("profiles")
        .select("reference_photo_url, avatar_url")
        .eq("id", user.id)
        .single();
      if (data) {
        const refUrl = (data as any)?.reference_photo_url || data?.avatar_url || null;
        setReferencePhotoUrl(refUrl);
        referencePhotoUrlRef.current = refUrl;
      }
    };
    fetchProfile();
  }, [user]);

  // Carregar dados do teste
  useEffect(() => {
    if (!examId) return;
    const load = async () => {
      const { data: test } = await (supabase as any).from("tests").select("*").eq("id", examId).single();
      if (test) {
        setTestInfo(test);
        setTimeLeft((test.duration_minutes || 30) * 60);
        setIsFieldwork(test.test_type === "fieldwork" || test.assessment_type === "fieldwork");
        setMaxTabSwitches(test.max_tab_switches || 3);
        setPhotoIntervalSeconds(test.webcam_interval_seconds || 30);
      }
      const { data: qs } = await (supabase as any)
        .from("questions")
        .select("*, question_options(*)")
        .eq("test_id", examId)
        .order("order_index");
      setQuestions(qs || []);

      const { data: docs } = await (supabase as any)
        .from("assessment_documents")
        .select("*")
        .eq("test_id", examId)
        .order("created_at", { ascending: false });
      setAssessmentDocuments(docs || []);
    };
    load();
  }, [examId]);

  // Anti-cheat: detectar saída de aba, abandono de página e modo de exame
  useEffect(() => {
    if (step !== "exam" || !user?.id || !examId) return;

    const registerTabSwitch = () => {
      const now = Date.now();
      if (!shouldCountTabSwitch(tabAwayStateRef.current, now)) {
        return;
      }

      tabAwayStateRef.current = { isAway: true, lastSwitchAt: now };

      const action = getTabSwitchAction(tabSwitchesRef.current, maxTabSwitches);
      tabSwitchesRef.current = action.nextCount;
      setTabSwitches(action.nextCount);
      setShowWarning(true);
      setTimeout(() => setShowWarning(false), 3000);

      capturePhotoRef.current(`saída de aba (${action.nextCount}/${maxTabSwitches})`, true);

      // Registo único por mudança real de separador / janela
      logProctoringEvent(
        user.id,
        examId,
        "mudanca_separador",
        `Mudança de separador/janela detetada (${action.nextCount}/${maxTabSwitches})`
      );

      // Sincronizar em tempo real com exam_results para o monitor do professor ver imediatamente
      (supabase as any)
        .from("exam_results")
        .upsert(
          {
            student_id: user.id,
            test_id: examId,
            tab_switches: action.nextCount,
            status: action.shouldTerminate ? "terminated" : "in_progress",
            finished_at: action.shouldTerminate ? new Date().toISOString() : undefined,
          },
          { onConflict: "student_id,test_id" }
        )
        .then(undefined, () => undefined);

      if (action.shouldTerminate) {
        setTerminated(true);
        stopWebcam();
        toast({ title: "Avaliação encerrada", description: action.message, variant: "destructive" });
      } else {
        toast({ title: action.message, description: "Saída da aba detectada!", variant: "destructive" });
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        registerTabSwitch();
      } else if (document.hasFocus()) {
        tabAwayStateRef.current.isAway = false;
      }
    };
    const handleBlur = () => {
      registerTabSwitch();
    };
    const handleFocus = () => {
      if (!document.hidden) {
        tabAwayStateRef.current.isAway = false;
      }
    };

    // Deteção de Abandono de Página (unloading/closing tab)
    const handleUnload = () => {
      logProctoringEvent(
        user.id,
        examId,
        "pagina_abandonada",
        "O estudante fechou ou navegou para fora da página de exame"
      );
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
    };
  }, [step, toast, maxTabSwitches, examId, user, stopWebcam]);

  // Anti-cheat: bloquear e registar copiar, colar e atalhos de sessão anormal
  useEffect(() => {
    if (step !== "exam" || !user?.id || !examId) return;

    const handleCopy = (e: Event) => {
      e.preventDefault();
      logProctoringEvent(
        user.id,
        examId,
        "tentativa_copia",
        "Tentativa de copiar texto do exame detetada"
      );
      toast({ title: "Ação bloqueada", description: "Tentativa de cópia registada no relatório de segurança.", variant: "destructive" });
    };

    const handlePaste = (e: Event) => {
      e.preventDefault();
      logProctoringEvent(
        user.id,
        examId,
        "tentativa_cola",
        "Tentativa de colar texto externo na prova detetada"
      );
      toast({ title: "Ação bloqueada", description: "Tentativa de colagem registada no relatório de segurança.", variant: "destructive" });
    };

    const blockKeys = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      // Bloqueio de Cópia / Cola
      if (e.ctrlKey && ["c", "v", "x", "a"].includes(key)) {
        e.preventDefault();
        if (key === "c") {
          logProctoringEvent(user.id, examId, "tentativa_copia", "Atalho Ctrl+C utilizado na prova");
        } else if (key === "v") {
          logProctoringEvent(user.id, examId, "tentativa_cola", "Atalho Ctrl+V utilizado na prova");
        }
      }

      // Bloqueio de DevTools e Alterações Anormais na Sessão
      if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(key))) {
        e.preventDefault();
        logProctoringEvent(
          user.id,
          examId,
          "sessao_anormal",
          `Tentativa de inspecionar elementos/DevTools (${e.key})`
        );
        toast({ title: "Alteração de sessão", description: "Atalho indevido registado.", variant: "destructive" });
      }
    };

    const handleContextMenu = (e: Event) => e.preventDefault();

    document.addEventListener("copy", handleCopy);
    document.addEventListener("paste", handlePaste);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", blockKeys);

    return () => {
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("paste", handlePaste);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("keydown", blockKeys);
    };
  }, [step, user, examId, toast]);

  // Tirar fotos durante o exame (inicial + intervalo contínuo)
  useEffect(() => {
    if (step !== "exam" || !webcamActive) return;
    const firstPhoto = setTimeout(() => {
      capturePhoto("início da avaliação", true);
    }, 1000);

    const interval = setInterval(() => {
      capturePhoto("intervalo automático");
    }, Math.max(10000, photoIntervalSeconds * 1000));

    return () => {
      clearTimeout(firstPhoto);
      clearInterval(interval);
    };
  }, [step, webcamActive, capturePhoto, photoIntervalSeconds]);

  // Cronómetro
  useEffect(() => {
    if (step !== "exam" || !timeLeft || submitted || terminated) return;
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) { handleSubmit(); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [step, timeLeft, submitted, terminated]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  };

  const uploadStudentSubmission = useCallback(async (file: File) => {
    if (!user || !examId) return null;
    setSubmittingDocument(true);
    setSubmissionMessage("A enviar o PDF...");
    try {
      const safeName = file.name.replace(/\s+/g, "_");
      const path = `${user.id}/${examId}/${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("materials").upload(path, file, {
        contentType: file.type || "application/pdf",
        upsert: false,
      });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from("materials").getPublicUrl(path);
      const { error: insertError } = await (supabase as any).from("assessment_submissions").upsert({
        student_id: user.id,
        test_id: examId,
        file_name: file.name,
        file_url: publicUrl,
        status: "submitted",
        submitted_at: new Date().toISOString(),
      }, { onConflict: "student_id,test_id" });
      if (insertError) throw insertError;
      setSubmissionUrl(publicUrl);
      setSubmissionMessage("PDF submetido com sucesso.");
      return publicUrl;
    } catch (error: any) {
      console.error("Erro ao enviar PDF:", error);
      setSubmissionMessage(error?.message || "Não foi possível enviar o PDF.");
      return null;
    } finally {
      setSubmittingDocument(false);
    }
  }, [examId, user]);

  const handleStartExam = async () => {
    setStep("exam");
    if (user?.id && examId) {
      try {
        await (supabase as any).from("exam_results").upsert({
          student_id: user.id,
          test_id: examId,
          status: "in_progress",
          started_at: new Date().toISOString(),
          tab_switches: 0,
        }, { onConflict: "student_id,test_id" });

        logProctoringEvent(
          user.id,
          examId,
          "saida_modo_exame",
          "Início de sessão de avaliação supervisionada"
        );
      } catch (e) {
        console.error("Erro ao registar início do exame:", e);
      }
    }
  };

  const handleSubmit = async () => {
    if (!user || !examId) return;
    if (shouldCaptureExamPhoto({ answeredCount: Object.keys(answers).length, questionIndex: currentQ, photoCount: photoCaptureRef.current, isSubmitting: true })) {
      await capturePhoto("submissão");
    }
    if (isFieldwork) {
      const finalUrl = submissionUrl || (submissionFile ? await uploadStudentSubmission(submissionFile) : null);
      if (!finalUrl) {
        toast({ title: "PDF obrigatório", description: "Seleciona e submete um PDF para concluir o trabalho de campo.", variant: "destructive" });
        return;
      }
      await (supabase as any).from("exam_results").upsert({
        student_id: user.id,
        test_id: examId,
        score: null,
        max_score: null,
        tab_switches: tabSwitches,
        status: "completed",
      }, { onConflict: "student_id,test_id" });
      stopWebcam();
      setSubmitted(true);
      toast({ title: "Trabalho submetido!", description: "O teu PDF foi enviado com sucesso." });
      return;
    }

    const answerRows = questions
      .filter((q) => {
        const val = answers[q.id];
        return typeof val === "string" && val.trim() !== "";
      })
      .map((q) => {
        const val = answers[q.id];
        const openQ = isOpenEndedQuestion(q);
        return {
          student_id: user.id,
          question_id: q.id,
          test_id: examId,
          selected_option_id: openQ ? null : val,
          text_answer: openQ ? val.trim() : null,
          answered_at: new Date().toISOString(),
        };
      });

    if (answerRows.length > 0) {
      const { error: ansErr } = await (supabase as any)
        .from("student_answers")
        .upsert(answerRows, { onConflict: "student_id,question_id" });
      if (ansErr) {
        console.warn("Aviso ao guardar respostas individuais:", ansErr.message);
      }
    }

    const { autoScore, maxScore, hasOpenQuestions } = calculateInitialSubmissionScore(
      questions,
      answers
    );

    await (supabase as any).from("exam_results").upsert({
      student_id: user.id,
      test_id: examId,
      score: autoScore,
      max_score: maxScore,
      tab_switches: tabSwitches,
      status: "completed",
      manual_grading_pending: hasOpenQuestions,
      finished_at: new Date().toISOString(),
    }, { onConflict: "student_id,test_id" });

    stopWebcam();
    setSubmittedHasOpen(hasOpenQuestions);
    setSubmitted(true);
    toast({
      title: "Avaliação submetida!",
      description: hasOpenQuestions
        ? `Respostas guardadas. Parte objetiva: ${autoScore}/${maxScore} pt (perguntas abertas aguardam correção).`
        : `Resultado: ${autoScore}/${maxScore} pontos`,
    });
  };

  // ===== ECRÃ DE VERIFICAÇÃO DA CÂMERA =====
  if (step === "camera-check") {
    return (
      <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.12),_transparent_45%),linear-gradient(135deg,_#0f172a,_#111827)] flex items-center justify-center p-4">
        <Card className="max-w-lg w-full shadow-2xl border-white/10 bg-white/95">
          <CardContent className="p-8 space-y-6">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Shield className="h-7 w-7" />
              </div>
              <h2 className="text-2xl font-bold">Início da avaliação</h2>
              <p className="text-sm text-muted-foreground">
                A câmera fica activa para registo de segurança e as capturas são guardadas automaticamente durante a prova.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border bg-slate-50 p-3 text-center">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Estado</p>
                <p className="mt-1 text-sm font-semibold">{cameraStatus === "granted" ? "Pronta" : cameraStatus === "denied" ? "Bloqueada" : cameraStatus === "checking" ? "A iniciar" : "Em espera"}</p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3 text-center">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Fotos</p>
                <p className="mt-1 text-sm font-semibold text-emerald-600">Contínuas (Ativas)</p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3 text-center">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Anti-cola</p>
                <p className="mt-1 text-sm font-semibold">Ativo</p>
              </div>
            </div>

            <div className="relative w-full h-60 bg-slate-950 rounded-2xl overflow-hidden border border-slate-200 flex items-center justify-center">
              {cameraStatus === "granted" ? (
                <>
                  <video ref={setVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="absolute top-3 left-3 bg-black/75 backdrop-blur-md rounded-full px-3 py-1 flex items-center gap-2 border border-white/20">
                    <span className={`h-2.5 w-2.5 rounded-full ${motionLevel > 35 ? "bg-amber-400 animate-ping" : "bg-emerald-400 animate-pulse"}`} />
                    <span className="text-xs text-white font-medium">Movimento: {motionText} ({motionLevel}%)</span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={photoStatus === "capturing"}
                    className="absolute top-3 right-3 text-xs gap-1.5 shadow-md bg-black/70 hover:bg-black/90 disabled:opacity-60 text-white border border-white/20 transition-all"
                    onClick={() => capturePhoto("teste na verificação", true)}
                  >
                    {photoStatus === "capturing" ? (
                      <><Camera className="h-3.5 w-3.5 animate-pulse" /> A capturar...</>
                    ) : photoStatus === "saved" ? (
                      <><Camera className="h-3.5 w-3.5 text-emerald-400" /> ✓ Capturada!</>
                    ) : (
                      <><Camera className="h-3.5 w-3.5 text-emerald-400" /> Testar Foto</>
                    )}
                  </Button>
                  <div className="absolute inset-x-3 bottom-3 rounded-xl bg-black/70 px-3 py-2 text-center text-xs font-medium text-white flex items-center justify-between">
                    <span>{cameraMessage || "Câmera pronta para iniciar"}</span>
                    <span className="text-[10px] text-emerald-300 font-mono">{photoCount} foto(s)</span>
                  </div>
                </>
              ) : cameraStatus === "denied" ? (
                <div className="text-center">
                  <CameraOff className="h-14 w-14 text-red-400 mx-auto mb-2" />
                  <p className="text-red-400 font-medium">Câmera bloqueada</p>
                </div>
              ) : cameraStatus === "checking" ? (
                <div className="text-center">
                  <Camera className="h-12 w-12 text-slate-400 mx-auto mb-2 animate-pulse" />
                  <p className="text-slate-400 text-sm">A iniciar câmera...</p>
                </div>
              ) : (
                <div className="text-center">
                  <Eye className="h-12 w-12 text-slate-500 mx-auto mb-2" />
                  <p className="text-slate-400 text-sm">Clica em "Activar Câmera"</p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-900">
                <Sparkles className="h-4 w-4 text-blue-600" /> Permissão Simples da Câmera
              </div>
              <p className="text-xs text-blue-700 leading-relaxed">
                Ao clicar no botão abaixo, o seu navegador irá exibir uma mensagem a perguntar: <strong className="text-blue-900 font-semibold">"Permitir o uso da câmera?"</strong>. Basta clicar em <strong className="text-blue-900 font-semibold">"Permitir"</strong> para iniciar a prova.
              </p>
            </div>

            {cameraStatus === "denied" && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 space-y-1 text-center">
                <p className="text-sm font-semibold text-amber-800">Permissão Pendente</p>
                <p className="text-xs text-amber-700">Clica no botão abaixo para o navegador solicitar a permissão da câmera novamente.</p>
              </div>
            )}

            <div className="space-y-3">
              {cameraStatus === "idle" || cameraStatus === "denied" ? (
                <Button className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium py-5 text-sm shadow-md" onClick={startCamera}>
                  <Camera className="h-5 w-5 animate-pulse" /> {cameraStatus === "denied" ? "Pedir Permissão da Câmera Novamente" : "Permitir Câmera no Navegador"}
                </Button>
              ) : cameraStatus === "checking" ? (
                <Button className="w-full py-5 text-sm font-medium" disabled>
                  <Camera className="h-4 w-4 animate-spin mr-2" /> A solicitar permissão ao navegador...
                </Button>
              ) : (
                <Button className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium py-5 text-sm shadow-md" onClick={handleStartExam}>
                  <CheckCircle2 className="h-5 w-5" /> Iniciar Avaliação
                </Button>
              )}
              <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => navigate(-1)}>
                Voltar
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ===== ECRÃS DE FIM =====
  if (terminated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="max-w-md w-full text-center p-8">
          <AlertTriangle className="h-16 w-16 text-destructive mx-auto mb-4" />
          <h2 className="text-2xl font-bold mb-2">Teste Encerrado</h2>
          <p className="text-muted-foreground mb-4">Excedeste o limite de saídas da aba (3/3).</p>
          <Button onClick={() => navigate("/student/tests")}>Voltar</Button>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="max-w-md w-full text-center p-8">
          <Shield className="h-16 w-16 text-secondary mx-auto mb-4" />
          <h2 className="text-2xl font-bold mb-2">Avaliação Concluída!</h2>
          <p className="text-muted-foreground mb-4">
            {submittedHasOpen
              ? "As tuas respostas foram submetidas com sucesso. As perguntas abertas serão corrigidas pelo docente."
              : "As tuas respostas foram submetidas."}
          </p>
          <Button onClick={() => navigate("/student/results")}>Ver Resultados</Button>
        </Card>
      </div>
    );
  }

  const q = questions[currentQ];

  // ===== ECRÃ DO EXAME =====
  return (
    <div className="min-h-screen bg-background" style={{ userSelect: "none" }}>
      {showWarning && (
        <div className="fixed inset-0 z-50 bg-red-600/90 flex items-center justify-center">
          <div className="text-center text-white">
            <AlertTriangle className="h-20 w-20 mx-auto mb-4 animate-bounce" />
            <h2 className="text-3xl font-bold mb-2">Aviso de Fraude</h2>
            <p className="text-xl">Saída da aba detectada! {tabSwitches}/3</p>
          </div>
        </div>
      )}

      {/* Barra superior */}
      <div className="h-14 bg-primary flex items-center justify-between px-4 text-primary-foreground">
        <div className="flex items-center gap-3">
          <Shield className="h-5 w-5" />
          <span className="font-semibold text-sm">{testInfo?.title || "Teste"}</span>
          <Badge className="bg-white/20 text-white text-[9px]">ANTI-COLA</Badge>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {webcamActive && (
            <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${cameraReady ? "bg-white/15" : "bg-red-500/20"}`}>
              <Camera className={`h-4 w-4 ${cameraReady ? "text-emerald-300 animate-pulse" : "text-red-300"}`} />
              <span className="text-[10px] text-white">
                {cameraReady ? (lastPhotoTime ? `Foto às ${lastPhotoTime}` : "Câmera ativa") : "Câmera indisponível"}
              </span>
              <span className="text-[9px] text-emerald-300 bg-black/30 rounded px-1.5 py-0.5">{motionLevel}%</span>
            </div>
          )}
          <Badge className={`text-[10px] ${photoStatus === "saved" ? "bg-emerald-500/20 text-emerald-200" : photoStatus === "capturing" ? "bg-amber-500/20 text-amber-200" : "bg-white/15 text-white"}`}>
            {photoStatus === "saved" ? "Capturada" : photoStatus === "capturing" ? "A guardar..." : `${photoCount} foto(s)`}
          </Badge>
          {tabSwitches > 0 && (
            <Badge variant="destructive" className="text-[10px]">{tabSwitches}/3</Badge>
          )}
          <div className="flex items-center gap-1">
            <Clock className="h-4 w-4" />
            <span className={`font-mono text-sm font-bold ${timeLeft < 300 ? "text-red-300 animate-pulse" : ""}`}>
              {formatTime(timeLeft)}
            </span>
          </div>
        </div>
      </div>

      {/* Progresso */}
      <div className="px-4 py-2 bg-card border-b">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-muted-foreground">Questão {currentQ + 1} de {questions.length}</span>
          <span className="text-xs text-muted-foreground">{Math.round(((currentQ + 1) / Math.max(questions.length, 1)) * 100)}%</span>
        </div>
        <Progress value={((currentQ + 1) / Math.max(questions.length, 1)) * 100} className="h-2" />
      </div>

      {/* Preview da câmera - widget do estudante */}
      {webcamActive && (
        <div className="fixed bottom-4 right-4 z-40 select-none flex flex-col items-center">
          <div className={`relative rounded-xl overflow-hidden shadow-2xl border-2 transition-colors ${motionLevel > 35 ? "border-amber-400 shadow-amber-500/20" : "border-emerald-400 shadow-emerald-500/20"}`} style={{ width: 170, height: 125 }}>
            <video ref={setVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            {/* Indicador de gravação e movimento */}
            <div className="absolute top-1.5 left-1.5 flex items-center gap-1 bg-black/75 rounded-full px-1.5 py-0.5 border border-white/10">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse inline-block" />
              <span className="text-[8px] text-white font-medium">REC</span>
            </div>
            {/* Badge de movimento em tempo real */}
            <div className="absolute top-1.5 right-1.5 bg-black/75 rounded-full px-1.5 py-0.5 border border-white/10">
              <span className="text-[8px] text-emerald-300 font-mono font-medium">{motionLevel}%</span>
            </div>
            {/* Contador de fotos */}
            <div className="absolute bottom-1 right-1 bg-black/75 rounded px-1.5 py-0.5 border border-white/10">
              <span className="text-[8px] text-emerald-300 font-medium">{photoCount} fotos</span>
            </div>
            {/* Estado de movimento e Face Match */}
            <div className="absolute bottom-1 left-1 bg-black/80 rounded px-1.5 py-0.5 border border-white/10 flex items-center gap-1">
              <span className={`text-[8px] font-medium ${motionLevel > 35 ? "text-amber-300" : "text-slate-300"}`}>{motionText}</span>
              {faceMatchScore !== null && (
                <span className={`text-[8px] font-bold ml-1 border-l border-white/20 pl-1 ${faceMatchStatus === "matched" ? "text-emerald-300" : faceMatchStatus === "warning" ? "text-amber-300" : "text-red-400"}`}>
                  {faceMatchScore}%
                </span>
              )}
            </div>
          </div>
          <Button
            size="sm"
            disabled={photoStatus === "capturing"}
            onClick={() => capturePhoto("captura manual do estudante", true)}
            className="mt-1.5 w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-800 disabled:opacity-70 text-white text-[10px] h-7 py-0 px-2 gap-1 rounded-lg shadow transition-all"
          >
            {photoStatus === "capturing" ? (
              <><Camera className="h-3 w-3 animate-pulse" /> A capturar...</>
            ) : photoStatus === "saved" ? (
              <><Camera className="h-3 w-3 text-emerald-300" /> ✓ Capturada!</>
            ) : (
              <><Camera className="h-3 w-3" /> Tirar Foto Agora</>
            )}
          </Button>
        </div>
      )}

      {/* Questão / submissão */}
      <div className="max-w-3xl mx-auto p-4 md:p-8">
        {isFieldwork ? (
          <Card className="shadow-md border-blue-200 bg-blue-50/40">
            <CardContent className="p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Upload className="h-5 w-5 text-blue-600" />
                <h3 className="text-lg font-semibold">Submissão do Trabalho de Campo</h3>
              </div>
              <p className="text-sm text-muted-foreground">
                O professor disponibilizou o enunciado/documento abaixo. Submete um PDF com o teu trabalho para avaliação.
              </p>
              {assessmentDocuments.length > 0 && (
                <div className="rounded-lg border border-blue-200 bg-white/70 p-3 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-blue-700">
                    <FileText className="h-4 w-4" /> Documentos disponibilizados
                  </div>
                  {assessmentDocuments.map((doc: any) => (
                    <a key={doc.id} href={doc.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-blue-700 underline underline-offset-2">
                      <FileText className="h-4 w-4" /> {doc.file_name}
                    </a>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="fieldwork-file" className="text-sm">PDF do trabalho</Label>
                <Input id="fieldwork-file" type="file" accept="application/pdf" onChange={(e) => setSubmissionFile(e.target.files?.[0] || null)} />
                {submissionFile && <p className="text-xs text-muted-foreground">Selecionado: {submissionFile.name}</p>}
                {submissionMessage && <p className={`text-xs ${submissionMessage.includes("sucesso") ? "text-green-600" : submissionMessage.includes("obrigatório") ? "text-red-600" : "text-muted-foreground"}`}>{submissionMessage}</p>}
                <p className="text-[11px] text-blue-700">O PDF deve ser enviado antes de concluir a avaliação para ficar registado corretamente.</p>
              </div>
            </CardContent>
          </Card>
        ) : q ? (
          <Card className="shadow-md">
            <CardContent className="p-6">
              <div className="flex items-start justify-between gap-3 mb-4">
                <h3 className="text-lg font-semibold">{getQuestionText(q)}</h3>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge variant="secondary" className="text-[10px]">
                    {isOpenEndedQuestion(q) ? "Pergunta Aberta" : "Múltipla Escolha"}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {getQuestionPoints(q)} pt
                  </Badge>
                </div>
              </div>
              
              {/* Exibição de imagem associada à questão caso exista */}
              {(q.image_url || q.image || q.media_url || q.photo_url || q.attachment_url) && (
                <div className="mb-6 rounded-xl overflow-hidden border bg-slate-950/5 flex justify-center p-2">
                  <img
                    src={q.image_url || q.image || q.media_url || q.photo_url || q.attachment_url}
                    alt="Imagem da questão"
                    className="max-h-80 object-contain rounded-lg shadow-sm"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
              )}

              {isOpenEndedQuestion(q) ? (
                <div className="space-y-2">
                  <Label htmlFor={`open-answer-${q.id}`} className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <AlignLeft className="h-3.5 w-3.5 text-primary" />
                    Escreve a tua resposta com clareza no campo abaixo:
                  </Label>
                  <Textarea
                    id={`open-answer-${q.id}`}
                    rows={6}
                    style={{ userSelect: "text" }}
                    className="select-text text-sm leading-relaxed"
                    placeholder="Escreve a tua resposta detalhada aqui..."
                    value={answers[q.id] || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAnswers((prev) => ({ ...prev, [q.id]: val }));
                    }}
                    onBlur={() => {
                      if (answers[q.id]?.trim()) {
                        capturePhoto("resposta à pergunta aberta");
                      }
                    }}
                  />
                  <p className="text-[11px] text-muted-foreground text-right">
                    {(answers[q.id] || "").length} caracteres
                  </p>
                </div>
              ) : (
                <RadioGroup value={answers[q.id] || ""} onValueChange={v => {
                  setAnswers(prev => ({ ...prev, [q.id]: v }));
                  capturePhoto("resposta à pergunta");
                }}>
                  <div className="space-y-3">
                    {q.question_options?.map((opt: any) => (
                      <div key={opt.id} className={`flex items-center space-x-3 p-3 rounded-lg border cursor-pointer transition-colors ${answers[q.id] === opt.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}>
                        <RadioGroupItem value={opt.id} id={opt.id} />
                        <Label htmlFor={opt.id} className="cursor-pointer flex-1">{getOptionText(opt)}</Label>
                      </div>
                    ))}
                  </div>
                </RadioGroup>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma questão encontrada.</CardContent></Card>
        )}

        <div className="flex items-center justify-between mt-6">
          {isFieldwork ? (
            <div className="w-full flex justify-end">
              <Button onClick={handleSubmit} className="gap-2" disabled={submittingDocument}>
                <Send className="h-4 w-4" /> {submittingDocument ? "A enviar..." : "Submeter PDF"}
              </Button>
            </div>
          ) : (
            <>
              <Button variant="outline" onClick={() => setCurrentQ(Math.max(0, currentQ - 1))} disabled={currentQ === 0}>
                ← Anterior
              </Button>
              <div className="flex gap-1 flex-wrap justify-center">
                {questions.map((_, i) => (
                  <button key={i} onClick={() => setCurrentQ(i)}
                    className={`h-8 w-8 rounded text-xs font-medium transition-colors ${i === currentQ ? "bg-primary text-primary-foreground" : answers[questions[i]?.id] ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}>
                    {i + 1}
                  </button>
                ))}
              </div>
              {currentQ === questions.length - 1 ? (
                <Button onClick={handleSubmit} className="gap-2">
                  <Send className="h-4 w-4" /> Submeter
                </Button>
              ) : (
                <Button onClick={() => setCurrentQ(Math.min(questions.length - 1, currentQ + 1))}>
                  Seguinte →
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}