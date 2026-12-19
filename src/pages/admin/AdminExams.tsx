import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Clock, Users, Shield, Search, ClipboardList, CheckCircle2, PlayCircle, RotateCcw, Loader2, History } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { authorizeStudentRetake } from "@/lib/assessmentRetakeService";
import { parseActivityDetails } from "@/lib/proctoringEvents";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminExams() {
  const [search, setSearch] = useState("");
  const [selectedExam, setSelectedExam] = useState<any | null>(null);
  const [retakingStudentId, setRetakingStudentId] = useState<string | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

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

  const { data: participants = [], isLoading: loadingParticipants, refetch: refetchParticipants } = useQuery({
    queryKey: ["admin-exam-participants", selectedExam?.id],
    queryFn: async () => {
      if (!selectedExam?.id) return [];
      const { data: rows } = await (supabase as any)
        .from("exam_results")
        .select("*")
        .eq("test_id", selectedExam.id)
        .order("started_at", { ascending: false });

      if (!rows?.length) return [];
      const studentIds = rows.map((r: any) => r.student_id).filter(Boolean);
      const { data: profs } = studentIds.length
        ? await supabase.from("profiles").select("id, full_name, email").in("id", studentIds)
        : { data: [] };
      const profMap = Object.fromEntries((profs || []).map((p: any) => [p.id, p]));

      return rows.map((r: any) => ({
        ...r,
        studentName: profMap[r.student_id]?.full_name || "Estudante",
        studentEmail: profMap[r.student_id]?.email || "—",
      }));
    },
    enabled: !!selectedExam?.id,
  });

  const { data: retakeLogs = [], refetch: refetchRetakes } = useQuery({
    queryKey: ["admin-exam-retake-logs"],
    queryFn: async () => {
      const { data: rows } = await (supabase as any)
        .from("activity_logs")
        .select("*")
        .eq("action", "assessment_retake_authorized")
        .order("created_at", { ascending: false })
        .limit(150);
      if (!rows?.length) return [];

      const userIds = Array.from(
        new Set(
          rows
            .flatMap((r: any) => {
              const d = parseActivityDetails(r.details);
              return [r.user_id, d.authorized_by];
            })
            .filter(Boolean)
        )
      ) as string[];
      const { data: profs } = userIds.length
        ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds)
        : { data: [] };
      const profMap = Object.fromEntries((profs || []).map((p: any) => [p.id, p]));

      return rows.map((r: any) => {
        const d = parseActivityDetails(r.details);
        return {
          ...r,
          studentName: r.user_id ? profMap[r.user_id]?.full_name || "Estudante" : "Estudante",
          authorizedByName: d.authorized_by ? profMap[d.authorized_by]?.full_name || "Admin/Docente" : "Admin/Docente",
          testId: d.test_id || null,
          testTitle: d.test_title || "Avaliação",
          previousStatus: d.previous_status || "—",
          previousScore: d.previous_score,
          reason: d.reason || "Repetição autorizada",
        };
      });
    },
  });

  const handleAuthorizeRetake = async (studentId: string, studentName: string) => {
    if (!selectedExam?.id) return;
    setRetakingStudentId(studentId);
    try {
      await authorizeStudentRetake({
        studentId,
        testId: selectedExam.id,
        reason: "Repetição autorizada pela administração em Gestão de Exames",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${selectedExam.title}".`,
      });
      await Promise.all([refetchParticipants(), refetchRetakes()]);
      queryClient.invalidateQueries({ queryKey: ["admin-exam-result-counts"] });
    } catch (err: any) {
      toast({
        title: "Erro ao mandar repetir",
        description: err?.message || "Não foi possível autorizar a repetição.",
        variant: "destructive",
      });
    } finally {
      setRetakingStudentId(null);
    }
  };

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

      <Tabs defaultValue="exams" className="space-y-4">
        <TabsList>
          <TabsTrigger value="exams">Exames & Avaliações ({filtered.length})</TabsTrigger>
          <TabsTrigger value="retakes" className="gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" /> Tentativas Repetidas ({retakeLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="exams" className="space-y-4">
      {/* Filter bar */}
      <motion.div {...fadeUp(0.2)} className="mb-2">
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

                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => setSelectedExam(e)}
                        >
                          <Users className="h-3.5 w-3.5" /> Participantes / Repetir
                        </Button>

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
        </TabsContent>

        <TabsContent value="retakes">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <History className="h-4 w-4 text-primary" />
                Histórico de Tentativas Repetidas
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-3 font-medium text-muted-foreground">Estudante</th>
                      <th className="text-left p-3 font-medium text-muted-foreground">Avaliação</th>
                      <th className="text-left p-3 font-medium text-muted-foreground">Tentativa Anterior</th>
                      <th className="text-left p-3 font-medium text-muted-foreground">Autorizado por</th>
                      <th className="text-left p-3 font-medium text-muted-foreground">Data/Hora</th>
                    </tr>
                  </thead>
                  <tbody>
                    {retakeLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-muted-foreground">
                          Ainda nenhuma repetição foi autorizada.
                        </td>
                      </tr>
                    ) : (
                      retakeLogs.map((rl: any) => (
                        <tr key={rl.id} className="border-b last:border-0">
                          <td className="p-3 font-medium">{rl.studentName}</td>
                          <td className="p-3">{rl.testTitle}</td>
                          <td className="p-3">
                            <Badge variant="outline" className="text-[10px] mr-1.5">
                              {rl.previousStatus}
                            </Badge>
                            {rl.previousScore !== null && rl.previousScore !== undefined && (
                              <span className="text-muted-foreground">{rl.previousScore} pt</span>
                            )}
                          </td>
                          <td className="p-3">{rl.authorizedByName}</td>
                          <td className="p-3 text-muted-foreground whitespace-nowrap">
                            {new Date(rl.created_at).toLocaleString("pt-PT")}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modal de Participantes com Repetição em 1 Clique */}
      <Dialog open={!!selectedExam} onOpenChange={(open) => !open && setSelectedExam(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">
              Participantes — {selectedExam?.title}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Autoriza um estudante a repetir esta avaliação com apenas 1 clique. O estudante será notificado automaticamente.
            </DialogDescription>
          </DialogHeader>

          {loadingParticipants ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> A carregar participantes...
            </div>
          ) : participants.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Ainda nenhum estudante iniciou ou submeteu esta avaliação.
            </div>
          ) : (
            <div className="space-y-2.5">
              {participants.map((p: any) => {
                const studentPreviousRetakes = retakeLogs.filter(
                  (rl: any) => rl.user_id === p.student_id && rl.testId === selectedExam?.id
                );
                return (
                <div
                  key={p.id || p.student_id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-card"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold truncate">{p.studentName}</p>
                    <p className="text-xs text-muted-foreground truncate">{p.studentEmail}</p>
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <Badge variant={p.status === "terminated" || p.status === "invalidated" ? "destructive" : p.status === "retake_authorized" ? "default" : "outline"} className="text-[10px]">
                        {p.status === "completed" ? "Concluído" :
                         p.status === "in_progress" ? "Em curso" :
                         p.status === "retake_authorized" ? "Repetição Autorizada" :
                         p.status === "terminated" ? "Encerrado" :
                         p.status === "approved" ? "Aprovado" :
                         p.status === "invalidated" ? "Anulado" :
                         p.status === "requires_info" ? "Esclarecimento" : p.status}
                      </Badge>
                      {p.max_score > 0 && (
                        <span className="text-xs text-muted-foreground">
                          Nota: <strong className="text-foreground">{p.score ?? 0}/{p.max_score}</strong>
                        </span>
                      )}
                      {p.tab_switches > 0 && (
                        <span className="text-xs text-amber-600">Saídas aba: {p.tab_switches}</span>
                      )}
                      {studentPreviousRetakes.length > 0 && (
                        <Badge variant="secondary" className="text-[10px] gap-1">
                          <History className="h-3 w-3" /> {studentPreviousRetakes.length} repetição(ões) anterior(es)
                        </Badge>
                      )}
                    </div>
                    {studentPreviousRetakes.length > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        Última repetição autorizada em{" "}
                        {new Date(studentPreviousRetakes[0].created_at).toLocaleString("pt-PT")} (estado anterior:{" "}
                        {studentPreviousRetakes[0].previousStatus}
                        {studentPreviousRetakes[0].previousScore !== null && studentPreviousRetakes[0].previousScore !== undefined
                          ? `, ${studentPreviousRetakes[0].previousScore} pt`
                          : ""}
                        )
                      </p>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={retakingStudentId === p.student_id}
                    onClick={() => handleAuthorizeRetake(p.student_id, p.studentName)}
                    className="gap-1.5 text-xs shrink-0"
                  >
                    <RotateCcw className={`h-3.5 w-3.5 ${retakingStudentId === p.student_id ? "animate-spin" : ""}`} />
                    {retakingStudentId === p.student_id ? "A libertar..." : "Mandar Repetir"}
                  </Button>
                </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

