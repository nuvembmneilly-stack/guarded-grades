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
import { Plus, Users, BookOpen } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export default function AdminCourses() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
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
      data?.forEach((s) => { if (s.course_id) counts[s.course_id] = (counts[s.course_id] || 0) + 1; });
      return counts;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("courses").insert({ name, description: description || null, created_by: user?.id });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success("Curso criado com sucesso!");
      setOpen(false);
      setName("");
      setDescription("");
    },
    onError: () => toast.error("Erro ao criar curso"),
  });

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Gestão de Cursos"
        subtitle="Criar e gerir cursos da plataforma"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus className="h-4 w-4" /> Novo Curso</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Criar Novo Curso</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Nome do Curso</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Engenharia Informática" />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição do curso..." />
                </div>
                <Button onClick={() => createMutation.mutate()} disabled={!name.trim() || createMutation.isPending} className="w-full">
                  {createMutation.isPending ? "A criar..." : "Criar Curso"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Card key={i} className="h-32 animate-pulse bg-muted" />)}
        </div>
      ) : courses.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum curso criado ainda.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((c) => (
            <Card key={c.id} className="hover:shadow-elevated transition-shadow cursor-pointer">
              <CardHeader className="pb-3">
                <CardTitle className="font-heading text-base">{c.name}</CardTitle>
              </CardHeader>
              <CardContent>
                {c.description && <p className="text-xs text-muted-foreground mb-2">{c.description}</p>}
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1"><BookOpen className="h-3.5 w-3.5" /> {subjectCounts[c.id] || 0} disciplinas</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
}
