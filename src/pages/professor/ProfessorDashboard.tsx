import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { StatsCard, PageHeader } from "@/components/dashboard/StatsCard";
import { BookOpen, Users, ClipboardList, FileText, Upload, PenTool, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { useTheme } from "@/contexts/ThemeContext";

export default function ProfessorDashboard() {
  const { user, profile, roles } = useAuth();
  const { chartPalette } = useTheme();
  const isAdmin = roles.includes("admin");
  const navigate = useNavigate();

  const { data: subjects = [] } = useQuery({
    queryKey: ["professor-subjects", user?.id, isAdmin],
    queryFn: async () => {
      let query = supabase
        .from("subjects")
        .select("*, modules(id)");
      if (!isAdmin) {
        query = query.eq("professor_id", user!.id);
      }
      const { data } = await query;
      const subjectIds = (data || []).map((s: any) => s.id);
      const { data: enrollData } = subjectIds.length
        ? await supabase.from("enrollments").select("subject_id").in("subject_id", subjectIds)
        : { data: [] };
      return (data || []).map((s: any) => ({
        ...s,
        moduleCount: s.modules?.length || 0,
        studentCount: (enrollData || []).filter((e: any) => e.subject_id === s.id).length,
      }));
    },
    enabled: !!user,
  });

  const { data: tests = [] } = useQuery({
    queryKey: ["professor-tests", user?.id],
    queryFn: async () => {
      const subjectIds = subjects.map((s: any) => s.id);
      if (!subjectIds.length) return [];
      const { data } = await supabase
        .from("tests")
        .select("*, subjects(name), exam_results(id)")
        .in("subject_id", subjectIds)
        .order("created_at", { ascending: false })
        .limit(5);
      return data || [];
    },
    enabled: subjects.length > 0,
  });

  const { data: materialCount = 0 } = useQuery({
    queryKey: ["professor-material-count", user?.id],
    queryFn: async () => {
      const subjectIds = subjects.map((s: any) => s.id);
      if (!subjectIds.length) return 0;
      const { data: mods } = await supabase.from("modules").select("id").in("subject_id", subjectIds);
      if (!mods?.length) return 0;
      const { count } = await supabase.from("materials").select("id", { count: "exact", head: true }).in("module_id", mods.map(m => m.id));
      return count || 0;
    },
    enabled: subjects.length > 0,
  });

  const totalStudents = subjects.reduce((a: number, s: any) => a + s.studentCount, 0);

  const chartData = subjects.map((s: any) => ({ name: s.name?.substring(0, 15), alunos: s.studentCount, modulos: s.moduleCount }));

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title={isAdmin ? "Painel Docente (Visão Global)" : "Dashboard do Professor"}
        subtitle={`Bem-vindo(a), ${profile?.full_name || (isAdmin ? "Administrador" : "Professor")}`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatsCard title="Disciplinas" value={String(subjects.length)} icon={BookOpen} variant="primary" onClick={() => navigate("/professor/subjects")} />
        <StatsCard title="Estudantes" value={String(totalStudents)} icon={Users} onClick={() => navigate("/professor/grades")} />
        <StatsCard title="Testes/Exames" value={String(tests.length)} icon={ClipboardList} variant="secondary" onClick={() => navigate("/professor/tests")} />
        <StatsCard title="Materiais" value={String(materialCount)} icon={FileText} onClick={() => navigate("/professor/materials")} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Card>
            <CardHeader>
              <CardTitle className="font-heading flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-secondary" /> Minhas Disciplinas
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {subjects.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma disciplina atribuída.</p>}
              {subjects.map((s: any) => (
                <div key={s.id} className="p-4 rounded-lg bg-muted/50 hover:bg-muted transition-colors cursor-pointer" onClick={() => navigate("/professor/subjects")}>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-semibold">{s.name}</h4>
                    <Badge variant="secondary" className="text-[10px]">{s.moduleCount} módulos</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{s.studentCount} estudantes</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </motion.div>

        <div className="space-y-4">
          {chartData.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
              <Card>
                <CardHeader><CardTitle className="font-heading text-base">Estudantes por Disciplina</CardTitle></CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={chartData}>
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="alunos" fill={chartPalette[0]} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </motion.div>
          )}

          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-base flex items-center gap-2">
                  <PenTool className="h-5 w-5 text-secondary" /> Ações Rápidas
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2">
                {[
                  { label: "Novo Módulo", icon: Upload, url: "/professor/modules" },
                  { label: "Criar Teste", icon: PenTool, url: "/professor/tests" },
                  { label: "Criar Exame", icon: ClipboardList, url: "/professor/exams" },
                  { label: "Novo Tópico", icon: MessageSquare, url: "/professor/forum" },
                ].map((action, i) => (
                  <button key={i} onClick={() => navigate(action.url)} className="flex items-center gap-2 p-3 rounded-lg bg-muted/50 hover:bg-muted text-xs font-medium transition-colors">
                    <action.icon className="h-3.5 w-3.5 text-secondary" />
                    {action.label}
                  </button>
                ))}
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </DashboardLayout>
  );
}
