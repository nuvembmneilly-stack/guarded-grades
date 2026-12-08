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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Plus, FolderOpen, ChevronDown, FileText, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

export default function ProfessorModules() {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [topicOpen, setTopicOpen] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [topicTitle, setTopicTitle] = useState("");
  const [topicDesc, setTopicDesc] = useState("");

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects", user?.id, isAdmin],
    queryFn: async () => {
      let query = supabase.from("subjects").select("id, name");
      if (!isAdmin) {
        query = query.eq("professor_id", user!.id);
      }
      const { data } = await query.order("name");
      return data || [];
    },
    enabled: !!user,
  });

  const { data: modules = [], isLoading } = useQuery({
    queryKey: ["prof-modules", user?.id, isAdmin, subjects],
    queryFn: async () => {
      const subIds = subjects.map(s => s.id);
      if (!subIds.length && !isAdmin) return [];
      let query = supabase
        .from("modules" as any)
        .select("*, subjects(name), materials(id), topics(id, title, description, order_index)");
      if (!isAdmin) {
        query = query.in("subject_id", subIds);
      }
      const { data } = await query.order("order_index");
      return (data || []).map((m: any) => ({
        ...m,
        subjectName: m.subjects?.name,
        fileCount: m.materials?.length || 0,
        topicList: m.topics || [],
      }));
    },
    enabled: isAdmin || subjects.length > 0,
  });

  const createModule = useMutation({
    mutationFn: async () => {
      const maxOrder = modules.filter((m: any) => m.subject_id === subjectId).length;
      const { error } = await (supabase as any).from("modules").insert({ title, description: description || null, subject_id: subjectId, order_index: maxOrder });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-modules"] });
      setOpen(false); setTitle(""); setDescription(""); setSubjectId("");
      toast({ title: "Módulo criado com sucesso" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const createTopic = useMutation({
    mutationFn: async () => {
      const mod = modules.find((m: any) => m.id === selectedModuleId);
      const orderIndex = mod?.topicList?.length || 0;
      const { error } = await supabase.from("topics").insert({
        module_id: selectedModuleId, title: topicTitle, description: topicDesc || null, order_index: orderIndex,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-modules"] });
      setTopicOpen(false); setTopicTitle(""); setTopicDesc(""); setSelectedModuleId("");
      toast({ title: "Tópico criado com sucesso" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteTopic = useMutation({
    mutationFn: async (topicId: string) => {
      const { error } = await supabase.from("topics").delete().eq("id", topicId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-modules"] });
      toast({ title: "Tópico eliminado" });
    },
  });

  return (
    <DashboardLayout role="professor">
      <PageHeader title="Módulos & Tópicos" subtitle="Organizar conteúdos: Disciplina → Módulo → Tópico → Material" actions={
        <div className="flex gap-2">
          <Dialog open={topicOpen} onOpenChange={setTopicOpen}>
            <DialogTrigger asChild><Button variant="outline" className="gap-2"><FileText className="h-4 w-4" /> Novo Tópico</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Criar Tópico</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div><Label>Módulo</Label>
                  <Select value={selectedModuleId} onValueChange={setSelectedModuleId}>
                    <SelectTrigger><SelectValue placeholder="Selecionar módulo" /></SelectTrigger>
                    <SelectContent>{modules.map((m: any) => <SelectItem key={m.id} value={m.id}>{m.title} ({m.subjectName})</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>Título</Label><Input value={topicTitle} onChange={e => setTopicTitle(e.target.value)} /></div>
                <div><Label>Descrição</Label><Textarea value={topicDesc} onChange={e => setTopicDesc(e.target.value)} /></div>
                <Button onClick={() => createTopic.mutate()} disabled={!topicTitle || !selectedModuleId || createTopic.isPending}>Criar Tópico</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button className="gap-2"><Plus className="h-4 w-4" /> Novo Módulo</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Criar Módulo</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div><Label>Disciplina</Label>
                  <Select value={subjectId} onValueChange={setSubjectId}>
                    <SelectTrigger><SelectValue placeholder="Selecionar disciplina" /></SelectTrigger>
                    <SelectContent>{subjects.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>Título</Label><Input value={title} onChange={e => setTitle(e.target.value)} /></div>
                <div><Label>Descrição</Label><Textarea value={description} onChange={e => setDescription(e.target.value)} /></div>
                <Button onClick={() => createModule.mutate()} disabled={!title || !subjectId || createModule.isPending}>Criar</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      } />
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && modules.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum módulo criado. Crie o primeiro!</CardContent></Card>}
        {modules.map((m: any) => (
          <Collapsible key={m.id}>
            <Card className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <CollapsibleTrigger className="w-full">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center">
                        <FolderOpen className="h-5 w-5 text-secondary" />
                      </div>
                      <div className="text-left">
                        <h4 className="text-sm font-semibold">{m.title}</h4>
                        <p className="text-xs text-muted-foreground">{m.subjectName} · {m.fileCount} ficheiros · {m.topicList.length} tópicos</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="default" className="text-[10px]">Módulo {m.order_index + 1}</Badge>
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </div>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-4 ml-13 space-y-2 border-l-2 border-secondary/20 pl-4">
                    {m.topicList.length === 0 && <p className="text-xs text-muted-foreground">Sem tópicos. Adicione um tópico a este módulo.</p>}
                    {m.topicList.sort((a: any, b: any) => a.order_index - b.order_index).map((t: any) => (
                      <div key={t.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                        <div>
                          <p className="text-sm font-medium">{t.title}</p>
                          {t.description && <p className="text-xs text-muted-foreground">{t.description}</p>}
                        </div>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteTopic.mutate(t.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </CollapsibleContent>
              </CardContent>
            </Card>
          </Collapsible>
        ))}
      </div>
    </DashboardLayout>
  );
}
