import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  RESOURCE_CATEGORY_LABELS,
  type ResourceCategory,
  addLmsMaterialResource,
  createCustomSection,
  createOrUpdateLmsModule,
  createOrUpdateLmsTopic,
  createSubjectAnnouncement,
  updateSubjectPedagogicalInfo,
} from "@/lib/lmsService";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

export function EditSubjectOverviewDialog({
  open,
  onOpenChange,
  subject,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subject: any;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    introduction: "",
    general_objective: "",
    expected_outcomes: "",
    syllabus_summary: "",
  });

  useEffect(() => {
    if (subject) {
      setForm({
        introduction: subject.introduction || "",
        general_objective: subject.general_objective || "",
        expected_outcomes: subject.expected_outcomes || "",
        syllabus_summary: subject.syllabus_summary || "",
      });
    }
  }, [subject, open]);

  const handleSave = async () => {
    if (!subject?.id) return;
    setSaving(true);
    try {
      await updateSubjectPedagogicalInfo(subject.id, {
        introduction: form.introduction.trim() || null,
        general_objective: form.general_objective.trim() || null,
        expected_outcomes: form.expected_outcomes.trim() || null,
        syllabus_summary: form.syllabus_summary.trim() || null,
      });
      toast({ title: "Secção Geral atualizada!" });
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar Secção Geral — {subject?.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Introdução da Disciplina</Label>
            <Textarea
              rows={3}
              value={form.introduction}
              onChange={(e) => setForm((f) => ({ ...f, introduction: e.target.value }))}
              placeholder="Apresentação e contexto pedagógico da disciplina..."
            />
          </div>
          <div>
            <Label>Objectivo Geral</Label>
            <Textarea
              rows={2}
              value={form.general_objective}
              onChange={(e) => setForm((f) => ({ ...f, general_objective: e.target.value }))}
              placeholder="Principal competência que o estudante irá desenvolver..."
            />
          </div>
          <div>
            <Label>Resultados Esperados</Label>
            <Textarea
              rows={3}
              value={form.expected_outcomes}
              onChange={(e) => setForm((f) => ({ ...f, expected_outcomes: e.target.value }))}
              placeholder="Liste os resultados de aprendizagem esperados..."
            />
          </div>
          <div>
            <Label>Resumo Programático (Opcional)</Label>
            <Textarea
              rows={2}
              value={form.syllabus_summary}
              onChange={(e) => setForm((f) => ({ ...f, syllabus_summary: e.target.value }))}
              placeholder="Breve síntese dos conteúdos..."
            />
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Guardar Alterações
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AnnouncementDialog({
  open,
  onOpenChange,
  subjectId,
  authorId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subjectId: string;
  authorId: string;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      await createSubjectAnnouncement({ subjectId, authorId, title, content, isPinned });
      toast({ title: "Anúncio publicado!", description: "Os estudantes foram notificados." });
      setTitle("");
      setContent("");
      setIsPinned(false);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro ao publicar", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publicar Anúncio na Disciplina</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Título</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Aviso sobre Aula Síncrona / Teste 1" />
          </div>
          <div>
            <Label>Mensagem</Label>
            <Textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Escreva o anúncio para os estudantes..." />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="pin-ann" className="text-sm">Fixar no topo dos anúncios</Label>
            <Switch id="pin-ann" checked={isPinned} onCheckedChange={setIsPinned} />
          </div>
          <Button onClick={handleSave} disabled={saving || !title.trim() || !content.trim()} className="w-full">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Publicar Anúncio
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ModuleTopicDialog({
  open,
  onOpenChange,
  mode,
  subjectId,
  modules,
  editingItem,
  defaultModuleId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  mode: "module" | "topic" | "custom_section";
  subjectId: string;
  modules: any[];
  editingItem?: any;
  defaultModuleId?: string;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [objectives, setObjectives] = useState("");
  const [moduleId, setModuleId] = useState(defaultModuleId || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editingItem) {
      setTitle(editingItem.title || editingItem.name || "");
      setDescription(editingItem.description || "");
      setObjectives(editingItem.objectives || "");
      setModuleId(editingItem.module_id || defaultModuleId || modules[0]?.id || "");
    } else {
      setTitle("");
      setDescription("");
      setObjectives("");
      setModuleId(defaultModuleId || modules[0]?.id || "");
    }
  }, [editingItem, defaultModuleId, modules, open]);

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (mode === "module") {
        await createOrUpdateLmsModule({
          id: editingItem?.id,
          subjectId,
          title,
          description,
          objectives,
          orderIndex: editingItem?.order_index ?? modules.length,
        });
      } else if (mode === "topic") {
        if (!moduleId) throw new Error("Selecione um módulo para este tema.");
        await createOrUpdateLmsTopic({
          id: editingItem?.id,
          moduleId,
          title,
          description,
          objectives,
          orderIndex: editingItem?.order_index ?? 0,
        });
      } else {
        await createCustomSection({ subjectId, title, description });
      }
      toast({ title: "Conteúdo guardado com sucesso!" });
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro ao guardar", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editingItem ? "Editar " : "Criar "}
            {mode === "module" ? "Módulo" : mode === "topic" ? "Tema / Tópico" : "Secção Personalizada"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {mode === "topic" && !editingItem && (
            <div>
              <Label>Módulo Associado</Label>
              <Select value={moduleId} onValueChange={setModuleId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecionar módulo" />
                </SelectTrigger>
                <SelectContent>
                  {modules.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.title || m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div>
            <Label>Título</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={mode === "topic" ? "Ex: TEMA 1 — INTRODUÇÃO E CONSIDERAÇÕES GERAIS" : "Título..."}
            />
          </div>
          {mode !== "custom_section" && (
            <div>
              <Label>Objectivos do {mode === "topic" ? "Tópico" : "Módulo"}</Label>
              <Textarea
                rows={2}
                value={objectives}
                onChange={(e) => setObjectives(e.target.value)}
                placeholder="O que o estudante deve alcançar neste bloco..."
              />
            </div>
          )}
          <div>
            <Label>Descrição</Label>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descrição ou orientações..."
            />
          </div>
          <Button onClick={handleSave} disabled={saving || !title.trim()} className="w-full">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AddLmsResourceDialog({
  open,
  onOpenChange,
  subjectId,
  uploadedBy,
  modules,
  topics,
  customSections,
  defaultTarget,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subjectId: string;
  uploadedBy: string;
  modules: any[];
  topics: any[];
  customSections: any[];
  defaultTarget?: {
    moduleId?: string | null;
    topicId?: string | null;
    customSectionId?: string | null;
    category?: ResourceCategory;
  };
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ResourceCategory>(defaultTarget?.category || "recurso_tema");
  const [moduleId, setModuleId] = useState<string>(defaultTarget?.moduleId || "__none__");
  const [topicId, setTopicId] = useState<string>(defaultTarget?.topicId || "__none__");
  const [customSectionId, setCustomSectionId] = useState<string>(defaultTarget?.customSectionId || "__none__");
  const [sourceType, setSourceType] = useState<"file" | "link">("file");
  const [file, setFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [completionRequired, setCompletionRequired] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCategory(defaultTarget?.category || "recurso_tema");
    setModuleId(defaultTarget?.moduleId || "__none__");
    setTopicId(defaultTarget?.topicId || "__none__");
    setCustomSectionId(defaultTarget?.customSectionId || "__none__");
    setTitle("");
    setDescription("");
    setFile(null);
    setExternalUrl("");
    setSourceType("file");
  }, [defaultTarget, open]);

  const filteredTopics =
    moduleId !== "__none__" ? topics.filter((t) => t.module_id === moduleId) : topics;

  const handleSave = async () => {
    setSaving(true);
    try {
      await addLmsMaterialResource({
        subjectId,
        moduleId: moduleId === "__none__" ? null : moduleId,
        topicId: topicId === "__none__" ? null : topicId,
        customSectionId: customSectionId === "__none__" ? null : customSectionId,
        title: title.trim() || file?.name || "Recurso da Disciplina",
        description,
        resourceCategory: category,
        file: sourceType === "file" ? file : null,
        externalUrl: sourceType === "link" ? externalUrl : undefined,
        uploadedBy,
        completionRequired,
      });
      toast({ title: "Recurso adicionado com sucesso!" });
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro ao adicionar recurso", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar Recurso / Material</DialogTitle>
        </DialogHeader>
        <div className="space-y-3.5">
          <div>
            <Label>Título do Recurso</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Plano Analítico 2026 / Aula 1 PDF" />
          </div>
          <div>
            <Label>Categoria Pedagógica</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as ResourceCategory)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(RESOURCE_CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Módulo (opcional)</Label>
              <Select value={moduleId} onValueChange={(v) => { setModuleId(v); setTopicId("__none__"); }}>
                <SelectTrigger><SelectValue placeholder="Geral da Disciplina" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Geral da Disciplina</SelectItem>
                  {modules.map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.title || m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Tema / Tópico (opcional)</Label>
              <Select value={topicId} onValueChange={setTopicId}>
                <SelectTrigger><SelectValue placeholder="Nenhum tema" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sem tema específico</SelectItem>
                  {filteredTopics.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.title || t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {customSections.length > 0 && (
            <div>
              <Label>Secção Personalizada (opcional)</Label>
              <Select value={customSectionId} onValueChange={setCustomSectionId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Nenhuma</SelectItem>
                  {customSections.map((cs) => (
                    <SelectItem key={cs.id} value={cs.id}>{cs.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant={sourceType === "file" ? "default" : "outline"} size="sm" onClick={() => setSourceType("file")}>
              Carregar Ficheiro (PDF/Vídeo/Img)
            </Button>
            <Button type="button" variant={sourceType === "link" ? "default" : "outline"} size="sm" onClick={() => setSourceType("link")}>
              Link Externo / Vídeo URL
            </Button>
          </div>

          {sourceType === "file" ? (
            <div>
              <Label>Ficheiro</Label>
              <Input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </div>
          ) : (
            <div>
              <Label>URL do Recurso</Label>
              <Input value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://..." />
            </div>
          )}

          <div>
            <Label>Descrição (opcional)</Label>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div className="flex items-center justify-between pt-1">
            <Label htmlFor="req-comp" className="text-xs">Contabilizar na barra de progresso</Label>
            <Switch id="req-comp" checked={completionRequired} onCheckedChange={setCompletionRequired} />
          </div>

          <Button onClick={handleSave} disabled={saving} className="w-full">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Guardar Recurso
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AssociateForumActivityDialog({
  open,
  onOpenChange,
  subjectId,
  authorId,
  topics,
  forums,
  tests,
  selfAssessments,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subjectId: string;
  authorId: string;
  topics: any[];
  forums: any[];
  tests: any[];
  selfAssessments: any[];
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<"create_forum" | "link_existing">("create_forum");
  const [forumTitle, setForumTitle] = useState("");
  const [forumContent, setForumContent] = useState("");
  const [forumCat, setForumCat] = useState("duvidas");
  const [topicId, setTopicId] = useState("__none__");
  const [linkKind, setLinkKind] = useState<"forum_posts" | "tests" | "self_assessments">("self_assessments");
  const [targetId, setTargetId] = useState("");
  const [saving, setSaving] = useState(false);

  const handleCreateForum = async () => {
    if (!forumTitle.trim() || !forumContent.trim()) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any).from("forum_posts").insert({
        subject_id: subjectId,
        author_id: authorId,
        title: forumTitle.trim(),
        content: forumContent.trim(),
        forum_category: forumCat,
        topic_id: topicId === "__none__" ? null : topicId,
      });
      if (error) throw error;
      toast({ title: "Fórum criado na disciplina!" });
      setForumTitle("");
      setForumContent("");
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleLinkExisting = async () => {
    if (!targetId) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any)
        .from(linkKind)
        .update({ topic_id: topicId === "__none__" ? null : topicId })
        .eq("id", targetId);
      if (error) throw error;
      toast({ title: "Actividade associada ao tema!" });
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const itemsForKind =
    linkKind === "forum_posts"
      ? forums
      : linkKind === "tests"
      ? tests
      : selfAssessments;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Associar Fórum ou Actividade a Tema</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" size="sm" variant={tab === "create_forum" ? "default" : "outline"} onClick={() => setTab("create_forum")}>
              Criar Fórum
            </Button>
            <Button type="button" size="sm" variant={tab === "link_existing" ? "default" : "outline"} onClick={() => setTab("link_existing")}>
              Associar Existente a Tema
            </Button>
          </div>

          <div>
            <Label>Tema de Destino</Label>
            <Select value={topicId} onValueChange={setTopicId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Secção Geral da Disciplina</SelectItem>
                {topics.map((t) => (
                  <SelectItem key={t.id} value={t.id}>{t.title || t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {tab === "create_forum" ? (
            <>
              <div>
                <Label>Tipo de Fórum</Label>
                <Select value={forumCat} onValueChange={setForumCat}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="apresentacao">Fórum de Apresentação</SelectItem>
                    <SelectItem value="discussao">Fórum de Discussão</SelectItem>
                    <SelectItem value="duvidas">Fórum de Dúvidas e Questões</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Título do Tópico no Fórum</Label>
                <Input value={forumTitle} onChange={(e) => setForumTitle(e.target.value)} placeholder="Ex: Dúvidas sobre o Tema 1" />
              </div>
              <div>
                <Label>Mensagem Inicial</Label>
                <Textarea rows={3} value={forumContent} onChange={(e) => setForumContent(e.target.value)} />
              </div>
              <Button onClick={handleCreateForum} disabled={saving || !forumTitle.trim() || !forumContent.trim()} className="w-full">
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Criar e Associar Fórum
              </Button>
            </>
          ) : (
            <>
              <div>
                <Label>Tipo de Actividade Existente</Label>
                <Select value={linkKind} onValueChange={(v) => { setLinkKind(v as any); setTargetId(""); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="self_assessments">Autoavaliação / Quiz</SelectItem>
                    <SelectItem value="tests">Teste / Trabalho / Exame</SelectItem>
                    <SelectItem value="forum_posts">Fórum Existente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Item</Label>
                <Select value={targetId} onValueChange={setTargetId}>
                  <SelectTrigger><SelectValue placeholder="Selecionar item existente" /></SelectTrigger>
                  <SelectContent>
                    {itemsForKind.map((item) => (
                      <SelectItem key={item.id} value={item.id}>{item.title || item.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleLinkExisting} disabled={saving || !targetId} className="w-full">
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Associar ao Tema Selecionado
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
