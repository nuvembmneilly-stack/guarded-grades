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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AlertTriangle,
  Clock,
  Shield,
  Send,
  Camera,
  CameraOff,
  Eye,
  Upload,
  FileText,
  CheckCircle2,
  AlignLeft,
  Flag,
  Maximize2,
  Minimize2,
  Save,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { getTabSwitchAction, shouldCountTabSwitch, type TabSwitchTrackerState } from "@/lib/examAntiCheat";
import { shouldCaptureExamPhoto } from "@/lib/examPhotoSchedule";
import { compareFaces, detectFaceCountAndGeometry } from "@/lib/faceVerification";
import { logExamSessionStarted, logProctoringEvent } from "@/lib/proctoringEvents";
import { getPlatformSettings } from "@/lib/platformSettings";
import {
  buildRestoredAnswersMap,
  calculateRemainingSeconds,
  getStudentAssessmentState,
  getSubmissionChecklist,
  shouldEnforceTabSwitchCheck,
} from "@/lib/examSessionHelpers";
import { applyAssessmentShuffling } from "@/lib/assessmentShuffling";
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
  const [preExamFaceStatus, setPreExamFaceStatus] = useState<"idle" | "checking" | "single_face" | "no_face" | "multiple_faces" | "unavailable">("idle");
  const [preExamFaceMessage, setPreExamFaceMessage] = useState<string>("");
  const [isResumedSession, setIsResumedSession] = useState(false);
  const [isRetakeAuthorized, setIsRetakeAuthorized] = useState(false);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [fontScale, setFontScale] = useState<"normal" | "large" | "xlarge">("normal");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isFilePickerOpenRef = useRef(false);
  const draftTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const handleSubmitRef = useRef<() => Promise<void>>(async () => {});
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
      const faceSummary = await detectFaceCountAndGeometry(canvas);
      if (faceSummary.status === "no_face" && faceSummary.label !== "Erro ao analisar imagem facial") {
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

  // Carregar dados do teste, tentativa existente e rascunhos salvos
  const loadSessionState = useCallback(async () => {
    if (!examId) return;
    setSubmitted(false);
    setTerminated(false);
    setLockedMessage(null);
    setIsResumedSession(false);
    setIsRetakeAuthorized(false);

    const { data: test } = await (supabase as any)
      .from("tests")
      .select("*, subjects(name)")
      .eq("id", examId)
      .single();

    const fieldworkMode = Boolean(test && (test.test_type === "fieldwork" || test.assessment_type === "fieldwork"));
    if (test) {
      setTestInfo(test);
      setTimeLeft((test.duration_minutes || 30) * 60);
      setIsFieldwork(fieldworkMode);
      setMaxTabSwitches(test.max_tab_switches || 3);
      setPhotoIntervalSeconds(test.webcam_interval_seconds || 30);
    }

    const { data: qs } = await (supabase as any)
      .from("questions")
      .select("*, question_options(*)")
      .eq("test_id", examId)
      .order("order_index");
    const orderedQuestions = applyAssessmentShuffling(qs || [], {
      shuffleQuestions: Boolean(test?.shuffle_questions),
      shuffleOptions: Boolean(test?.shuffle_options),
      seed: `${user?.id || "anon"}_${examId}`,
    });
    setQuestions(orderedQuestions);

    const { data: docs } = await (supabase as any)
      .from("assessment_documents")
      .select("*")
      .eq("test_id", examId)
      .order("created_at", { ascending: false });
    setAssessmentDocuments(docs || []);

    if (user?.id) {
      const [{ data: existingResult }, { data: savedRows }] = await Promise.all([
        (supabase as any)
          .from("exam_results")
          .select("status, started_at, tab_switches, manual_grading_pending, retake_authorized")
          .eq("student_id", user.id)
          .eq("test_id", examId)
          .maybeSingle(),
        (supabase as any)
          .from("student_answers")
          .select("question_id, selected_option_id, text_answer")
          .eq("student_id", user.id)
          .eq("test_id", examId),
      ]);

      const state = getStudentAssessmentState(test, existingResult);
      if (state.isLocked) {
        if (state.status === "Encerrado") {
          setTabSwitches(existingResult?.tab_switches || test?.max_tab_switches || 3);
          setTerminated(true);
        } else if (state.status === "Concluído") {
          setSubmittedHasOpen(Boolean(existingResult?.manual_grading_pending));
          setSubmitted(true);
        } else if (state.status === "Expirado") {
          setLockedMessage("O prazo desta avaliação já terminou.");
        }
        return;
      }

      if (state.status === "Agendado") {
        setLockedMessage("Esta avaliação ainda não atingiu a data de início.");
        return;
      }

      if (state.status === "Expirado") {
        setLockedMessage("O prazo para iniciar esta avaliação já expirou.");
        return;
      }

      if (state.isRetakeAuthorized) {
        setIsRetakeAuthorized(true);
        setAnswers({});
        setFlaggedIds([]);
        setCurrentQ(0);
        tabSwitchesRef.current = 0;
        setTabSwitches(0);
      }

      if (state.isResume && existingResult) {
        setIsResumedSession(true);
        const restoredAnswers = buildRestoredAnswersMap(savedRows);
        if (Object.keys(restoredAnswers).length > 0) {
          setAnswers(restoredAnswers);
        }
        const prevSwitches = existingResult.tab_switches || 0;
        tabSwitchesRef.current = prevSwitches;
        setTabSwitches(prevSwitches);
        if (test) {
          const remaining = calculateRemainingSeconds(test.duration_minutes, existingResult.started_at);
          setTimeLeft(Math.max(15, remaining));
        }
      }
    }
  }, [examId, user?.id]);

  useEffect(() => {
    loadSessionState();
  }, [loadSessionState]);

  // Se o admin/professor autorizar repetição enquanto o estudante está na página, desbloquear em tempo real
  useEffect(() => {
    if (!user?.id || !examId) return;
    const channel = supabase
      .channel(`exam-session-retake-${user.id}-${examId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "exam_results", filter: `student_id=eq.${user.id}` },
        (payload: any) => {
          const row = payload?.new;
          if (row?.test_id === examId && (row?.status === "retake_authorized" || row?.retake_authorized === true)) {
            setStep("camera-check");
            loadSessionState();
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, examId, loadSessionState]);

  // Pré-verificação biométrica rápida antes de iniciar a avaliação
  const runPreExamBiometricCheck = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) return null;
    setPreExamFaceStatus("checking");
    try {
      const checkCanvas = document.createElement("canvas");
      checkCanvas.width = video.videoWidth || 640;
      checkCanvas.height = video.videoHeight || 480;
      const ctx = checkCanvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, checkCanvas.width, checkCanvas.height);

      const summary = await detectFaceCountAndGeometry(checkCanvas);
      if (summary.label === "Erro ao analisar imagem facial") {
        setPreExamFaceStatus("unavailable");
        setPreExamFaceMessage("Câmara pronta (validação neural indisponível offline)");
        return summary;
      }
      setPreExamFaceStatus(summary.status);
      setPreExamFaceMessage(summary.label);
      return summary;
    } catch {
      setPreExamFaceStatus("unavailable");
      setPreExamFaceMessage("Câmara pronta para registo visual");
      return null;
    }
  }, []);

  useEffect(() => {
    if (step !== "camera-check" || cameraStatus !== "granted" || !webcamActive) return;
    const timer = setTimeout(() => {
      runPreExamBiometricCheck();
    }, 1200);
    return () => clearTimeout(timer);
  }, [step, cameraStatus, webcamActive, runPreExamBiometricCheck]);

  // Sincronizar estado do modo ecrã inteiro
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast({ title: "Ecrã inteiro", description: "O navegador bloqueou a alternância automática." });
    }
  };

  // Gravar rascunho automático de resposta individual em student_answers
  const persistSingleAnswer = useCallback(async (questionId: string, value: string, isOpen: boolean) => {
    if (!user?.id || !examId) return;
    setDraftStatus("saving");
    try {
      const trimmed = value.trim();
      const payload = {
        student_id: user.id,
        question_id: questionId,
        test_id: examId,
        selected_option_id: isOpen ? null : (trimmed || null),
        text_answer: isOpen ? (trimmed || null) : null,
        answered_at: new Date().toISOString(),
      };
      const { error } = await (supabase as any)
        .from("student_answers")
        .upsert(payload, { onConflict: "student_id,question_id" });
      if (!error) {
        setDraftStatus("saved");
      }
    } catch {
      setDraftStatus("idle");
    }
  }, [user?.id, examId]);

  const scheduleOpenAnswerSave = useCallback((questionId: string, value: string) => {
    if (draftTimerRef.current[questionId]) {
      clearTimeout(draftTimerRef.current[questionId]);
    }
    setDraftStatus("saving");
    draftTimerRef.current[questionId] = setTimeout(() => {
      persistSingleAnswer(questionId, value, true);
    }, 600);
  }, [persistSingleAnswer]);

  const toggleFlagQuestion = (questionId: string) => {
    setFlaggedIds((prev) =>
      prev.includes(questionId) ? prev.filter((idItem) => idItem !== questionId) : [...prev, questionId]
    );
  };

  // Anti-cheat: detectar saída de aba, abandono de página e modo de exame
  useEffect(() => {
    if (step !== "exam" || submitted || terminated || !user?.id || !examId) return;

    let unloadLogged = false;

    const registerTabSwitch = () => {
      if (!shouldEnforceTabSwitchCheck({ isFieldwork, isFilePickerOpen: isFilePickerOpenRef.current })) {
        return;
      }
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
            ...(action.shouldTerminate ? { retake_authorized: false } : {}),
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
      if (isFilePickerOpenRef.current) {
        setTimeout(() => {
          isFilePickerOpenRef.current = false;
        }, 400);
      }
      if (!document.hidden) {
        tabAwayStateRef.current.isAway = false;
      }
    };

    // Deteção de Abandono de Página (unloading/closing tab)
    const handleUnload = () => {
      if (unloadLogged) return;
      unloadLogged = true;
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
  }, [step, submitted, terminated, isFieldwork, toast, maxTabSwitches, examId, user, stopWebcam]);

  // Anti-cheat: bloquear e registar copiar, colar e atalhos de sessão anormal
  useEffect(() => {
    if (step !== "exam" || submitted || terminated || !user?.id || !examId) return;

    const lastShortcutLogByType: Record<string, number> = {};
    const shouldLogShortcut = (eventType: string) => {
      const now = Date.now();
      const prev = lastShortcutLogByType[eventType] || 0;
      if (now - prev < 1500) return false;
      lastShortcutLogByType[eventType] = now;
      return true;
    };

    const handleCopy = (e: Event) => {
      e.preventDefault();
      if (!shouldLogShortcut("tentativa_copia")) return;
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
      if (!shouldLogShortcut("tentativa_cola")) return;
      logProctoringEvent(
        user.id,
        examId,
        "tentativa_cola",
        "Tentativa de colar texto externo na prova detetada"
      );
      toast({ title: "Ação bloqueada", description: "Tentativa de colagem registada no relatório de segurança.", variant: "destructive" });
    };

    const blockKeys = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      // Bloqueio de Cópia / Cola
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "a"].includes(key)) {
        e.preventDefault();
        if (key === "c" && shouldLogShortcut("tentativa_copia")) {
          logProctoringEvent(user.id, examId, "tentativa_copia", "Atalho Ctrl+C utilizado na prova");
          toast({ title: "Ação bloqueada", description: "Tentativa de cópia registada no relatório de segurança.", variant: "destructive" });
        } else if (key === "v" && shouldLogShortcut("tentativa_cola")) {
          logProctoringEvent(user.id, examId, "tentativa_cola", "Atalho Ctrl+V utilizado na prova");
          toast({ title: "Ação bloqueada", description: "Tentativa de colagem registada no relatório de segurança.", variant: "destructive" });
        }
      }

      // Bloqueio de DevTools e Alterações Anormais na Sessão
      if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(key))) {
        e.preventDefault();
        if (!shouldLogShortcut("sessao_anormal")) return;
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
  }, [step, submitted, terminated, user, examId, toast]);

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
        if (prev <= 1) {
          handleSubmitRef.current();
          return 0;
        }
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
    const faceCheck = await runPreExamBiometricCheck();
    if (faceCheck?.status === "multiple_faces") {
      toast({
        title: "Mais do que um rosto detetado",
        description: "Certifica-te de que estás sozinho(a) diante da câmara antes de iniciar.",
        variant: "destructive",
      });
      return;
    }

    setStep("exam");
    if (user?.id && examId && !isResumedSession) {
      try {
        await (supabase as any).from("exam_results").upsert({
          student_id: user.id,
          test_id: examId,
          status: "in_progress",
          started_at: new Date().toISOString(),
          finished_at: null,
          completed_at: null,
          score: null,
          max_score: null,
          manual_grading_pending: false,
          tab_switches: 0,
          retake_authorized: isRetakeAuthorized,
        }, { onConflict: "student_id,test_id" });

        logExamSessionStarted(user.id, examId);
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
        retake_authorized: false,
        finished_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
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
      retake_authorized: false,
      finished_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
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

  useEffect(() => {
    handleSubmitRef.current = handleSubmit;
  });

  const checklist = getSubmissionChecklist(questions, answers, flaggedIds);
  const questionTextClass =
    fontScale === "xlarge" ? "text-lg sm:text-xl" : fontScale === "large" ? "text-base sm:text-lg" : "text-base sm:text-lg";
  const optionTextClass =
    fontScale === "xlarge" ? "text-base" : fontScale === "large" ? "text-[15px]" : "text-sm";

  if (lockedMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <Card className="max-w-md w-full overflow-hidden rounded-2xl border border-border shadow-elevated bg-card">
          <div className="gradient-hero text-white p-6 text-center">
            <Clock className="h-11 w-11 mx-auto mb-2 opacity-90" />
            <h2 className="text-xl font-heading font-bold">Acesso Indisponível</h2>
          </div>
          <CardContent className="p-6 text-center space-y-4">
            <p className="text-sm text-muted-foreground">{lockedMessage}</p>
            <Button className="w-full" onClick={() => navigate("/student/tests")}>Voltar às Avaliações</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const answeredCount = questions.filter((qItem) => {
    const val = answers[qItem.id];
    return typeof val === "string" && val.trim() !== "";
  }).length;
  const totalPoints = questions.reduce((sum, qItem) => sum + getQuestionPoints(qItem), 0);
  const progressPercent = isFieldwork
    ? (submissionFile || submissionUrl ? 100 : 0)
    : Math.round((answeredCount / Math.max(questions.length, 1)) * 100);

  // ===== ECRÃ DE VERIFICAÇÃO DA CÂMERA =====
  if (step === "camera-check") {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 sm:p-6">
        <Card className="max-w-4xl w-full shadow-elevated border border-border bg-card overflow-hidden rounded-2xl">
          {/* Cabeçalho Institucional da Plataforma */}
          <div className="gradient-hero text-white p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white font-heading font-bold text-base shrink-0">
                  UO
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge className="bg-white/20 hover:bg-white/20 text-white border-0 text-[10px] font-semibold uppercase tracking-wider">
                      {isFieldwork ? "Trabalho de Campo" : "Avaliação Supervisionada"}
                    </Badge>
                    {(testInfo as any)?.subjects?.name && (
                      <Badge className="bg-black/25 hover:bg-black/25 text-white/90 border border-white/15 text-[10px]">
                        {(testInfo as any).subjects.name}
                      </Badge>
                    )}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-heading font-bold text-white mt-1.5 truncate">
                    {testInfo?.title || "Preparação da Avaliação"}
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs text-white/90 bg-white/10 border border-white/15 rounded-xl px-3.5 py-2">
                <Clock className="h-4 w-4 shrink-0" />
                <span>{testInfo?.duration_minutes || 30} min</span>
                {!isFieldwork && (
                  <>
                    <span className="opacity-40">|</span>
                    <span>{questions.length} questões</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <CardContent className="p-6 sm:p-7 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Pré-visualização da Câmara */}
              <div className="lg:col-span-7 space-y-3">
                <div className="relative w-full h-64 sm:h-72 bg-slate-950 rounded-2xl overflow-hidden border border-border shadow-card flex items-center justify-center">
                  {cameraStatus === "granted" ? (
                    <>
                      <video ref={setVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                      <canvas ref={canvasRef} className="hidden" />
                      <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md rounded-full px-3 py-1 flex items-center gap-2 border border-white/15">
                        <span className={`h-2 w-2 rounded-full ${motionLevel > 35 ? "bg-amber-400 animate-ping" : "bg-emerald-400 animate-pulse"}`} />
                        <span className="text-xs text-white font-medium">{motionText}</span>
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
                          <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Capturada</>
                        ) : (
                          <><Camera className="h-3.5 w-3.5 text-emerald-400" /> Testar Foto</>
                        )}
                      </Button>
                      <div className="absolute inset-x-3 bottom-3 rounded-xl bg-black/70 backdrop-blur-sm px-3.5 py-2 text-xs font-medium text-white flex items-center justify-between border border-white/10 gap-2">
                        <span className="truncate">
                          {preExamFaceStatus === "checking"
                            ? "A validar rosto na câmara..."
                            : preExamFaceMessage || cameraMessage || "Câmara pronta para iniciar"}
                        </span>
                        <span
                          className={`text-[11px] font-mono shrink-0 ${
                            preExamFaceStatus === "single_face"
                              ? "text-emerald-300"
                              : preExamFaceStatus === "multiple_faces" || preExamFaceStatus === "no_face"
                              ? "text-amber-300"
                              : "text-emerald-300"
                          }`}
                        >
                          {preExamFaceStatus === "single_face"
                            ? "Rosto OK"
                            : preExamFaceStatus === "multiple_faces"
                            ? "Vários rostos"
                            : preExamFaceStatus === "no_face"
                            ? "Ajustar rosto"
                            : `${photoCount} captura(s)`}
                        </span>
                      </div>
                    </>
                  ) : cameraStatus === "denied" ? (
                    <div className="text-center px-6 space-y-2">
                      <div className="w-12 h-12 rounded-full bg-destructive/15 flex items-center justify-center mx-auto">
                        <CameraOff className="h-6 w-6 text-red-400" />
                      </div>
                      <p className="text-red-400 font-medium text-sm">Câmara bloqueada</p>
                      <p className="text-xs text-slate-400 max-w-xs mx-auto">
                        {cameraMessage || "Permite o acesso à câmara no navegador para avançar."}
                      </p>
                    </div>
                  ) : cameraStatus === "checking" ? (
                    <div className="text-center space-y-2">
                      <Camera className="h-10 w-10 text-slate-400 mx-auto animate-pulse" />
                      <p className="text-slate-300 text-sm font-medium">A iniciar câmara...</p>
                    </div>
                  ) : (
                    <div className="text-center space-y-2 px-6">
                      <Eye className="h-10 w-10 text-slate-400 mx-auto" />
                      <p className="text-slate-300 text-sm font-medium">Clica em &quot;Permitir Câmara&quot; para validar o vídeo</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Painel de Regras & Estado */}
              <div className="lg:col-span-5 space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-border bg-muted/40 p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Câmara</p>
                    <p className={`mt-1 text-xs font-bold ${cameraStatus === "granted" ? "text-emerald-600 dark:text-emerald-400" : cameraStatus === "denied" ? "text-destructive" : "text-foreground"}`}>
                      {cameraStatus === "granted" ? "Pronta" : cameraStatus === "denied" ? "Bloqueada" : cameraStatus === "checking" ? "A ligar" : "Em espera"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/40 p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Capturas</p>
                    <p className="mt-1 text-xs font-bold text-foreground">A cada {photoIntervalSeconds}s</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/40 p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Saídas Aba</p>
                    <p className="mt-1 text-xs font-bold text-foreground">Máx. {maxTabSwitches}</p>
                  </div>
                </div>

                {isRetakeAuthorized && !isResumedSession && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-foreground">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">Repetição Autorizada</p>
                    <p className="mt-0.5 text-muted-foreground">
                      O docente ou administrador libertou uma nova tentativa para esta avaliação.
                    </p>
                  </div>
                )}

                {isResumedSession && (
                  <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-foreground">
                    <p className="font-semibold">Sessão em curso detetada</p>
                    <p className="mt-0.5 text-muted-foreground">
                      As tuas respostas guardadas e o tempo restante foram preservados.
                    </p>
                  </div>
                )}

                <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-heading font-semibold text-foreground">
                    <Shield className="h-4 w-4 text-primary shrink-0" /> Condições de Supervisão
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1.5 leading-relaxed">
                    {isFieldwork ? (
                      <>
                        <li>• Podes descarregar o enunciado e selecionar o PDF do teu computador sem penalização.</li>
                        <li>• A câmara continua ativa para validar a tua identidade durante a entrega.</li>
                      </>
                    ) : (
                      <>
                        <li>• Mantém este separador ativo durante toda a avaliação.</li>
                        <li>• As respostas são gravadas automaticamente como rascunho.</li>
                        <li>• A câmara regista fotogramas periódicos para validação docente.</li>
                      </>
                    )}
                    {!isFieldwork && totalPoints > 0 && (
                      <li>• Pontuação máxima prevista: <strong className="text-foreground">{totalPoints} pontos</strong>.</li>
                    )}
                  </ul>
                </div>

                {cameraStatus === "denied" && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                    <p className="font-semibold">Permissão pendente no navegador</p>
                    <p className="mt-0.5 opacity-90">Clica no botão abaixo e autoriza a câmara na barra de endereço.</p>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  {cameraStatus === "idle" || cameraStatus === "denied" ? (
                    <Button className="w-full gap-2 gradient-primary text-white font-medium h-11 text-sm shadow-card hover:opacity-95" onClick={startCamera}>
                      <Camera className="h-4 w-4" />
                      {cameraStatus === "denied" ? "Solicitar Câmara Novamente" : "Permitir Câmara no Navegador"}
                    </Button>
                  ) : cameraStatus === "checking" ? (
                    <Button className="w-full h-11 text-sm font-medium" disabled>
                      <Camera className="h-4 w-4 animate-spin mr-2" /> A solicitar permissão...
                    </Button>
                  ) : (
                    <>
                      <Button className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold h-11 text-sm shadow-card" onClick={handleStartExam}>
                        <CheckCircle2 className="h-4 w-4" /> {isResumedSession ? "Retomar Avaliação" : "Iniciar Avaliação"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full text-xs text-muted-foreground"
                        onClick={runPreExamBiometricCheck}
                      >
                        Revalidar Enquadramento Facial
                      </Button>
                    </>
                  )}
                  <Button variant="outline" className="w-full text-muted-foreground h-10" onClick={() => navigate(-1)}>
                    Voltar
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ===== ECRÃS DE FIM =====
  if (terminated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <Card className="max-w-md w-full overflow-hidden rounded-2xl border border-border shadow-elevated bg-card">
          <div className="bg-destructive text-destructive-foreground p-6 text-center">
            <AlertTriangle className="h-12 w-12 mx-auto mb-2" />
            <h2 className="text-xl font-heading font-bold">Avaliação Encerrada</h2>
          </div>
          <CardContent className="p-6 text-center space-y-4">
            <p className="text-sm text-muted-foreground">
              Excedeste o limite de saídas da aba ({tabSwitches}/{maxTabSwitches}) para <strong className="text-foreground">{testInfo?.title || "esta avaliação"}</strong>.
            </p>
            <Button className="w-full" onClick={() => navigate("/student/tests")}>Voltar às Avaliações</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <Card className="max-w-md w-full overflow-hidden rounded-2xl border border-border shadow-elevated bg-card">
          <div className="gradient-hero text-white p-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-300" />
            </div>
            <h2 className="text-xl font-heading font-bold">Avaliação Concluída!</h2>
            <p className="text-xs text-white/80 mt-1">{testInfo?.title || "Submissão registada"}</p>
          </div>
          <CardContent className="p-6 text-center space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              {submittedHasOpen
                ? "As tuas respostas foram submetidas com sucesso. As perguntas abertas serão corrigidas pelo docente."
                : "As tuas respostas foram submetidas e registadas com segurança."}
            </p>
            {!isFieldwork && (
              <div className="rounded-xl bg-muted/40 border border-border p-3 text-xs text-muted-foreground">
                Questões respondidas: <strong className="text-foreground">{answeredCount} de {questions.length}</strong>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => navigate("/student/tests")}>
                Voltar
              </Button>
              <Button className="flex-1 gradient-primary text-white" onClick={() => navigate("/student/results")}>
                Ver Resultados
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const q = questions[currentQ];

  // ===== ECRÃ DO EXAME =====
  return (
    <div className="min-h-screen bg-background text-foreground" style={{ userSelect: "none" }}>
      {showWarning && (
        <div className="fixed inset-0 z-50 bg-destructive/95 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="text-center text-white space-y-2 max-w-md">
            <AlertTriangle className="h-16 w-16 mx-auto mb-3 animate-bounce" />
            <h2 className="text-2xl sm:text-3xl font-heading font-bold">Saída de Separador Detetada</h2>
            <p className="text-base text-white/90">
              Registo de mudança de janela: <span className="font-mono font-bold">{tabSwitches}/{maxTabSwitches}</span>
            </p>
          </div>
        </div>
      )}

      {/* Barra superior institucional */}
      <header className="sticky top-0 z-30 gradient-hero text-white shadow-elevated">
        <div className="max-w-6xl mx-auto min-h-14 py-2.5 px-4 sm:px-6 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center font-heading font-bold text-xs shrink-0">
              UO
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-heading font-semibold text-sm truncate">{testInfo?.title || "Avaliação"}</span>
                <Badge className="bg-white/20 hover:bg-white/20 text-white border-0 text-[9px] hidden sm:inline-flex">
                  {isFieldwork ? "TRABALHO DE CAMPO" : "SUPERVISIONADA"}
                </Badge>
              </div>
              {(testInfo as any)?.subjects?.name && (
                <p className="text-[11px] text-white/75 truncate">{(testInfo as any).subjects.name}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {webcamActive && (
              <div className={`hidden md:flex items-center gap-1.5 rounded-full px-3 py-1 border border-white/15 ${cameraReady ? "bg-white/10" : "bg-red-500/25"}`}>
                <Camera className={`h-3.5 w-3.5 ${cameraReady ? "text-emerald-300" : "text-red-200"}`} />
                <span className="text-[11px] text-white/90">
                  {cameraReady ? (lastPhotoTime ? `Última captura: ${lastPhotoTime}` : "Câmara ativa") : "Indisponível"}
                </span>
              </div>
            )}
            <Badge className={`text-[10px] border-0 ${photoStatus === "saved" ? "bg-emerald-500/25 text-emerald-100" : photoStatus === "capturing" ? "bg-amber-500/25 text-amber-100" : "bg-white/15 text-white"}`}>
              {photoStatus === "saved" ? "Foto guardada" : photoStatus === "capturing" ? "A guardar..." : `${photoCount} foto(s)`}
            </Badge>
            {!isFieldwork && draftStatus !== "idle" && (
              <Badge className="text-[10px] border-0 bg-white/15 text-white/90 gap-1 hidden sm:inline-flex">
                <Save className="h-3 w-3" />
                {draftStatus === "saving" ? "A gravar..." : "Rascunho guardado"}
              </Badge>
            )}
            <div className="hidden sm:flex items-center bg-white/10 rounded-lg border border-white/15 p-0.5">
              <button
                type="button"
                title="Diminuir letra"
                onClick={() => setFontScale((prev) => (prev === "xlarge" ? "large" : "normal"))}
                className="px-2 py-0.5 text-[11px] font-semibold text-white/90 hover:bg-white/15 rounded"
              >
                A-
              </button>
              <button
                type="button"
                title="Aumentar letra"
                onClick={() => setFontScale((prev) => (prev === "normal" ? "large" : "xlarge"))}
                className="px-2 py-0.5 text-[11px] font-semibold text-white/90 hover:bg-white/15 rounded"
              >
                A+
              </button>
            </div>
            <button
              type="button"
              title={isFullscreen ? "Sair de ecrã inteiro" : "Ecrã inteiro"}
              onClick={toggleFullscreen}
              className="hidden sm:inline-flex items-center justify-center h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            {tabSwitches > 0 && !isFieldwork && (
              <Badge variant="destructive" className="text-[10px]">
                Saídas: {tabSwitches}/{maxTabSwitches}
              </Badge>
            )}
            <div className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 border ${timeLeft < 300 ? "bg-red-500/25 border-red-300/40 text-red-100 animate-pulse" : "bg-white/15 border-white/20 text-white"}`}>
              <Clock className="h-4 w-4" />
              <span className="font-mono text-sm font-bold">{formatTime(timeLeft)}</span>
            </div>
          </div>
        </div>

        {/* Barra de progresso */}
        <div className="bg-card/95 text-card-foreground border-b border-border px-4 sm:px-6 py-2.5">
          <div className="max-w-6xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {isFieldwork
                  ? "Submissão de Trabalho de Campo"
                  : `Questão ${currentQ + 1} de ${questions.length} · ${answeredCount} respondida(s)`}
              </span>
              <span className="font-semibold text-foreground">{progressPercent}% concluído</span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">
        <div className={`grid grid-cols-1 ${isFieldwork ? "" : "lg:grid-cols-12"} gap-6 items-start`}>
          {/* Coluna da questão / submissão */}
          <div className={isFieldwork ? "max-w-3xl mx-auto w-full" : "lg:col-span-8 space-y-5"}>
            {isFieldwork ? (
              <Card className="shadow-elevated border border-border bg-card rounded-2xl">
                <CardContent className="p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                      <Upload className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-heading font-semibold">Submissão do Trabalho de Campo</h3>
                      <p className="text-xs text-muted-foreground">Envia o teu ficheiro PDF para avaliação docente.</p>
                    </div>
                  </div>
                  {assessmentDocuments.length > 0 && (
                    <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground uppercase tracking-wider">
                        <FileText className="h-4 w-4 text-primary" /> Enunciados e Documentos
                      </div>
                      {assessmentDocuments.map((doc: any) => (
                        <a key={doc.id} href={doc.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-primary hover:underline underline-offset-2">
                          <FileText className="h-4 w-4" /> {doc.file_name}
                        </a>
                      ))}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="fieldwork-file" className="text-sm font-medium">PDF do trabalho</Label>
                    <Input
                      id="fieldwork-file"
                      type="file"
                      accept="application/pdf"
                      onClick={() => {
                        isFilePickerOpenRef.current = true;
                      }}
                      onChange={(e) => {
                        isFilePickerOpenRef.current = false;
                        setSubmissionFile(e.target.files?.[0] || null);
                      }}
                    />
                    {submissionFile && <p className="text-xs text-muted-foreground">Selecionado: {submissionFile.name}</p>}
                    {submissionMessage && <p className={`text-xs ${submissionMessage.includes("sucesso") ? "text-emerald-600 dark:text-emerald-400" : submissionMessage.includes("obrigatório") ? "text-destructive" : "text-muted-foreground"}`}>{submissionMessage}</p>}
                  </div>
                </CardContent>
              </Card>
            ) : q ? (
              <Card className="shadow-elevated border border-border bg-card rounded-2xl">
                <CardContent className="p-6 sm:p-7 space-y-5">
                  <div className="flex items-start justify-between gap-3 pb-4 border-b border-border">
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                        Questão {currentQ + 1} de {questions.length}
                      </span>
                      <h3 className={`${questionTextClass} font-heading font-semibold text-foreground leading-snug`}>
                        {getQuestionText(q)}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant={flaggedIds.includes(q.id) ? "default" : "outline"}
                        onClick={() => toggleFlagQuestion(q.id)}
                        className={`h-7 px-2 text-[10px] gap-1 ${
                          flaggedIds.includes(q.id)
                            ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-500"
                            : "text-muted-foreground"
                        }`}
                      >
                        <Flag className="h-3 w-3" />
                        {flaggedIds.includes(q.id) ? "Para rever" : "Rever"}
                      </Button>
                      <Badge variant="secondary" className="text-[10px]">
                        {isOpenEndedQuestion(q) ? "Pergunta Aberta" : "Múltipla Escolha"}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {getQuestionPoints(q)} pt
                      </Badge>
                    </div>
                  </div>

                  {/* Exibição de imagem associada à questão caso exista */}
                  {(q.image_url || q.image || q.media_url || q.photo_url || q.attachment_url) && (
                    <div className="rounded-xl overflow-hidden border border-border bg-muted/30 flex justify-center p-2">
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
                    <div className="space-y-2.5">
                      <Label htmlFor={`open-answer-${q.id}`} className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <AlignLeft className="h-3.5 w-3.5 text-primary" />
                        Escreve a tua resposta com clareza no campo abaixo:
                      </Label>
                      <Textarea
                        id={`open-answer-${q.id}`}
                        rows={7}
                        style={{ userSelect: "text" }}
                        className={`select-text ${optionTextClass} leading-relaxed rounded-xl border-border bg-background focus-visible:ring-primary`}
                        placeholder="Escreve a tua resposta detalhada aqui..."
                        value={answers[q.id] || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAnswers((prev) => ({ ...prev, [q.id]: val }));
                          scheduleOpenAnswerSave(q.id, val);
                        }}
                        onBlur={() => {
                          if (answers[q.id]?.trim()) {
                            persistSingleAnswer(q.id, answers[q.id], true);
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
                      persistSingleAnswer(q.id, v, false);
                      capturePhoto("resposta à pergunta");
                    }}>
                      <div className="space-y-3">
                        {q.question_options?.map((opt: any) => {
                          const isSelected = answers[q.id] === opt.id;
                          return (
                            <div
                              key={opt.id}
                              className={`flex items-center space-x-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                                isSelected
                                  ? "border-primary bg-primary/10 ring-1 ring-primary/25 shadow-card"
                                  : "border-border bg-card hover:bg-muted/50 hover:border-primary/40"
                              }`}
                            >
                              <RadioGroupItem value={opt.id} id={opt.id} />
                              <Label htmlFor={opt.id} className={`cursor-pointer flex-1 ${optionTextClass} leading-relaxed`}>
                                {getOptionText(opt)}
                              </Label>
                            </div>
                          );
                        })}
                      </div>
                    </RadioGroup>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card className="border border-border bg-card rounded-2xl">
                <CardContent className="p-8 text-center text-muted-foreground">Nenhuma questão encontrada.</CardContent>
              </Card>
            )}

            {/* Barra de navegação inferior */}
            <div className="flex items-center justify-between gap-3 pt-1">
              {isFieldwork ? (
                <div className="w-full flex justify-end">
                  <Button onClick={handleSubmit} className="gap-2 gradient-primary text-white px-6" disabled={submittingDocument}>
                    <Send className="h-4 w-4" /> {submittingDocument ? "A enviar..." : "Submeter PDF"}
                  </Button>
                </div>
              ) : (
                <>
                  <Button variant="outline" onClick={() => setCurrentQ(Math.max(0, currentQ - 1))} disabled={currentQ === 0}>
                    ← Anterior
                  </Button>
                  {currentQ === questions.length - 1 ? (
                    <Button onClick={() => setConfirmSubmitOpen(true)} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-6 shadow-card">
                      <Send className="h-4 w-4" /> Submeter Avaliação
                    </Button>
                  ) : (
                    <Button className="gradient-primary text-white px-6" onClick={() => setCurrentQ(Math.min(questions.length - 1, currentQ + 1))}>
                      Seguinte →
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Painel lateral de navegação de questões e supervisão por câmara */}
          {!isFieldwork && (
            <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-32">
              {questions.length > 0 && (
                <Card className="border border-border bg-card shadow-card rounded-2xl">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground">
                        Mapa de Questões
                      </h4>
                      <span className="text-xs font-medium text-foreground">
                        {answeredCount}/{questions.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-2">
                      {questions.map((qItem, i) => {
                        const isAnswered = typeof answers[qItem.id] === "string" && answers[qItem.id].trim() !== "";
                        const isCurrent = i === currentQ;
                        const isFlagged = flaggedIds.includes(qItem.id);
                        return (
                          <button
                            key={qItem.id || i}
                            type="button"
                            onClick={() => setCurrentQ(i)}
                            className={`relative h-9 rounded-xl text-xs font-semibold transition-all border ${
                              isCurrent
                                ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                : isAnswered
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25"
                                : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"
                            } ${isFlagged ? "ring-2 ring-amber-400/80" : ""}`}
                          >
                            {i + 1}
                            {isFlagged && (
                              <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500 border border-card" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border flex-wrap gap-1.5">
                      <span>● Atual</span>
                      <span className="text-emerald-600 dark:text-emerald-400">● Respondida</span>
                      <span className="text-amber-600 dark:text-amber-400">● Rever</span>
                    </div>
                    {answeredCount > 0 && currentQ < questions.length - 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full text-xs gap-1.5"
                        onClick={() => setConfirmSubmitOpen(true)}
                      >
                        <Send className="h-3.5 w-3.5" /> Rever e Submeter
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )}

              {webcamActive && (
                <Card className="border border-border bg-card shadow-card rounded-2xl overflow-hidden">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                        Supervisão Ativa
                      </span>
                      {faceMatchScore !== null && (
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            faceMatchStatus === "matched"
                              ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                              : faceMatchStatus === "warning"
                              ? "border-amber-500/40 text-amber-600 dark:text-amber-400"
                              : "border-destructive/40 text-destructive"
                          }`}
                        >
                          {faceMatchScore}% Match
                        </Badge>
                      )}
                    </div>

                    <div className={`relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-950 border-2 transition-colors ${motionLevel > 35 ? "border-amber-400" : "border-emerald-500/70"}`}>
                      <video ref={setVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                      <div className="absolute bottom-2 inset-x-2 flex items-center justify-between gap-2 bg-black/70 backdrop-blur-sm rounded-lg px-2.5 py-1 text-[10px] text-white">
                        <span className={motionLevel > 35 ? "text-amber-300" : "text-slate-200"}>{motionText}</span>
                        <span className="text-emerald-300 font-mono">{photoCount} foto(s)</span>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={photoStatus === "capturing"}
                      onClick={() => capturePhoto("captura manual do estudante", true)}
                      className="w-full h-8 text-xs gap-1.5"
                    >
                      {photoStatus === "capturing" ? (
                        <><Camera className="h-3.5 w-3.5 animate-pulse" /> A capturar...</>
                      ) : photoStatus === "saved" ? (
                        <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Foto registada</>
                      ) : (
                        <><Camera className="h-3.5 w-3.5" /> Tirar Foto Agora</>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              )}
            </aside>
          )}
        </div>
      </main>

      {/* Diálogo de Confirmação antes de Submeter */}
      <AlertDialog open={confirmSubmitOpen} onOpenChange={setConfirmSubmitOpen}>
        <AlertDialogContent className="rounded-2xl border border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading">Confirmar Submissão da Avaliação</AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-muted-foreground">
              Respondeste a <strong className="text-foreground">{checklist.answeredCount} de {checklist.total}</strong> questões.
              Após a submissão não poderás alterar as respostas.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {(checklist.unansweredCount > 0 || checklist.flaggedNumbers.length > 0) && (
            <div className="space-y-3 text-xs">
              {checklist.unansweredCount > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    Questões por responder ({checklist.unansweredCount}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {checklist.unansweredNumbers.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setCurrentQ(num - 1);
                          setConfirmSubmitOpen(false);
                        }}
                        className="px-2 py-0.5 rounded-md bg-background border border-amber-500/30 font-semibold text-foreground hover:bg-muted"
                      >
                        Q{num}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {checklist.flaggedNumbers.length > 0 && (
                <div className="rounded-xl border border-primary/25 bg-primary/10 p-3 space-y-2">
                  <p className="font-semibold text-foreground">
                    Marcadas para revisão ({checklist.flaggedNumbers.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {checklist.flaggedNumbers.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setCurrentQ(num - 1);
                          setConfirmSubmitOpen(false);
                        }}
                        className="px-2 py-0.5 rounded-md bg-background border border-primary/30 font-semibold text-foreground hover:bg-muted"
                      >
                        Q{num}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>Continuar a Rever</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => {
                setConfirmSubmitOpen(false);
                handleSubmit();
              }}
            >
              Confirmar e Submeter
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}