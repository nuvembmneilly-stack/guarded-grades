import { useState, useMemo, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, Clock, ExternalLink, Eye, MapPin, User, Video } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  getMaputoDateParts,
  getMaputoTodayStr,
} from "@/lib/dateTimeMaputo";
import { ClassDetailModal } from "@/components/classes/ClassDetailModal";
import { ATTENDANCE_STATUS_META, logPendingClassJoinClick } from "@/lib/attendanceService";

export default function UpcomingClassesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"upcoming" | "today" | "completed" | "cancelled">("upcoming");
  const [selectedSession, setSelectedSession] = useState<ClassSessionRecord | null>(null);

  const todayStr = getMaputoTodayStr();

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ["student-upcoming-classes", user?.id],
    queryFn: fetchClassSessions,
    enabled: !!user,
    refetchInterval: 60000,
  });

  const { data: myAttendanceMap = {} } = useQuery({
    queryKey: ["student-upcoming-attendance-map", user?.id],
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

  useEffect(() => {
    const channel = supabase
      .channel("student-upcoming-classes-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions" }, () => {
        queryClient.invalidateQueries({ queryKey: ["student-upcoming-classes"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      const sDate = s.maputo_date || getMaputoDateParts(s.starts_at).dateStr;
      if (tab === "today") return sDate === todayStr;
      if (tab === "upcoming") return s.status === "agendada" || s.status === "em_andamento";
      if (tab === "completed") return s.status === "concluida";
      if (tab === "cancelled") return s.status === "cancelada";
      return true;
    });
  }, [sessions, tab, todayStr]);

  return (
    <DashboardLayout role="student">
      <PageHeader
        title="Próximas Aulas"
        subtitle="Acompanha as tuas aulas agendadas, em andamento e links de participação (Africa/Maputo)"
        actions={
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate("/student/calendar")}>
            <Calendar className="h-4 w-4" /> Ver Calendário Académico
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={(v: any) => setTab(v)} className="mb-6">
        <TabsList>
          <TabsTrigger value="upcoming">Próximas e Em Curso</TabsTrigger>
          <TabsTrigger value="today">Aulas de Hoje</TabsTrigger>
          <TabsTrigger value="completed">Concluídas</TabsTrigger>
          <TabsTrigger value="cancelled">Canceladas</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">A carregar aulas...</CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center text-sm text-muted-foreground">
            Nenhuma aula encontrada nesta categoria.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const meta = CLASS_STATUS_META[s.status] || CLASS_STATUS_META.agendada;
            const hasJoin = s.status !== "cancelada" && isValidExternalMeetingUrl(s.meeting_url);
            return (
              <Card key={s.id} className="hover:shadow-elevated transition-shadow">
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold">{s.title}</h3>
                      <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                        {meta.label}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {CLASS_TYPE_LABELS[s.class_type]}
                      </Badge>
                      {myAttendanceMap[s.id] && (
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            ATTENDANCE_STATUS_META[myAttendanceMap[s.id].status as keyof typeof ATTENDANCE_STATUS_META]?.badgeClass || ""
                          }`}
                        >
                          {myAttendanceMap[s.id].verification_source === "pending_join_click"
                            ? "Acesso registado"
                            : ATTENDANCE_STATUS_META[myAttendanceMap[s.id].status as keyof typeof ATTENDANCE_STATUS_META]?.label}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                      <strong className="text-foreground">{s.subject_name}</strong>
                      <span>· {s.course_name}</span>
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" /> {s.professor_name}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Clock className="h-3.5 w-3.5 text-primary" />
                        {formatMaputoDate(s.starts_at)} · {formatMaputoTime(s.starts_at)} –{" "}
                        {formatMaputoTime(s.ends_at)}
                      </span>
                      <span>({formatDurationMinutes(s.duration_minutes)})</span>
                      {s.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {s.location}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs"
                      onClick={() => setSelectedSession(s)}
                    >
                      <Eye className="h-3.5 w-3.5" /> Detalhes
                    </Button>
                    {hasJoin && (
                      <Button size="sm" className="gap-1.5 text-xs" asChild>
                        <a href={s.meeting_url!} target="_blank" rel="noopener noreferrer">
                          <Video className="h-3.5 w-3.5" /> Participar na Aula <ExternalLink className="h-3 w-3" />
                        </a>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ClassDetailModal
        session={selectedSession}
        open={Boolean(selectedSession)}
        onOpenChange={(o) => !o && setSelectedSession(null)}
      />
    </DashboardLayout>
  );
}
