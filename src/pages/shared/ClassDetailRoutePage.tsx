import { useParams, useNavigate } from "react-router-dom";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Clock,
  ExternalLink,
  GraduationCap,
  MapPin,
  ShieldAlert,
  User,
  Video,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import {
  CLASS_STATUS_META,
  CLASS_TYPE_LABELS,
  fetchClassSessionById,
  isValidExternalMeetingUrl,
} from "@/lib/classService";
import {
  formatDurationMinutes,
  formatMaputoDateLong,
  formatMaputoTime,
} from "@/lib/dateTimeMaputo";

export default function ClassDetailRoutePage() {
  const { id } = useParams<{ id: string }>();
  const { roles } = useAuth();
  const navigate = useNavigate();

  const layoutRole: "admin" | "professor" | "student" = roles.includes("admin")
    ? "admin"
    : roles.includes("professor")
    ? "professor"
    : "student";

  const { data: session, isLoading } = useQuery({
    queryKey: ["class-session-detail", id],
    queryFn: () => fetchClassSessionById(id!),
    enabled: Boolean(id),
  });

  const backPath =
    layoutRole === "admin"
      ? "/admin/classes"
      : layoutRole === "professor"
      ? "/professor/classes"
      : "/student/upcoming-classes";

  return (
    <DashboardLayout role={layoutRole}>
      <div className="mb-4">
        <Button variant="ghost" size="sm" onClick={() => navigate(backPath)} className="gap-1.5">
          <ArrowLeft className="h-4 w-4" /> Voltar às Aulas
        </Button>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">A carregar detalhes da aula...</CardContent>
        </Card>
      ) : !session ? (
        <Card>
          <CardContent className="p-12 text-center space-y-3">
            <ShieldAlert className="h-10 w-10 mx-auto text-muted-foreground/50" />
            <h3 className="text-base font-semibold">Aula não encontrada ou acesso não autorizado</h3>
            <p className="text-xs text-muted-foreground">
              Apenas utilizadores inscritos no curso/disciplina correspondente, docentes responsáveis ou administradores podem consultar esta aula.
            </p>
            <Button size="sm" onClick={() => navigate(backPath)}>
              Ir para as Minhas Aulas
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <PageHeader
            title={session.title}
            subtitle={`${session.subject_name} · ${session.course_name}`}
            actions={
              session.status !== "cancelada" && isValidExternalMeetingUrl(session.meeting_url) ? (
                <Button className="gap-2" asChild>
                  <a href={session.meeting_url!} target="_blank" rel="noopener noreferrer">
                    <Video className="h-4 w-4" /> Participar na Aula <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Button>
              ) : undefined
            }
          />

          <Card className="max-w-3xl">
            <CardContent className="p-6 space-y-5">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge
                  variant="outline"
                  className={(CLASS_STATUS_META[session.status] || CLASS_STATUS_META.agendada).badgeClass}
                >
                  {(CLASS_STATUS_META[session.status] || CLASS_STATUS_META.agendada).label}
                </Badge>
                <Badge variant="secondary">{CLASS_TYPE_LABELS[session.class_type]}</Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-muted/40 border">
                <div className="flex items-start gap-2.5">
                  <GraduationCap className="h-4 w-4 text-primary mt-0.5" />
                  <div>
                    <p className="text-[11px] text-muted-foreground">Curso</p>
                    <p className="text-sm font-semibold">{session.course_name}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <BookOpen className="h-4 w-4 text-primary mt-0.5" />
                  <div>
                    <p className="text-[11px] text-muted-foreground">Disciplina</p>
                    <p className="text-sm font-semibold">{session.subject_name}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <User className="h-4 w-4 text-primary mt-0.5" />
                  <div>
                    <p className="text-[11px] text-muted-foreground">Docente Responsável</p>
                    <p className="text-sm font-semibold">{session.professor_name}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="h-4 w-4 text-primary mt-0.5" />
                  <div>
                    <p className="text-[11px] text-muted-foreground">Duração</p>
                    <p className="text-sm font-semibold">{formatDurationMinutes(session.duration_minutes)}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 sm:col-span-2">
                  <Calendar className="h-4 w-4 text-primary mt-0.5" />
                  <div>
                    <p className="text-[11px] text-muted-foreground">Data e Horário (Africa/Maputo)</p>
                    <p className="text-sm font-semibold capitalize">
                      {formatMaputoDateLong(session.starts_at)} · {formatMaputoTime(session.starts_at)} –{" "}
                      {formatMaputoTime(session.ends_at)}
                    </p>
                  </div>
                </div>
                {session.location && (
                  <div className="flex items-start gap-2.5 sm:col-span-2">
                    <MapPin className="h-4 w-4 text-primary mt-0.5" />
                    <div>
                      <p className="text-[11px] text-muted-foreground">Local</p>
                      <p className="text-sm font-semibold">{session.location}</p>
                    </div>
                  </div>
                )}
              </div>

              {session.description && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Conteúdo Programático
                  </p>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{session.description}</p>
                </div>
              )}

              {session.status === "cancelada" && session.cancel_reason && (
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs text-destructive">
                  <strong>Motivo do cancelamento:</strong> {session.cancel_reason}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </DashboardLayout>
  );
}
