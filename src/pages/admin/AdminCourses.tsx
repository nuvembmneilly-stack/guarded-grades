import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, BookOpen, Search, FolderOpen, Layers, ArrowRight, Pencil, Trash2 } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminCourses() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const { data: courses = [], isLoading } = useQuery({
    queryKey: ["admin-courses"],
    queryFn: async () => {
      const { data } = await supabase.from("courses").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: subjectCounts = {} } = useQuery({
    queryKey: ["admin-course-subject-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("course_id");
      const counts: Record<string, number> = {};
      data?.forEach((s) => {
        if (s.course_id) counts[s.course_id] = (counts[s.course_id] || 0) + 1;
      });
      return counts;
    },
  });

  const totalSubjects = Object.values(subjectCounts).reduce((a: number, b: number) => a + b, 0);

  const createMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("courses").insert({
        name,
        description: description || null,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success("Curso criado com sucesso!");
      setOpen(false);
      setName("");
      setDescription("");
    },
    onError: (e: any) => toast.error("Erro ao criar curso: " + (e?.message || "")),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingCourse) return;
      const { error } = await supabase
        .from("courses")
        .update({
          name,
          description: description || null,
        })
        .eq("id", editingCourse.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success("Curso atualizado com sucesso!");
      setEditOpen(false);
      setEditingCourse(null);
      setName("");
      setDescription("");
    },
    onError: (e: any) => toast.error("Erro ao atualizar curso: " + (e?.message || "")),
  });

  const deleteMutation = useMutation({
    mutationFn: async (courseId: string) => {
      const count = subjectCounts[courseId] || 0;
      if (count > 0) {
        // Desvincular disciplinas do curso antes de eliminar para não quebrar integridade
        await supabase.from("subjects").update({ course_id: null }).eq("course_id", courseId);
      }
      const { error } = await supabase.from("courses").delete().eq("id", courseId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      queryClient.invalidateQueries({ queryKey: ["admin-course-subject-counts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-subjects"] });
      toast.success("Curso eliminado com sucesso!");
    },
    onError: (e: any) => toast.error("Erro ao eliminar curso: " + (e?.message || "")),
  });

  const openEdit = (course: any) => {
    setEditingCourse(course);
    setName(course.name || "");
    setDescription(course.description || "");
    setEditOpen(true);
  };

  const filtered = courses.filter(
    (c: any) =>
      c.name?.toLowerCase().includes(search.toLowerCase()) ||
      c.description?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Gestão de Cursos"
        subtitle="Criar, editar e gerir cursos académicos da plataforma"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 shadow-md hover:shadow-lg transition-shadow">
                <Plus className="h-4 w-4" /> Novo Curso
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="font-heading flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-primary" />
                  Criar Novo Curso
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label>Nome do Curso</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Engenharia Informática" />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição do curso..." rows={3} />
                </div>
                <Button onClick={() => createMutation.mutate()} disabled={!name.trim() || createMutation.isPending} className="w-full">
                  {createMutation.isPending ? "A criar..." : "Criar Curso"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <motion.div {...fadeUp(0)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total de Cursos</p>
                <p className="text-3xl font-heading font-bold mt-1 text-violet-600">{courses.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-violet-500/10 flex items-center justify-center text-violet-600">
                <BookOpen className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.05)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total de Disciplinas</p>
                <p className="text-3xl font-heading font-bold mt-1 text-amber-600">{totalSubjects}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
                <FolderOpen className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.1)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Média por Curso</p>
                <p className="text-3xl font-heading font-bold mt-1 text-blue-600">
                  {courses.length > 0 ? (totalSubjects / courses.length).toFixed(1) : 0}
                </p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
                <Layers className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Filter bar */}
      <motion.div {...fadeUp(0.15)} className="mb-6">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por nome ou descrição do curso..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </motion.div>

      {/* Courses Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Card key={i} className="h-40 animate-pulse bg-muted/60" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="shadow-card">
          <CardContent className="p-12 text-center text-muted-foreground">
            <BookOpen className="h-10 w-10 mx-auto opacity-30 mb-2" />
            <p className="text-sm">Nenhum curso encontrado.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c: any, i: number) => {
            const subjectsCount = subjectCounts[c.id] || 0;
            return (
              <motion.div key={c.id} {...fadeUp(0.15 + i * 0.04)}>
                <Card className="hover:shadow-elevated transition-all duration-300 border hover:border-violet-500/30 group flex flex-col justify-between h-full">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="font-heading text-base group-hover:text-violet-600 transition-colors">
                        {c.name}
                      </CardTitle>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="secondary" className="text-[10px] font-normal">
                          {subjectsCount} {subjectsCount === 1 ? "disciplina" : "disciplinas"}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(c)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          title="Editar Curso"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              title="Eliminar Curso"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Eliminar o curso "{c.name}"?</AlertDialogTitle>
                              <AlertDialogDescription>
                                {subjectsCount > 0
                                  ? `Atenção: Este curso possui ${subjectsCount} disciplina(s) vinculada(s). Ao eliminar o curso, as disciplinas serão desvinculadas mas mantidas no sistema.`
                                  : "Esta ação não pode ser desfeita e removerá o curso permanentemente."}
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteMutation.mutate(c.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Eliminar
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0 flex-1 flex flex-col justify-between">
                    <p className="text-xs text-muted-foreground line-clamp-2 mb-4">
                      {c.description || "Sem descrição disponível."}
                    </p>
                    <div className="pt-3 border-t flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-muted-foreground">
                        Criado em {new Date(c.created_at).toLocaleDateString("pt-PT")}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs h-7 gap-1 px-2 text-primary hover:bg-primary/10"
                          onClick={() => navigate(`/admin/curriculum?course=${c.id}`)}
                        >
                          <Layers className="h-3 w-3" /> Plano Curricular
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs h-7 gap-1 px-2 text-violet-600 hover:text-violet-700 hover:bg-violet-500/10"
                          onClick={() => navigate("/admin/subjects")}
                        >
                          Disciplinas <ArrowRight className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Modal de Edição de Curso */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <Pencil className="h-4 w-4 text-primary" />
              Editar Curso
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Nome do Curso</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do curso..." />
            </div>
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição do curso..." rows={3} />
            </div>
            <Button
              onClick={() => updateMutation.mutate()}
              disabled={!name.trim() || updateMutation.isPending}
              className="w-full"
            >
              {updateMutation.isPending ? "A atualizar..." : "Guardar Alterações"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
