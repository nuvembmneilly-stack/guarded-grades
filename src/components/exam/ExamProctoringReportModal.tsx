import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Clock,
  User,
  Camera,
  FileText,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Eye,
  Download,
  Info,
  Users,
  LogOut,
  ArrowLeftRight,
  Copy,
  Clipboard,
  Monitor,
  Globe,
  RotateCcw,
} from "lucide-react";
import {
  PROCTORING_EVENT_TYPES,
  ProctoringEventType,
  NormalizedProctoringEvent,
  calculateSuspicionIndex,
  filterAndNormalizeProctoringEvents,
  parseActivityDetails,
} from "@/lib/proctoringEvents";
import { authorizeStudentRetake } from "@/lib/assessmentRetakeService";
import { useToast } from "@/hooks/use-toast";

interface ExamProctoringReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  testId: string;
  studentName?: string;
  testTitle?: string;
  onRetakeAuthorized?: () => void;
}

export function ExamProctoringReportModal({
  open,
  onOpenChange,
  studentId,
  testId,
  studentName = "Estudante",
  testTitle = "Avaliação",
  onRetakeAuthorized,
}: ExamProctoringReportModalProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<NormalizedProctoringEvent[]>([]);
  const [previousEvents, setPreviousEvents] = useState<NormalizedProctoringEvent[]>([]);
  const [includePreviousAttempts, setIncludePreviousAttempts] = useState(false);
  const [photos, setPhotos] = useState<any[]>([]);
  const [referencePhotoUrl, setReferencePhotoUrl] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<"approved" | "requires_info" | "invalidated" | null>(null);
  const [professorNotes, setProfessorNotes] = useState("");
  const [savingVerdict, setSavingVerdict] = useState(false);
  const [authorizingRetake, setAuthorizingRetake] = useState(false);
  const [savedVerdict, setSavedVerdict] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !studentId || !testId) return;

    async function loadData() {
      setLoading(true);
      setEvents([]);
      setPreviousEvents([]);
      setIncludePreviousAttempts(false);
      setVerdict(null);
      setProfessorNotes("");
      setSavedVerdict(null);
      try {
        // 1. Buscar Perfil, Registo da Tentativa, Logs de Atividade e Fotos em paralelo
        const [profileRes, existingResultRes, logsRes, examPhotosRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("full_name, reference_photo_url, avatar_url")
            .eq("id", studentId)
            .single(),
          (supabase as any)
            .from("exam_results")
            .select("status, started_at, finished_at, tab_switches, score, max_score")
            .eq("student_id", studentId)
            .eq("test_id", testId)
            .maybeSingle(),
          (supabase as any)
            .from("activity_logs")
            .select("*")
            .eq("user_id", studentId)
            .order("created_at", { ascending: false })
            .limit(500),
          (supabase as any)
            .from("exam_photos")
            .select("*")
            .eq("student_id", studentId)
            .eq("test_id", testId)
            .order("captured_at", { ascending: false }),
        ]);

        const profile = profileRes.data;
        const existingResult = existingResultRes.data;
        const logs = logsRes.data;
        const examPhotos = examPhotosRes.data;

        setReferencePhotoUrl((profile as any)?.reference_photo_url || profile?.avatar_url || null);

        // 2. Filtrar eventos estritamente para esta avaliação e tentativa atual, removendo falsos positivos e duplicados
        const { events: currentSessionEvents, previousEvents: olderEvents } =
          filterAndNormalizeProctoringEvents(logs || [], testId, {
            sessionStartedAt: existingResult?.started_at || null,
          });

        setEvents(currentSessionEvents);
        setPreviousEvents(olderEvents);

        // 3. Fotos de Exame (priorizar capturas da tentativa atual se existirem)
        const allPhotos = examPhotos || [];
        if (existingResult?.started_at && allPhotos.length > 0) {
          const startMs = new Date(existingResult.started_at).getTime() - 5000;
          const currentPhotos = allPhotos.filter((p: any) => {
            const capMs = p.captured_at ? new Date(p.captured_at).getTime() : NaN;
            return !Number.isFinite(capMs) || capMs >= startMs;
          });
          setPhotos(currentPhotos.length > 0 ? currentPhotos : allPhotos);
        } else {
          setPhotos(allPhotos);
        }

        // 4. Buscar avaliação / parecer prévio
        const localKey = `verdict_${studentId}_${testId}`;
        const localStored = window.localStorage.getItem(localKey);
        if (localStored) {
          try {
            const parsed = JSON.parse(localStored);
            if (parsed.verdict) {
              setVerdict(parsed.verdict);
              setSavedVerdict(parsed.verdict);
            }
            if (parsed.notes) setProfessorNotes(parsed.notes);
          } catch {}
        } else {
          // Buscar parecer nos logs de atividade
          const verdictLog = (logs || []).find((l: any) => {
            const d = parseActivityDetails(l.details);
            return l.action === "teacher_verdict_submitted" && d.test_id === testId;
          });
          const verdictDetails = verdictLog ? parseActivityDetails(verdictLog.details) : null;
          if (verdictDetails?.verdict) {
            setVerdict(verdictDetails.verdict);
            setSavedVerdict(verdictDetails.verdict);
            if (verdictDetails.notes) setProfessorNotes(verdictDetails.notes);
          } else if (existingResult?.status) {
            if (existingResult.status === "invalidated") setVerdict("invalidated");
            else if (existingResult.status === "requires_info") setVerdict("requires_info");
            else if (existingResult.status === "approved" || existingResult.status === "completed") setVerdict("approved");
          }
        }
      } catch (err) {
        console.error("Erro ao carregar relatório de proctoring:", err);
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [open, studentId, testId]);

  const displayedEvents = includePreviousAttempts ? [...events, ...previousEvents] : events;
  const suspicion = calculateSuspicionIndex(displayedEvents);

  const handleSaveVerdict = async () => {
    if (!verdict) {
      toast({
        title: "Selecione uma decisão",
        description: "Por favor selecione Aprovado, Requer Esclarecimento ou Anular Prova antes de guardar.",
        variant: "destructive",
      });
      return;
    }
    setSavingVerdict(true);
    try {
      const nowIso = new Date().toISOString();
      const localKey = `verdict_${studentId}_${testId}`;

      // 1. Guardar SEMPRE no localStorage primeiro — garante persistência mesmo se BD falhar
      window.localStorage.setItem(localKey, JSON.stringify({
        verdict,
        notes: professorNotes,
        timestamp: nowIso,
      }));

      // 2. Registar decisão em activity_logs (apenas colunas disponíveis: action, details, user_id)
      const logResult = await (supabase as any).from("activity_logs").insert({
        user_id: studentId,
        action: "teacher_verdict_submitted",
        details: {
          student_id: studentId,
          test_id: testId,
          verdict,
          notes: professorNotes,
          timestamp: nowIso,
        },
      });
      if (logResult.error) {
        console.warn("Aviso activity_logs:", logResult.error.message);
        // Não lançar — o localStorage já tem a decisão guardada
      }

      // 3. Atualizar exam_results — só a coluna "status" que existe na BD
      // Tentamos .update(); se nenhuma linha for afetada, fazemos .insert() do registo mínimo
      const updateResult = await (supabase as any)
        .from("exam_results")
        .update({ status: verdict })
        .eq("student_id", studentId)
        .eq("test_id", testId)
        .select("id");

      if (updateResult.error) {
        console.warn("Aviso exam_results update:", updateResult.error.message);
      } else if (!updateResult.data || updateResult.data.length === 0) {
        // Nenhuma linha encontrada — inserir registo novo com campos obrigatórios
        const insertResult = await (supabase as any).from("exam_results").insert({
          student_id: studentId,
          test_id: testId,
          status: verdict,
          started_at: nowIso,
        });
        if (insertResult.error) {
          console.warn("Aviso exam_results insert:", insertResult.error.message);
        }
      }

      const verdictLabels: Record<string, string> = {
        approved: "Aprovado (Sem Violação)",
        requires_info: "Requer Esclarecimento do Estudante",
        invalidated: "Prova Anulada com Justificativa",
      };

      setSavedVerdict(verdict);
      toast({
        title: " Parecer Guardado",
        description: `${verdictLabels[verdict] ?? verdict}`,
      });
    } catch (err: any) {
      console.error("Erro ao guardar parecer:", err);
      toast({
        title: "Erro ao guardar parecer",
        description: err?.message || "Não foi possível guardar o parecer.",
        variant: "destructive",
      });
    } finally {
      setSavingVerdict(false);
    }
  };

  const handleAuthorizeRetake = async () => {
    setAuthorizingRetake(true);
    try {
      await authorizeStudentRetake({
        studentId,
        testId,
        reason: professorNotes?.trim() || "Repetição autorizada pelo relatório de análise humana",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${testTitle}" e foi notificado.`,
      });
      onRetakeAuthorized?.();
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Erro ao autorizar repetição",
        description: err?.message || "Não foi possível libertar nova tentativa.",
        variant: "destructive",
      });
    } finally {
      setAuthorizingRetake(false);
    }
  };

  // Contadores por tipo de evento
  const countByType = (type: ProctoringEventType) =>
    displayedEvents.filter((e) => e.event_type === type).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0 rounded-2xl bg-card text-card-foreground border border-border">
        {/* Header */}
        <div className="gradient-hero text-white p-6 rounded-t-2xl space-y-3 relative">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white font-bold text-sm">
                UO
              </div>
              <div>
                <DialogTitle className="text-xl font-bold text-white">Relatório de Avaliação & Eventos</DialogTitle>
                <DialogDescription className="text-xs text-white/80">Análise Humana Requerida pelo Professor</DialogDescription>
              </div>
            </div>
            <Badge className={`text-xs px-3 py-1 font-bold border ${suspicion.badgeBg}`}>
              Índice de Suspeição: {suspicion.score}% ({suspicion.level})
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-white/80 pt-2 border-t border-white/15">
            <span className="flex items-center gap-1 font-medium text-white">
              <User className="w-3.5 h-3.5 text-white" /> {studentName}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-white/75" /> {testTitle}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-white/75" /> {displayedEvents.length} eventos registados
            </span>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Banner Humano Integrativo */}
          <div className="bg-primary/10 border border-primary/25 rounded-xl p-4 flex items-start gap-3 text-xs text-foreground leading-relaxed">
            <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold text-foreground block text-sm mb-0.5">
                Princípio da Avaliação Humana
              </strong>
              <span className="text-muted-foreground">
                A plataforma UniOnline não emite declarações automáticas de "fraude confirmada". O Índice de Suspeição e a linha do tempo reúnem os factos tecnológicos para apoio à análise pedagógica e julgamento consciente do professor.
              </span>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-muted-foreground text-sm animate-pulse space-y-2">
              <div className="w-8 h-8 rounded-full bg-muted mx-auto" />
              <p>A carregar registos e fotogramas de segurança...</p>
            </div>
          ) : (
            <>
              {/* Medidor do Índice de Suspeição */}
              <div className="bg-muted/40 border border-border rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className={`w-5 h-5 ${suspicion.color}`} />
                    <span className="text-sm font-bold text-foreground">
                      Índice de Suspeição de Eventos: <span className={suspicion.color}>{suspicion.score}%</span>
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">
                    Nível: {suspicion.level}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-muted h-3 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      suspicion.score >= 60
                        ? "bg-red-600"
                        : suspicion.score >= 30
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                    style={{ width: `${suspicion.score}%` }}
                  />
                </div>

                {/* Grelha de Indicadores */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-center text-xs">
                  <div className="bg-card p-2.5 rounded-lg border border-border">
                    <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Mudanças de Separador</span>
                    <span className="text-base font-bold text-foreground">{countByType("mudanca_separador")}</span>
                  </div>
                  <div className="bg-card p-2.5 rounded-lg border border-border">
                    <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Sem Rosto Detetado</span>
                    <span className="text-base font-bold text-amber-600 dark:text-amber-400">{countByType("rosto_desaparecido")}</span>
                  </div>
                  <div className="bg-card p-2.5 rounded-lg border border-border">
                    <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Vários Rostos</span>
                    <span className="text-base font-bold text-destructive">{countByType("varios_rostos")}</span>
                  </div>
                  <div className="bg-card p-2.5 rounded-lg border border-border">
                    <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Tentativas Cópia/Cola</span>
                    <span className="text-base font-bold text-foreground">
                      {countByType("tentativa_copia") + countByType("tentativa_cola")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Comparação Facial (Perfil vs Prova) */}
              <div className="border border-border rounded-xl p-4 bg-muted/60 text-foreground space-y-3">
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                  <Camera className="w-4 h-4 text-primary" /> Validação Visual de Identidade
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="space-y-1.5 text-center">
                    <span className="text-[11px] font-semibold text-muted-foreground block">Foto de Referência (Perfil Oficial)</span>
                    <div className="h-44 rounded-lg bg-slate-950/90 border border-border flex items-center justify-center overflow-hidden">
                      {referencePhotoUrl ? (
                        <img src={referencePhotoUrl} alt="Foto de Referência" className="h-full w-full object-contain" />
                      ) : (
                        <div className="text-slate-400 text-xs p-4 text-center">Sem foto de referência registada no perfil</div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-center">
                    <span className="text-[11px] font-semibold text-muted-foreground block">Última Captura durante o Exame</span>
                    <div className="h-44 rounded-lg bg-slate-950/90 border border-border flex items-center justify-center overflow-hidden">
                      {photos.length > 0 ? (
                        <img src={photos[0].photo_url} alt="Captura do Exame" className="h-full w-full object-contain" />
                      ) : (
                        <div className="text-slate-400 text-xs p-4 text-center">Nenhuma foto registada durante a prova</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Linha do Tempo de Eventos Cronológicos */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Clock className="w-4 h-4 text-primary" /> Linha do Tempo de Eventos Suspeitos ({displayedEvents.length})
                  </h3>
                  {previousEvents.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-[11px] text-muted-foreground hover:text-foreground"
                      onClick={() => setIncludePreviousAttempts((prev) => !prev)}
                    >
                      {includePreviousAttempts
                        ? "Mostrar apenas tentativa atual"
                        : `Incluir ${previousEvents.length} evento(s) de tentativas anteriores`}
                    </Button>
                  )}
                </div>

                {displayedEvents.length === 0 ? (
                  <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 rounded-xl p-6 text-center text-xs space-y-1">
                    <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-600 dark:text-emerald-400 mb-1" />
                    <p className="font-bold text-sm">Nenhum evento suspeito registado</p>
                    <p className="text-emerald-700/90 dark:text-emerald-300/90">O estudante concluiu a avaliação sem saídas de aba, cópias ou anomalias na câmera.</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {displayedEvents.map((ev, index) => (
                      <div
                        key={ev.id || index}
                        className="bg-card border border-border rounded-xl p-3.5 flex items-start justify-between gap-3 hover:border-primary/40 transition-colors shadow-2xs"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="p-2 rounded-lg bg-muted text-muted-foreground shrink-0">
                            {ev.event_type === "rosto_desaparecido" ? <Camera className="w-4 h-4" /> :
                             ev.event_type === "varios_rostos" ? <Users className="w-4 h-4" /> :
                             ev.event_type === "pagina_abandonada" ? <LogOut className="w-4 h-4" /> :
                             ev.event_type === "mudanca_separador" ? <ArrowLeftRight className="w-4 h-4" /> :
                             ev.event_type === "tentativa_copia" ? <Copy className="w-4 h-4" /> :
                             ev.event_type === "tentativa_cola" ? <Clipboard className="w-4 h-4" /> :
                             ev.event_type === "saida_modo_exame" ? <Monitor className="w-4 h-4" /> :
                             <Globe className="w-4 h-4" />}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-foreground">{ev.title}</span>
                              <Badge
                                className={`text-[9px] px-1.5 py-0.2 ${
                                  ev.severity === "alto"
                                    ? "bg-destructive/15 text-destructive border-destructive/30"
                                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                }`}
                              >
                                {ev.severity.toUpperCase()}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">{ev.description}</p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[11px] font-mono text-muted-foreground block">
                            {new Date(ev.timestamp).toLocaleTimeString("pt-PT")}
                          </span>
                          {ev.photo_url && (
                            <button
                              onClick={() => setSelectedPhoto(ev.photo_url)}
                              className="text-[11px] text-primary font-semibold hover:underline flex items-center gap-1 mt-1 justify-end"
                            >
                              <Eye className="w-3 h-3" /> Ver Fotograma
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Parecer Humano do Professor */}
              <div className="bg-muted/40 border border-border rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" /> Parecer do Professor (Decisão Humana)
                  </h3>
                  {savedVerdict && (
                    <Badge className={`text-xs font-bold px-3 py-1 ${
                      savedVerdict === "invalidated" ? "bg-red-600 text-white" :
                      savedVerdict === "requires_info" ? "bg-amber-500 text-white" :
                      "bg-emerald-600 text-white"
                    }`}>
                      {savedVerdict === "invalidated" ? " Prova Anulada" :
                       savedVerdict === "requires_info" ? " Requer Esclarecimento" :
                       " Aprovado — Guardado"}
                    </Badge>
                  )}
                </div>

                <p className="text-xs text-muted-foreground">Selecione a decisão e clique em <strong className="text-foreground">Guardar Parecer</strong>. Esta acção é registada e pode ser alterada.</p>

                {/* Botões de seleção de parecer — completamente independentes */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Aprovado */}
                  <button
                    type="button"
                    onClick={() => setVerdict("approved")}
                    className={`p-4 rounded-xl border-2 cursor-pointer transition-all text-left w-full ${
                      verdict === "approved"
                        ? "bg-emerald-500/15 border-emerald-500 shadow-sm"
                        : "bg-card border-border hover:border-emerald-500/50 hover:bg-emerald-500/5"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <CheckCircle2 className={`w-5 h-5 ${ verdict === "approved" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground" }`} />
                      <span className={`text-sm font-bold ${ verdict === "approved" ? "text-emerald-700 dark:text-emerald-300" : "text-foreground" }`}>
                        Aprovado
                      </span>
                    </div>
                    <p className={`text-[10px] ${ verdict === "approved" ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground" }`}>
                      Sem violação académica detetada
                    </p>
                    {verdict === "approved" && (
                      <div className="mt-2 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/20 rounded-lg px-2 py-1 inline-block">✓ Selecionado</div>
                    )}
                  </button>

                  {/* Requer Esclarecimento */}
                  <button
                    type="button"
                    onClick={() => setVerdict("requires_info")}
                    className={`p-4 rounded-xl border-2 cursor-pointer transition-all text-left w-full ${
                      verdict === "requires_info"
                        ? "bg-amber-500/15 border-amber-500 shadow-sm"
                        : "bg-card border-border hover:border-amber-500/50 hover:bg-amber-500/5"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <HelpCircle className={`w-5 h-5 ${ verdict === "requires_info" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground" }`} />
                      <span className={`text-sm font-bold ${ verdict === "requires_info" ? "text-amber-700 dark:text-amber-300" : "text-foreground" }`}>
                        Requer Esclarecimento
                      </span>
                    </div>
                    <p className={`text-[10px] ${ verdict === "requires_info" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground" }`}>
                      Eventos suspeitos — auscultação necessária
                    </p>
                    {verdict === "requires_info" && (
                      <div className="mt-2 text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/20 rounded-lg px-2 py-1 inline-block">✓ Selecionado</div>
                    )}
                  </button>

                  {/* Anular Prova */}
                  <button
                    type="button"
                    onClick={() => setVerdict("invalidated")}
                    className={`p-4 rounded-xl border-2 cursor-pointer transition-all text-left w-full ${
                      verdict === "invalidated"
                        ? "bg-destructive/15 border-destructive shadow-sm"
                        : "bg-card border-border hover:border-destructive/50 hover:bg-destructive/5"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <XCircle className={`w-5 h-5 ${ verdict === "invalidated" ? "text-destructive" : "text-muted-foreground" }`} />
                      <span className={`text-sm font-bold ${ verdict === "invalidated" ? "text-destructive" : "text-foreground" }`}>
                        Anular Prova
                      </span>
                    </div>
                    <p className={`text-[10px] ${ verdict === "invalidated" ? "text-destructive" : "text-muted-foreground" }`}>
                      Violação confirmada — prova invalidada
                    </p>
                    {verdict === "invalidated" && (
                      <div className="mt-2 text-[10px] font-bold text-destructive bg-destructive/20 rounded-lg px-2 py-1 inline-block">✓ Selecionado</div>
                    )}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Observações / Justificação Pedagógica do Professor</label>
                  <Textarea
                    placeholder="Registe o parecer humano sobre os eventos observados nesta avaliação..."
                    value={professorNotes}
                    onChange={(e) => setProfessorNotes(e.target.value)}
                    rows={3}
                    className="text-xs bg-background text-foreground"
                  />
                </div>

                <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-border">
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                      Fechar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={handleAuthorizeRetake}
                      disabled={authorizingRetake || savingVerdict}
                      className="gap-1.5 text-xs"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${authorizingRetake ? "animate-spin" : ""}`} />
                      {authorizingRetake ? "A libertar..." : "Mandar Repetir Avaliação"}
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    onClick={handleSaveVerdict}
                    disabled={savingVerdict || !verdict}
                    className={`font-bold text-white ${
                      verdict === "invalidated" ? "bg-red-600 hover:bg-red-700" :
                      verdict === "requires_info" ? "bg-amber-500 hover:bg-amber-600" :
                      "bg-emerald-600 hover:bg-emerald-700"
                    } disabled:opacity-50`}
                  >
                    {savingVerdict ? "A guardar..." : (
                      verdict === "invalidated" ? " Confirmar Anulação da Prova" :
                      verdict === "requires_info" ? " Guardar — Requer Esclarecimento" :
                      verdict === "approved" ? " Confirmar Aprovação" :
                      "Selecione uma decisão acima"
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </DialogContent>

      {/* Lightbox para fotogramas */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setSelectedPhoto(null)}
        >
          <div className="relative max-w-2xl w-full bg-slate-900 rounded-2xl p-4 text-center space-y-4">
            <img src={selectedPhoto} alt="Fotograma do evento" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            <Button size="sm" variant="secondary" onClick={() => setSelectedPhoto(null)}>
              Fechar Imagem
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
