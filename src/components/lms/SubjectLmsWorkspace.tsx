import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Link2,
  Megaphone,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  Video,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  DISCIPLINE_GENERAL_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  type LmsItemType,
  type ProgressState,
  type ResourceCategory,
  deleteAnnouncement,
  fetchSubjectLmsWorkspace,
  progressKey,
  reorderEntities,
  safeDeleteOrHideLmsEntity,
  setLmsItemProgress,
  toggleEntityVisibility,
  updateAnnouncementVisibility,
} from "@/lib/lmsService";
import { LmsProgressBadge } from "./LmsProgressBadge";
import {
  AddLmsResourceDialog,
  AnnouncementDialog,
  AssociateForumActivityDialog,
  EditSubjectOverviewDialog,
  ModuleTopicDialog,
} from "./LmsEditDialogs";
import { formatMaputoDate, formatMaputoTime } from "@/lib/dateTimeMaputo";
import { CLASS_STATUS_META, getEffectiveClassStatus } from "@/lib/classService";

type SelectedFocus =
  | { kind: "general"; subsection?: string }
  | { kind: "module"; id: string }
  | { kind: "topic"; id: string; moduleId: string }
  | { kind: "custom_section"; id: string };

interface SubjectLmsWorkspaceProps {
  subjectId: string;
  canEdit: boolean;
}

