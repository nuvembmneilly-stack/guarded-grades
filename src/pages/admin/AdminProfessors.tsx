import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Mail } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export default function AdminProfessors() {
  const { data: professors = [], isLoading } = useQuery({
    queryKey: ["admin-professors"],
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "professor");
      if (!roles?.length) return [];
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase.from("profiles").select("*").in("id", ids);
      return profiles ?? [];
    },
  });

  const { data: subjectCounts = {} } = useQuery({
    queryKey: ["admin-prof-subject-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("professor_id");
      const counts: Record<string, number> = {};
      data?.forEach((s) => { if (s.professor_id) counts[s.professor_id] = (counts[s.professor_id] || 0) + 1; });
      return counts;
    },
  });

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Professores" subtitle="Gerir corpo docente" />
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Card key={i} className="h-28 animate-pulse bg-muted" />)}
        </div>
      ) : professors.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum professor registado.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {professors.map((p) => (
            <Card key={p.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex items-center gap-3 mb-3">
                  <Avatar className="h-10 w-10">
                    <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                      {p.full_name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h4 className="text-sm font-semibold">{p.full_name}</h4>
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3" />{p.email}</p>
                  </div>
                </div>
                <span className="text-xs text-muted-foreground">{subjectCounts[p.id] || 0} disciplinas</span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
}
