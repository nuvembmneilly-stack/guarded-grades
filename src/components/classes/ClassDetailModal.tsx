import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Bell,
  BookOpen,
  Calendar,
  Clock,
  ExternalLink,
  GraduationCap,
  MapPin,
  Pencil,
  RefreshCw,
  Trash2,
  User,
  Video,
  XCircle,
} from "lucide-react";
import {
  CLASS_STATUS_META,
  CLASS_TYPE_LABELS,
  ClassReminderRecord,
  ClassSessionRecord,
  cancelClassSession,
  deleteClassSession,
  fetchClassReminders,
  isValidExternalMeetingUrl,
} from "@/lib/classService";
import {
  formatDurationMinutes,
  formatMaputoDateLong,
  formatMaputoDateTime,
  formatMaputoTime,
} from "@/lib/dateTimeMaputo";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

interface ClassDetailModalProps {
  session: ClassSessionRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage?: boolean;
  onEdit?: (session: ClassSessionRecord) => void;
  onReschedule?: (session: ClassSessionRecord) => void;
  onUpdated?: () => void;
}

const REMINDER_LABELS: Record<ClassReminderRecord["reminder_type"], string> = {
  "24h": "24 horas antes",
  "1h": "1 hora antes",
  "15m": "15 minutos antes",
  start: "No início da aula",
};

export function ClassDetailModal({
  session,
  open,
  onOpenChange,
  canManage = false,
  onEdit,
  onReschedule,
  onUpdated,
}: ClassDetailModalProps) {
  const [cancelMode, setCancelMode] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: reminders = [] } = useQuery({
    queryKey: ["class-reminders", session?.id],
    queryFn: () => fetchClassReminders(session!.id),
    enabled: Boolean(open && session?.id && canManage),
  });

  if (!session) return null;

  const statusMeta = CLASS_STATUS_META[session.status] || CLASS_STATUS_META.agendada;
  const hasJoinLink = session.status !== "cancelada" && isValidExternalMeetingUrl(session.meeting_url);

  const handleCancel = async () => {
    setBusy(true);
    try {
      await cancelClassSession(session.id, cancelReason);
      toast.success("Aula cancelada. Lembretes pendentes foram cancelados e os participantes notificados.");
      setCancelMode(false);
      setCancelReason("");
      onUpdated?.();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao cancelar aula.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Eliminar permanentemente a aula "${session.title}"?`)) return;
    setBusy(true);
    try {
      await deleteClassSession(session.id);
      toast.success("Aula eliminada.");
      onUpdated?.();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao eliminar aula.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) {
          setCancelMode(false);
          setCancelReason("");
        }
        onOpenChange(val);
      }}
    >
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Badge variant="outline" className={statusMeta.badgeClass}>
              {statusMeta.label}
            </Badge>
            <Badge variant="secondary" className="text-[11px]">
              {CLASS_TYPE_LABELS[session.class_type]}
            </Badge>
          </div>
          <DialogTitle className="text-lg leading-snug">{session.title}</DialogTitle>
          <DialogDescription className="text-xs">
            Horário oficial de Moçambique (Africa/Maputo · UTC+02:00)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-muted/40 border">
            <div className="flex items-start gap-2">
              <GraduationCap className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-muted-foreground">Curso</p>
                <p className="text-xs font-semibold">{session.course_name}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <BookOpen className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-muted-foreground">Disciplina</p>
                <p className="text-xs font-semibold">{session.subject_name}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <User className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-muted-foreground">Docente Responsável</p>
                <p className="text-xs font-semibold">{session.professor_name}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-muted-foreground">Duração</p>
                <p className="text-xs font-semibold">{formatDurationMinutes(session.duration_minutes)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2 sm:col-span-2">
              <Calendar className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-muted-foreground">Data e Horário</p>
                <p className="text-xs font-semibold capitalize">
                  {formatMaputoDateLong(session.starts_at)} · {formatMaputoTime(session.starts_at)} –{" "}
                  {formatMaputoTime(session.ends_at)}
                </p>
              </div>
            </div>
            {session.location && (
              <div className="flex items-start gap-2 sm:col-span-2">
                <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-muted-foreground">Local</p>
                  <p className="text-xs font-semibold">{session.location}</p>
                </div>
              </div>
            )}
          </div>

          {session.description && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Conteúdo Programático / Descrição
              </p>
              <p className="text-xs leading-relaxed text-foreground whitespace-pre-wrap bg-card p-3 rounded-lg border">
                {session.description}
              </p>
            </div>
          )}

          {session.status === "cancelada" && session.cancel_reason && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs text-destructive">
              <strong>Motivo do cancelamento:</strong> {session.cancel_reason}
            </div>
          )}

          {hasJoinLink && (
            <Button className="w-full gap-2" asChild>
              <a href={session.meeting_url!} target="_blank" rel="noopener noreferrer">
                <Video className="h-4 w-4" />
                Participar na Aula
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          )}

          {canManage && reminders.length > 0 && (
            <div className="space-y-2 pt-2 border-t">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Bell className="h-3.5 w-3.5 text-primary" />
                Lembretes Programados (Backend)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {reminders.map((r) => (
                  <div
                    key={r.id}
                    className="p-2.5 rounded-lg border bg-muted/30 flex items-center justify-between text-[11px]"
                  >
                    <div>
                      <p className="font-medium">{REMINDER_LABELS[r.reminder_type]}</p>
                      <p className="text-muted-foreground">{formatMaputoDateTime(r.scheduled_for)}</p>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[9px] ${
                        r.status === "sent"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : r.status === "cancelled"
                          ? "bg-muted text-muted-foreground"
                          : "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                      }`}
                    >
                      {r.status === "sent" ? "Enviado" : r.status === "cancelled" ? "Cancelado" : "Pendente"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {canManage && (
            <div className="pt-3 border-t space-y-3">
              {cancelMode ? (
                <div className="space-y-2 p-3 rounded-lg border border-destructive/30 bg-destructive/5">
                  <p className="text-xs font-semibold text-destructive">Confirmar cancelamento da aula</p>
                  <Input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Motivo do cancelamento (opcional)"
                    className="h-8 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setCancelMode(false)}>
                      Voltar
                    </Button>
                    <Button size="sm" variant="destructive" onClick={handleCancel} disabled={busy}>
                      Confirmar Cancelamento
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    {onEdit && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs"
                        onClick={() => {
                          onOpenChange(false);
                          onEdit(session);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </Button>
                    )}
                    {onReschedule && session.status !== "concluida" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs"
                        onClick={() => {
                          onOpenChange(false);
                          onReschedule(session);
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Reagendar
                      </Button>
                    )}
                    {session.status !== "cancelada" && session.status !== "concluida" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs text-amber-700 hover:text-amber-800"
                        onClick={() => setCancelMode(true)}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancelar Aula
                      </Button>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1 text-xs text-destructive hover:text-destructive"
                    onClick={handleDelete}
                    disabled={busy}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Eliminar
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