export function SubjectLmsWorkspace({ subjectId, canEdit }: SubjectLmsWorkspaceProps) {
  const { user, roles } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const isTeacherOrAdmin = canEdit && (roles.includes("admin") || roles.includes("professor"));
  const [editMode, setEditMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedFocus, setSelectedFocus] = useState<SelectedFocus>({ kind: "general" });
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({ general: true });
  const [draggingId, setDraggingId] = useState<{ kind: string; id: string } | null>(null);

  // Dialog states for Edit Mode
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [structureModal, setStructureModal] = useState<{
    open: boolean;
    mode: "module" | "topic" | "custom_section";
    editingItem?: any;
    defaultModuleId?: string;
  }>({ open: false, mode: "module" });
  const [resourceModal, setResourceModal] = useState<{
    open: boolean;
    moduleId?: string | null;
    topicId?: string | null;
    customSectionId?: string | null;
    category?: ResourceCategory;
  }>({ open: false });
  const [assocOpen, setAssocOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "module" | "topic" | "material" | "custom_section";
    id: string;
    label: string;
  } | null>(null);

  const storageKey = `lms_accordions_${subjectId}`;

  useEffect(() => {
    setSelectedFocus({ kind: "general" });
    setSearchTerm("");
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        setOpenSections(JSON.parse(saved));
      } else {
        setOpenSections({ general: true });
      }
    } catch {
      setOpenSections({ general: true });
    }
  }, [storageKey]);

  const persistAccordions = (next: Record<string, boolean>) => {
    setOpenSections(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  };

  const { data: workspace, isLoading } = useQuery({
    queryKey: ["subject-lms-workspace", subjectId, user?.id],
    queryFn: () => fetchSubjectLmsWorkspace(subjectId, user?.id),
    enabled: !!subjectId,
  });

  const refreshWorkspace = () => {
    qc.invalidateQueries({ queryKey: ["subject-lms-workspace", subjectId] });
    qc.invalidateQueries({ queryKey: ["student-modules"] });
    qc.invalidateQueries({ queryKey: ["prof-modules"] });
    qc.invalidateQueries({ queryKey: ["prof-materials"] });
  };

  // Visibility filter: students only see visible items; edit mode sees everything
  const visibleModules = useMemo(() => {
    const list = workspace?.modules || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((m) => !m.is_hidden);
  }, [workspace?.modules, isTeacherOrAdmin, editMode]);

  const visibleTopics = useMemo(() => {
    const list = workspace?.topics || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((t) => !t.is_hidden);
  }, [workspace?.topics, isTeacherOrAdmin, editMode]);

  const visibleMaterials = useMemo(() => {
    const list = workspace?.materials || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((m) => !m.is_hidden);
  }, [workspace?.materials, isTeacherOrAdmin, editMode]);

  const visibleAnnouncements = useMemo(() => {
    const list = workspace?.announcements || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((a) => !a.is_hidden);
  }, [workspace?.announcements, isTeacherOrAdmin, editMode]);

  const visibleCustomSections = useMemo(() => {
    const list = workspace?.customSections || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((cs) => !cs.is_hidden);
  }, [workspace?.customSections, isTeacherOrAdmin, editMode]);

  const visibleForums = useMemo(() => {
    const list = workspace?.forums || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((f) => !f.is_hidden);
  }, [workspace?.forums, isTeacherOrAdmin, editMode]);

  const visibleSelfAssessments = useMemo(() => {
    const list = workspace?.selfAssessments || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((sa) => !sa.is_hidden);
  }, [workspace?.selfAssessments, isTeacherOrAdmin, editMode]);

  const visibleTests = useMemo(() => {
    const list = workspace?.tests || [];
    return isTeacherOrAdmin && editMode ? list : list.filter((t) => !t.is_hidden);
  }, [workspace?.tests, isTeacherOrAdmin, editMode]);

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const toggleSection = (key: string) => {
    persistAccordions({ ...openSections, [key]: !openSections[key] });
  };

  const expandAll = () => {
    const next: Record<string, boolean> = { general: true };
    visibleModules.forEach((m) => {
      next[`mod:${m.id}`] = true;
    });
    visibleTopics.forEach((t) => {
      next[`topic:${t.id}`] = true;
    });
    visibleCustomSections.forEach((cs) => {
      next[`custom:${cs.id}`] = true;
    });
    persistAccordions(next);
  };

  const collapseAll = () => {
    persistAccordions({ general: false });
  };

  const getItemStatus = (type: LmsItemType, id: string): ProgressState => {
    return workspace?.progressMap[progressKey(type, id)]?.status || "not_started";
  };

  const handleCycleProgress = async (type: LmsItemType, id: string) => {
    if (!user?.id || type === "test") return;
    const current = getItemStatus(type, id);
    const next: ProgressState =
      current === "not_started"
        ? "in_progress"
        : current === "in_progress"
        ? "completed"
        : "not_started";

    try {
      await setLmsItemProgress({
        studentId: user.id,
        subjectId,
        itemType: type,
        itemId: id,
        status: next,
      });
      refreshWorkspace();
    } catch (err: any) {
      toast({
        title: "Não foi possível atualizar o progresso",
        description: err.message,
        variant: "destructive",
      });
    }
  };

  const handleOpenResource = async (mat: any) => {
    if (user?.id && !isTeacherOrAdmin) {
      const curr = getItemStatus("material", mat.id);
      if (curr === "not_started") {
        setLmsItemProgress({
          studentId: user.id,
          subjectId,
          itemType: "material",
          itemId: mat.id,
          status: "in_progress",
        })
          .then(refreshWorkspace)
          .catch(() => undefined);
      }
    }
    window.open(mat.file_url, "_blank", "noopener,noreferrer");
  };

  const handleReorderDrop = async (
    table: "modules" | "topics" | "materials" | "subject_custom_sections",
    items: any[],
    targetId: string
  ) => {
    if (!draggingId || draggingId.kind !== table || draggingId.id === targetId) return;
    const ids = items.map((i) => i.id);
    const fromIdx = ids.indexOf(draggingId.id);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const reordered = [...ids];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    setDraggingId(null);

    try {
      await reorderEntities(table, reordered);
      refreshWorkspace();
      toast({ title: "Ordem atualizada" });
    } catch (err: any) {
      toast({ title: "Erro ao reordenar", description: err.message, variant: "destructive" });
    }
  };

  const moveItemByDelta = async (
    table: "modules" | "topics" | "materials" | "subject_custom_sections",
    items: any[],
    index: number,
    delta: -1 | 1
  ) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const ids = items.map((i) => i.id);
    [ids[index], ids[nextIdx]] = [ids[nextIdx], ids[index]];
    try {
      await reorderEntities(table, ids);
      refreshWorkspace();
    } catch (err: any) {
      toast({ title: "Erro ao reordenar", description: err.message, variant: "destructive" });
    }
  };

  const renderResourceIcon = (mat: any) => {
    if (mat.file_type === "video") return <Video className="h-4 w-4 text-blue-600 shrink-0" />;
    if (mat.file_type === "image") return <ImageIcon className="h-4 w-4 text-purple-600 shrink-0" />;
    if (mat.file_type === "link") return <Link2 className="h-4 w-4 text-emerald-600 shrink-0" />;
    return <FileText className="h-4 w-4 text-primary shrink-0" />;
  };

  const selectFocus = (focus: SelectedFocus) => {
    setSelectedFocus(focus);
    setMobileDrawerOpen(false);
  };

  if (isLoading || !workspace) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          A carregar ambiente da disciplina...
        </CardContent>
      </Card>
    );
  }

  const generalResources = visibleMaterials.filter(
    (m) =>
      (!m.module_id && !m.topic_id && !m.custom_section_id) ||
      DISCIPLINE_GENERAL_CATEGORIES.includes(m.resource_category)
  );

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b space-y-3 bg-card">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Índice da Disciplina
            </p>
            <h3 className="font-heading font-bold text-sm text-foreground leading-snug mt-0.5">
              {workspace.subject?.name}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">{workspace.courseName}</p>
          </div>
        </div>

        {/* Barra de progresso individual */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground font-medium">Progresso geral</span>
            <span className="font-semibold text-primary">
              {workspace.overallProgress.percent}% ({workspace.overallProgress.completed}/
              {workspace.overallProgress.total})
            </span>
          </div>
          <Progress value={workspace.overallProgress.percent} className="h-2" />
        </div>

        {/* Pesquisa em tempo real */}
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar temas, recursos..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        {/* Botões globais Expandir Tudo / Contrair Tudo */}
        <div className="grid grid-cols-2 gap-1.5">
          <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={expandAll}>
            <ChevronsUpDown className="h-3 w-3" /> Expandir Tudo
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={collapseAll}>
            <ChevronsDownUp className="h-3 w-3" /> Contrair Tudo
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {/* Acordeão Secção Geral */}
        <div className="rounded-lg border bg-background">
          <div className="flex items-center justify-between px-2.5 py-2">
            <button
              type="button"
              onClick={() => selectFocus({ kind: "general" })}
              className={`flex-1 text-left text-xs font-semibold flex items-center gap-1.5 ${
                selectedFocus.kind === "general" ? "text-primary" : "text-foreground"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span>Geral / Introdução</span>
            </button>
            <button
              type="button"
              onClick={() => toggleSection("general")}
              className="p-1 text-muted-foreground hover:text-foreground"
              aria-label="Expandir ou contrair Geral"
            >
              {openSections.general ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
          {openSections.general && (
            <div className="px-2.5 pb-2.5 space-y-1 border-t pt-2 text-xs">
              {[
                { key: "intro", label: "Introdução & Objectivos" },
                { key: "classes", label: `Sessões Online (${workspace.classSessions.length})` },
                { key: "resources", label: `Recursos da Disciplina (${generalResources.length})` },
                { key: "forums", label: `Fóruns (${visibleForums.length})` },
                { key: "announcements", label: `Anúncios (${visibleAnnouncements.length})` },
                { key: "assessments", label: `Avaliações (${visibleTests.length + visibleSelfAssessments.length})` },
              ]
                .filter((sub) => !normalizedSearch || sub.label.toLowerCase().includes(normalizedSearch))
                .map((sub) => {
                  const active = selectedFocus.kind === "general" && selectedFocus.subsection === sub.key;
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => selectFocus({ kind: "general", subsection: sub.key })}
                      className={`w-full text-left px-2 py-1.5 rounded-md transition-colors flex items-center justify-between ${
                        active
                          ? "bg-primary/10 text-primary font-medium"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                    </button>
                  );
                })}
            </div>
          )}
        </div>

        {/* Acordeões Dinâmicos de Módulos e Temas */}
        {visibleModules.map((mod: any) => {
          const modTopics = visibleTopics.filter((t) => t.module_id === mod.id);
          const modMats = visibleMaterials.filter((m) => m.module_id === mod.id && !m.topic_id);
          const matchesSearch =
            !normalizedSearch ||
            (mod.title || "").toLowerCase().includes(normalizedSearch) ||
            modTopics.some((t: any) => (t.title || "").toLowerCase().includes(normalizedSearch)) ||
            visibleMaterials.some(
              (m: any) =>
                m.module_id === mod.id &&
                (m.title || "").toLowerCase().includes(normalizedSearch)
            );

          if (!matchesSearch) return null;

          const isOpen = Boolean(openSections[`mod:${mod.id}`]) || Boolean(normalizedSearch);
          const isActiveMod = selectedFocus.kind === "module" && selectedFocus.id === mod.id;

          return (
            <div
              key={mod.id}
              draggable={isTeacherOrAdmin && editMode}
              onDragStart={() => setDraggingId({ kind: "modules", id: mod.id })}
              onDragOver={(e) => {
                if (isTeacherOrAdmin && editMode) e.preventDefault();
              }}
              onDrop={() => handleReorderDrop("modules", visibleModules, mod.id)}
              className={`rounded-lg border bg-background ${mod.is_hidden ? "opacity-60 border-dashed" : ""}`}
            >
              <div className="flex items-center justify-between px-2.5 py-2 gap-1">
                {isTeacherOrAdmin && editMode && (
                  <GripVertical className="h-3.5 w-3.5 text-muted-foreground cursor-grab shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => selectFocus({ kind: "module", id: mod.id })}
                  className={`flex-1 text-left text-xs font-semibold flex items-center gap-1.5 min-w-0 ${
                    isActiveMod ? "text-primary" : "text-foreground"
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{mod.title || mod.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleSection(`mod:${mod.id}`)}
                  className="p-1 text-muted-foreground hover:text-foreground shrink-0"
                  aria-label="Expandir ou contrair módulo"
                >
                  {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
              </div>

              {isOpen && (
                <div className="px-2.5 pb-2.5 space-y-1 border-t pt-2 text-xs">
                  {modTopics.map((topic: any) => {
                    const topicMats = visibleMaterials.filter((m) => m.topic_id === topic.id);
                    const topicSas = visibleSelfAssessments.filter((sa) => sa.topic_id === topic.id);
                    const isTopicActive = selectedFocus.kind === "topic" && selectedFocus.id === topic.id;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() =>
                          selectFocus({ kind: "topic", id: topic.id, moduleId: mod.id })
                        }
                        className={`w-full text-left px-2 py-1.5 rounded-md transition-colors flex items-center justify-between gap-2 ${
                          isTopicActive
                            ? "bg-primary/10 text-primary font-medium"
                            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                        } ${topic.is_hidden ? "opacity-60 italic" : ""}`}
                      >
                        <span className="truncate">{topic.title || topic.name}</span>
                        <span className="text-[10px] shrink-0 opacity-75">
                          {topicMats.length + topicSas.length}
                        </span>
                      </button>
                    );
                  })}

                  {modMats.map((mat: any) => (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => handleOpenResource(mat)}
                      className="w-full text-left px-2 py-1 rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground flex items-center justify-between gap-1.5"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        {renderResourceIcon(mat)}
                        <span className="truncate">{mat.title}</span>
                      </span>
                    </button>
                  ))}

                  {modTopics.length === 0 && modMats.length === 0 && (
                    <p className="text-[11px] text-muted-foreground px-2 py-1">
                      Sem temas registados ainda.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Secções Personalizadas */}
        {visibleCustomSections.map((cs: any) => {
          const active = selectedFocus.kind === "custom_section" && selectedFocus.id === cs.id;
          return (
            <button
              key={cs.id}
              type="button"
              onClick={() => selectFocus({ kind: "custom_section", id: cs.id })}
              className={`w-full text-left rounded-lg border px-2.5 py-2 text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                active ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-muted/50"
              } ${cs.is_hidden ? "opacity-60 border-dashed" : ""}`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{cs.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderMaterialRow = (mat: any, listForReorder: any[], index: number) => {
    const status = getItemStatus("material", mat.id);
    return (
      <div
        key={mat.id}
        draggable={isTeacherOrAdmin && editMode}
        onDragStart={() => setDraggingId({ kind: "materials", id: mat.id })}
        onDragOver={(e) => {
          if (isTeacherOrAdmin && editMode) e.preventDefault();
        }}
        onDrop={() => handleReorderDrop("materials", listForReorder, mat.id)}
        className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background hover:bg-muted/40 transition-colors ${
          mat.is_hidden ? "opacity-60 border-dashed" : ""
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {isTeacherOrAdmin && editMode && (
            <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab shrink-0" />
          )}
          {renderResourceIcon(mat)}
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{mat.title}</p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>{RESOURCE_CATEGORY_LABELS[(mat.resource_category as ResourceCategory)] || "Recurso"}</span>
              {mat.description && <span className="truncate">· {mat.description}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {mat.completion_required !== false && (
            <LmsProgressBadge
              status={status}
              interactive={!isTeacherOrAdmin}
              onToggle={() => handleCycleProgress("material", mat.id)}
            />
          )}

          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => handleOpenResource(mat)}>
            <ExternalLink className="h-3 w-3" /> Abrir
          </Button>

          {isTeacherOrAdmin && editMode && (
            <>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                disabled={index === 0}
                onClick={() => moveItemByDelta("materials", listForReorder, index, -1)}
                title="Mover para cima"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                disabled={index === listForReorder.length - 1}
                onClick={() => moveItemByDelta("materials", listForReorder, index, 1)}
                title="Mover para baixo"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                onClick={() =>
                  toggleEntityVisibility("materials", mat.id, !mat.is_hidden).then(refreshWorkspace)
                }
                title={mat.is_hidden ? "Mostrar recurso" : "Ocultar recurso"}
              >
                {mat.is_hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-destructive"
                onClick={() => setDeleteTarget({ type: "material", id: mat.id, label: mat.title })}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderTopicBlock = (topic: any, allTopicsInMod: any[], tIdx: number) => {
    const topicMats = visibleMaterials.filter((m) => m.topic_id === topic.id);
    const topicSas = visibleSelfAssessments.filter((sa) => sa.topic_id === topic.id);
    const topicTests = visibleTests.filter((t) => t.topic_id === topic.id);
    const topicForums = visibleForums.filter((f) => f.topic_id === topic.id);
    const topicClasses = (workspace.classSessions || []).filter((c: any) => c.topic_id === topic.id);

    return (
      <Card
        key={topic.id}
        draggable={isTeacherOrAdmin && editMode}
        onDragStart={() => setDraggingId({ kind: "topics", id: topic.id })}
        onDragOver={(e) => {
          if (isTeacherOrAdmin && editMode) e.preventDefault();
        }}
        onDrop={() => handleReorderDrop("topics", allTopicsInMod, topic.id)}
        className={topic.is_hidden ? "opacity-70 border-dashed" : ""}
      >
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isTeacherOrAdmin && editMode && <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab" />}
              <CardTitle className="text-base">{topic.title || topic.name}</CardTitle>
              {topic.is_hidden && <Badge variant="secondary" className="text-[10px]">Oculto</Badge>}
            </div>

            <div className="flex items-center gap-1.5">
              <LmsProgressBadge
                status={getItemStatus("topic", topic.id)}
                interactive={!isTeacherOrAdmin}
                onToggle={() => handleCycleProgress("topic", topic.id)}
              />
              {isTeacherOrAdmin && editMode && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1"
                    onClick={() =>
                      setResourceModal({
                        open: true,
                        moduleId: topic.module_id,
                        topicId: topic.id,
                        category: "recurso_tema",
                      })
                    }
                  >
                    <Plus className="h-3 w-3" /> Recurso
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    disabled={tIdx === 0}
                    onClick={() => moveItemByDelta("topics", allTopicsInMod, tIdx, -1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    disabled={tIdx === allTopicsInMod.length - 1}
                    onClick={() => moveItemByDelta("topics", allTopicsInMod, tIdx, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() =>
                      setStructureModal({ open: true, mode: "topic", editingItem: topic, defaultModuleId: topic.module_id })
                    }
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => toggleEntityVisibility("topics", topic.id, !topic.is_hidden).then(refreshWorkspace)}
                  >
                    {topic.is_hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-destructive"
                    onClick={() => setDeleteTarget({ type: "topic", id: topic.id, label: topic.title || topic.name })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          </div>
          {topic.objectives && (
            <p className="text-xs text-primary/90 bg-primary/5 border border-primary/15 rounded-md p-2.5 mt-2 flex items-start gap-2">
              <Target className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                <strong>Objectivos do Tópico:</strong> {topic.objectives}
              </span>
            </p>
          )}
          {topic.description && <p className="text-xs text-muted-foreground mt-1">{topic.description}</p>}
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Recursos do tema */}
          {topicMats.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recursos</h5>
              {topicMats.map((m, idx) => renderMaterialRow(m, topicMats, idx))}
            </div>
          )}

          {/* Actividades do tema */}
          {(topicSas.length > 0 || topicTests.length > 0 || topicForums.length > 0 || topicClasses.length > 0) && (
            <div className="space-y-2">
              <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actividades</h5>
              {topicSas.map((sa: any) => (
                <div key={sa.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-secondary shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{sa.title || sa.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Autoavaliação · {sa.self_assessment_questions?.length || 0} questões
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <LmsProgressBadge
                      status={getItemStatus("self_assessment", sa.id)}
                      interactive={!isTeacherOrAdmin}
                      onToggle={() => handleCycleProgress("self_assessment", sa.id)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() =>
                        navigate(isTeacherOrAdmin ? "/professor/self-assessments" : "/student/self-assessments")
                      }
                    >
                      Abrir
                    </Button>
                  </div>
                </div>
              ))}

              {topicTests.map((t: any) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-primary shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{t.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {t.test_type === "exam" ? "Exame" : "Avaliação"} · {t.duration_minutes || 30} min
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <LmsProgressBadge status={getItemStatus("test", t.id)} interactive={false} />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() =>
                        navigate(
                          isTeacherOrAdmin
                            ? t.test_type === "exam"
                              ? "/professor/exams"
                              : "/professor/tests"
                            : t.test_type === "exam"
                            ? "/student/exams"
                            : "/student/tests"
                        )
                      }
                    >
                      Aceder
                    </Button>
                  </div>
                </div>
              ))}

              {topicForums.map((f: any) => (
                <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-blue-600 shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{f.title}</p>
                      <p className="text-xs text-muted-foreground">
                        Fórum · {f.forum_replies?.length || 0} respostas
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <LmsProgressBadge
                      status={getItemStatus("forum", f.id)}
                      interactive={!isTeacherOrAdmin}
                      onToggle={() => handleCycleProgress("forum", f.id)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => navigate(isTeacherOrAdmin ? "/professor/forum" : "/student/forum")}
                    >
                      Participar
                    </Button>
                  </div>
                </div>
              ))}

              {topicClasses.map((cs: any) => (
                <div key={cs.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                  <div className="flex items-center gap-2">
                    <Video className="h-4 w-4 text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{cs.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatMaputoDate(cs.starts_at)} · {formatMaputoTime(cs.starts_at)}–{formatMaputoTime(cs.ends_at)}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => navigate(`/aulas/${cs.id}`)}
                  >
                    Ver Aula
                  </Button>
                </div>
              ))}
            </div>
          )}

          {topicMats.length === 0 &&
            topicSas.length === 0 &&
            topicTests.length === 0 &&
            topicForums.length === 0 &&
            topicClasses.length === 0 && (
              <p className="text-xs text-muted-foreground italic">Sem recursos ou actividades associadas a este tema.</p>
            )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra superior da disciplina (Responsiva + Modo de Edição) */}
      <div className="rounded-xl border bg-card p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          {/* Mobile Drawer Trigger */}
          <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="lg:hidden gap-1.5">
                <Menu className="h-4 w-4" /> Índice
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[300px] p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Índice da Disciplina</SheetTitle>
              </SheetHeader>
              {renderSidebarContent()}
            </SheetContent>
          </Sheet>

          {/* Desktop Collapse Button */}
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex h-8 w-8"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? "Expandir Índice Lateral" : "Recolher Índice Lateral"}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading font-bold text-lg">{workspace.subject?.name}</h2>
              <Badge variant="outline" className="text-[10px]">{workspace.courseName}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Docente: {workspace.professorName} · Progresso: {workspace.overallProgress.percent}%
            </p>
          </div>
        </div>

        {isTeacherOrAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border px-3 py-1.5 bg-muted/40">
              <Switch id="lms-edit-mode" checked={editMode} onCheckedChange={setEditMode} />
              <Label htmlFor="lms-edit-mode" className="text-xs font-semibold cursor-pointer">
                Modo de Edição
              </Label>
            </div>
            {editMode && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1"
                  onClick={() => setStructureModal({ open: true, mode: "module" })}
                >
                  <Plus className="h-3.5 w-3.5" /> Módulo
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1"
                  onClick={() => setStructureModal({ open: true, mode: "topic" })}
                >
                  <Plus className="h-3.5 w-3.5" /> Tema
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1"
                  onClick={() => setStructureModal({ open: true, mode: "custom_section" })}
                >
                  <Plus className="h-3.5 w-3.5" /> Secção
                </Button>
                <Button
                  size="sm"
                  className="h-8 text-xs gap-1"
                  onClick={() => setResourceModal({ open: true })}
                >
                  <Plus className="h-3.5 w-3.5" /> Recurso
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Layout principal: Sidebar LMS à esquerda (desktop/tablet) + Conteúdo à direita */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {!sidebarCollapsed && (
          <aside className="hidden lg:block w-80 shrink-0 rounded-xl border bg-card overflow-hidden sticky top-20 max-h-[calc(100vh-7rem)] flex flex-col shadow-sm">
            {renderSidebarContent()}
          </aside>
        )}

        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* VISÃO SECÇÃO GERAL / INTRODUÇÃO */}
          {selectedFocus.kind === "general" && (
            <>
              {(!selectedFocus.subsection || selectedFocus.subsection === "intro") && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-primary" />
                      Geral / Introdução da Disciplina
                    </CardTitle>
                    {isTeacherOrAdmin && editMode && (
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setOverviewOpen(true)}>
                        <Pencil className="h-3 w-3" /> Editar Texto
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <div>
                      <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                        Introdução
                      </h5>
                      <p className="text-sm text-foreground/90 whitespace-pre-wrap">
                        {workspace.subject?.introduction ||
                          workspace.subject?.description ||
                          "Bem-vindo à disciplina. Consulte os objectivos, plano analítico, sessões online e temas no índice lateral."}
                      </p>
                    </div>
                    {workspace.subject?.general_objective && (
                      <div className="rounded-lg bg-primary/5 border border-primary/15 p-3">
                        <h5 className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">
                          Objectivo Geral
                        </h5>
                        <p className="text-xs leading-relaxed">{workspace.subject.general_objective}</p>
                      </div>
                    )}
                    {workspace.subject?.expected_outcomes && (
                      <div className="rounded-lg bg-muted/50 border p-3">
                        <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                          Resultados Esperados
                        </h5>
                        <p className="text-xs leading-relaxed whitespace-pre-wrap">
                          {workspace.subject.expected_outcomes}
                        </p>
                      </div>
                    )}
                    {workspace.subject?.syllabus_summary && (
                      <div>
                        <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                          Resumo Programático
                        </h5>
                        <p className="text-xs text-muted-foreground whitespace-pre-wrap">
                          {workspace.subject.syllabus_summary}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Anúncios */}
              {(!selectedFocus.subsection || selectedFocus.subsection === "announcements") && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Megaphone className="h-4 w-4 text-amber-600" />
                      Anúncios da Disciplina
                    </CardTitle>
                    {isTeacherOrAdmin && editMode && (
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setAnnouncementOpen(true)}>
                        <Plus className="h-3 w-3" /> Publicar Anúncio
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {visibleAnnouncements.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum anúncio publicado pelo docente.</p>
                    ) : (
                      visibleAnnouncements.map((ann: any) => (
                        <div key={ann.id} className={`p-3 rounded-lg border bg-background ${ann.is_hidden ? "opacity-60 border-dashed" : ""}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              {ann.is_pinned && <Pin className="h-3.5 w-3.5 text-amber-600" />}
                              <h5 className="text-sm font-semibold">{ann.title}</h5>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-muted-foreground">
                                {new Date(ann.created_at).toLocaleDateString("pt-PT")}
                              </span>
                              {isTeacherOrAdmin && editMode && (
                                <>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-6 w-6"
                                    onClick={() => updateAnnouncementVisibility(ann.id, !ann.is_hidden).then(refreshWorkspace)}
                                  >
                                    {ann.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-6 w-6 text-destructive"
                                    onClick={() => deleteAnnouncement(ann.id).then(refreshWorkspace)}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{ann.content}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Links de Sessões Online */}
              {(!selectedFocus.subsection || selectedFocus.subsection === "classes") && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Video className="h-4 w-4 text-emerald-600" />
                      Links de Sessões Online (Aulas Síncronas)
                    </CardTitle>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => navigate(isTeacherOrAdmin ? "/professor/classes" : "/student/classes")}
                    >
                      Abrir em Aulas
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {workspace.classSessions.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhuma aula síncrona agendada nesta disciplina.</p>
                    ) : (
                      workspace.classSessions.map((cs: any) => {
                        const effStatus = getEffectiveClassStatus(cs);
                        const meta = CLASS_STATUS_META[effStatus];
                        return (
                          <div key={cs.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">{cs.title}</span>
                                <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                                  {meta.label}
                                </Badge>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {formatMaputoDate(cs.starts_at)} · {formatMaputoTime(cs.starts_at)}–{formatMaputoTime(cs.ends_at)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {cs.meeting_url && effStatus !== "cancelada" && (
                                <Button size="sm" className="h-7 text-xs gap-1" asChild>
                                  <a href={cs.meeting_url} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-3 w-3" /> Participar na Aula
                                  </a>
                                </Button>
                              )}
                              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate(`/aulas/${cs.id}`)}>
                                Detalhes
                              </Button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Recursos da Disciplina (Plano Analítico, Bibliografia, Manual, etc.) */}
              {(!selectedFocus.subsection || selectedFocus.subsection === "resources") && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" />
                      Recursos da Disciplina
                    </CardTitle>
                    {isTeacherOrAdmin && editMode && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1"
                        onClick={() => setResourceModal({ open: true, category: "plano_analitico" })}
                      >
                        <Plus className="h-3 w-3" /> Adicionar Recurso Geral
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {generalResources.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Sem documentos gerais carregados (Plano Analítico, Bibliografia ou Manuais).
                      </p>
                    ) : (
                      generalResources.map((m, idx) => renderMaterialRow(m, generalResources, idx))
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Fóruns */}
              {(!selectedFocus.subsection || selectedFocus.subsection === "forums") && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <MessageSquare className="h-4 w-4 text-blue-600" />
                      Fóruns da Disciplina
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      {isTeacherOrAdmin && editMode && (
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setAssocOpen(true)}>
                          <Plus className="h-3 w-3" /> Fórum / Actividade
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => navigate(isTeacherOrAdmin ? "/professor/forum" : "/student/forum")}
                      >
                        Ver Fórum Geral
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {visibleForums.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum tópico de fórum aberto nesta disciplina.</p>
                    ) : (
                      visibleForums.map((f: any) => (
                        <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{f.title}</p>
                            <p className="text-xs text-muted-foreground line-clamp-1">{f.content}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="text-[10px]">
                              {f.forum_replies?.length || 0} respostas
                            </Badge>
                            <LmsProgressBadge
                              status={getItemStatus("forum", f.id)}
                              interactive={!isTeacherOrAdmin}
                              onToggle={() => handleCycleProgress("forum", f.id)}
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => navigate(isTeacherOrAdmin ? "/professor/forum" : "/student/forum")}
                            >
                              Abrir
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Actividades Letivas e Avaliações */}
              {(!selectedFocus.subsection || selectedFocus.subsection === "assessments") && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <ClipboardCheck className="h-4 w-4 text-primary" />
                      Actividades Letivas e Avaliações
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {visibleTests.length === 0 && visibleSelfAssessments.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Sem avaliações ou autoavaliações publicadas nesta disciplina.</p>
                    ) : (
                      <>
                        {visibleTests.map((t: any) => (
                          <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                            <div>
                              <p className="text-sm font-medium">{t.title || t.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {t.test_type === "exam"
                                  ? "Avaliação Final / Exame"
                                  : t.assessment_type === "fieldwork"
                                  ? "Trabalho de Campo"
                                  : `Avaliação ${t.assessment_number || ""}`}
                                {t.duration_minutes ? ` · ${t.duration_minutes} min` : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <LmsProgressBadge status={getItemStatus("test", t.id)} interactive={false} />
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() =>
                                  navigate(
                                    isTeacherOrAdmin
                                      ? t.test_type === "exam"
                                        ? "/professor/exams"
                                        : "/professor/tests"
                                      : t.test_type === "exam"
                                      ? "/student/exams"
                                      : "/student/tests"
                                  )
                                }
                              >
                                Abrir
                              </Button>
                            </div>
                          </div>
                        ))}
                        {visibleSelfAssessments.map((sa: any) => (
                          <div key={sa.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border bg-background">
                            <div>
                              <p className="text-sm font-medium">{sa.title || sa.name}</p>
                              <p className="text-xs text-muted-foreground">
                                Autoavaliação · {sa.self_assessment_questions?.length || 0} questões
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <LmsProgressBadge
                                status={getItemStatus("self_assessment", sa.id)}
                                interactive={!isTeacherOrAdmin}
                                onToggle={() => handleCycleProgress("self_assessment", sa.id)}
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() =>
                                  navigate(isTeacherOrAdmin ? "/professor/self-assessments" : "/student/self-assessments")
                                }
                              >
                                Abrir
                              </Button>
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Resumo rápido de todos os Módulos e Temas abaixo quando em Geral */}
              {!selectedFocus.subsection && visibleModules.length > 0 && (
                <div className="space-y-4">
                  <h4 className="font-heading font-semibold text-sm text-muted-foreground uppercase tracking-wider">
                    Temas e Módulos da Disciplina
                  </h4>
                  {visibleModules.map((mod: any) => {
                    const modTopics = visibleTopics.filter((t) => t.module_id === mod.id);
                    const modMats = visibleMaterials.filter((m) => m.module_id === mod.id && !m.topic_id);
                    return (
                      <div key={mod.id} className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-heading font-bold text-base flex items-center gap-2">
                            <FolderOpen className="h-4 w-4 text-primary" />
                            {mod.title || mod.name}
                          </h4>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs"
                            onClick={() => selectFocus({ kind: "module", id: mod.id })}
                          >
                            Ver módulo completo
                          </Button>
                        </div>
                        {modTopics.map((topic, tIdx) => renderTopicBlock(topic, modTopics, tIdx))}
                        {modMats.map((m, idx) => renderMaterialRow(m, modMats, idx))}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* VISÃO DE MÓDULO SELECIONADO */}
          {selectedFocus.kind === "module" && (() => {
            const mod = visibleModules.find((m) => m.id === selectedFocus.id);
            if (!mod) return null;
            const modIdx = visibleModules.findIndex((m) => m.id === mod.id);
            const modTopics = visibleTopics.filter((t) => t.module_id === mod.id);
            const modMats = visibleMaterials.filter((m) => m.module_id === mod.id && !m.topic_id);

            return (
              <div className="space-y-4">
                <Card className={mod.is_hidden ? "border-dashed opacity-75" : ""}>
                  <CardHeader className="pb-3 flex flex-wrap flex-row items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg">{mod.title || mod.name}</CardTitle>
                      {mod.description && <p className="text-xs text-muted-foreground mt-1">{mod.description}</p>}
                      {mod.objectives && (
                        <p className="text-xs text-primary mt-2">
                          <strong>Objectivos:</strong> {mod.objectives}
                        </p>
                      )}
                    </div>
                    {isTeacherOrAdmin && editMode && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1"
                          onClick={() => setStructureModal({ open: true, mode: "topic", defaultModuleId: mod.id })}
                        >
                          <Plus className="h-3 w-3" /> Novo Tema
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1"
                          onClick={() => setResourceModal({ open: true, moduleId: mod.id })}
                        >
                          <Plus className="h-3 w-3" /> Recurso
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={modIdx === 0}
                          onClick={() => moveItemByDelta("modules", visibleModules, modIdx, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={modIdx === visibleModules.length - 1}
                          onClick={() => moveItemByDelta("modules", visibleModules, modIdx, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => setStructureModal({ open: true, mode: "module", editingItem: mod })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => toggleEntityVisibility("modules", mod.id, !mod.is_hidden).then(refreshWorkspace)}
                        >
                          {mod.is_hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive"
                          onClick={() => setDeleteTarget({ type: "module", id: mod.id, label: mod.title || mod.name })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                </Card>

                {modMats.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Recursos Gerais do Módulo</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {modMats.map((m, idx) => renderMaterialRow(m, modMats, idx))}
                    </CardContent>
                  </Card>
                )}

                {modTopics.map((topic, tIdx) => renderTopicBlock(topic, modTopics, tIdx))}

                {modTopics.length === 0 && modMats.length === 0 && (
                  <Card>
                    <CardContent className="p-8 text-center text-sm text-muted-foreground">
                      Este módulo ainda não tem temas ou recursos.
                    </CardContent>
                  </Card>
                )}
              </div>
            );
          })()}

          {/* VISÃO DE TEMA SELECIONADO */}
          {selectedFocus.kind === "topic" && (() => {
            const topic = visibleTopics.find((t) => t.id === selectedFocus.id);
            if (!topic) return null;
            const modTopics = visibleTopics.filter((t) => t.module_id === topic.module_id);
            const tIdx = modTopics.findIndex((t) => t.id === topic.id);
            return renderTopicBlock(topic, modTopics, tIdx);
          })()}

          {/* VISÃO DE SECÇÃO PERSONALIZADA */}
          {selectedFocus.kind === "custom_section" && (() => {
            const cs = visibleCustomSections.find((c) => c.id === selectedFocus.id);
            if (!cs) return null;
            const csMats = visibleMaterials.filter((m) => m.custom_section_id === cs.id);
            return (
              <Card>
                <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{cs.title}</CardTitle>
                    {cs.description && <p className="text-xs text-muted-foreground mt-1">{cs.description}</p>}
                  </div>
                  {isTeacherOrAdmin && editMode && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1"
                        onClick={() => setResourceModal({ open: true, customSectionId: cs.id })}
                      >
                        <Plus className="h-3 w-3" /> Recurso
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() => setDeleteTarget({ type: "custom_section", id: cs.id, label: cs.title })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {csMats.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sem recursos nesta secção.</p>
                  ) : (
                    csMats.map((m, idx) => renderMaterialRow(m, csMats, idx))
                  )}
                </CardContent>
              </Card>
            );
          })()}
        </div>
      </div>

      {/* Diálogos do Modo de Edição */}
      {isTeacherOrAdmin && user && (
        <>
          <EditSubjectOverviewDialog
            open={overviewOpen}
            onOpenChange={setOverviewOpen}
            subject={workspace.subject}
            onSaved={refreshWorkspace}
          />
          <AnnouncementDialog
            open={announcementOpen}
            onOpenChange={setAnnouncementOpen}
            subjectId={subjectId}
            authorId={user.id}
            onSaved={refreshWorkspace}
          />
          <ModuleTopicDialog
            open={structureModal.open}
            onOpenChange={(v) => setStructureModal((s) => ({ ...s, open: v }))}
            mode={structureModal.mode}
            subjectId={subjectId}
            modules={workspace.modules}
            editingItem={structureModal.editingItem}
            defaultModuleId={structureModal.defaultModuleId}
            onSaved={refreshWorkspace}
          />
          <AddLmsResourceDialog
            open={resourceModal.open}
            onOpenChange={(v) => setResourceModal((s) => ({ ...s, open: v }))}
            subjectId={subjectId}
            uploadedBy={user.id}
            modules={workspace.modules}
            topics={workspace.topics}
            customSections={workspace.customSections}
            defaultTarget={resourceModal}
            onSaved={refreshWorkspace}
          />
          <AssociateForumActivityDialog
            open={assocOpen}
            onOpenChange={setAssocOpen}
            subjectId={subjectId}
            authorId={user.id}
            topics={workspace.topics}
            forums={workspace.forums}
            tests={workspace.tests}
            selfAssessments={workspace.selfAssessments}
            onSaved={refreshWorkspace}
          />
        </>
      )}

      {/* Confirmação de Exclusão Segura */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar remoção segura</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja remover <strong>{deleteTarget?.label}</strong>? Se existirem materiais,
              tópicos ou submissões associadas, o conteúdo será <strong>ocultado automaticamente</strong> para
              preservar histórico e notas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  const res = await safeDeleteOrHideLmsEntity({
                    type: deleteTarget.type,
                    id: deleteTarget.id,
                  });
                  toast({ title: res.action === "hidden" ? "Conteúdo ocultado" : "Conteúdo eliminado", description: res.message });
                  refreshWorkspace();
                } catch (err: any) {
                  toast({ title: "Erro", description: err.message, variant: "destructive" });
                } finally {
                  setDeleteTarget(null);
                }
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
