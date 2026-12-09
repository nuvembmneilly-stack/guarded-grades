import { useState, useMemo } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  CalendarDays, Plus, Filter, ChevronLeft, ChevronRight,
  Clock, BookOpen, Trash2, Calendar as CalendarIcon, Tag, CheckCircle2
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchClassSessions } from "@/lib/classService";
import { AcademicCalendarView } from "@/components/classes/AcademicCalendarView";

interface CustomCalendarEvent {
  id: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  subjectId?: string;
  subjectName?: string;
  kind: "Estudo" | "Entrega" | "Lembrete" | "Revisão" | "Outro";
  createdAt: string;
}

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

const WEEK_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default function StudentCalendar() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);
  const [selectedSubject, setSelectedSubject] = useState("all");
  const [isAddEventOpen, setIsAddEventOpen] = useState(false);

  // Form states for new event
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(new Date().toISOString().split("T")[0]);
  const [newSubjectId, setNewSubjectId] = useState("none");
  const [newKind, setNewKind] = useState<CustomCalendarEvent["kind"]>("Estudo");
  const [newDescription, setNewDescription] = useState("");

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  const { data: classSessions = [], isLoading: loadingClasses } = useQuery({
    queryKey: ["student-calendar-classes", user?.id],
    queryFn: fetchClassSessions,
    enabled: !!user,
    refetchInterval: 60000,
  });

  // Buscar disciplinas inscritas
  const { data: subjects = [] } = useQuery({
    queryKey: ["student-calendar-subjects", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("enrollments")
        .select("subject_id, subjects(id, name)")
        .eq("student_id", user!.id);
      return (data || []).map((e: any) => e.subjects).filter(Boolean);
    },
    enabled: !!user,
  });

  // Buscar eventos/testes oficiais do banco
  const { data: officialEvents = [] } = useQuery({
    queryKey: ["student-calendar-events", user?.id],
    queryFn: async () => {
      const subjectIds = (subjects as any[]).map((s: any) => s.id);
      if (!subjectIds.length) return [];
      const { data } = await supabase
        .from("tests")
        .select("id, title, start_date, end_date, subject_id, subjects(name), test_type")
        .in("subject_id", subjectIds)
        .order("start_date", { ascending: true });

      return (data || []).map((e: any) => ({
        id: e.id,
        title: e.title,
        date: e.start_date ? e.start_date.split("T")[0] : "",
        fullDate: e.start_date,
        subject_id: e.subject_id,
        subjectName: e.subjects?.name || "Disciplina",
        kind: e.test_type === "exam" ? "Exame" : "Teste",
        isOfficial: true,
      }));
    },
    enabled: (subjects as any[]).length > 0,
  });

  // Buscar eventos personalizados do estudante gravados localmente
  const { data: customEvents = [] } = useQuery<CustomCalendarEvent[]>({
    queryKey: ["student-custom-events", user?.id],
    queryFn: () => {
      if (!user) return [];
      try {
        const stored = window.localStorage.getItem(`student_calendar_events_${user.id}`);
        return stored ? JSON.parse(stored) : [];
      } catch {
        return [];
      }
    },
    enabled: !!user,
  });

  // Salvar novo evento personalizado
  const addEventMutation = useMutation({
    mutationFn: async () => {
      if (!newTitle.trim()) throw new Error("O título do evento é obrigatório.");
      const subjectObj = (subjects as any[]).find((s) => s.id === newSubjectId);

      const event: CustomCalendarEvent = {
        id: `custom_${Date.now()}`,
        title: newTitle.trim(),
        description: newDescription.trim() || undefined,
        date: newDate,
        subjectId: newSubjectId !== "none" ? newSubjectId : undefined,
        subjectName: subjectObj ? subjectObj.name : "Geral / Pessoal",
        kind: newKind,
        createdAt: new Date().toISOString(),
      };

      const existing = [...customEvents, event];
      window.localStorage.setItem(`student_calendar_events_${user!.id}`, JSON.stringify(existing));
      return existing;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["student-custom-events"] });
      toast.success("Evento adicionado ao teu calendário!");
      setIsAddEventOpen(false);
      setNewTitle("");
      setNewDescription("");
      setNewSubjectId("none");
      setNewKind("Estudo");
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao adicionar evento"),
  });

  // Eliminar evento personalizado
  const deleteEventMutation = useMutation({
    mutationFn: async (id: string) => {
      const filtered = customEvents.filter((e) => e.id !== id);
      window.localStorage.setItem(`student_calendar_events_${user!.id}`, JSON.stringify(filtered));
      return filtered;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["student-custom-events"] });
      toast.success("Evento removido.");
    },
  });

  // Juntar todos os eventos
  const allEvents = useMemo(() => {
    const formattedCustom = customEvents.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      date: c.date,
      fullDate: c.date,
      subject_id: c.subjectId,
      subjectName: c.subjectName || "Geral",
      kind: c.kind,
      isOfficial: false,
    }));

    return [...officialEvents, ...formattedCustom];
  }, [officialEvents, customEvents]);

  // Filtrar eventos por disciplina
  const filteredEvents = useMemo(() => {
    let list = allEvents;
    if (selectedSubject !== "all") {
      list = list.filter((e) => e.subject_id === selectedSubject);
    }
    if (selectedDateStr) {
      list = list.filter((e) => e.date === selectedDateStr);
    }
    return list.sort((a, b) => (a.date > b.date ? 1 : -1));
  }, [allEvents, selectedSubject, selectedDateStr]);

  // Navegação no calendário
  const prevMonth = () => setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  const goToToday = () => {
    const today = new Date();
    setCurrentDate(today);
    setSelectedDateStr(today.toISOString().split("T")[0]);
  };

  // Cálculo dos dias do mês
  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay(); // 0 = Domingo
    const totalDaysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const prevMonthDaysCount = new Date(currentYear, currentMonth, 0).getDate();

    const days = [];

    // Dias do mês anterior para preencher a primeira semana
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dayNum = prevMonthDaysCount - i;
      const monthNum = currentMonth === 0 ? 12 : currentMonth;
      const yearNum = currentMonth === 0 ? currentYear - 1 : currentYear;
      const dateStr = `${yearNum}-${String(monthNum).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      days.push({ dayNum, dateStr, isCurrentMonth: false });
    }

    // Dias do mês atual
    for (let i = 1; i <= totalDaysInMonth; i++) {
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
      days.push({ dayNum: i, dateStr, isCurrentMonth: true });
    }

    // Dias do próximo mês para completar 35 ou 42 células
    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const monthNum = currentMonth === 11 ? 1 : currentMonth + 2;
      const yearNum = currentMonth === 11 ? currentYear + 1 : currentYear;
      const dateStr = `${yearNum}-${String(monthNum).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
      days.push({ dayNum: i, dateStr, isCurrentMonth: false });
    }

    return days;
  }, [currentYear, currentMonth]);

  const todayStr = new Date().toISOString().split("T")[0];

  return (
    <DashboardLayout role="student">
      <PageHeader
        title="Calendário Académico"
        subtitle="Visualiza aulas (diário, semanal e mensal), provas e organiza os teus eventos (Africa/Maputo)"
        actions={
          <Dialog open={isAddEventOpen} onOpenChange={setIsAddEventOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 shadow-sm">
                <Plus className="h-4 w-4" /> Novo Evento
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-primary" />
                  Agendar Evento / Lembrete
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Título do Evento</Label>
                  <Input
                    placeholder="Ex: Entrega do Relatório, Revisão para Teste..."
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Data</Label>
                    <Input
                      type="date"
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Tipo</Label>
                    <Select value={newKind} onValueChange={(v: any) => setNewKind(v)}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Estudo">Estudo</SelectItem>
                        <SelectItem value="Entrega">Entrega</SelectItem>
                        <SelectItem value="Revisão">Revisão</SelectItem>
                        <SelectItem value="Lembrete">Lembrete</SelectItem>
                        <SelectItem value="Outro">Outro</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Disciplina Associada (Opcional)</Label>
                  <Select value={newSubjectId} onValueChange={setNewSubjectId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Geral / Nenhuma" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Geral / Sem disciplina específica</SelectItem>
                      {(subjects as any[]).map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Notas / Observações</Label>
                  <Textarea
                    placeholder="Detalhes ou lembretes sobre este evento..."
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    rows={2}
                  />
                </div>

                <Button
                  onClick={() => addEventMutation.mutate()}
                  disabled={!newTitle.trim() || addEventMutation.isPending}
                  className="w-full mt-2"
                >
                  {addEventMutation.isPending ? "A guardar..." : "Guardar Evento"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      <Tabs defaultValue="classes" className="space-y-4">
        <TabsList>
          <TabsTrigger value="classes">Aulas Agendadas ({classSessions.length})</TabsTrigger>
          <TabsTrigger value="exams_personal">Provas & Notas Pessoais</TabsTrigger>
        </TabsList>

        <TabsContent value="classes">
          <AcademicCalendarView sessions={classSessions} isLoading={loadingClasses} />
        </TabsContent>

        <TabsContent value="exams_personal">
      {/* Barra de Filtro e Controles */}
      <Card className="mb-6 shadow-sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Filter className="h-4 w-4 text-primary" /> Disciplina:
            </div>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="rounded-md border bg-background px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">Todas as disciplinas</option>
              {(subjects as any[]).map((subject: any) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            {selectedDateStr && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedDateStr(null)}
                className="text-xs h-8 text-muted-foreground"
              >
                Limpar filtro de data ({selectedDateStr})
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={goToToday} className="text-xs h-8">
              Hoje
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Layout Principal: Grade Mensal + Eventos do Dia/Próximos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Calendário Mensal Real (7 Colunas no LG) */}
        <Card className="lg:col-span-7 shadow-card">
          <CardHeader className="border-b pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base font-heading">
                <CalendarIcon className="h-4 w-4 text-primary" />
                {MONTH_NAMES[currentMonth]} {currentYear}
              </CardTitle>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={prevMonth} className="h-8 w-8 p-0" title="Mês anterior">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={nextMonth} className="h-8 w-8 p-0" title="Mês seguinte">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4">
            {/* Cabeçalho dos dias da semana */}
            <div className="grid grid-cols-7 gap-1 text-center font-semibold text-xs text-muted-foreground pb-2 border-b">
              {WEEK_DAYS.map((day, i) => (
                <div key={day} className={i === 0 || i === 6 ? "text-amber-600/80" : ""}>
                  {day}
                </div>
              ))}
            </div>

            {/* Grade dos dias calculados */}
            <div className="grid grid-cols-7 gap-1 pt-2">
              {calendarDays.map((cell, idx) => {
                const dayEvents = allEvents.filter((e) => e.date === cell.dateStr);
                const isToday = cell.dateStr === todayStr;
                const isSelected = cell.dateStr === selectedDateStr;

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedDateStr(cell.dateStr === selectedDateStr ? null : cell.dateStr)}
                    className={`min-h-[64px] p-1.5 rounded-lg border text-left flex flex-col justify-between transition-all duration-150 ${
                      !cell.isCurrentMonth
                        ? "bg-muted/15 text-muted-foreground/40 border-transparent"
                        : "bg-background hover:bg-muted/40 border-slate-200/60"
                    } ${
                      isToday
                        ? "ring-2 ring-primary border-primary bg-primary/5 font-bold"
                        : ""
                    } ${
                      isSelected
                        ? "bg-secondary/15 border-secondary shadow-sm"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs ${
                          isToday
                            ? "bg-primary text-white rounded-full w-5 h-5 flex items-center justify-center font-bold"
                            : ""
                        }`}
                      >
                        {cell.dayNum}
                      </span>

                      {dayEvents.length > 0 && (
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      )}
                    </div>

                    {/* Indicadores compactos de eventos */}
                    <div className="w-full space-y-0.5 overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`text-[9px] truncate px-1 py-0.2 rounded font-medium ${
                            ev.isOfficial
                              ? "bg-blue-100 text-blue-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                          title={`${ev.title} (${ev.subjectName})`}
                        >
                          {ev.title}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <span className="text-[9px] text-muted-foreground block text-right">
                          +{dayEvents.length - 2} mais
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Lista Lateral de Eventos (5 Colunas no LG) */}
        <Card className="lg:col-span-5 shadow-card">
          <CardHeader className="border-b pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Clock className="h-4 w-4 text-secondary" />
                {selectedDateStr ? `Eventos de ${selectedDateStr}` : "Todos os Próximos Eventos"}
              </CardTitle>
              <Badge variant="outline" className="text-xs">
                {filteredEvents.length} {filteredEvents.length === 1 ? "evento" : "eventos"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-4 space-y-3 max-h-[500px] overflow-y-auto">
            {filteredEvents.length === 0 && (
              <div className="p-8 text-center text-muted-foreground space-y-2">
                <CalendarDays className="h-8 w-8 mx-auto opacity-30" />
                <p className="text-xs">Nenhum evento agendado para esta seleção.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsAddEventOpen(true)}
                  className="text-xs gap-1 mt-2"
                >
                  <Plus className="h-3.5 w-3.5" /> Adicionar Lembrete
                </Button>
              </div>
            )}

            {filteredEvents.map((event: any) => (
              <div
                key={event.id}
                className={`rounded-xl border p-3 transition-colors ${
                  event.isOfficial
                    ? "bg-blue-50/40 border-blue-200/80 hover:bg-blue-50/80"
                    : "bg-muted/20 border-slate-200 hover:bg-muted/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs font-bold text-foreground">{event.title}</p>
                      <Badge
                        variant={event.isOfficial ? "default" : "secondary"}
                        className={`text-[9px] ${
                          event.kind === "Exame"
                            ? "bg-red-500 text-white"
                            : event.kind === "Teste"
                            ? "bg-blue-600 text-white"
                            : ""
                        }`}
                      >
                        {event.kind}
                      </Badge>
                    </div>

                    <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <BookOpen className="h-3 w-3" /> {event.subjectName}
                    </p>

                    {event.description && (
                      <p className="text-[11px] text-muted-foreground mt-1 bg-background/60 p-1.5 rounded">
                        {event.description}
                      </p>
                    )}
                  </div>

                  {!event.isOfficial && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteEventMutation.mutate(event.id)}
                      className="h-6 w-6 p-0 text-destructive hover:bg-destructive/10"
                      title="Remover evento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 mt-2 border-t border-slate-200/60">
                  <span className="flex items-center gap-1 font-medium">
                    <CalendarDays className="h-3 w-3" />
                    {event.date ? new Date(event.date + "T00:00:00").toLocaleDateString("pt-PT") : "—"}
                  </span>
                  <span>{event.isOfficial ? "Oficial da Plataforma" : "Lembrete Pessoal"}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
        </TabsContent>
      </Tabs>
    </DashboardLayout>
  );
}
