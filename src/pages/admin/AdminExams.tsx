import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock, Users, Shield } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export default function AdminExams() {
  const { data: tests = [], isLoading } = useQuery({
    queryKey: ["admin-exams"],
    queryFn: async () => {
      const { data } = await supabase.from("tests").select("*, subjects(name)").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: resultCounts = {} } = useQuery({
    queryKey: ["admin-exam-result-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("exam_results").select("test_id, status");
      const counts: Record<string, { total: number; active: number }> = {};
      data?.forEach((r) => {
        if (!counts[r.test_id]) counts[r.test_id] = { total: 0, active: 0 };
        counts[r.test_id].total++;
        if (r.status === "in_progress") counts[r.test_id].active++;
      });
      return counts;
    },
  });

  const getStatus = (t: any) => {
    const now = new Date();
    if (t.end_date && new Date(t.end_date) < now) return "Concluído";
    if (t.start_date && new Date(t.start_date) <= now) return "Em curso";
    return "Agendado";
  };

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Gestão de Exames" subtitle="Supervisionar todos os exames" />
      <div className="space-y-3">
        {isLoading ? (
          [1, 2, 3].map((i) => <Card key={i} className="h-20 animate-pulse bg-muted" />)
        ) : tests.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum exame criado.</CardContent></Card>
        ) : tests.map((e) => {
          const status = getStatus(e);
          const counts = resultCounts[e.id] || { total: 0, active: 0 };
          return (
            <Card key={e.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-sm font-semibold">{e.title}</h4>
                      {e.is_secure && <Badge className="bg-success/10 text-success border-0 text-[9px]"><Shield className="h-3 w-3 mr-0.5" /> Anti-Cola</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{(e as any).subjects?.name || "—"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" />{e.duration_minutes} min</span>
                    <span className="text-xs text-muted-foreground flex items-center gap-1"><Users className="h-3 w-3" />{counts.total}</span>
                    <Badge variant={status === "Agendado" ? "default" : status === "Em curso" ? "secondary" : "outline"} className="text-[10px]">{status}</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </DashboardLayout>
  );
}
