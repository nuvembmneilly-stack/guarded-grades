import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Download, FileText, Video, Presentation } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

export default function StudentClasses() {
  const { user } = useAuth();

  const { data: videoMaterials = [], isLoading } = useQuery({
    queryKey: ["student-classes", user?.id],
    queryFn: async () => {
      const { data: enrollments } = await supabase.from("enrollments").select("subject_id").eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map(e => e.subject_id);
      const { data: mods } = await supabase.from("modules").select("id, title, subjects(name)").in("subject_id", subIds);
      if (!mods?.length) return [];
      const { data } = await supabase
        .from("materials")
        .select("*, modules(title, subjects(name))")
        .in("module_id", mods.map(m => m.id))
        .eq("file_type", "video")
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!user,
  });

  return (
    <DashboardLayout role="student">
      <PageHeader title="Aulas" subtitle="Assistir aulas gravadas" />
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && videoMaterials.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma aula em vídeo disponível.</CardContent></Card>}
        {videoMaterials.map((v: any) => (
          <Card key={v.id} className="hover:shadow-elevated transition-shadow">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg flex items-center justify-center bg-info/10">
                    <Video className="h-5 w-5 text-info" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold">{v.title}</h4>
                    <p className="text-xs text-muted-foreground">{v.modules?.subjects?.name} · {v.modules?.title}</p>
                  </div>
                </div>
                <Button variant="default" size="sm" className="gap-1 text-xs" asChild>
                  <a href={v.file_url} target="_blank" rel="noopener"><Video className="h-3 w-3" /> Assistir</a>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </DashboardLayout>
  );
}
