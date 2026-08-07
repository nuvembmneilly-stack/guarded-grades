import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, ClipboardCheck, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export default function ProfessorSelfAssessments() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("3");

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-sa", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("id, name").eq("professor_id", user!.id);
      return data || [];
    },
    enabled: !!user,
  });

  const { data: modules = [] } = useQuery({
    queryKey: ["prof-modules-sa", user?.id, subjects],
    queryFn: async () => {
      const subIds = subjects.map(s => s.id);
      if (!subIds.length) return [];
      const { data } = await supabase.from("modules").select("id, title, subjects(name)").in("subject_id", subIds);
      return data || [];
    },
    enabled: subjects.length > 0,
  });

  const { data: assessments = [], isLoading } = useQuery({
    queryKey: ["prof-self-assessments", user?.id],
    queryFn: async () => {
      const modIds = modules.map((m: any) => m.id);
      if (!modIds.length) return [];
      const { data } = await supabase
        .from("self_assessments")
        .select("*, modules(title, subjects(name)), self_assessment_questions(id), self_assessment_attempts(id)")
        .in("module_id", modIds)
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: modules.length > 0,
  });

  const createAssessment = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("self_assessments").insert({
        title, description: description || null, module_id: moduleId,
        max_attempts: parseInt(maxAttempts) || 3, created_by: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-self-assessments"] });
      toast.success("Autoavaliação criada!");
      setOpen(false); setTitle(""); setDescription(""); setModuleId(""); setMaxAttempts("3");
    },
    onError: () => toast.error("Erro ao criar autoavaliação"),
  });

  return (
    <DashboardLayout role="professor">
      <PageHeader title="Autoavaliações" subtitle="Criar avaliações formativas para os estudantes" actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="gap-2"><Plus className="h-4 w-4" /> Nova Autoavaliação</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Criar Autoavaliação</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label>Módulo</Label>
                <Select value={moduleId} onValueChange={setModuleId}>
                  <SelectTrigger><SelectValue placeholder="Selecionar módulo" /></SelectTrigger>
                  <SelectContent>
                    {modules.map((m: any) => <SelectItem key={m.id} value={m.id}>{m.title} ({(m as any).subjects?.name})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Título</Label><Input value={title} onChange={e => setTitle(e.target.value)} /></div>
              <div><Label>Descrição</Label><Textarea value={description} onChange={e => setDescription(e.target.value)} /></div>
              <div><Label>Máximo de Tentativas</Label><Input type="number" min="1" value={maxAttempts} onChange={e => setMaxAttempts(e.target.value)} /></div>
              <Button onClick={() => createAssessment.mutate()} disabled={!title || !moduleId || createAssessment.isPending} className="w-full">
                {createAssessment.isPending ? "A criar..." : "Criar Autoavaliação"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      } />
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && assessments.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma autoavaliação criada.</CardContent></Card>}
        {assessments.map((a: any) => (
          <Card key={a.id} className="hover:shadow-elevated transition-shadow">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-secondary/10 flex items-center justify-center">
                    <ClipboardCheck className="h-5 w-5 text-secondary" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold">{a.title}</h4>
                    <p className="text-xs text-muted-foreground">
                      {(a as any).modules?.subjects?.name} · {(a as any).modules?.title} · {a.self_assessment_questions?.length || 0} questões
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px] gap-1">
                    <Users className="h-3 w-3" /> {a.self_assessment_attempts?.length || 0} tentativas
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">Máx. {a.max_attempts}x</Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </DashboardLayout>
  );
}
