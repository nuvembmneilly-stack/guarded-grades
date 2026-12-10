import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Users, FolderOpen, Settings2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { SubjectLmsWorkspace } from "@/components/lms/SubjectLmsWorkspace";

export default function ProfessorSubjects() {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);

  const { data: subjects = [], isLoading } = useQuery({
    queryKey: ["professor-subjects-page", user?.id, isAdmin],
    queryFn: async () => {
      let query = supabase
        .from("subjects")
        .select("*, modules(id), enrollments(id), courses(name)");
      if (!isAdmin) {
        query = query.eq("professor_id", user!.id);
      }
      const { data } = await query.order("name");
      return (data || []).map((s: any) => ({
        ...s,
        moduleCount: s.modules?.length || 0,
        studentCount: s.enrollments?.length || 0,
        courseName: s.courses?.name || "Sem curso",
      }));
    },
    enabled: !!user,
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const subId = params.get("subject");
    if (subId && subjects.some((s: any) => s.id === subId)) {
      setSelectedSubjectId(subId);
    }
  }, [location.search, subjects]);

  if (selectedSubjectId) {
    return (
      <DashboardLayout role="professor">
        <div className="mb-4 flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setSelectedSubjectId(null);
              navigate("/professor/subjects", { replace: true });
            }}
          >
            <ArrowLeft className="h-4 w-4" /> Voltar às Disciplinas
          </Button>
          <span className="text-xs text-muted-foreground">
            Ative o <strong>Modo de Edição</strong> para gerir temas, secções, recursos e anúncios
          </span>
        </div>
        <SubjectLmsWorkspace subjectId={selectedSubjectId} canEdit={true} />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title={isAdmin ? "Disciplinas (Gestão Docente)" : "Minhas Disciplinas"}
        subtitle={isAdmin ? "Visualização global e edição LMS de todas as disciplinas" : "Clique numa disciplina para gerir temas, recursos e modo de edição LMS"}
      />
      {isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar...</p>
      ) : subjects.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma disciplina atribuída. Um administrador precisa associar disciplinas ao seu perfil.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {subjects.map((s: any) => {
            const defaultImage = "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=900&q=80";
            const coverImage = (s.cover_image && s.cover_image.trim() !== "") ? s.cover_image : defaultImage;
            return (
              <Card
                key={s.id}
                onClick={() => {
                  setSelectedSubjectId(s.id);
                  navigate(`/professor/subjects?subject=${s.id}`, { replace: true });
                }}
                className="overflow-hidden hover:shadow-elevated transition-shadow cursor-pointer"
              >
                <div className="relative h-32 w-full bg-slate-900">
                  <img src={coverImage} alt={s.name} className="h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <Badge className="absolute top-2.5 right-2.5 bg-black/60 backdrop-blur-md text-white text-[10px] border-0">
                    {s.courseName}
                  </Badge>
                  <h4 className="absolute bottom-2.5 left-3 right-3 font-heading font-bold text-base text-white drop-shadow-xs truncate">
                    {s.name}
                  </h4>
                </div>
                <CardContent className="p-4 space-y-3">
                  <p className="text-xs text-muted-foreground line-clamp-2">{s.description || "Sem descrição registrada."}</p>
                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t">
                    <span className="flex items-center gap-1 font-medium"><Users className="h-3.5 w-3.5 text-blue-500" /> {s.studentCount} estudantes</span>
                    <span className="flex items-center gap-1 font-medium"><FolderOpen className="h-3.5 w-3.5 text-amber-500" /> {s.moduleCount} módulos</span>
                  </div>
                  <Button size="sm" variant="outline" className="w-full gap-1.5 text-xs">
                    <Settings2 className="h-3.5 w-3.5" /> Abrir Ambiente & Modo de Edição
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}
