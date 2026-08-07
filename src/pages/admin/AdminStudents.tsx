import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export default function AdminStudents() {
  const { data: students = [], isLoading } = useQuery({
    queryKey: ["admin-students"],
    queryFn: async () => {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "student");
      if (!roles?.length) return [];
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("*")
        .in("id", ids);
      
// Buscar emails dos utilizadores
      const usersRes = await (supabase as any)
        .from("users_view")
        .select("id, email")
        .in("id", ids);
      
      const users = usersRes.data || [];
      
      return (profiles ?? []).map((p: any) => ({
        ...p,
        email: users.find((u: any) => u.id === p.id)?.email || "—",
      }));
    },
  });

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Estudantes" subtitle="Gerir estudantes da plataforma" />
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Estudante</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Email</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Registo</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan={3} className="p-8 text-center text-muted-foreground">A carregar...</td></tr>
                ) : students.length === 0 ? (
                  <tr><td colSpan={3} className="p-8 text-center text-muted-foreground">Nenhum estudante registado.</td></tr>
                ) : students.map((s: any) => (
                  <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-secondary text-secondary-foreground text-[10px]">
                            {s.full_name?.split(" ").map((n: string) => n[0]).join("").slice(0, 2) || "?"}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm font-medium">{s.full_name}</span>
                      </div>
                    </td>
                    <td className="p-4 text-sm text-muted-foreground">{s.email}</td>
                    <td className="p-4 text-xs text-muted-foreground">
                      {new Date(s.created_at).toLocaleDateString("pt-PT")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}