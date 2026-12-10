import { useState, useMemo, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Calendar,
  Clock,
  ExternalLink,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Video,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CLASS_STATUS_META,
  CLASS_TYPE_LABELS,
  ClassSessionRecord,
  deleteClassSession,
  fetchClassCatalogOptions,
  fetchClassSessions,
  isValidExternalMeetingUrl,
} from "@/lib/classService";
import {
  formatDurationMinutes,
  formatMaputoDate,
  formatMaputoTime,
} from "@/lib/dateTimeMaputo";
import { ClassFormDialog } from "@/components/classes/ClassFormDialog";
import { ClassDetailModal } from "@/components/classes/ClassDetailModal";
import { SessionAttendanceDialog } from "@/components/classes/SessionAttendanceDialog";
import { toast } from "sonner";

export default function ManageClassesPage() {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = roles.includes("admin");
  const layoutRole: "admin" | "professor" = isAdmin ? "admin" : "professor";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [courseFilter, setCourseFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit" | "reschedule">("create");
  const [editingSession, setEditingSession] = useState<ClassSessionRecord | null>(null);
  const [detailSession, setDetailSession] = useState<ClassSessionRecord | null>(null);
  const [attendanceSession, setAttendanceSession] = useState<ClassSessionRecord | null>(null);

  const { data: pendingJustCount = 0 } = useQuery({
    queryKey: ["manage-pending-justifications-count", user?.id],
    queryFn: async () => {
      const { count } = await (supabase as any)
        .from("attendance_justifications")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      return count || 0;
    },
    enabled: !!user,
  });

  const { data: sessions = [], isLoading, refetch } = useQuery({
    queryKey: ["manage-class-sessions", user?.id, isAdmin],
    queryFn: fetchClassSessions,
    enabled: !!user,
    refetchInterval: 60000,
  });

  const { data: catalog = { courses: [], subjects: [], professors: [] } } = useQuery({
    queryKey: ["class-catalog-options", user?.id, isAdmin],
    queryFn: () => fetchClassCatalogOptions(user!.id, isAdmin),
    enabled: !!user,
  });

  useEffect(() => {
    const channel = supabase
      .channel("manage-class-sessions-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions" }, () => {
        queryClient.invalidateQueries({ queryKey: ["manage-class-sessions"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (typeFilter !== "all" && s.class_type !== typeFilter) return false;
      if (courseFilter !== "all" && s.course_id !== courseFilter) return false;
      if (q) {
        const hay = `${s.title} ${s.subject_name} ${s.course_name} ${s.professor_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sessions, search, statusFilter, typeFilter, courseFilter]);

  const counts = useMemo(
    () => ({
      agendada: sessions.filter((s) => s.status === "agendada").length,
      em_andamento: sessions.filter((s) => s.status === "em_andamento").length,
      concluida: sessions.filter((s) => s.status === "concluida").length,
      cancelada: sessions.filter((s) => s.status === "cancelada").length,
    }),
    [sessions]
  );

  const openCreate = () => {
    setFormMode("create");
    setEditingSession(null);
    setFormOpen(true);
  };

  const openEdit = (s: ClassSessionRecord) => {
    setFormMode("edit");
    setEditingSession(s);
    setFormOpen(true);
  };

  const openReschedule = (s: ClassSessionRecord) => {
    setFormMode("reschedule");
    setEditingSession(s);
    setFormOpen(true);
  };

  const handleDelete = async (s: ClassSessionRecord) => {
    if (!confirm(`Eliminar permanentemente a aula "${s.title}"?`)) return;
    try {
      await deleteClassSession(s.id);
      toast.success("Aula eliminada com sucesso.");
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao eliminar aula.");
    }
  };

  return (
    <DashboardLayout role={layoutRole}>
      <PageHeader
        title="Gestão de Aulas"
        subtitle={
          isAdmin
            ? "Agenda, gere e acompanha todas as aulas da instituição (Africa/Maputo)"
            : "Agenda e gere as aulas das disciplinas atribuídas (Africa/Maputo)"
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar
            </Button>
            <Button size="sm" onClick={openCreate} className="gap-1.5">
              <Plus className="h-4 w-4" /> Agendar Aula
            </Button>
          </div>
        }
      />

      {/* Resumo por estado */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {(
          [
            { key: "agendada", label: "Agendadas", val: counts.agendada, cls: "text-blue-600" },
            { key: "em_andamento", label: "Em andamento", val: counts.em_andamento, cls: "text-emerald-600" },
            { key: "concluida", label: "Concluídas", val: counts.concluida, cls: "text-slate-600" },
            { key: "cancelada", label: "Canceladas", val: counts.cancelada, cls: "text-destructive" },
          ] as const
        ).map((item) => (
          <Card
            key={item.key}
            className={`cursor-pointer transition-all hover:shadow-md ${
              statusFilter === item.key ? "ring-2 ring-primary" : ""
            }`}
            onClick={() => setStatusFilter(statusFilter === item.key ? "all" : item.key)}
          >
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground font-medium">{item.label}</p>
              <p className={`text-2xl font-heading font-bold mt-1 ${item.cls}`}>{item.val}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {pendingJustCount > 0 && (
        <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
          <span>
            Existem <strong>{pendingJustCount}</strong> justificação(ões) de ausência pendente(s) de análise docente. Clique em <strong>Presenças</strong> na respetiva aula para analisar ou atribuir actividade alternativa.
          </span>
        </div>
      )}

      {/* Filtros */}
      <Card className="mb-6">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por título, disciplina, curso ou docente..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-xs"
          >
            <option value="all">Todos os cursos</option>
            {catalog.courses.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-xs"
          >
            <option value="all">Todos os tipos</option>
            <option value="online">Online</option>
            <option value="presencial">Presencial</option>
            <option value="gravada">Gravada</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-xs"
          >
            <option value="all">Todos os estados</option>
            <option value="agendada">Agendada</option>
            <option value="em_andamento">Em andamento</option>
            <option value="concluida">Concluída</option>
            <option value="cancelada">Cancelada</option>
          </select>
        </CardContent>
      </Card>

      {/* Lista de aulas */}
      {isLoading ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">A carregar aulas...</CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center space-y-3">
            <Calendar className="h-10 w-10 mx-auto text-muted-foreground/40" />
            <p className="text-sm font-medium">Nenhuma aula encontrada.</p>
            <Button size="sm" onClick={openCreate} className="gap-1.5">
              <Plus className="h-4 w-4" /> Agendar Primeira Aula
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const meta = CLASS_STATUS_META[s.status] || CLASS_STATUS_META.agendada;
            const hasJoin = s.status !== "cancelada" && isValidExternalMeetingUrl(s.meeting_url);
            return (
              <Card key={s.id} className="hover:shadow-elevated transition-shadow">
                <CardContent className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold truncate">{s.title}</h3>
                      <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                        {meta.label}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {CLASS_TYPE_LABELS[s.class_type]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <strong className="text-foreground">{s.subject_name}</strong> · {s.course_name} · Docente:{" "}
                      {s.professor_name}
                    </p>
                    <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Clock className="h-3.5 w-3.5 text-primary" />
                        {formatMaputoDate(s.starts_at)} · {formatMaputoTime(s.starts_at)} –{" "}
                        {formatMaputoTime(s.ends_at)}
                      </span>
                      <span>({formatDurationMinutes(s.duration_minutes)})</span>
                      {s.location && <span>· Sala: {s.location}</span>}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasJoin && (
                      <Button size="sm" className="h-8 text-xs gap-1.5" asChild>
                        <a href={s.meeting_url!} target="_blank" rel="noopener noreferrer">
                          <Video className="h-3.5 w-3.5" /> Participar na Aula <ExternalLink className="h-3 w-3" />
                        </a>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1"
                      onClick={() => setAttendanceSession(s)}
                    >
                      <UserCheck className="h-3.5 w-3.5" /> Presenças
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1"
                      onClick={() => setDetailSession(s)}
                    >
                      <Eye className="h-3.5 w-3.5" /> Detalhes
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => openEdit(s)}>
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </Button>
                    {s.status !== "concluida" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1"
                        onClick={() => openReschedule(s)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Reagendar
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => handleDelete(s)}
                      title="Eliminar aula"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ClassFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        mode={formMode}
        initialSession={editingSession}
        courses={catalog.courses}
        subjects={catalog.subjects}
        professors={catalog.professors}
        isAdmin={isAdmin}
        onSaved={() => refetch()}
      />

      <ClassDetailModal
        session={detailSession}
        open={Boolean(detailSession)}
        onOpenChange={(o) => !o && setDetailSession(null)}
        canManage
        onEdit={openEdit}
        onReschedule={openReschedule}
        onUpdated={() => refetch()}
      />

      <SessionAttendanceDialog
        session={attendanceSession}
        open={Boolean(attendanceSession)}
        onOpenChange={(o) => !o && setAttendanceSession(null)}
        onUpdated={() => {
          refetch();
          queryClient.invalidateQueries({ queryKey: ["manage-pending-justifications-count"] });
        }}
      />
    </DashboardLayout>
  );
}
