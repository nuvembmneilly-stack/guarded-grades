import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Paperclip,
  Plus,
  Save,
  UserCheck,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { ClassSessionRecord } from "@/lib/classService";
import {
  ALTERNATIVE_ACTIVITY_TYPE_LABELS,
  ATTENDANCE_STATUS_META,
  AlternativeActivityRow,
  AttendanceJustificationRow,
  ClassAttendanceRow,
  JUSTIFICATION_REASON_LABELS,
  assignAlternativeActivity,
  confirmStudentSessionAttendance,
  fetchAttendancePolicies,
  getPrivateAttachmentSignedUrl,
  importVideoconferenceCsvAttendance,
  reviewAlternativeActivity,
  reviewAttendanceJustification,
} from "@/lib/attendanceService";
import {
  AttendanceStatus,
  resolveEffectiveAttendancePolicy,
} from "@/lib/attendanceGrading";
import { parseVideoconferenceCsv } from "@/lib/attendanceCsvParser";
import { formatMaputoDate, formatMaputoTime } from "@/lib/dateTimeMaputo";
import { toast } from "sonner";

interface SessionAttendanceDialogProps {
  session: ClassSessionRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}

export function SessionAttendanceDialog({
  session,
  open,
  onOpenChange,
  onUpdated,
}: SessionAttendanceDialogProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [students, setStudents] = useState<Array<{ id: string; full_name: string; email: string }>>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, ClassAttendanceRow>>({});
  const [drafts, setDrafts] = useState<Record<string, { status: AttendanceStatus; duration: string; notes: string }>>({});
  const [justifications, setJustifications] = useState<AttendanceJustificationRow[]>([]);
  const [alternatives, setAlternatives] = useState<AlternativeActivityRow[]>([]);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  // CSV Import state
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);

  const csvPreview = useMemo(() => {
    if (!csvText.trim() || !session) return null;
    try {
      return {
        data: parseVideoconferenceCsv({
          csvText,
          students,
          sessionStartsAt: session.starts_at,
          sessionDurationMinutes: session.duration_minutes || 60,
        }),
        error: null as string | null,
      };
    } catch (err: any) {
      return {
        data: null,
        error: err?.message || "Formato CSV inválido.",
      };
    }
  }, [csvText, students, session]);

  const handleDownloadCsvTemplate = () => {
    const sampleRows = [
      ["Nome", "Email", "Duracao_Min", "Entrada"],
      ...students.slice(0, 5).map((st) => [
        `"${(st.full_name || "").replace(/"/g, '""')}"`,
        `"${(st.email || "").replace(/"/g, '""')}"`,
        String(session?.duration_minutes || 60),
        session?.starts_at || new Date().toISOString(),
      ]),
    ];
    if (sampleRows.length === 1) {
      sampleRows.push(["Estudante Exemplo", "estudante@uni.ac.mz", "60", new Date().toISOString()]);
    }
    const blob = new Blob(["\uFEFF" + sampleRows.map((r) => r.join(",")).join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `modelo-presencas-${session?.title?.replace(/\s+/g, "_") || "aula"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Assign alternative form state
  const [assignForm, setAssignForm] = useState({
    studentId: "",
    activityType: "gravacao" as AlternativeActivityRow["activity_type"],
    title: "",
    description: "",
    criteria: "",
    dueAt: "",
    equivalentPoints: "1",
  });
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});

  const loadSessionData = async () => {
    if (!session?.id) return;
    setLoading(true);
    try {
      const [{ data: enrolls }, { data: attRows }, { data: justRows }, { data: altRows }] =
        await Promise.all([
          (supabase as any)
            .from("enrollments")
            .select("student_id")
            .eq("subject_id", session.subject_id),
          (supabase as any)
            .from("class_attendance")
            .select("*")
            .eq("class_session_id", session.id),
          (supabase as any)
            .from("attendance_justifications")
            .select("*")
            .eq("class_session_id", session.id)
            .order("created_at", { ascending: false }),
          (supabase as any)
            .from("alternative_activities")
            .select("*")
            .eq("class_session_id", session.id)
            .order("created_at", { ascending: false }),
        ]);

      const studentIds = Array.from(
        new Set([
          ...(enrolls || []).map((e: any) => e.student_id),
          ...(attRows || []).map((a: any) => a.student_id),
          ...(justRows || []).map((j: any) => j.student_id),
        ])
      ).filter(Boolean) as string[];

      const { data: profs } = studentIds.length
        ? await (supabase as any)
            .from("profiles")
            .select("id, full_name, email")
            .in("id", studentIds)
            .order("full_name")
        : { data: [] };

      const attByStudent: Record<string, ClassAttendanceRow> = {};
      (attRows || []).forEach((r: ClassAttendanceRow) => {
        attByStudent[r.student_id] = r;
      });

      const nextDrafts: Record<string, { status: AttendanceStatus; duration: string; notes: string }> = {};
      (profs || []).forEach((p: any) => {
        const existing = attByStudent[p.id];
        nextDrafts[p.id] = {
          status: existing?.status || "present",
          duration:
            existing?.duration_minutes !== null && existing?.duration_minutes !== undefined
              ? String(existing.duration_minutes)
              : String(session.duration_minutes || 60),
          notes: existing?.notes || "",
        };
      });

      setStudents(profs || []);
      setAttendanceMap(attByStudent);
      setDrafts(nextDrafts);
      setJustifications(justRows || []);
      setAlternatives(altRows || []);
      if ((profs || []).length > 0 && !assignForm.studentId) {
        setAssignForm((f) => ({ ...f, studentId: profs[0].id }));
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar presenças da aula.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && session?.id) {
      loadSessionData();
    }
  }, [open, session?.id]);

  if (!session) return null;

  const handleConfirmStudent = async (studentId: string) => {
    if (!user?.id) return;
    const draft = drafts[studentId];
    if (!draft) return;
    setSavingStudentId(studentId);
    try {
      const policies = await fetchAttendancePolicies();
      const policy = resolveEffectiveAttendancePolicy(policies, {
        subjectId: session.subject_id,
        courseId: session.course_id,
      });

      await confirmStudentSessionAttendance({
        classSessionId: session.id,
        subjectId: session.subject_id,
        studentId,
        status: draft.status,
        durationMinutes: draft.duration ? parseInt(draft.duration, 10) : null,
        notes: draft.notes,
        confirmedBy: user.id,
        source: "teacher_confirmed",
        policy,
      });
      toast.success("Presença confirmada e registada em auditoria.");
      await loadSessionData();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao confirmar presença.");
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleImportCsv = async () => {
    if (!user?.id || !csvText.trim()) return;
    setImportingCsv(true);
    try {
      const policies = await fetchAttendancePolicies();
      const policy = resolveEffectiveAttendancePolicy(policies, {
        subjectId: session.subject_id,
        courseId: session.course_id,
      });

      const res = await importVideoconferenceCsvAttendance({
        classSessionId: session.id,
        subjectId: session.subject_id,
        sessionStartsAt: session.starts_at,
        sessionDurationMinutes: session.duration_minutes || 60,
        csvText,
        confirmedBy: user.id,
        policy,
      });
      toast.success(
        `Relatório importado: ${res.matchedCount} estudante(s) atualizado(s).` +
          (res.unmatchedNames.length > 0 ? ` (${res.unmatchedNames.length} não correspondido(s))` : "")
      );
      setCsvText("");
      await loadSessionData();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao importar CSV.");
    } finally {
      setImportingCsv(false);
    }
  };

  const handleExportCsv = () => {
    const header = ["Estudante", "Email", "Estado", "Duracao_Min", "Pontos", "Fonte", "Notas"];
    const rows = students.map((st) => {
      const att = attendanceMap[st.id];
      return [
        `"${(st.full_name || "").replace(/"/g, '""')}"`,
        `"${(st.email || "").replace(/"/g, '""')}"`,
        `"${att ? ATTENDANCE_STATUS_META[att.status]?.label : "Sem registo"}"`,
        att?.duration_minutes ?? "",
        att?.points_awarded ?? 0,
        att?.verification_source ?? "",
        `"${(att?.notes || "").replace(/"/g, '""')}"`,
      ].join(",");
    });
    const blob = new Blob(["\uFEFF" + [header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `presencas-${session.title.replace(/\s+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleViewAttachment = async (path?: string | null) => {
    if (!path) return;
    const url = await getPrivateAttachmentSignedUrl(path);
    if (!url) {
      toast.error("Não foi possível gerar ligação segura ao comprovativo.");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleReviewJustification = async (
    j: AttendanceJustificationRow,
    decision: "approved" | "rejected",
    withAlternative: boolean
  ) => {
    if (!user?.id) return;
    setReviewingId(j.id);
    try {
      await reviewAttendanceJustification({
        justification: j,
        decision,
        reviewerId: user.id,
        reviewerNotes: reviewerNotes[j.id],
        alternativeActivity: withAlternative
          ? {
              activityType: "gravacao",
              title: `Compensação: ${session.title}`,
              description:
                "Assistir à gravação da aula e submeter resumo crítico sobre os tópicos abordados.",
              evaluationCriteria: "Clareza da síntese e cobertura dos objectivos da aula.",
              equivalentPoints: 1,
            }
          : undefined,
      });
      toast.success(decision === "approved" ? "Justificação aprovada." : "Justificação rejeitada.");
      await loadSessionData();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao analisar justificação.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleAssignAlternative = async () => {
    if (!user?.id || !assignForm.studentId || !assignForm.title.trim() || !assignForm.description.trim()) {
      toast.error("Seleciona o estudante, título e descrição da actividade.");
      return;
    }
    try {
      await assignAlternativeActivity({
        classSessionId: session.id,
        subjectId: session.subject_id,
        studentId: assignForm.studentId,
        assignedBy: user.id,
        activityType: assignForm.activityType,
        title: assignForm.title,
        description: assignForm.description,
        evaluationCriteria: assignForm.criteria,
        dueAt: assignForm.dueAt || undefined,
        equivalentPoints: parseFloat(assignForm.equivalentPoints) || 1,
      });
      toast.success("Actividade alternativa atribuída ao estudante.");
      setAssignForm((f) => ({ ...f, title: "", description: "", criteria: "", dueAt: "" }));
      await loadSessionData();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atribuir actividade.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            Presenças & Compensações — {session.title}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {session.subject_name} · {formatMaputoDate(session.starts_at)} ({formatMaputoTime(session.starts_at)}–
            {formatMaputoTime(session.ends_at)})
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> A carregar participantes...
          </div>
        ) : (
          <Tabs defaultValue="roster" className="space-y-4">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="roster">Presenças ({students.length})</TabsTrigger>
              <TabsTrigger value="justifications">
                Justificações ({justifications.length})
              </TabsTrigger>
              <TabsTrigger value="alternatives">
                Act. Alternativas ({alternatives.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="roster" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Nota: cliques simples no link ficam apenas como pendentes até confirmação docente ou importação de relatório.
                </p>
                <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={handleExportCsv}>
                  <Download className="h-3.5 w-3.5" /> Exportar CSV
                </Button>
              </div>

              {/* Importação CSV de Meet / Zoom / Teams */}
              <Card className="bg-muted/30">
                <CardContent className="p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                      <FileSpreadsheet className="h-4 w-4 text-primary" />
                      Importar Relatório de Participação (CSV Meet / Zoom / Teams)
                    </Label>
                    <div className="flex items-center gap-2">
                      <Button type="button" size="sm" variant="ghost" className="h-7 text-[11px] gap-1" onClick={handleDownloadCsvTemplate}>
                        <Download className="h-3 w-3" /> Modelo CSV
                      </Button>
                      <Input
                        type="file"
                        accept=".csv,.tsv,.txt"
                        className="max-w-[215px] h-7 text-[11px]"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setCsvText(await file.text());
                        }}
                      />
                    </div>
                  </div>
                  <Textarea
                    rows={2}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder="Cole aqui o CSV (colunas: nome, email, duracao, entrada) ou selecione o ficheiro exportado do Meet/Zoom..."
                    className="text-xs font-mono"
                  />
                  {csvPreview?.error && (
                    <p className="text-[11px] text-destructive">{csvPreview.error}</p>
                  )}
                  {csvPreview?.data && (
                    <div className="rounded-lg border bg-background/80 p-2.5 space-y-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          Pré-visualização: {csvPreview.data.matched.length} correspondido(s) de {csvPreview.data.totalRows} linha(s)
                        </span>
                        {csvPreview.data.unmatchedNames.length > 0 && (
                          <span className="text-amber-600">
                            {csvPreview.data.unmatchedNames.length} não encontrado(s): {csvPreview.data.unmatchedNames.slice(0, 3).join(", ")}
                            {csvPreview.data.unmatchedNames.length > 3 ? "..." : ""}
                          </span>
                        )}
                      </div>
                      {csvPreview.data.matched.length > 0 && (
                        <div className="max-h-28 overflow-y-auto space-y-1">
                          {csvPreview.data.matched.map((m) => (
                            <div key={m.studentId} className="flex items-center justify-between gap-2 py-0.5 border-b last:border-0">
                              <span className="truncate font-medium">{m.studentName}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-muted-foreground">{m.durationMinutes} min</span>
                                <Badge variant="outline" className={`text-[9px] ${ATTENDANCE_STATUS_META[m.derivedStatus]?.badgeClass}`}>
                                  {ATTENDANCE_STATUS_META[m.derivedStatus]?.label}
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {csvText.trim() && (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setCsvText("")}>
                        Limpar
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleImportCsv}
                        disabled={importingCsv || !csvPreview?.data?.matched.length}
                        className="h-7 text-xs"
                      >
                        {importingCsv && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
                        Processar e Confirmar ({csvPreview?.data?.matched.length || 0})
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {students.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  Nenhum estudante inscrito nesta disciplina.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {students.map((st) => {
                    const existing = attendanceMap[st.id];
                    const draft = drafts[st.id] || { status: "present", duration: "60", notes: "" };
                    const isPendingJoin = existing?.verification_source === "pending_join_click";
                    return (
                      <Card key={st.id}>
                        <CardContent className="p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold">{st.full_name}</p>
                              <p className="text-xs text-muted-foreground">{st.email}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isPendingJoin && (
                                <Badge className="bg-amber-500/15 text-amber-700 border-0 text-[10px]">
                                  Clicou no link — aguarda confirmação
                                </Badge>
                              )}
                              {existing && !isPendingJoin && (
                                <Badge variant="outline" className={`text-[10px] ${ATTENDANCE_STATUS_META[existing.status]?.badgeClass}`}>
                                  {ATTENDANCE_STATUS_META[existing.status]?.label}
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-4">
                              <Label className="text-[11px]">Estado</Label>
                              <Select
                                value={draft.status}
                                onValueChange={(v) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [st.id]: { ...draft, status: v as AttendanceStatus },
                                  }))
                                }
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="present">Presente</SelectItem>
                                  <SelectItem value="late">Atrasado</SelectItem>
                                  <SelectItem value="partial">Participação Parcial</SelectItem>
                                  <SelectItem value="absent">Ausente</SelectItem>
                                  <SelectItem value="justified_absence">Ausência Justificada</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="sm:col-span-2">
                              <Label className="text-[11px]">Duração (min)</Label>
                              <Input
                                type="number"
                                min="0"
                                value={draft.duration}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [st.id]: { ...draft, duration: e.target.value },
                                  }))
                                }
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <Label className="text-[11px]">Observação</Label>
                              <Input
                                value={draft.notes}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [st.id]: { ...draft, notes: e.target.value },
                                  }))
                                }
                                placeholder="Nota opcional..."
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <Button
                                size="sm"
                                className="w-full h-8 text-xs gap-1"
                                disabled={savingStudentId === st.id}
                                onClick={() => handleConfirmStudent(st.id)}
                              >
                                <Save className="h-3.5 w-3.5" /> Confirmar
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="justifications" className="space-y-3">
              {justifications.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  Nenhuma justificação submetida para esta aula.
                </p>
              ) : (
                justifications.map((j) => {
                  const st = students.find((s) => s.id === j.student_id);
                  return (
                    <Card key={j.id}>
                      <CardContent className="p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold">{st?.full_name || "Estudante"}</p>
                            <p className="text-xs text-muted-foreground">
                              Motivo: <strong>{JUSTIFICATION_REASON_LABELS[j.reason_category]}</strong>
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              j.status === "approved"
                                ? "bg-emerald-500/15 text-emerald-700"
                                : j.status === "rejected"
                                ? "bg-destructive/15 text-destructive"
                                : "bg-amber-500/15 text-amber-700"
                            }`}
                          >
                            {j.status === "approved" ? "Aprovada" : j.status === "rejected" ? "Rejeitada" : "Pendente"}
                          </Badge>
                        </div>

                        <p className="text-xs bg-muted/40 p-2.5 rounded-md border">
                          {j.connectivity_description}
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          {j.attachment_path && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs gap-1"
                              onClick={() => handleViewAttachment(j.attachment_path)}
                            >
                              <Paperclip className="h-3 w-3" /> Ver Comprovativo Privado
                            </Button>
                          )}
                          {j.requests_alternative && (
                            <Badge variant="secondary" className="text-[10px]">
                              Solicitou actividade alternativa
                            </Badge>
                          )}
                        </div>

                        {j.status === "pending" && (
                          <div className="space-y-2 pt-2 border-t">
                            <Input
                              value={reviewerNotes[j.id] || ""}
                              onChange={(e) =>
                                setReviewerNotes((prev) => ({ ...prev, [j.id]: e.target.value }))
                              }
                              placeholder="Observação do docente..."
                              className="h-8 text-xs"
                            />
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                className="h-7 text-xs gap-1"
                                disabled={reviewingId === j.id}
                                onClick={() => handleReviewJustification(j, "approved", false)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Aprovar Justificação
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 text-xs gap-1"
                                disabled={reviewingId === j.id}
                                onClick={() => handleReviewJustification(j, "approved", true)}
                              >
                                <Plus className="h-3.5 w-3.5" /> Aprovar + Atribuir Act. Alternativa
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 text-xs gap-1"
                                disabled={reviewingId === j.id}
                                onClick={() => handleReviewJustification(j, "rejected", false)}
                              >
                                <XCircle className="h-3.5 w-3.5" /> Rejeitar
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="alternatives" className="space-y-4">
              <Card className="bg-muted/30">
                <CardContent className="p-4 space-y-3">
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Atribuir Actividade Alternativa de Compensação
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">Estudante</Label>
                      <Select
                        value={assignForm.studentId}
                        onValueChange={(v) => setAssignForm((f) => ({ ...f, studentId: v }))}
                      >
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {students.map((st) => (
                            <SelectItem key={st.id} value={st.id}>{st.full_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Tipo de Actividade</Label>
                      <Select
                        value={assignForm.activityType}
                        onValueChange={(v) => setAssignForm((f) => ({ ...f, activityType: v as any }))}
                      >
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(ALTERNATIVE_ACTIVITY_TYPE_LABELS).map(([k, label]) => (
                            <SelectItem key={k} value={k}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Título</Label>
                      <Input
                        className="h-8 text-xs"
                        value={assignForm.title}
                        onChange={(e) => setAssignForm((f) => ({ ...f, title: e.target.value }))}
                        placeholder="Ex: Resumo da gravação da aula"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Pontuação Equivalente (0–1)</Label>
                      <Input
                        type="number"
                        min="0"
                        max="1"
                        step="0.1"
                        className="h-8 text-xs"
                        value={assignForm.equivalentPoints}
                        onChange={(e) => setAssignForm((f) => ({ ...f, equivalentPoints: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Descrição & Critérios de Avaliação</Label>
                    <Textarea
                      rows={2}
                      className="text-xs"
                      value={assignForm.description}
                      onChange={(e) => setAssignForm((f) => ({ ...f, description: e.target.value }))}
                      placeholder="Instruções claras do que o estudante deve entregar..."
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <Label className="text-xs">Prazo (opcional)</Label>
                      <Input
                        type="datetime-local"
                        className="h-8 text-xs"
                        value={assignForm.dueAt}
                        onChange={(e) => setAssignForm((f) => ({ ...f, dueAt: e.target.value }))}
                      />
                    </div>
                    <Button size="sm" className="h-8 text-xs" onClick={handleAssignAlternative}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Atribuir Actividade
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {alternatives.map((act) => {
                const st = students.find((s) => s.id === act.student_id);
                return (
                  <Card key={act.id}>
                    <CardContent className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{act.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {st?.full_name || "Estudante"} · {ALTERNATIVE_ACTIVITY_TYPE_LABELS[act.activity_type]} ·{" "}
                            Peso equivalente: {act.equivalent_points * 100}%
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px]">
                          {act.status === "approved"
                            ? "Aprovada"
                            : act.status === "submitted"
                            ? "Submetida"
                            : act.status === "rejected"
                            ? "Devolvida"
                            : "Atribuída"}
                        </Badge>
                      </div>

                      {act.submission_text && (
                        <div className="rounded-md border bg-muted/40 p-2.5 text-xs whitespace-pre-wrap">
                          <strong>Resposta do estudante:</strong> {act.submission_text}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {act.submission_path && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1"
                            onClick={() => handleViewAttachment(act.submission_path)}
                          >
                            <Paperclip className="h-3 w-3" /> Ver Ficheiro Submetido
                          </Button>
                        )}
                        {act.status === "submitted" && user?.id && (
                          <>
                            <Button
                              size="sm"
                              className="h-7 text-xs gap-1"
                              onClick={async () => {
                                await reviewAlternativeActivity({
                                  activity: act,
                                  decision: "approved",
                                  reviewerId: user.id,
                                });
                                toast.success("Actividade aprovada e assiduidade atualizada!");
                                await loadSessionData();
                                onUpdated?.();
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Aprovar Conclusão
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 text-xs gap-1"
                              onClick={async () => {
                                await reviewAlternativeActivity({
                                  activity: act,
                                  decision: "rejected",
                                  reviewerId: user.id,
                                });
                                toast.info("Actividade devolvida para revisão.");
                                await loadSessionData();
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5" /> Devolver
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
