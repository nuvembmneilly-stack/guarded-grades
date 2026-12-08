import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import {
  GraduationCap, Search, Mail, Calendar, Users, CheckCircle2,
  UserPlus, Pencil, Trash2, BookOpen, Layers, Plus, Camera, Upload
} from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { executeSmartEnrollment, fetchCourseCurriculumData } from "@/lib/curriculumService";
import { toast } from "sonner";

function getInitials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((n) => n[0].toUpperCase()).join("");
}

const AVATAR_COLORS = [
  "bg-violet-500", "bg-blue-500", "bg-emerald-500", "bg-amber-500",
  "bg-rose-500", "bg-cyan-500", "bg-fuchsia-500", "bg-orange-500",
];

function avatarColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminStudents() {
  const queryClient = useQueryClient();
  const { adminCreateUser } = useAuth();
  const [search, setSearch] = useState("");

  // Modal Novo Estudante
  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("Estudante123!");
  const [newCourseId, setNewCourseId] = useState("none");
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);

  // Modal Ver/Gerir Inscrições
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [selectedStudentForEnroll, setSelectedStudentForEnroll] = useState<any>(null);
  const [enrollCourseId, setEnrollCourseId] = useState("");
  const [enrollYear, setEnrollYear] = useState(1);

  // Modal Editar
  const [editOpen, setEditOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | null>(null);

  const { data: students = [], isLoading } = useQuery({
    queryKey: ["admin-students"],
    queryFn: async () => {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "student");
      if (!roles?.length) return [];
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("*")
        .in("id", ids);

      const usersRes = await (supabase as any)
        .from("users_view")
        .select("id, email")
        .in("id", ids);

      const users = usersRes.data || [];

      return (profiles ?? []).map((p: any) => ({
        ...p,
        email: users.find((u: any) => u.id === p.id)?.email || p.email || "—",
      }));
    },
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["admin-all-courses-list"],
    queryFn: async () => {
      const { data } = await supabase.from("courses").select("id, name");
      return data ?? [];
    },
  });

  // Buscar matrículas do estudante selecionado
  const { data: studentEnrollments = [], refetch: refetchEnrollments } = useQuery({
    queryKey: ["admin-student-enrollments", selectedStudentForEnroll?.id],
    queryFn: async () => {
      if (!selectedStudentForEnroll) return [];
      const { data: ce } = await supabase
        .from("course_enrollments")
        .select("course_id, courses(id, name)")
        .eq("student_id", selectedStudentForEnroll.id);

      const { data: se } = await supabase
        .from("enrollments")
        .select("subject_id, subjects(id, name)")
        .eq("student_id", selectedStudentForEnroll.id);

      return {
        courses: (ce || []).map((c: any) => c.courses).filter(Boolean),
        subjects: (se || []).map((s: any) => s.subjects).filter(Boolean),
      };
    },
    enabled: !!selectedStudentForEnroll,
  });

  // Mutation Criar Estudante (sem perder a sessão do Administrador)
  const createStudentMutation = useMutation({
    mutationFn: async () => {
      if (!newFullName.trim() || !newEmail.trim() || !newPassword) {
        throw new Error("Preencha todos os campos obrigatórios.");
      }

      const { error } = await adminCreateUser(
        newEmail,
        newPassword,
        newFullName,
        "student",
        {
          courseId: newCourseId !== "none" ? newCourseId : undefined,
          referencePhotoFile: newPhotoFile,
        }
      );

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-students"] });
      toast.success("Perfil do estudante criado com sucesso!");
      setCreateOpen(false);
      setNewFullName("");
      setNewEmail("");
      setNewPassword("Estudante123!");
      setNewCourseId("none");
      setNewPhotoFile(null);
      setNewPhotoPreview(null);
    },
    onError: (err: any) => toast.error("Erro ao criar estudante: " + (err?.message || "")),
  });

  // Mutation Inscrever em mais um Curso (usa Matrícula Inteligente quando existir plano curricular)
  const enrollMoreMutation = useMutation({
    mutationFn: async () => {
      if (!selectedStudentForEnroll || !enrollCourseId) return;

      try {
        const curriculumData = await fetchCourseCurriculumData(enrollCourseId);
        if (curriculumData.activePlan) {
          await executeSmartEnrollment({
            studentId: selectedStudentForEnroll.id,
            courseId: enrollCourseId,
            targetYear: enrollYear,
          });
          return;
        }
      } catch (smartErr: any) {
        if (smartErr?.message && !smartErr.message.includes("schema") && !smartErr.message.includes("does not exist")) {
          throw smartErr;
        }
      }

      await supabase.from("course_enrollments").upsert(
        {
          student_id: selectedStudentForEnroll.id,
          course_id: enrollCourseId,
        },
        { onConflict: "student_id,course_id" }
      );

      const { data: courseSubjects } = await supabase
        .from("subjects")
        .select("id")
        .eq("course_id", enrollCourseId);

      if (courseSubjects?.length) {
        const enrollRecords = courseSubjects.map((s: any) => ({
          student_id: selectedStudentForEnroll.id,
          subject_id: s.id,
        }));
        await supabase.from("enrollments").insert(enrollRecords).catch(() => undefined);
      }
    },
    onSuccess: () => {
      refetchEnrollments();
      queryClient.invalidateQueries({ queryKey: ["admin-student-enrollments"] });
      queryClient.invalidateQueries({ queryKey: ["course-matriculated-students"] });
      toast.success("Estudante matriculado no curso e respetivas disciplinas!");
      setEnrollCourseId("");
      setEnrollYear(1);
    },
    onError: (err: any) => toast.error("Erro na inscrição: " + (err?.message || "")),
  });

  // Mutation Editar Perfil do Estudante (Nome, Email e Foto Oficial)
  const updateStudentMutation = useMutation({
    mutationFn: async () => {
      if (!editingStudent || !editName.trim()) return;

      let uploadedPhotoUrl: string | null = null;
      if (editPhotoFile) {
        const ext = editPhotoFile.name.split(".").pop() || "jpg";
        const path = `profiles/${editingStudent.id}/reference_${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("exam_photos")
          .upload(path, editPhotoFile, { contentType: editPhotoFile.type || "image/jpeg", upsert: true });

        if (!uploadErr) {
          const { data: pub } = supabase.storage.from("exam_photos").getPublicUrl(path);
          uploadedPhotoUrl = pub?.publicUrl || null;
        } else {
          const { error: matErr } = await supabase.storage
            .from("materials")
            .upload(path, editPhotoFile, { contentType: editPhotoFile.type || "image/jpeg", upsert: true });
          if (matErr) throw matErr;
          const { data: pub } = supabase.storage.from("materials").getPublicUrl(path);
          uploadedPhotoUrl = pub?.publicUrl || null;
        }
      }

      const patch: Record<string, any> = {
        full_name: editName.trim(),
      };
      if (editEmail.trim()) {
        patch.email = editEmail.trim().toLowerCase();
      }
      if (uploadedPhotoUrl) {
        patch.reference_photo_url = uploadedPhotoUrl;
        patch.avatar_url = uploadedPhotoUrl;
      }

      const { error } = await (supabase as any)
        .from("profiles")
        .update(patch)
        .eq("id", editingStudent.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-students"] });
      toast.success("Perfil do estudante atualizado!");
      setEditOpen(false);
      setEditingStudent(null);
      setEditName("");
      setEditEmail("");
      setEditPhotoFile(null);
      setEditPhotoPreview(null);
    },
    onError: (err: any) => toast.error("Erro ao atualizar perfil: " + (err?.message || "")),
  });

  // Mutation Remover Papel de Estudante
  const removeRoleMutation = useMutation({
    mutationFn: async (studentId: string) => {
      const { error } = await supabase.from("user_roles").delete().eq("user_id", studentId).eq("role", "student");
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-students"] });
      toast.success("Estudante desativado do sistema.");
    },
    onError: (err: any) => toast.error("Erro: " + (err?.message || "")),
  });

  const filtered = students.filter(
    (s: any) =>
      s.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      s.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Estudantes"
        subtitle="Gerir estudantes matriculados, criação de contas e inscrições curriculares"
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 shadow-sm">
                <UserPlus className="h-4 w-4" /> Novo Estudante
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-heading">
                  <UserPlus className="h-5 w-5 text-blue-600" />
                  Cadastrar Novo Estudante
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Nome Completo</Label>
                  <Input
                    placeholder="Ex: Ana Beatriz Santos"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Endereço de E-mail</Label>
                  <Input
                    type="email"
                    placeholder="ana.santos@exemplo.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Senha Inicial</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Curso de Matrícula (Opcional)</Label>
                  <Select value={newCourseId} onValueChange={setNewCourseId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Selecionar curso..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum por agora</SelectItem>
                      {courses.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-muted-foreground" />
                    Fotografia de Referência (Opcional)
                  </Label>
                  <div className="flex items-center gap-3">
                    {newPhotoPreview ? (
                      <img
                        src={newPhotoPreview}
                        alt="Pré-visualização"
                        className="h-12 w-12 rounded-lg object-cover border shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-lg border border-dashed bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                        <Camera className="h-4 w-4" />
                      </div>
                    )}
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        setNewPhotoFile(file);
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = () => setNewPhotoPreview(String(reader.result || ""));
                          reader.readAsDataURL(file);
                        } else {
                          setNewPhotoPreview(null);
                        }
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <Button
                  onClick={() => createStudentMutation.mutate()}
                  disabled={!newFullName.trim() || !newEmail.trim() || createStudentMutation.isPending}
                  className="w-full mt-2"
                >
                  {createStudentMutation.isPending ? "A registar estudante..." : "Criar Perfil de Estudante"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <motion.div {...fadeUp(0)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Estudantes</p>
                <p className="text-3xl font-heading font-bold mt-1 text-blue-600">{students.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
                <GraduationCap className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.05)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Ativos</p>
                <p className="text-3xl font-heading font-bold mt-1 text-emerald-600">{students.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.1)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Filtrados</p>
                <p className="text-3xl font-heading font-bold mt-1 text-violet-600">{filtered.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-violet-500/10 flex items-center justify-center text-violet-600">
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
                <GraduationCap className="h-5 w-5 text-primary" />
                Lista de Estudantes
              </CardTitle>
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Pesquisar por nome ou email..."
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
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Estudante</th>
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Email</th>
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Estado</th>
                    <th className="text-left p-4 text-xs font-medium text-muted-foreground">Data de Registo</th>
                    <th className="text-right p-4 text-xs font-medium text-muted-foreground">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-muted-foreground">
                        A carregar estudantes...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-muted-foreground">
                        Nenhum estudante encontrado.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((s: any) => {
                      const color = avatarColor(s.full_name || "");
                      const photoUrl = s.reference_photo_url || s.avatar_url;
                      return (
                        <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                          <td className="p-4">
                            <div className="flex items-center gap-3">
                              {photoUrl ? (
                                <img
                                  src={photoUrl}
                                  alt={s.full_name}
                                  className="w-9 h-9 rounded-full object-cover border shrink-0"
                                />
                              ) : (
                                <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0 ${color}`}>
                                  {getInitials(s.full_name || "Estudante")}
                                </div>
                              )}
                              <div>
                                <span className="text-sm font-medium text-foreground block">{s.full_name}</span>
                                <span className="text-[11px] text-muted-foreground sm:hidden">{s.email}</span>
                              </div>
                            </div>
                          </td>
                          <td className="p-4 text-sm text-muted-foreground">
                            <div className="flex items-center gap-1.5">
                              <Mail className="h-3.5 w-3.5 opacity-60" />
                              <span>{s.email}</span>
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px]">
                                Ativo
                              </Badge>
                              {photoUrl && (
                                <Badge variant="outline" className="text-[10px] font-normal">
                                  Foto facial
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="p-4 text-xs text-muted-foreground whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 opacity-60" />
                              <span>{s.created_at ? new Date(s.created_at).toLocaleDateString("pt-PT") : "—"}</span>
                            </div>
                          </td>
                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedStudentForEnroll(s);
                                  setEnrollModalOpen(true);
                                }}
                                className="h-7 text-xs px-2 gap-1"
                                title="Ver Cursos e Inscrições"
                              >
                                <BookOpen className="h-3.5 w-3.5 text-primary" /> Matrículas
                              </Button>

                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingStudent(s);
                                  setEditName(s.full_name || "");
                                  setEditEmail(s.email && s.email !== "—" ? s.email : "");
                                  setEditPhotoFile(null);
                                  setEditPhotoPreview(s.reference_photo_url || s.avatar_url || null);
                                  setEditOpen(true);
                                }}
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                title="Editar Perfil"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>

                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                    title="Desativar Estudante"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Desativar estudante "{s.full_name}"?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      O utilizador perderá o papel de estudante e não poderá mais aceder às avaliações da plataforma.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => removeRoleMutation.mutate(s.id)}
                                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    >
                                      Desativar
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Modal Ver/Gerir Inscrições do Estudante */}
      <Dialog open={enrollModalOpen} onOpenChange={setEnrollModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading">
              <BookOpen className="h-5 w-5 text-primary" />
              Matrículas de {selectedStudentForEnroll?.full_name}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                Cursos Inscritos
              </h4>
              {studentEnrollments.courses?.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {studentEnrollments.courses.map((c: any) => (
                    <Badge key={c.id} className="bg-primary/10 text-primary border-primary/20 text-xs py-1">
                      🎓 {c.name}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">Nenhum curso matriculado.</p>
              )}
            </div>

            <div className="border-t pt-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                Disciplinas com Acesso ({studentEnrollments.subjects?.length || 0})
              </h4>
              {studentEnrollments.subjects?.length > 0 ? (
                <div className="max-h-40 overflow-y-auto space-y-1 p-2 rounded-lg bg-muted/20 border">
                  {studentEnrollments.subjects.map((sub: any) => (
                    <div key={sub.id} className="text-xs flex items-center justify-between p-1.5 bg-background rounded border">
                      <span>{sub.name}</span>
                      <span className="text-[10px] text-emerald-600 font-semibold">Ativo</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">Nenhuma disciplina inscrita.</p>
              )}
            </div>

            <div className="border-t pt-3 space-y-2">
              <Label className="text-xs font-bold flex items-center gap-1.5">
                <Plus className="h-4 w-4 text-emerald-600" /> Inscrever em Mais um Curso
              </Label>
              <div className="flex flex-wrap gap-2">
                <Select value={enrollCourseId} onValueChange={setEnrollCourseId}>
                  <SelectTrigger className="h-9 text-xs flex-1 min-w-[160px]">
                    <SelectValue placeholder="Selecionar curso..." />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={String(enrollYear)} onValueChange={(v) => setEnrollYear(Number(v))}>
                  <SelectTrigger className="h-9 text-xs w-[105px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((y) => (
                      <SelectItem key={y} value={String(y)}>
                        {y}.º Ano
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={() => enrollMoreMutation.mutate()}
                  disabled={!enrollCourseId || enrollMoreMutation.isPending}
                  className="h-9 text-xs"
                >
                  Matricular
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Editar Perfil do Estudante */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading">
              <Pencil className="h-4 w-4 text-primary" />
              Editar Perfil do Estudante
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Nome Completo</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Endereço de E-mail</Label>
              <Input
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Fotografia Oficial de Referência</Label>
              <div className="flex items-center gap-3">
                {editPhotoPreview ? (
                  <img
                    src={editPhotoPreview}
                    alt="Foto oficial"
                    className="h-14 w-14 rounded-lg object-cover border shrink-0"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-lg border border-dashed bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                    <Camera className="h-5 w-5" />
                  </div>
                )}
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setEditPhotoFile(file);
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = () => setEditPhotoPreview(String(reader.result || ""));
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <Button
              onClick={() => updateStudentMutation.mutate()}
              disabled={!editName.trim() || updateStudentMutation.isPending}
              className="w-full"
            >
              {updateStudentMutation.isPending ? "A guardar..." : "Guardar Alterações"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
