import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, MessageSquare, ArrowLeft, Send } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

export default function ForumPage({ role }: { role: "professor" | "student" }) {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selectedPost, setSelectedPost] = useState<any>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [replyContent, setReplyContent] = useState("");

  const { data: subjects = [] } = useQuery({
    queryKey: ["forum-subjects", user?.id, role, isAdmin],
    queryFn: async () => {
      if (isAdmin) {
        const { data } = await (supabase as any).from("subjects").select("id, name").order("name");
        return data || [];
      } else if (role === "professor") {
        const { data } = await (supabase as any).from("subjects").select("id, name").eq("professor_id", user!.id);
        return data || [];
      } else {
        const { data: enrollments } = await (supabase as any)
          .from("enrollments")
          .select("subject_id")
          .eq("student_id", user!.id);
        if (!enrollments?.length) return [];
        const subIds = enrollments.map((e: any) => e.subject_id).filter(Boolean);
        if (!subIds.length) return [];
        const { data } = await (supabase as any).from("subjects").select("id, name").in("id", subIds);
        return data || [];
      }
    },
    enabled: !!user,
  });

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["forum-posts", subjects],
    queryFn: async () => {
      const subIds = (subjects as any[]).map((s: any) => s.id);
      if (!subIds.length) return [];
      const { data } = await (supabase as any)
        .from("forum_posts")
        .select("*, subjects(name), forum_replies(id)")
        .in("subject_id", subIds)
        .order("created_at", { ascending: false });
      if (!data?.length) return [];

      // Buscar perfis dos autores
      const authorIds = [...new Set(data.map((p: any) => p.author_id))];
      const { data: profiles } = await (supabase as any)
        .from("profiles")
        .select("id, full_name")
        .in("id", authorIds);
      const profileMap: Record<string, string> = {};
      (profiles || []).forEach((p: any) => { profileMap[p.id] = p.full_name; });

      return data.map((p: any) => ({
        ...p,
        authorName: profileMap[p.author_id] || "Anónimo",
        subjectName: p.subjects?.name,
        replyCount: p.forum_replies?.length || 0,
      }));
    },
    enabled: (subjects as any[]).length > 0,
  });

  const { data: replies = [] } = useQuery({
    queryKey: ["forum-replies", selectedPost?.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("forum_replies")
        .select("*")
        .eq("post_id", selectedPost.id)
        .order("created_at");
      if (!data?.length) return [];

      const authorIds = [...new Set(data.map((r: any) => r.author_id))];
      const { data: profiles } = await (supabase as any)
        .from("profiles")
        .select("id, full_name")
        .in("id", authorIds);
      const profileMap: Record<string, string> = {};
      (profiles || []).forEach((p: any) => { profileMap[p.id] = p.full_name; });

      return data.map((r: any) => ({ ...r, authorName: profileMap[r.author_id] || "Anónimo" }));
    },
    enabled: !!selectedPost,
  });

  const createPost = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).from("forum_posts").insert({
        title: newTitle,
        content: newContent,
        subject_id: subjectId,
        author_id: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["forum-posts"] });
      setOpen(false); setNewTitle(""); setNewContent(""); setSubjectId("");
      toast({ title: "✅ Tópico criado com sucesso!" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const createReply = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).from("forum_replies").insert({
        content: replyContent,
        post_id: selectedPost.id,
        author_id: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["forum-replies"] });
      qc.invalidateQueries({ queryKey: ["forum-posts"] });
      setReplyContent("");
      toast({ title: "✅ Resposta enviada!" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  if (selectedPost) {
    return (
      <DashboardLayout role={role}>
        <div className="mb-4">
          <Button variant="ghost" onClick={() => setSelectedPost(null)} className="gap-2">
            <ArrowLeft className="h-4 w-4" /> Voltar ao Fórum
          </Button>
        </div>
        <Card className="mb-4">
          <CardContent className="p-5">
            <h3 className="text-lg font-semibold mb-1">{selectedPost.title}</h3>
            <p className="text-xs text-muted-foreground mb-3">
              {selectedPost.authorName} · {selectedPost.subjectName} · {new Date(selectedPost.created_at).toLocaleDateString("pt-PT")}
            </p>
            <p className="text-sm leading-relaxed">{selectedPost.content}</p>
          </CardContent>
        </Card>

        <div className="space-y-3 mb-4">
          {(replies as any[]).length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">Nenhuma resposta ainda. Seja o primeiro!</p>
          )}
          {(replies as any[]).map((r: any) => (
            <Card key={r.id}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground mb-1 font-medium">{r.authorName} · {new Date(r.created_at).toLocaleDateString("pt-PT")}</p>
                <p className="text-sm">{r.content}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex gap-2">
          <Textarea
            value={replyContent}
            onChange={e => setReplyContent(e.target.value)}
            placeholder="Escreve a tua resposta..."
            className="flex-1"
            rows={3}
          />
          <Button
            onClick={() => createReply.mutate()}
            disabled={!replyContent.trim() || createReply.isPending}
            className="gap-2 self-end"
          >
            <Send className="h-4 w-4" /> Enviar
          </Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role={role}>
      <PageHeader title="Fórum de Discussão" subtitle="Participar em tópicos de discussão" actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2"><Plus className="h-4 w-4" /> Novo Tópico</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Criar Novo Tópico</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label>Disciplina</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger><SelectValue placeholder="Selecionar disciplina" /></SelectTrigger>
                  <SelectContent>
                    {(subjects as any[]).map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Título</Label>
                <Input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Título do tópico..." />
              </div>
              <div><Label>Conteúdo</Label>
                <Textarea value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="Descreve o teu tópico..." rows={4} />
              </div>
              <Button onClick={() => createPost.mutate()} disabled={!newTitle || !newContent || !subjectId || createPost.isPending} className="w-full">
                {createPost.isPending ? "A publicar..." : "Publicar Tópico"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      } />

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && (posts as any[]).length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum tópico ainda. Cria o primeiro!</CardContent></Card>
        )}
        {(posts as any[]).map((t: any) => (
          <Card key={t.id} className="hover:shadow-elevated transition-shadow cursor-pointer" onClick={() => setSelectedPost(t)}>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <h4 className="text-sm font-semibold mb-1">{t.title}</h4>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium">{t.authorName}</span> · {t.subjectName} · {new Date(t.created_at).toLocaleDateString("pt-PT")}
                  </p>
                  {t.content && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{t.content}</p>}
                </div>
                <div className="flex items-center gap-1 text-xs text-muted-foreground flex-shrink-0">
                  <MessageSquare className="h-3.5 w-3.5" />
                  {t.replyCount}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </DashboardLayout>
  );
}