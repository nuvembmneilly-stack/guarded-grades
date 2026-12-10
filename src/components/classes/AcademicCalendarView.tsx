import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ATTENDANCE_STATUS_META } from "@/lib/attendanceService";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  User,
  Video,
  BookOpen,
} from "lucide-react";
import {
  CLASS_STATUS_META,
  ClassSessionRecord,
  isValidExternalMeetingUrl,
} from "@/lib/classService";
import {
  formatMaputoDateLong,
  formatMaputoTime,
  getMaputoDateParts,
  getMaputoTodayStr,
  getWeekBoundsForDateStr,
} from "@/lib/dateTimeMaputo";
import { ClassDetailModal } from "./ClassDetailModal";

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const WEEK_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

type ViewMode = "month" | "week" | "day";
type QuickFilter = "all" | "today" | "upcoming" | "week" | "month" | "completed" | "cancelled";

interface AcademicCalendarViewProps {
  sessions: ClassSessionRecord[];
  isLoading?: boolean;
  canManage?: boolean;
  onEditSession?: (session: ClassSessionRecord) => void;
  onRescheduleSession?: (session: ClassSessionRecord) => void;
  onRefresh?: () => void;
}

export function AcademicCalendarView({
  sessions,
  isLoading = false,
  canManage = false,
  onEditSession,
  onRescheduleSession,
  onRefresh,
}: AcademicCalendarViewProps) {
  const todayStr = getMaputoTodayStr();
  const todayParts = getMaputoDateParts(new Date());
  const { user } = useAuth();

  const { data: studentIndicators } = useQuery({
    queryKey: ["calendar-student-indicators", user?.id],
    queryFn: async () => {
      const [{ data: att }, { data: just }, { data: alts }] = await Promise.all([
        (supabase as any).from("class_attendance").select("class_session_id, status, verification_source").eq("student_id", user!.id),
        (supabase as any).from("attendance_justifications").select("class_session_id, status").eq("student_id", user!.id),
        (supabase as any).from("alternative_activities").select("class_session_id, status").eq("student_id", user!.id),
      ]);
      return {
        attMap: Object.fromEntries((att || []).map((a: any) => [a.class_session_id, a])),
        justMap: Object.fromEntries((just || []).map((j: any) => [j.class_session_id, j])),
        altMap: Object.fromEntries((alts || []).map((a: any) => [a.class_session_id, a])),
      };
    },
    enabled: Boolean(user?.id && !canManage),
  });

  const [viewMode, setViewMode] = useState<ViewMode>("month");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [selectedDateStr, setSelectedDateStr] = useState<string>(todayStr);
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [activeSession, setActiveSession] = useState<ClassSessionRecord | null>(null);

  const [anchorYear, setAnchorYear] = useState<number>(todayParts.year);
  const [anchorMonth, setAnchorMonth] = useState<number>(todayParts.month - 1); // 0-indexed

  const subjectOptions = useMemo(() => {
    const map = new Map<string, string>();
    sessions.forEach((s) => {
      if (s.subject_id) map.set(s.subject_id, s.subject_name || "Disciplina");
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [sessions]);

  const weekBounds = useMemo(() => getWeekBoundsForDateStr(selectedDateStr), [selectedDateStr]);

  const subjectFiltered = useMemo(() => {
    return sessions.filter((s) =>
      selectedSubject === "all" ? true : s.subject_id === selectedSubject
    );
  }, [sessions, selectedSubject]);

  const listFiltered = useMemo(() => {
    const nowMs = Date.now();
    return subjectFiltered.filter((s) => {
      const sDate = s.maputo_date || getMaputoDateParts(s.starts_at).dateStr;
      if (quickFilter === "today") return sDate === todayStr;
      if (quickFilter === "upcoming") {
        return (s.status === "agendada" || s.status === "em_andamento") && new Date(s.ends_at).getTime() >= nowMs;
      }
      if (quickFilter === "week") {
        const curWeek = getWeekBoundsForDateStr(todayStr);
        return sDate >= curWeek.startDateStr && sDate <= curWeek.endDateStr;
      }
      if (quickFilter === "month") {
        return sDate.startsWith(todayStr.slice(0, 7));
      }
      if (quickFilter === "completed") return s.status === "concluida";
      if (quickFilter === "cancelled") return s.status === "cancelada";
      return true;
    });
  }, [subjectFiltered, quickFilter, todayStr]);

  const sessionsByDate = useMemo(() => {
    const map: Record<string, ClassSessionRecord[]> = {};
    for (const s of listFiltered) {
      const d = s.maputo_date || getMaputoDateParts(s.starts_at).dateStr;
      if (!map[d]) map[d] = [];
      map[d].push(s);
    }
    return map;
  }, [listFiltered]);

  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(Date.UTC(anchorYear, anchorMonth, 1, 12)).getUTCDay();
    const totalDays = new Date(Date.UTC(anchorYear, anchorMonth + 1, 0, 12)).getUTCDate();
    const prevDays = new Date(Date.UTC(anchorYear, anchorMonth, 0, 12)).getUTCDate();
    const days: Array<{ dayNum: number; dateStr: string; isCurrentMonth: boolean }> = [];

    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dayNum = prevDays - i;
      const m = anchorMonth === 0 ? 12 : anchorMonth;
      const y = anchorMonth === 0 ? anchorYear - 1 : anchorYear;
      days.push({
        dayNum,
        dateStr: `${y}-${String(m).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`,
        isCurrentMonth: false,
      });
    }
    for (let i = 1; i <= totalDays; i++) {
      days.push({
        dayNum: i,
        dateStr: `${anchorYear}-${String(anchorMonth + 1).padStart(2, "0")}-${String(i).padStart(2, "0")}`,
        isCurrentMonth: true,
      });
    }
    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const m = anchorMonth === 11 ? 1 : anchorMonth + 2;
      const y = anchorMonth === 11 ? anchorYear + 1 : anchorYear;
      days.push({
        dayNum: i,
        dateStr: `${y}-${String(m).padStart(2, "0")}-${String(i).padStart(2, "0")}`,
        isCurrentMonth: false,
      });
    }
    return days;
  }, [anchorYear, anchorMonth]);

  const shiftDate = (daysDelta: number) => {
    const [y, m, d] = selectedDateStr.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + daysDelta, 12));
    const nextStr = next.toISOString().slice(0, 10);
    setSelectedDateStr(nextStr);
    setAnchorYear(next.getUTCFullYear());
    setAnchorMonth(next.getUTCMonth());
  };

  const navigatePrev = () => {
    if (viewMode === "day") return shiftDate(-1);
    if (viewMode === "week") return shiftDate(-7);
    const newMonth = anchorMonth === 0 ? 11 : anchorMonth - 1;
    const newYear = anchorMonth === 0 ? anchorYear - 1 : anchorYear;
    setAnchorMonth(newMonth);
    setAnchorYear(newYear);
  };

  const navigateNext = () => {
    if (viewMode === "day") return shiftDate(1);
    if (viewMode === "week") return shiftDate(7);
    const newMonth = anchorMonth === 11 ? 0 : anchorMonth + 1;
    const newYear = anchorMonth === 11 ? anchorYear + 1 : anchorYear;
    setAnchorMonth(newMonth);
    setAnchorYear(newYear);
  };

  const goToday = () => {
    setSelectedDateStr(todayStr);
    setAnchorYear(todayParts.year);
    setAnchorMonth(todayParts.month - 1);
  };

  const daySessions = sessionsByDate[selectedDateStr] || [];

  const renderSessionCard = (s: ClassSessionRecord) => {
    const meta = CLASS_STATUS_META[s.status] || CLASS_STATUS_META.agendada;
    const hasJoin = s.status !== "cancelada" && isValidExternalMeetingUrl(s.meeting_url);
    const att = studentIndicators?.attMap?.[s.id];
    const just = studentIndicators?.justMap?.[s.id];
    const alt = studentIndicators?.altMap?.[s.id];
    return (
      <div
        key={s.id}
        onClick={() => setActiveSession(s)}
        className="p-3 rounded-xl border bg-card hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold truncate">{s.title}</h4>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
              <BookOpen className="h-3 w-3 shrink-0" />
              <span className="truncate">{s.subject_name}</span>
            </p>
          </div>
          <Badge variant="outline" className={`text-[10px] shrink-0 ${meta.badgeClass}`}>
            {meta.label}
          </Badge>
        </div>

        {(att || just || alt) && (
          <div className="flex flex-wrap gap-1.5">
            {att && att.verification_source !== "pending_join_click" && (
              <Badge
                variant="outline"
                className={`text-[9px] ${
                  ATTENDANCE_STATUS_META[att.status as keyof typeof ATTENDANCE_STATUS_META]?.badgeClass || ""
                }`}
              >
                {ATTENDANCE_STATUS_META[att.status as keyof typeof ATTENDANCE_STATUS_META]?.label}
              </Badge>
            )}
            {just?.status === "pending" && (
              <Badge variant="outline" className="text-[9px] bg-amber-500/15 text-amber-700 border-amber-500/30">
                Justificação pendente
              </Badge>
            )}
            {alt && (
              <Badge variant="outline" className="text-[9px] bg-teal-500/15 text-teal-700 border-teal-500/30">
                Actividade alternativa
              </Badge>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <User className="h-3 w-3" /> {s.professor_name}
          </span>
          <span className="flex items-center gap-1 font-medium text-foreground">
            <Clock className="h-3 w-3 text-primary" />
            {formatMaputoTime(s.starts_at)} – {formatMaputoTime(s.ends_at)}
          </span>
        </div>

        {hasJoin && (
          <div className="pt-1">
            <Button
              size="sm"
              className="w-full h-7 text-xs gap-1.5"
              asChild
              onClick={(e) => e.stopPropagation()}
            >
              <a href={s.meeting_url!} target="_blank" rel="noopener noreferrer">
                <Video className="h-3 w-3" /> Participar na Aula <ExternalLink className="h-3 w-3" />
              </a>
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra de Controlo: Filtros rápidos + Vista + Disciplina */}
      <Card className="shadow-sm">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs value={viewMode} onValueChange={(v: any) => setViewMode(v)}>
              <TabsList className="h-8">
                <TabsTrigger value="day" className="text-xs px-3">Diária</TabsTrigger>
                <TabsTrigger value="week" className="text-xs px-3">Semanal</TabsTrigger>
                <TabsTrigger value="month" className="text-xs px-3">Mensal</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Filter className="h-3.5 w-3.5 text-primary" />
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="rounded-md border bg-background px-2.5 py-1 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="all">Todas as disciplinas</option>
                  {subjectOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={goToday}>
                Hoje
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Todas" },
                { id: "today", label: "Aulas de hoje" },
                { id: "upcoming", label: "Próximas" },
                { id: "week", label: "Esta semana" },
                { id: "month", label: "Este mês" },
                { id: "completed", label: "Concluídas" },
                { id: "cancelled", label: "Canceladas" },
              ] as const
            ).map((f) => (
              <Button
                key={f.id}
                type="button"
                size="sm"
                variant={quickFilter === f.id ? "default" : "outline"}
                className="h-7 text-[11px] px-2.5"
                onClick={() => {
                  setQuickFilter(f.id);
                  if (f.id === "today") goToday();
                }}
              >
                {f.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Calendário */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3 border-b">
            <CardTitle className="text-base font-heading capitalize">
              {viewMode === "day"
                ? formatMaputoDateLong(`${selectedDateStr}T12:00:00+02:00`)
                : viewMode === "week"
                ? `Semana: ${weekBounds.startDateStr} a ${weekBounds.endDateStr}`
                : `${MONTH_NAMES[anchorMonth]} ${anchorYear}`}
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="outline" className="h-8 w-8" onClick={navigatePrev}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="outline" className="h-8 w-8" onClick={navigateNext}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-4">
            {isLoading ? (
              <div className="py-12 text-center text-sm text-muted-foreground">A carregar aulas...</div>
            ) : viewMode === "month" ? (
              <>
                <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted-foreground mb-2">
                  {WEEK_DAYS.map((w) => (
                    <div key={w} className="py-1">
                      {w}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                  {calendarDays.map((day) => {
                    const items = sessionsByDate[day.dateStr] || [];
                    const isToday = day.dateStr === todayStr;
                    const isSelected = day.dateStr === selectedDateStr;
                    return (
                      <div
                        key={day.dateStr}
                        onClick={() => setSelectedDateStr(day.dateStr)}
                        className={`min-h-[82px] sm:min-h-[96px] p-1.5 rounded-lg border transition-all cursor-pointer flex flex-col justify-between ${
                          !day.isCurrentMonth ? "bg-muted/20 opacity-50" : "bg-card hover:border-primary/40"
                        } ${isSelected ? "ring-2 ring-primary border-primary" : ""} ${
                          isToday ? "bg-primary/5 border-primary/50" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full ${
                              isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                            }`}
                          >
                            {day.dayNum}
                          </span>
                          {items.length > 0 && (
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              {items.length}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1 mt-1 overflow-hidden">
                          {items.slice(0, 2).map((s) => {
                            const meta = CLASS_STATUS_META[s.status] || CLASS_STATUS_META.agendada;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveSession(s);
                                }}
                                className={`w-full text-left text-[9px] px-1 py-0.5 rounded truncate font-medium ${meta.calendarChipClass}`}
                                title={`${s.title} (${s.subject_name}) · ${formatMaputoTime(s.starts_at)}`}
                              >
                                {formatMaputoTime(s.starts_at)} {s.title}
                              </button>
                            );
                          })}
                          {items.length > 2 && (
                            <div className="text-[9px] text-center text-muted-foreground font-semibold">
                              +{items.length - 2} mais
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : viewMode === "week" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
                {weekBounds.days.map((dStr, idx) => {
                  const items = sessionsByDate[dStr] || [];
                  const isToday = dStr === todayStr;
                  return (
                    <div
                      key={dStr}
                      onClick={() => setSelectedDateStr(dStr)}
                      className={`p-2 rounded-lg border min-h-[180px] cursor-pointer space-y-2 ${
                        isToday ? "bg-primary/5 border-primary/50" : "bg-card"
                      } ${selectedDateStr === dStr ? "ring-2 ring-primary" : ""}`}
                    >
                      <div className="flex items-center justify-between border-b pb-1">
                        <span className="text-xs font-bold">{WEEK_DAYS[idx]}</span>
                        <span className="text-[11px] text-muted-foreground">{dStr.slice(8)}/{dStr.slice(5, 7)}</span>
                      </div>
                      <div className="space-y-1.5">
                        {items.length === 0 ? (
                          <p className="text-[10px] text-muted-foreground italic">Sem aulas</p>
                        ) : (
                          items.map((s) => {
                            const meta = CLASS_STATUS_META[s.status] || CLASS_STATUS_META.agendada;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveSession(s);
                                }}
                                className={`w-full text-left p-1.5 rounded text-[10px] space-y-0.5 ${meta.calendarChipClass}`}
                              >
                                <p className="font-bold truncate">{s.title}</p>
                                <p className="truncate opacity-80">{s.subject_name}</p>
                                <p className="truncate opacity-80">
                                  {formatMaputoTime(s.starts_at)} – {formatMaputoTime(s.ends_at)} · {s.professor_name}
                                </p>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {daySessions.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    Nenhuma aula registada para {selectedDateStr}.
                  </p>
                ) : (
                  daySessions.map(renderSessionCard)
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Painel lateral: Aulas do Dia ou Filtro Atual */}
        <Card className="shadow-sm flex flex-col max-h-[680px]">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-sm font-heading flex items-center justify-between">
              <span>
                {quickFilter === "all"
                  ? `Aulas de ${selectedDateStr.split("-").reverse().join("/")}`
                  : "Aulas Filtradas"}
              </span>
              <Badge variant="secondary" className="text-[10px]">
                {(quickFilter === "all" ? daySessions : listFiltered).length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 flex-1 overflow-y-auto space-y-3">
            {(quickFilter === "all" ? daySessions : listFiltered).length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Nenhuma aula encontrada para esta seleção.
              </div>
            ) : (
              (quickFilter === "all" ? daySessions : listFiltered).map(renderSessionCard)
            )}
          </CardContent>
        </Card>
      </div>

      <ClassDetailModal
        session={activeSession}
        open={Boolean(activeSession)}
        onOpenChange={(o) => !o && setActiveSession(null)}
        canManage={canManage}
        onEdit={onEditSession}
        onReschedule={onRescheduleSession}
        onUpdated={onRefresh}
      />
    </div>
  );
}
