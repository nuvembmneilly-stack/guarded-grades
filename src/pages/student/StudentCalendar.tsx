import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Plus, Filter } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

export default function StudentCalendar() {
  const { user } = useAuth();
  const [selectedSubject, setSelectedSubject] = useState("all");

  const { data: subjects = [] } = useQuery({
    queryKey: ["student-calendar-subjects", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("enrollments").select("subject_id, subjects(id, name)").eq("student_id", user!.id);
      return (data || []).map((e: any) => e.subjects).filter(Boolean);
    },
    enabled: !!user,
  });

  const { data: events = [] } = useQuery({
    queryKey: ["student-calendar-events", user?.id],
    queryFn: async () => {
      const subjectIds = (subjects as any[]).map((s: any) => s.id);
      if (!subjectIds.length) return [];
      const { data } = await supabase.from("tests").select("id, title, start_date, end_date, subject_id, subjects(name)").in("subject_id", subjectIds).order("start_date", { ascending: true });
      return (data || []).map((e: any) => ({ ...e, kind: e.test_type === "exam" ? "Início de avaliação" : "Fecho de avaliação" }));
    },
    enabled: (subjects as any[]).length > 0,
  });

  const filteredEvents = useMemo(() => {
    if (selectedSubject === "all") return events;
    return events.filter((event: any) => event.subject_id === selectedSubject);
  }, [events, selectedSubject]);

  return (
    <DashboardLayout role="student">
      <PageHeader title="Calendário" subtitle="Visualiza eventos e prazos das tuas disciplinas" actions={<Button className="gap-2"><Plus className="h-4 w-4" /> Novo evento</Button>} />
      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Filter className="h-4 w-4" /> Filtro</div>
          <select value={selectedSubject} onChange={(e) => setSelectedSubject(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
            <option value="all">Todas as disciplinas</option>
            {(subjects as any[]).map((subject: any) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-4 w-4" /> Visão mensal</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-2 text-center text-[11px] text-muted-foreground">
              {['D','S','T','Q','Q','S','S'].map((day) => <div key={day}>{day}</div>)}
              {Array.from({ length: 35 }).map((_, idx) => <div key={idx} className="rounded-md border bg-muted/30 p-2 min-h-10">{idx + 1}</div>)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Eventos próximos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {filteredEvents.length === 0 && <p className="text-sm text-muted-foreground">Sem eventos para esta seleção.</p>}
            {filteredEvents.map((event: any) => (
              <div key={event.id} className="rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{event.title}</p>
                  <Badge variant="secondary">{event.kind}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">{event.subjects?.name || "Disciplina"}</p>
                <p className="text-xs text-muted-foreground mt-1">{event.start_date ? new Date(event.start_date).toLocaleDateString("pt-PT") : "—"}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
