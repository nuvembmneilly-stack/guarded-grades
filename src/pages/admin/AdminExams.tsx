import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Clock, Users, Shield, Search, ClipboardList, CheckCircle2, PlayCircle, Calendar } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminExams() {
  const [search, setSearch] = useState("");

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
      const counts: Record<string, { total: number; active: number; completed: number }> = {};
      data?.forEach((r) => {
        if (!counts[r.test_id]) counts[r.test_id] = { total: 0, active: 0, completed: 0 };
        counts[r.test_id].total++;
        if (r.status === "in_progress") counts[r.test_id].active++;
        if (r.status === "completed") counts[r.test_id].completed++;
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

  const activeExamsCount = tests.filter((t) => getStatus(t) === "Em curso").length;
  const secureExamsCount = tests.filter((t) => t.is_secure).length;
  const totalSubmissions = Object.values(resultCounts).reduce((acc: number, curr: any) => acc + (curr.total || 0), 0);

  const filtered = tests.filter(
    (t: any) =>
      t.title?.toLowerCase().includes(search.toLowerCase()) ||
      (t.subjects as any)?.name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Gestão de Exames" subtitle="Supervisionar todos os exames e avaliações da plataforma" />

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <motion.div {...fadeUp(0)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Exames</p>
                <p className="text-3xl font-heading font-bold mt-1 text-primary">{tests.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <ClipboardList className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.05)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Em Curso</p>
                <p className="text-3xl font-heading font-bold mt-1 text-emerald-600">{activeExamsCount}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <PlayCircle className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.1)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Protegidos (Proctoring)</p>
                <p className="text-3xl font-heading font-bold mt-1 text-blue-600">{secureExamsCount}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
                <Shield className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.15)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Submissões Totais</p>
                <p className="text-3xl font-heading font-bold mt-1 text-violet-600">{totalSubmissions}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-violet-500/10 flex items-center justify-center text-violet-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Filter bar */}
      <motion.div {...fadeUp(0.2)} className="mb-6">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por título de exame ou disciplina..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </motion.div>

      {/* Exam Cards List */}
      <div className="space-y-3">
        {isLoading ? (
          [1, 2, 3].map((i) => <Card key={i} className="h-24 animate-pulse bg-muted/60" />)
        ) : filtered.length === 0 ? (
          <Card className="shadow-card">
            <CardContent className="p-12 text-center text-muted-foreground">
              <ClipboardList className="h-10 w-10 mx-auto opacity-30 mb-2" />
              <p className="text-sm">Nenhum exame encontrado.</p>
            </CardContent>
          </Card>
        ) : (
          filtered.map((e: any, i: number) => {
            const status = getStatus(e);
            const counts = resultCounts[e.id] || { total: 0, active: 0, completed: 0 };
            return (
              <motion.div key={e.id} {...fadeUp(0.2 + i * 0.03)}>
                <Card className="hover:shadow-elevated transition-all duration-300 border hover:border-primary/30 group">
                  <CardContent className="p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-heading font-semibold text-foreground group-hover:text-primary transition-colors">
                            {e.title}
                          </h4>
                          {e.is_secure && (
                            <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[9px] gap-1">
                              <Shield className="h-3 w-3" /> Anti-Cola
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {(e as any).subjects?.name || "Sem disciplina associada"}
                        </p>
                      </div>

                      <div className="flex items-center gap-4 flex-wrap">
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 px-2.5 py-1 rounded-full">
                          <Clock className="h-3.5 w-3.5 opacity-70" />
                          <span>{e.duration_minutes} min</span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 px-2.5 py-1 rounded-full">
                          <Users className="h-3.5 w-3.5 opacity-70" />
                          <span>{counts.total} participantes</span>
                        </div>

                        <Badge
                          variant={
                            status === "Em curso"
                              ? "default"
                              : status === "Agendado"
                              ? "secondary"
                              : "outline"
                          }
                          className={`text-[10px] px-3 py-0.5 ${
                            status === "Em curso"
                              ? "bg-emerald-500 text-white border-0 animate-pulse"
                              : status === "Agendado"
                              ? "bg-blue-500/10 text-blue-600 border-blue-500/20"
                              : "bg-slate-500/10 text-slate-600 border-slate-500/20"
                          }`}
                        >
                          {status}
                        </Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })
        )}
      </div>
    </DashboardLayout>
  );
}

