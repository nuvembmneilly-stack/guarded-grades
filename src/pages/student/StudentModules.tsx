import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Download, FileText, Video, Presentation } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

const icons: Record<string, any> = { pdf: FileText, video: Video, slides: Presentation };
const colors: Record<string, string> = { pdf: "text-destructive", video: "text-info", slides: "text-warning" };

export default function StudentModules() {
  const { user } = useAuth();

  const { data: modules = [], isLoading } = useQuery({
    queryKey: ["student-modules", user?.id],
    queryFn: async () => {
      const { data: enrollments } = await supabase.from("enrollments").select("subject_id").eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map(e => e.subject_id);
      const { data } = await supabase
        .from("modules")
        .select("*, subjects(name), materials(id, title, file_url, file_type)")
        .in("subject_id", subIds)
        .order("order_index");
      return data || [];
    },
    enabled: !!user,
  });

  return (
    <DashboardLayout role="student">
      <PageHeader title="Módulos e Materiais" subtitle="Baixar materiais de estudo" />
      <div className="space-y-4">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && modules.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum módulo disponível.</CardContent></Card>}
        {modules.map((m: any) => (
          <Card key={m.id}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-heading font-semibold text-sm">{m.title}</h4>
                <Badge variant="outline" className="text-[10px]">{m.subjects?.name}</Badge>
              </div>
              {m.description && <p className="text-xs text-muted-foreground mb-3">{m.description}</p>}
              <div className="space-y-2">
                {(m.materials || []).length === 0 && <p className="text-xs text-muted-foreground">Sem materiais neste módulo.</p>}
                {(m.materials || []).map((f: any) => {
                  const Icon = icons[f.file_type] || FileText;
                  return (
                    <div key={f.id} className="flex items-center justify-between p-2.5 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                      <div className="flex items-center gap-2">
                        <Icon className={`h-4 w-4 ${colors[f.file_type] || "text-muted-foreground"}`} />
                        <span className="text-sm">{f.title}</span>
                      </div>
                      <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" asChild>
                        <a href={f.file_url} target="_blank" rel="noopener"><Download className="h-3 w-3" /> Baixar</a>
                      </Button>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </DashboardLayout>
  );
}
