import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Users, Mail, BookOpen, Search, ShieldCheck, Plus, Pencil, Trash2, UserPlus, CheckCircle2 } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

function getInitials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((n) => n[0].toUpperCase()).join("");
}

const AVATAR_COLORS = [
  "bg-teal-500", "bg-emerald-500", "bg-cyan-500", "bg-blue-500",
  "bg-indigo-500", "bg-purple-500", "bg-amber-500", "bg-violet-500",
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

export default function AdminProfessors() {
  const queryClient = useQueryClient();
  const { adminCreateUser } = useAuth();
  const [search, setSearch] = useState("");

  // Modal para criar professor
  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("Professor123!");
  const [newSubjectId, setNewSubjectId] = useState("none");

  // Modal para atribuir disciplina
  const [assignOpen, setAssignOpen] = useState(false);
  const [selectedProfForAssign, setSelectedProfForAssign] = useState<any>(null);
  const [assignSubjectId, setAssignSubjectId] = useState("");

  // Modal para editar professor
  const [editOpen, setEditOpen] = useState(false);
  const [editingProf, setEditingProf] = useState<any>(null);
  const [editName, setEditName] = useState("");

  const { data: professors = [], isLoading } = useQuery({
    queryKey: ["admin-professors"],
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "professor");
      if (!roles?.length) return [];
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase.from("profiles").select("*").in("id", ids);
      return profiles ?? [];
    },
  });

  const { data: allSubjects = [] } = useQuery({
    queryKey: ["admin-all-subjects-list"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("id, name, professor_id");
      return data ?? [];
    },
  });

  const { data: subjectCounts = {} } = useQuery({
    queryKey: ["admin-prof-subject-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("professor_id");
      const counts: Record<string, number> = {};
      data?.forEach((s) => {
        if (s.professor_id) counts[s.professor_id] = (counts[s.professor_id] || 0) + 1;
      });
      return counts;
    },
  });

  const totalAssignedSubjects = Object.values(subjectCounts).reduce((a: number, b: number) => a + b, 0);

  // Mutation para criar professor (mantendo a sessão do Administrador ativa)
  const createProfMutation = useMutation({
    mutationFn: async () => {
      if (!newFullName.trim() || !newEmail.trim() || !newPassword) {
        throw new Error("Preencha todos os campos obrigatórios.");
      }

      const { error } = await adminCreateUser(newEmail, newPassword, newFullName, "professor", {
        subjectId: newSubjectId !== "none" ? newSubjectId : undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-professors"] });
      queryClient.invalidateQueries({ queryKey: ["admin-prof-subject-counts"] });
      toast.success("Professor registado com sucesso!");
      setCreateOpen(false);
      setNewFullName("");
      setNewEmail("");
      setNewPassword("Professor123!");
      setNewSubjectId("none");
    },
    onError: (err: any) => toast.error("Erro ao criar professor: " + (err?.message || "")),
  });

  // Mutation para vincular disciplina
  const assignSubjectMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProfForAssign || !assignSubjectId) return;
      const { error } = await supabase
        .from("subjects")
        .update({ professor_id: selectedProfForAssign.id })
        .eq("id", assignSubjectId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-prof-subject-counts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-all-subjects-list"] });
      toast.success("Disciplina atribuída ao professor!");
      setAssignOpen(false);
      setSelectedProfForAssign(null);
      setAssignSubjectId("");
    },
    onError: (err: any) => toast.error("Erro ao atribuir disciplina: " + (err?.message || "")),
  });

  // Mutation para editar perfil do professor
  const updateProfMutation = useMutation({
    mutationFn: async () => {
      if (!editingProf || !editName.trim()) return;
      const { error } = await (supabase as any)
        .from("profiles")
        .update({ full_name: editName.trim() })
        .eq("id", editingProf.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-professors"] });
      toast.success("Dados do professor atualizados!");
      setEditOpen(false);
      setEditingProf(null);
      setEditName("");
    },
    onError: (err: any) => toast.error("Erro ao atualizar: " + (err?.message || "")),
  });

  // Mutation para remover papel de professor
  const removeRoleMutation = useMutation({
    mutationFn: async (profId: string) => {
      // 1. Desvincular disciplinas do professor
      await supabase.from("subjects").update({ professor_id: null }).eq("professor_id", profId);
      // 2. Remover da tabela user_roles
      const { error } = await supabase.from("user_roles").delete().eq("user_id", profId).eq("role", "professor");
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-professors"] });
      queryClient.invalidateQueries({ queryKey: ["admin-prof-subject-counts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-all-subjects-list"] });
      toast.success("Professor removido do corpo docente.");
    },
    onError: (err: any) => toast.error("Erro ao remover professor: " + (err?.message || "")),
  });

  const filtered = professors.filter(
    (p: any) =>
      p.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      p.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Professores"
        subtitle="Gerir corpo docente, cadastro e atribuição de disciplinas"
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 shadow-sm">
                <UserPlus className="h-4 w-4" /> Novo Professor
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-heading">
                  <UserPlus className="h-5 w-5 text-emerald-600" />
                  Registar Novo Professor
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Nome Completo</Label>
                  <Input
                    placeholder="Ex: Prof. Dr. Carlos Silva"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Endereço de E-mail</Label>
                  <Input
                    type="email"
                    placeholder="carlos.silva@uni.pt"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Palavra-passe Inicial</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-9"
                  />
                  <p className="text-[10px] text-muted-foreground">O docente poderá alterar a senha após o primeiro login.</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Atribuir Disciplina Inicial (Opcional)</Label>
                  <Select value={newSubjectId} onValueChange={setNewSubjectId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Selecionar disciplina..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhuma por agora</SelectItem>
                      {allSubjects.map((s: any) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={() => createProfMutation.mutate()}
                  disabled={!newFullName.trim() || !newEmail.trim() || createProfMutation.isPending}
                  className="w-full mt-2"
                >
                  {createProfMutation.isPending ? "A registar professor..." : "Registar Professor"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <motion.div {...fadeUp(0)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Professores</p>
                <p className="text-3xl font-heading font-bold mt-1 text-emerald-600">{professors.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <Users className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.05)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Disciplinas Atribuídas</p>
                <p className="text-3xl font-heading font-bold mt-1 text-teal-600">{totalAssignedSubjects}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-teal-500/10 flex items-center justify-center text-teal-600">
                <BookOpen className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.1)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Corpo Docente Ativo</p>
                <p className="text-3xl font-heading font-bold mt-1 text-blue-600">100%</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
                <ShieldCheck className="h-6 w-6" />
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
            placeholder="Pesquisar professor por nome ou email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </motion.div>

      {/* Faculty Cards Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="h-36 animate-pulse bg-muted/60" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="shadow-card">
          <CardContent className="p-12 text-center text-muted-foreground">
            <Users className="h-10 w-10 mx-auto opacity-30 mb-2" />
            <p className="text-sm">Nenhum professor encontrado.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p: any, i: number) => {
            const count = subjectCounts[p.id] || 0;
            const profSubjects = allSubjects.filter((s: any) => s.professor_id === p.id);
            const initials = getInitials(p.full_name || "P");
            const color = avatarColor(p.full_name || "P");

            return (
              <motion.div key={p.id} {...fadeUp(0.15 + i * 0.04)}>
                <Card className="hover:shadow-elevated transition-all duration-300 border hover:border-emerald-500/30 group flex flex-col justify-between h-full">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center text-white text-sm font-bold shadow-sm ${color}`}
                        >
                          {initials}
                        </div>
                        <div>
                          <CardTitle className="font-heading text-sm font-semibold group-hover:text-emerald-600 transition-colors">
                            {p.full_name || "Sem nome"}
                          </CardTitle>
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <Mail className="h-3 w-3" /> {p.email || "—"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingProf(p);
                            setEditName(p.full_name || "");
                            setEditOpen(true);
                          }}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>

                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              title="Remover Professor"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remover papel de professor de "{p.full_name}"?</AlertDialogTitle>
                              <AlertDialogDescription>
                                O docente será removido do corpo docente e as disciplinas lecionadas por ele ficarão sem professor atribuído.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => removeRoleMutation.mutate(p.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Confirmar Remoção
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-0 space-y-3">
                    <div className="p-2.5 rounded-lg bg-muted/30 border border-slate-200/60">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-muted-foreground">Disciplinas Lecionadas:</span>
                        <Badge variant="secondary" className="text-[10px]">
                          {count} {count === 1 ? "disciplina" : "disciplinas"}
                        </Badge>
                      </div>

                      {profSubjects.length > 0 ? (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {profSubjects.map((s: any) => (
                            <span key={s.id} className="text-[10px] bg-background px-2 py-0.5 rounded border text-muted-foreground">
                              {s.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground italic mt-1">Nenhuma disciplina atribuída.</p>
                      )}
                    </div>

                    <div className="pt-2 border-t flex items-center justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedProfForAssign(p);
                          setAssignOpen(true);
                        }}
                        className="text-xs h-7 gap-1 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                      >
                        <BookOpen className="h-3 w-3" /> Atribuir Disciplina
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Modal Atribuir Disciplina */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading">
              <BookOpen className="h-5 w-5 text-emerald-600" />
              Atribuir Disciplina a {selectedProfForAssign?.full_name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Selecionar Disciplina</Label>
              <Select value={assignSubjectId} onValueChange={setAssignSubjectId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Escolha a disciplina..." />
                </SelectTrigger>
                <SelectContent>
                  {allSubjects.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} {s.professor_id ? "(Já possui regente)" : "(Sem professor)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={() => assignSubjectMutation.mutate()}
              disabled={!assignSubjectId || assignSubjectMutation.isPending}
              className="w-full"
            >
              {assignSubjectMutation.isPending ? "A atribuir..." : "Confirmar Atribuição"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Editar Nome */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading">
              <Pencil className="h-4 w-4 text-primary" />
              Editar Professor
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Nome Completo</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-9" />
            </div>
            <Button
              onClick={() => updateProfMutation.mutate()}
              disabled={!editName.trim() || updateProfMutation.isPending}
              className="w-full"
            >
              {updateProfMutation.isPending ? "A guardar..." : "Guardar Alterações"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
