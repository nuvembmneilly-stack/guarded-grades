import { useState, useRef } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, FileText, Video, Presentation, Download, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const typeIcons: Record<string, any> = { pdf: FileText, video: Video, slides: Presentation };
const typeColors: Record<string, string> = { pdf: "text-destructive", video: "text-info", slides: "text-warning" };

export default function ProfessorMaterials() {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [topicId, setTopicId] = useState("__none__");
  const [resourceCategory, setResourceCategory] = useState("recurso_tema");
  const [file, setFile] = useState<File | null>(null);

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-mat", user?.id, isAdmin],
    queryFn: async () => {
      let query = (supabase as any).from("subjects").select("id, name");
      if (!isAdmin) {
        query = query.eq("professor_id", user!.id);
      }
      const { data } = await query.order("name");
      return data || [];
    },
    enabled: !!user,
  });

  const { data: modules = [] } = useQuery({
    queryKey: ["prof-modules-mat", user?.id, isAdmin, subjects],
    queryFn: async () => {
      const subIds = (subjects as any[]).map((s: any) => s.id);
      if (!subIds.length && !isAdmin) return [];
      let query = (supabase as any).from("modules").select("id, title, subject_id, subjects(name)");
      if (!isAdmin) {
        query = query.in("subject_id", subIds);
      }
      const { data } = await query.order("order_index");
      return data || [];
    },
    enabled: isAdmin || (subjects as any[]).length > 0,
  });

  const { data: topics = [] } = useQuery({
    queryKey: ["prof-topics-mat", moduleId],
    queryFn: async () => {
      if (!moduleId) return [];
      const { data } = await (supabase as any)
        .from("topics")
        .select("id, title")
        .eq("module_id", moduleId)
        .order("order_index");
      return data || [];
    },
    enabled: !!moduleId,
  });

  const { data: materials = [], isLoading } = useQuery({
    queryKey: ["prof-materials", user?.id, isAdmin, modules],
    queryFn: async () => {
      const modIds = (modules as any[]).map((m: any) => m.id);
      if (!modIds.length && !isAdmin) return [];
      let query = (supabase as any).from("materials").select("*, modules(name, subjects(name))");
      if (!isAdmin && modIds.length > 0) {
        query = query.in("module_id", modIds);
      }
      const { data } = await query.order("created_at", { ascending: false });
      return data || [];
    },
    enabled: isAdmin || (modules as any[]).length > 0,
  });

  const uploadMaterial = useMutation({
    mutationFn: async () => {
      if (!file || !user) throw new Error("Ficheiro obrigatório");
      const ext = file.name.split(".").pop();
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage.from("materials").upload(path, file);
      if (uploadErr) throw uploadErr;
      const { data: { publicUrl } } = supabase.storage.from("materials").getPublicUrl(path);
      const fileType = file.type.includes("video") ? "video" : file.type.includes("presentation") || ext === "pptx" ? "slides" : "pdf";
      const mod = (modules as any[]).find((m: any) => m.id === moduleId);
      const { error } = await (supabase as any).from("materials").insert({
        title: title || file.name,
        module_id: moduleId,
        subject_id: mod?.subject_id || null,
        topic_id: topicId === "__none__" ? null : topicId,
        resource_category: resourceCategory,
        file_url: publicUrl,
        file_type: fileType,
        uploaded_by: user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-materials"] });
      setOpen(false); setTitle(""); setModuleId(""); setTopicId("__none__"); setFile(null);
      toast({ title: "Material enviado com sucesso" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMaterial = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("materials").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-materials"] });
      toast({ title: "Material removido" });
    },
  });

  return (
    <DashboardLayout role="professor">
      <PageHeader title="Materiais" subtitle="Upload e gestão de materiais" actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="gap-2"><Plus className="h-4 w-4" /> Upload Material</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Enviar Material</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label>Módulo</Label>
                <Select value={moduleId} onValueChange={(v) => { setModuleId(v); setTopicId("__none__"); }}>
                  <SelectTrigger><SelectValue placeholder="Selecionar módulo" /></SelectTrigger>
                  <SelectContent>
                    {(modules as any[]).map((m: any) => (
                      <SelectItem key={m.id} value={m.id}>{m.title} ({m.subjects?.name})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {topics.length > 0 && (
                <div><Label>Tema / Tópico (opcional)</Label>
                  <Select value={topicId} onValueChange={setTopicId}>
                    <SelectTrigger><SelectValue placeholder="Sem tema específico" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sem tema específico</SelectItem>
                      {(topics as any[]).map((t: any) => (
                        <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div><Label>Categoria</Label>
                <Select value={resourceCategory} onValueChange={setResourceCategory}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="recurso_tema">Recurso do Tema</SelectItem>
                    <SelectItem value="plano_analitico">Plano Analítico</SelectItem>
                    <SelectItem value="bibliografia">Bibliografia Recomendada</SelectItem>
                    <SelectItem value="manual">Manual da Disciplina</SelectItem>
                    <SelectItem value="manual_complementar">Manual Complementar</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Título</Label><Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Nome do material" /></div>
              <div><Label>Ficheiro</Label><Input ref={fileRef} type="file" onChange={e => setFile(e.target.files?.[0] || null)} /></div>
              <Button onClick={() => uploadMaterial.mutate()} disabled={!moduleId || !file || uploadMaterial.isPending}>
                {uploadMaterial.isPending ? "A enviar..." : "Enviar"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      } />
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Ficheiro</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Módulo</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Data</th>
                  <th className="text-right p-4 text-xs font-medium text-muted-foreground">Ações</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && <tr><td colSpan={4} className="p-4 text-center text-sm text-muted-foreground">A carregar...</td></tr>}
                {!isLoading && (materials as any[]).length === 0 && <tr><td colSpan={4} className="p-4 text-center text-sm text-muted-foreground">Nenhum material enviado.</td></tr>}
                {(materials as any[]).map((m: any) => {
                  const Icon = typeIcons[m.file_type] || FileText;
                  return (
                    <tr key={m.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Icon className={`h-4 w-4 ${typeColors[m.file_type] || "text-muted-foreground"}`} />
                          <span className="text-sm font-medium">{m.title}</span>
                        </div>
                      </td>
                      <td className="p-4"><Badge variant="outline" className="text-[10px]">{m.modules?.title}</Badge></td>
                      <td className="p-4 text-xs text-muted-foreground">{new Date(m.created_at).toLocaleDateString("pt")}</td>
                      <td className="p-4 text-right">
                        <Button variant="ghost" size="sm" className="h-7 px-2" asChild><a href={m.file_url} target="_blank" rel="noopener"><Download className="h-3 w-3" /></a></Button>
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-destructive" onClick={() => deleteMaterial.mutate(m.id)}><Trash2 className="h-3 w-3" /></Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}