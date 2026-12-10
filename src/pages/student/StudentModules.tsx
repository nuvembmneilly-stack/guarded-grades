import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Download, FileText, Video, Presentation, BookOpen } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { LmsProgressBadge } from "@/components/lms/LmsProgressBadge";
import { progressKey, setLmsItemProgress, type ProgressState } from "@/lib/lmsService";

const icons: Record<string, any> = { pdf: FileText, video: Video, slides: Presentation };
const colors: Record<string, string> = { pdf: "text-destructive", video: "text-info", slides: "text-warning" };

export default function StudentModules() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: modules = [], isLoading } = useQuery({
    queryKey: ["student-modules", user?.id],
    queryFn: async () => {
      const { data: enrollments } = await supabase.from("enrollments").select("subject_id").eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map(e => e.subject_id);
      const [{ data: mods }, { data: progressRows }] = await Promise.all([
        (supabase as any)
          .from("modules")
          .select("*, subjects(name), topics(id, title, description, order_index, is_hidden), materials(id, title, file_url, file_type, topic_id, is_hidden)")
          .in("subject_id", subIds)
          .order("order_index"),
        (supabase as any)
          .from("lms_item_progress")
          .select("item_type, item_id, status")
          .eq("student_id", user!.id),
      ]);
      const pMap: Record<string, ProgressState> = {};
      (progressRows || []).forEach((r: any) => {
        pMap[progressKey(r.item_type, r.item_id)] = r.status;
      });
      return (mods || [])
        .filter((m: any) => !m.is_hidden)
        .map((m: any) => ({ ...m, _progressMap: pMap }));
    },
    enabled: !!user,
  });

  const handleToggleMaterial = async (subjectId: string, matId: string, curr: ProgressState) => {
    if (!user?.id) return;
    const next: ProgressState = curr === "not_started" ? "in_progress" : curr === "in_progress" ? "completed" : "not_started";
    await setLmsItemProgress({ studentId: user.id, subjectId, itemType: "material", itemId: matId, status: next });
    qc.invalidateQueries({ queryKey: ["student-modules", user.id] });
  };

  return (
    <DashboardLayout role="student">
      <PageHeader title="Módulos e Materiais" subtitle="Temas, materiais de estudo e acompanhamento de conclusão" />
      <div className="space-y-4">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && modules.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum módulo disponível.</CardContent></Card>}
        {modules.map((m: any) => {
          const visibleTopics = (m.topics || []).filter((t: any) => !t.is_hidden);
          const visibleMats = (m.materials || []).filter((f: any) => !f.is_hidden);
          const pMap: Record<string, ProgressState> = m._progressMap || {};
          return (
            <Card key={m.id}>
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-heading font-semibold text-sm">{m.title}</h4>
                    {m.description && <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px]">{m.subjects?.name}</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1"
                      onClick={() => navigate(`/student/subjects?subject=${m.subject_id}`)}
                    >
                      <BookOpen className="h-3 w-3" /> Sidebar LMS
                    </Button>
                  </div>
                </div>

                {visibleTopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {visibleTopics.map((t: any) => (
                      <Badge key={t.id} variant="secondary" className="text-[10px]">{t.title}</Badge>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {visibleMats.length === 0 && <p className="text-xs text-muted-foreground">Sem materiais neste módulo.</p>}
                  {visibleMats.map((f: any) => {
                    const Icon = icons[f.file_type] || FileText;
                    const st = pMap[progressKey("material", f.id)] || "not_started";
                    return (
                      <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={`h-4 w-4 ${colors[f.file_type] || "text-muted-foreground"} shrink-0`} />
                          <span className="text-sm truncate">{f.title}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <LmsProgressBadge
                            status={st}
                            interactive
                            onToggle={() => handleToggleMaterial(m.subject_id, f.id, st)}
                          />
                          <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" asChild>
                            <a href={f.file_url} target="_blank" rel="noopener"><Download className="h-3 w-3" /> Baixar</a>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </DashboardLayout>
  );
}
