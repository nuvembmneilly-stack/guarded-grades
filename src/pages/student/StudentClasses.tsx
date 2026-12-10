import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, Clock, ExternalLink, Eye, Video, UserCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  CLASS_STATUS_META,
  CLASS_TYPE_LABELS,
  ClassSessionRecord,
  fetchClassSessions,
  isValidExternalMeetingUrl,
} from "@/lib/classService";
import {
  formatDurationMinutes,
  formatMaputoDate,
  formatMaputoTime,
} from "@/lib/dateTimeMaputo";
import { ClassDetailModal } from "@/components/classes/ClassDetailModal";
import { StudentAttendancePanel } from "@/components/classes/StudentAttendancePanel";
import { ATTENDANCE_STATUS_META, logPendingClassJoinClick } from "@/lib/attendanceService";

export default function StudentClasses() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [selectedSession, setSelectedSession] = useState<ClassSessionRecord | null>(null);

  const { data: scheduledClasses = [], isLoading: loadingScheduled } = useQuery({
    queryKey: ["student-scheduled-classes", user?.id],
    queryFn: fetchClassSessions,
    enabled: !!user,
    refetchInterval: 60000,
  });

  const { data: myAttendanceMap = {} } = useQuery({
    queryKey: ["student-class-attendance-map", user?.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("class_attendance")
        .select("class_session_id, status, verification_source")
        .eq("student_id", user!.id);
      const map: Record<string, { status: string; verification_source: string }> = {};
      (data || []).forEach((r: any) => {
        map[r.class_session_id] = r;
      });
      return map;
    },
    enabled: !!user,
  });

  const { data: videoMaterials = [], isLoading: loadingVideos } = useQuery({
    queryKey: ["student-classes", user?.id],
    queryFn: async () => {
      const { data: enrollments } = await supabase
        .from("enrollments")
        .select("subject_id")
        .eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map((e) => e.subject_id);
      const { data: mods } = await supabase
        .from("modules")
        .select("id, title, subjects(name)")
        .in("subject_id", subIds);
      if (!mods?.length) return [];
      const { data } = await supabase
        .from("materials")
        .select("*, modules(title, subjects(name))")
        .in("module_id", mods.map((m) => m.id))
        .eq("file_type", "video")
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!user,
  });

  return (
    <DashboardLayout role="student">
      <PageHeader
        title="Aulas"
        subtitle="Aulas agendadas, sessões ao vivo e aulas gravadas"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => navigate("/student/upcoming-classes")}
            >
              <Clock className="h-4 w-4" /> Próximas Aulas
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => navigate("/student/calendar")}
            >
              <Calendar className="h-4 w-4" /> Calendário
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="scheduled" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="scheduled">Aulas Agendadas ({scheduledClasses.filter((s) => s.status !== "concluida").length})</TabsTrigger>
          <TabsTrigger value="completed">Aulas Realizadas ({scheduledClasses.filter((s) => s.status === "concluida").length})</TabsTrigger>
          <TabsTrigger value="recorded">Vídeos Gravados ({videoMaterials.length})</TabsTrigger>
          <TabsTrigger value="attendance" className="gap-1.5">
            <UserCheck className="h-3.5 w-3.5" /> Minha Assiduidade
          </TabsTrigger>
        </TabsList>

        <TabsContent value="scheduled" className="space-y-3">
          {loadingScheduled && <p className="text-sm text-muted-foreground">A carregar aulas...</p>}
          {!loadingScheduled && scheduledClasses.filter((s) => s.status !== "concluida").length === 0 && (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                Nenhuma aula agendada disponível para as tuas disciplinas.
              </CardContent>
            </Card>
          )}
          {scheduledClasses.filter((s) => s.status !== "concluida").map((s) => {
            const meta = CLASS_STATUS_META[s.status] || CLASS_STATUS_META.agendada;
            const hasJoin = s.status !== "cancelada" && isValidExternalMeetingUrl(s.meeting_url);
            const att = myAttendanceMap[s.id];
            return (
              <Card key={s.id} className="hover:shadow-elevated transition-shadow">
                <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-semibold">{s.title}</h4>
                      <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                        {meta.label}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {CLASS_TYPE_LABELS[s.class_type]}
                      </Badge>
                      {att && (
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${ATTENDANCE_STATUS_META[att.status as keyof typeof ATTENDANCE_STATUS_META]?.badgeClass || ""}`}
                        >
                          {att.verification_source === "pending_join_click"
                            ? "Acesso registado (aguarda confirmação)"
                            : ATTENDANCE_STATUS_META[att.status as keyof typeof ATTENDANCE_STATUS_META]?.label}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {s.subject_name} · {s.professor_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatMaputoDate(s.starts_at)} · {formatMaputoTime(s.starts_at)} –{" "}
                      {formatMaputoTime(s.ends_at)} ({formatDurationMinutes(s.duration_minutes)})
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      onClick={() => setSelectedSession(s)}
                    >
                      <Eye className="h-3.5 w-3.5" /> Detalhes
                    </Button>
                    {hasJoin && (
                      <Button variant="default" size="sm" className="gap-1 text-xs" asChild>
                        <a
                          href={s.meeting_url!}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (user?.id) {
                              logPendingClassJoinClick({
                                classSessionId: s.id,
                                subjectId: s.subject_id,
                                studentId: user.id,
                              }).catch(() => undefined);
                            }
                          }}
                        >
                          <Video className="h-3.5 w-3.5" /> Participar na Aula <ExternalLink className="h-3 w-3" />
                        </a>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="completed" className="space-y-3">
          {scheduledClasses.filter((s) => s.status === "concluida").length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                Nenhuma aula concluída registada ainda.
              </CardContent>
            </Card>
          ) : (
            scheduledClasses
              .filter((s) => s.status === "concluida")
              .map((s) => {
                const att = myAttendanceMap[s.id];
                const attMeta = att
                  ? ATTENDANCE_STATUS_META[att.status as keyof typeof ATTENDANCE_STATUS_META]
                  : ATTENDANCE_STATUS_META.absent;
                return (
                  <Card key={s.id}>
                    <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold">{s.title}</h4>
                          <Badge variant="outline" className={`text-[10px] ${attMeta.badgeClass}`}>
                            {att?.verification_source === "pending_join_click" ? "Aguarda confirmação" : attMeta.label}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {s.subject_name} · {formatMaputoDate(s.starts_at)} ({formatMaputoTime(s.starts_at)}–
                          {formatMaputoTime(s.ends_at)})
                        </p>
                      </div>
                      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setSelectedSession(s)}>
                        <Eye className="h-3.5 w-3.5" /> Detalhes
                      </Button>
                    </CardContent>
                  </Card>
                );
              })
          )}
        </TabsContent>

        <TabsContent value="recorded" className="space-y-3">
          {loadingVideos && <p className="text-sm text-muted-foreground">A carregar...</p>}
          {!loadingVideos && videoMaterials.length === 0 && (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                Nenhuma aula em vídeo disponível.
              </CardContent>
            </Card>
          )}
          {videoMaterials.map((v: any) => (
            <Card key={v.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg flex items-center justify-center bg-info/10">
                      <Video className="h-5 w-5 text-info" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold">{v.title}</h4>
                      <p className="text-xs text-muted-foreground">
                        {v.modules?.subjects?.name} · {v.modules?.title}
                      </p>
                    </div>
                  </div>
                  <Button variant="default" size="sm" className="gap-1 text-xs" asChild>
                    <a href={v.file_url} target="_blank" rel="noopener noreferrer">
                      <Video className="h-3 w-3" /> Assistir
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="attendance">
          <StudentAttendancePanel sessions={scheduledClasses} />
        </TabsContent>
      </Tabs>

      <ClassDetailModal
        session={selectedSession}
        open={Boolean(selectedSession)}
        onOpenChange={(o) => !o && setSelectedSession(null)}
      />
    </DashboardLayout>
  );
}
