import { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClassSessionRecord,
  fetchClassCatalogOptions,
  fetchClassSessions,
} from "@/lib/classService";
import { AcademicCalendarView } from "@/components/classes/AcademicCalendarView";
import { ClassFormDialog } from "@/components/classes/ClassFormDialog";

export default function AcademicCalendarPage() {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = roles.includes("admin");
  const isProfessor = roles.includes("professor");
  const canManage = isAdmin || isProfessor;
  const layoutRole: "admin" | "professor" | "student" = isAdmin
    ? "admin"
    : isProfessor
    ? "professor"
    : "student";

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit" | "reschedule">("create");
  const [editingSession, setEditingSession] = useState<ClassSessionRecord | null>(null);

  const { data: sessions = [], isLoading, refetch } = useQuery({
    queryKey: ["academic-calendar-sessions", user?.id],
    queryFn: fetchClassSessions,
    enabled: !!user,
    refetchInterval: 60000,
  });

  const { data: catalog = { courses: [], subjects: [], professors: [] } } = useQuery({
    queryKey: ["class-catalog-options", user?.id, isAdmin],
    queryFn: () => fetchClassCatalogOptions(user!.id, isAdmin),
    enabled: Boolean(user && canManage),
  });

  useEffect(() => {
    const channel = supabase
      .channel("academic-calendar-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions" }, () => {
        queryClient.invalidateQueries({ queryKey: ["academic-calendar-sessions"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return (
    <DashboardLayout role={layoutRole}>
      <PageHeader
        title="Calendário Académico"
        subtitle="Visualização diária, semanal e mensal de todas as aulas (Africa/Maputo)"
        actions={
          canManage && (
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => {
                setFormMode("create");
                setEditingSession(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Agendar Aula
            </Button>
          )
        }
      />

      <AcademicCalendarView
        sessions={sessions}
        isLoading={isLoading}
        canManage={canManage}
        onEditSession={(s) => {
          setFormMode("edit");
          setEditingSession(s);
          setFormOpen(true);
        }}
        onRescheduleSession={(s) => {
          setFormMode("reschedule");
          setEditingSession(s);
          setFormOpen(true);
        }}
        onRefresh={() => refetch()}
      />

      {canManage && (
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
      )}
    </DashboardLayout>
  );
}
