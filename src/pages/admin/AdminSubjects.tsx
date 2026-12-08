import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, Search, FolderOpen, Users, UserCheck } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminSubjects() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [courseId, setCourseId] = useState("");
  const [professorId, setProfessorId] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const { data: subjects = [], isLoading } = useQuery({
    queryKey: ["admin-subjects"],
    queryFn: async () => {
      const { data: rawSubjects, error } = await supabase
        .from("subjects")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Erro ao buscar disciplinas:", error);
        return [];
      }
      if (!rawSubjects || rawSubjects.length === 0) return [];

      const courseIds = [...new Set(rawSubjects.map((s: any) => s.course_id).filter(Boolean))];
      let courseMap: Record<string, string> = {};
      if (courseIds.length) {
        const { data: coursesData } = await supabase
          .from("courses")
          .select("id, name")
          .in("id", courseIds);
        (coursesData || []).forEach((c: any) => { courseMap[c.id] = c.name; });
      }

      const professorIds = [...new Set(rawSubjects.map((s: any) => s.professor_id).filter(Boolean))];
      let professorMap: Record<string, string> = {};
      if (professorIds.length) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", professorIds);
        (profiles || []).forEach((p: any) => { professorMap[p.id] = p.full_name; });
      }

      return rawSubjects.map((s: any) => ({
        ...s,
        courses: { name: s.course_id ? (courseMap[s.course_id] || "—") : "—" },
        professorName: s.professor_id ? (professorMap[s.professor_id] || "—") : "—",
      }));
    },
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["admin-courses-list"],
    queryFn: async () => {
      const { data } = await supabase.from("courses").select("id, name");
      return data ?? [];
    },
  });

  const { data: professors = [] } = useQuery({
    queryKey: ["admin-professors-list"],
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "professor");
      if (!roles?.length) return [];
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      return profiles ?? [];
    },
  });

  const { data: enrollmentCounts = {} } = useQuery({
    queryKey: ["admin-enrollment-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("enrollments").select("subject_id");
      const counts: Record<string, number> = {};
      data?.forEach((e) => { counts[e.subject_id] = (counts[e.subject_id] || 0) + 1; });
      return counts;
    },
  });

  const totalEnrollments = Object.values(enrollmentCounts).reduce((a: number, b: number) => a + b, 0);
  const subjectsWithProfessor = subjects.filter((s: any) => s.professor_id).length;

  const resetForm = () => { setName(""); setDescription(""); setCourseId(""); setProfessorId(""); setCoverFile(null); setCoverPreview(null); };

  const uploadCoverImage = async (): Promise<string | null> => {
    if (!coverFile) return null;
    try {
      const safeName = coverFile.name.replace(/\s+/g, "_");
      const path = `subjects/${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("materials").upload(path, coverFile, { contentType: coverFile.type });
      if (uploadError) {
        console.warn("Erro no upload de capa:", uploadError.message);
        return null;
      }
      const { data: { publicUrl } } = supabase.storage.from("materials").getPublicUrl(path);
      return publicUrl;
    } catch (e) {
      console.warn("Upload de imagem falhou:", e);
      return null;
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const coverUrl = await uploadCoverImage();
      const payload: any = {
        name,
        description: description || null,
        course_id: courseId || null,
        professor_id: professorId || null,
      };
      if (coverUrl) payload.cover_image = coverUrl;

      let { error } = await supabase.from("subjects").insert(payload);
      if (error && coverUrl && error.message?.includes("cover_image")) {
        delete payload.cover_image;
        const fallback = await supabase.from("subjects").insert(payload);
        error = fallback.error;
      }
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects-page"] });
      toast.success("Disciplina criada com sucesso!");
      setOpen(false); resetForm();
    },
    onError: (e: any) => toast.error("Erro ao criar disciplina: " + (e?.message || "")),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const newCoverUrl = await uploadCoverImage();
      const payload: any = {
        name,
        description: description || null,
        course_id: courseId || null,
        professor_id: professorId || null,
      };
      if (newCoverUrl) {
        payload.cover_image = newCoverUrl;
      }

      let { error } = await supabase.from("subjects").update(payload).eq("id", editingSubject.id);
      if (error && newCoverUrl && error.message?.includes("cover_image")) {
        delete payload.cover_image;
        const fallback = await supabase.from("subjects").update(payload).eq("id", editingSubject.id);
        error = fallback.error;
      }
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects-page"] });
      toast.success("Disciplina atualizada!");
      setEditOpen(false); setEditingSubject(null); resetForm();
    },
    onError: (e: any) => toast.error("Erro ao atualizar disciplina: " + (e?.message || "")),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("subjects").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-subjects"] });
      toast.success("Disciplina eliminada!");
    },
    onError: () => toast.error("Erro ao eliminar disciplina"),
  });

  const openEdit = (s: any) => {
    setEditingSubject(s);
    setName(s.name);
    setDescription(s.description || "");
    setCourseId(s.course_id || "");
    setProfessorId(s.professor_id || "");
    setCoverPreview(s.cover_image || null);
    setEditOpen(true);
  };

  const filtered = subjects.filter(
    (s: any) =>
      s.name?.toLowerCase().includes(search.toLowerCase()) ||
      s.description?.toLowerCase().includes(search.toLowerCase()) ||
      s.courses?.name?.toLowerCase().includes(search.toLowerCase()) ||
      s.professorName?.toLowerCase().includes(search.toLowerCase())
  );

  const SubjectForm = ({ onSubmit, isPending, buttonText }: { onSubmit: () => void; isPending: boolean; buttonText: string }) => (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Nome</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Matemática Discreta" />
      </div>
      <div className="space-y-2">
        <Label>Descrição</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição da disciplina..." />
      </div>
      <div className="space-y-2">
        <Label>Curso</Label>
        <Select value={courseId} onValueChange={setCourseId}>
          <SelectTrigger><SelectValue placeholder="Selecionar curso" /></SelectTrigger>
          <SelectContent>
            {courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>Professor Responsável</Label>
        <Select value={professorId} onValueChange={setProfessorId}>
          <SelectTrigger><SelectValue placeholder="Selecionar professor" /></SelectTrigger>
          <SelectContent>
            {professors.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>Imagem de Capa da Disciplina (opcional)</Label>
        <Input id="subject-cover" type="file" accept="image/*" onChange={(e) => {
          const f = e.target.files?.[0] || null;
          setCoverFile(f);
          if (f) setCoverPreview(URL.createObjectURL(f));
        }} />
        {coverPreview && (
          <div className="mt-2">
            <p className="text-xs text-muted-foreground mb-1">Pré-visualização da capa:</p>
            <img src={coverPreview} alt="preview" className="h-28 w-full object-cover rounded-lg border shadow-sm" />
          </div>
        )}
      </div>
      <Button onClick={onSubmit} disabled={!name.trim() || isPending} className="w-full">
        {isPending ? "A processar..." : buttonText}
      </Button>
    </div>
  );

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Disciplinas"
        subtitle="Gerir catálogo de disciplinas e atribuições"
        actions={
          <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
            <DialogTrigger asChild>
              <Button className="gap-2 shadow-md hover:shadow-lg transition-shadow">
                <Plus className="h-4 w-4" /> Nova Disciplina
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader><DialogTitle className="font-heading flex items-center gap-2"><FolderOpen className="h-5 w-5 text-primary" />Criar Nova Disciplina</DialogTitle></DialogHeader>
              <SubjectForm onSubmit={() => createMutation.mutate()} isPending={createMutation.isPending} buttonText="Criar Disciplina" />
            </DialogContent>
          </Dialog>
        }
      />

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={(v) => { setEditOpen(v); if (!v) { setEditingSubject(null); resetForm(); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle className="font-heading flex items-center gap-2"><Pencil className="h-5 w-5 text-primary" />Editar Disciplina</DialogTitle></DialogHeader>
          <SubjectForm onSubmit={() => updateMutation.mutate()} isPending={updateMutation.isPending} buttonText="Guardar Alterações" />
        </DialogContent>
      </Dialog>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <motion.div {...fadeUp(0)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Disciplinas</p>
                <p className="text-3xl font-heading font-bold mt-1 text-amber-600">{subjects.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
                <FolderOpen className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.05)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Com Professor</p>
                <p className="text-3xl font-heading font-bold mt-1 text-emerald-600">{subjectsWithProfessor}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <UserCheck className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.1)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Inscrições Totais</p>
                <p className="text-3xl font-heading font-bold mt-1 text-blue-600">{totalEnrollments}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
                <Users className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Main Table Card */}
      <motion.div {...fadeUp(0.15)}>
        <Card className="shadow-card">
          <CardHeader className="pb-4 border-b">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <FolderOpen className="h-5 w-5 text-primary" />
                Catálogo de Disciplinas
              </CardTitle>
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Pesquisar por disciplina, curso ou professor..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Disciplina</th>
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Curso</th>
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Professor Responsável</th>
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Estudantes</th>
                    <th className="text-right p-4 text-xs font-medium text-muted-foreground">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">A carregar disciplinas...</td></tr>
                  ) : filtered.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Nenhuma disciplina encontrada.</td></tr>
                  ) : filtered.map((s: any) => {
                    const defaultImage = "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=900&q=80";
                    const coverImage = (s.cover_image && s.cover_image.trim() !== "") ? s.cover_image : defaultImage;
                    return (
                      <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <img src={coverImage} alt={s.name} className="h-10 w-14 object-cover rounded-lg border shadow-xs shrink-0" />
                            <div>
                              <p className="text-sm font-medium text-foreground">{s.name}</p>
                              {s.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{s.description}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          <Badge variant="outline" className="text-[10px] font-normal">
                            {s.courses?.name || "—"}
                          </Badge>
                        </td>
                        <td className="p-4 text-sm text-foreground">
                          {s.professorName && s.professorName !== "—" ? (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">{s.professorName}</span>
                          ) : (
                            <span className="text-muted-foreground text-xs italic">Não atribuído</span>
                          )}
                        </td>
                        <td className="p-4 text-sm">
                          <Badge variant="secondary" className="text-[10px]">
                            {enrollmentCounts[s.id] || 0} inscritos
                          </Badge>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => openEdit(s)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Eliminar disciplina?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Esta ação irá eliminar permanentemente a disciplina "{s.name}" e todos os dados associados (módulos, tópicos, materiais).
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => deleteMutation.mutate(s.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                    Eliminar
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </DashboardLayout>
  );
}

