import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Paperclip,
  Send,
  WifiOff,
} from "lucide-react";
import { ClassSessionRecord } from "@/lib/classService";
import {
  ALTERNATIVE_ACTIVITY_TYPE_LABELS,
  ATTENDANCE_STATUS_META,
  AlternativeActivityRow,
  AttendanceJustificationRow,
  ClassAttendanceRow,
  JUSTIFICATION_REASON_LABELS,
  fetchAttendancePolicies,
  getPrivateAttachmentSignedUrl,
  submitAlternativeActivityResponse,
  submitAttendanceJustification,
} from "@/lib/attendanceService";
import {
  calculateAttendanceMetrics,
  resolveEffectiveAttendancePolicy,
} from "@/lib/attendanceGrading";
import { formatMaputoDate, formatMaputoTime } from "@/lib/dateTimeMaputo";
import { toast } from "sonner";

interface StudentAttendancePanelProps {
  sessions: ClassSessionRecord[];
}

export function StudentAttendancePanel({ sessions }: StudentAttendancePanelProps) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [reasonCategory, setReasonCategory] =
    useState<AttendanceJustificationRow["reason_category"]>("sem_internet");
  const [connectivityDescription, setConnectivityDescription] = useState("");
  const [requestsAlternative, setRequestsAlternative] = useState(true);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [submittingJust, setSubmittingJust] = useState(false);

  const [activityResponseMap, setActivityResponseMap] = useState<Record<string, string>>({});
  const [activityFileMap, setActivityFileMap] = useState<Record<string, File | null>>({});
  const [submittingActId, setSubmittingActId] = useState<string | null>(null);

  const { data: attendanceData, isLoading } = useQuery({
    queryKey: ["student-attendance-panel", user?.id],
    queryFn: async () => {
      const [{ data: att }, { data: just }, { data: alts }, policies] = await Promise.all([
        (supabase as any)
          .from("class_attendance")
          .select("*")
          .eq("student_id", user!.id)
          .order("updated_at", { ascending: false }),
        (supabase as any)
          .from("attendance_justifications")
          .select("*")
          .eq("student_id", user!.id)
          .order("created_at", { ascending: false }),
        (supabase as any)
          .from("alternative_activities")
          .select("*")
          .eq("student_id", user!.id)
          .order("created_at", { ascending: false }),
        fetchAttendancePolicies(),
      ]);

      return {
        attendance: (att || []) as ClassAttendanceRow[],
        justifications: (just || []) as AttendanceJustificationRow[],
        alternatives: (alts || []) as AlternativeActivityRow[],
        policies,
      };
    },
    enabled: !!user?.id,
  });

  const summary = useMemo(() => {
    const records = attendanceData?.attendance || [];
    const policy = resolveEffectiveAttendancePolicy(attendanceData?.policies, {});
    const metrics = calculateAttendanceMetrics(sessions, records, policy);
    const justifications = attendanceData?.justifications || [];
    const pendingJustifications = justifications.filter((j) => j.status === "pending").length;
    const approvedJustifications = justifications.filter((j) => j.status === "approved").length;
    const alternatives = attendanceData?.alternatives || [];
    return {
      metrics,
      policy,
      pendingJustifications,
      approvedJustifications,
      alternatives,
      justifications,
      records,
    };
  }, [attendanceData, sessions]);

  const justifiableSessions = useMemo(() => {
    return sessions.filter((s) => s.status !== "cancelada");
  }, [sessions]);

  const handleSubmitJustification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !selectedSessionId || connectivityDescription.trim().length < 5) {
      toast.error("Seleciona a aula e descreve o motivo / falha de conectividade.");
      return;
    }

    const session = sessions.find((s) => s.id === selectedSessionId);
    if (!session) return;

    setSubmittingJust(true);
    try {
      await submitAttendanceJustification({
        classSessionId: session.id,
        subjectId: session.subject_id,
        studentId: user.id,
        reasonCategory,
        connectivityDescription,
        requestsAlternative,
        attachmentFile,
      });
      toast.success("Justificação enviada ao docente!");
      setConnectivityDescription("");
      setAttachmentFile(null);
      setSelectedSessionId("");
      qc.invalidateQueries({ queryKey: ["student-attendance-panel", user.id] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar justificação.");
    } finally {
      setSubmittingJust(false);
    }
  };

  const handleSubmitAlternative = async (act: AlternativeActivityRow) => {
    if (!user?.id) return;
    const text = activityResponseMap[act.id] || "";
    const file = activityFileMap[act.id] || null;
    if (!text.trim() && !file) {
      toast.error("Escreve a resposta ou anexa um comprovativo da actividade.");
      return;
    }

    setSubmittingActId(act.id);
    try {
      await submitAlternativeActivityResponse({
        activityId: act.id,
        studentId: user.id,
        submissionText: text,
        attachmentFile: file,
      });
      toast.success("Actividade alternativa submetida para validação docente!");
      qc.invalidateQueries({ queryKey: ["student-attendance-panel", user.id] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao submeter actividade.");
    } finally {
      setSubmittingActId(null);
    }
  };

  const openPrivateAttachment = async (path?: string | null) => {
    if (!path) return;
    const url = await getPrivateAttachmentSignedUrl(path);
    if (!url) {
      toast.error("Não foi possível abrir o ficheiro privado.");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          A carregar dados de assiduidade...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Métricas gerais de assiduidade */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Presença</p>
            <p className="text-2xl font-heading font-bold text-primary">
              {summary.metrics.attendanceRatePercent}%
            </p>
            <p className="text-[10px] text-muted-foreground">
              {summary.metrics.applicableSessionsCount} aulas aplicáveis
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Nota Assiduidade</p>
            <p className="text-2xl font-heading font-bold text-emerald-600">
              {summary.metrics.attendanceScore !== null ? `${summary.metrics.attendanceScore}/20` : "—"}
            </p>
            <p className="text-[10px] text-muted-foreground">
              Peso padrão: {Math.round(summary.policy.attendance_weight * 100)}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Presenças / Parciais</p>
            <p className="text-2xl font-heading font-bold">
              {summary.metrics.presentCount + summary.metrics.lateCount}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {summary.metrics.partialCount} parc.
              </span>
            </p>
            <p className="text-[10px] text-muted-foreground">
              Ausências: {summary.metrics.absentCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Justificações</p>
            <p className="text-2xl font-heading font-bold">
              {summary.approvedJustifications}{" "}
              <span className="text-xs font-normal text-amber-600">
                ({summary.pendingJustifications} pend.)
              </span>
            </p>
            <p className="text-[10px] text-muted-foreground">Aprovadas / Pendentes</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Act. Alternativas</p>
            <p className="text-2xl font-heading font-bold text-teal-600">
              {summary.alternatives.length}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {summary.metrics.recoveredCount} recuperada(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Aviso de regra de presença real */}
      {summary.metrics.pendingConfirmationCount > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            Tens <strong>{summary.metrics.pendingConfirmationCount}</strong> acesso(s) registado(s) a aguardar
            confirmação de participação pelo docente.
          </span>
        </div>
      )}

      {/* Formulário de Justificação de Ausência / Conectividade */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-primary" />
            Justificar Ausência ou Falha de Internet
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmitJustification} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Aula *</Label>
                <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecionar aula..." />
                  </SelectTrigger>
                  <SelectContent>
                    {justifiableSessions.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.title} · {s.subject_name} ({formatMaputoDate(s.starts_at)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Motivo *</Label>
                <Select value={reasonCategory} onValueChange={(v) => setReasonCategory(v as any)}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(JUSTIFICATION_REASON_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs">Descrição do problema de conectividade ou motivo *</Label>
              <Textarea
                rows={2}
                value={connectivityDescription}
                onChange={(e) => setConnectivityDescription(e.target.value)}
                placeholder="Ex: Sem sinal de dados móveis / corte de energia na zona durante o horário da aula..."
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <Label className="text-xs">Comprovativo privado (opcional)</Label>
                <Input
                  type="file"
                  className="h-9 text-xs"
                  onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                />
              </div>
              <div className="flex items-center justify-between border rounded-lg p-2.5">
                <Label htmlFor="req-alt-act" className="text-xs">
                  Solicitar actividade alternativa de compensação
                </Label>
                <Switch
                  id="req-alt-act"
                  checked={requestsAlternative}
                  onCheckedChange={setRequestsAlternative}
                />
              </div>
            </div>

            <Button type="submit" size="sm" disabled={submittingJust} className="gap-1.5">
              {submittingJust ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Submeter Justificação
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Actividades Alternativas Atribuídas */}
      {summary.alternatives.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-teal-600" />
              Actividades Alternativas de Compensação
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {summary.alternatives.map((act) => {
              const sess = sessions.find((s) => s.id === act.class_session_id);
              const canSubmit = act.status === "assigned" || act.status === "rejected";
              return (
                <div key={act.id} className="p-3.5 rounded-lg border space-y-2.5 bg-background">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{act.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {sess?.subject_name || ""} · {ALTERNATIVE_ACTIVITY_TYPE_LABELS[act.activity_type]}
                        {act.due_at ? ` · Prazo: ${formatMaputoDate(act.due_at)}` : ""}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        act.status === "approved"
                          ? "bg-emerald-500/15 text-emerald-700"
                          : act.status === "submitted"
                          ? "bg-blue-500/15 text-blue-700"
                          : act.status === "rejected"
                          ? "bg-destructive/15 text-destructive"
                          : "bg-amber-500/15 text-amber-700"
                      }`}
                    >
                      {act.status === "approved"
                        ? "Aprovada e Contabilizada"
                        : act.status === "submitted"
                        ? "Aguardando Avaliação"
                        : act.status === "rejected"
                        ? "Devolvida"
                        : "Por Submeter"}
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground">{act.description}</p>
                  {act.evaluation_criteria && (
                    <p className="text-[11px] text-primary">
                      <strong>Critérios:</strong> {act.evaluation_criteria}
                    </p>
                  )}

                  {canSubmit && (
                    <div className="space-y-2 pt-2 border-t">
                      <Textarea
                        rows={2}
                        className="text-xs"
                        placeholder="Escreve aqui a tua reflexão/resposta..."
                        value={activityResponseMap[act.id] ?? act.submission_text ?? ""}
                        onChange={(e) =>
                          setActivityResponseMap((prev) => ({ ...prev, [act.id]: e.target.value }))
                        }
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Input
                          type="file"
                          className="max-w-xs h-8 text-xs"
                          onChange={(e) =>
                            setActivityFileMap((prev) => ({
                              ...prev,
                              [act.id]: e.target.files?.[0] || null,
                            }))
                          }
                        />
                        <Button
                          size="sm"
                          className="h-8 text-xs gap-1"
                          disabled={submittingActId === act.id}
                          onClick={() => handleSubmitAlternative(act)}
                        >
                          {submittingActId === act.id && <Loader2 className="h-3 w-3 animate-spin" />}
                          Enviar Actividade
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Lista de Justificações & Histórico de Presenças */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">As Minhas Justificações</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {summary.justifications.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma justificação submetida ainda.</p>
            ) : (
              summary.justifications.map((j) => {
                const sess = sessions.find((s) => s.id === j.class_session_id);
                return (
                  <div key={j.id} className="p-3 rounded-lg border space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{sess?.title || "Aula"}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {j.status === "approved" ? "Aprovada" : j.status === "rejected" ? "Rejeitada" : "Pendente"}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{JUSTIFICATION_REASON_LABELS[j.reason_category]}</p>
                    <p>{j.connectivity_description}</p>
                    {j.reviewer_notes && (
                      <p className="text-primary">
                        <strong>Parecer:</strong> {j.reviewer_notes}
                      </p>
                    )}
                    {j.attachment_path && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[11px] gap-1"
                        onClick={() => openPrivateAttachment(j.attachment_path)}
                      >
                        <Paperclip className="h-3 w-3" /> Ver comprovativo
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              Histórico de Presenças nas Aulas
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {summary.records.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum registo de presença lançado ainda.</p>
            ) : (
              summary.records.map((r) => {
                const sess = sessions.find((s) => s.id === r.class_session_id);
                const meta = ATTENDANCE_STATUS_META[r.status] || ATTENDANCE_STATUS_META.absent;
                return (
                  <div key={r.id} className="p-3 rounded-lg border flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold">{sess?.title || "Aula Síncrona"}</p>
                      <p className="text-muted-foreground">
                        {sess?.subject_name || ""}
                        {sess ? ` · ${formatMaputoDate(sess.starts_at)} ${formatMaputoTime(sess.starts_at)}` : ""}
                      </p>
                      {r.duration_minutes ? (
                        <p className="text-[11px] text-muted-foreground">Duração: {r.duration_minutes} min</p>
                      ) : null}
                    </div>
                    <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                      {r.verification_source === "pending_join_click" ? "Aguarda confirmação" : meta.label}
                    </Badge>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
