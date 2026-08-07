import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

export default function StudentHistory() {
  const { user } = useAuth();

  const { data: results = [], isLoading } = useQuery({
    queryKey: ["student-history", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("exam_results")
        .select("*, tests(title, test_type, subjects(name))")
        .eq("student_id", user!.id)
        .order("finished_at", { ascending: false });
      return data || [];
    },
    enabled: !!user,
  });

  const completedResults = results.filter((r: any) => r.status === "completed");
  const avgScore = completedResults.length > 0
    ? (completedResults.reduce((a: number, r: any) => a + (r.score || 0), 0) / completedResults.length).toFixed(1)
    : "—";
  const passRate = completedResults.length > 0
    ? ((completedResults.filter((r: any) => (r.score || 0) / (r.max_score || 20) >= 0.5).length / completedResults.length) * 100).toFixed(0)
    : "—";

  return (
    <DashboardLayout role="student">
      <PageHeader title="Histórico Académico" subtitle="Registo completo de desempenho" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Card><CardContent className="p-4 text-center"><p className="text-2xl font-heading font-bold text-foreground">{avgScore}</p><p className="text-xs text-muted-foreground">Média Geral</p></CardContent></Card>
        <Card><CardContent className="p-4 text-center"><p className="text-2xl font-heading font-bold text-foreground">{completedResults.length}</p><p className="text-xs text-muted-foreground">Avaliações Concluídas</p></CardContent></Card>
        <Card><CardContent className="p-4 text-center"><p className="text-2xl font-heading font-bold text-secondary">{passRate}%</p><p className="text-xs text-muted-foreground">Taxa Aprovação</p></CardContent></Card>
      </div>
      <Card>
        <CardContent className="p-0">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Avaliação</th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Disciplina</th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Tipo</th>
                <th className="text-center p-4 text-xs font-medium text-muted-foreground">Nota</th>
                <th className="text-center p-4 text-xs font-medium text-muted-foreground">Estado</th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Data</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && <tr><td colSpan={6} className="p-4 text-center text-sm text-muted-foreground">A carregar...</td></tr>}
              {!isLoading && results.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-sm text-muted-foreground">Sem histórico.</td></tr>}
              {results.map((r: any) => {
                const passed = r.status === "completed" && (r.score || 0) / (r.max_score || 20) >= 0.5;
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                    <td className="p-3 text-sm font-medium">{r.tests?.title}</td>
                    <td className="p-3 text-xs text-muted-foreground">{r.tests?.subjects?.name}</td>
                    <td className="p-3"><Badge variant="outline" className="text-[10px]">{r.tests?.test_type === "exam" ? "Exame" : "Teste"}</Badge></td>
                    <td className="p-3 text-center text-sm font-bold">{r.status === "completed" ? `${r.score || 0}/${r.max_score || 20}` : "—"}</td>
                    <td className="p-3 text-center">
                      <Badge variant={r.status === "terminated" ? "destructive" : passed ? "default" : r.status === "completed" ? "destructive" : "secondary"} className="text-[10px]">
                        {r.status === "terminated" ? "Encerrado" : r.status === "completed" ? (passed ? "Aprovado" : "Reprovado") : "Em progresso"}
                      </Badge>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">{r.finished_at ? new Date(r.finished_at).toLocaleDateString("pt") : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}
