import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { GraduationCap, BookOpen, Search, ArrowRight, CheckCircle2, Shield, Sparkles } from "lucide-react";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { Button } from "@/components/ui/button";

interface CourseWithSubjects {
  id: string;
  name: string;
  description: string | null;
  subjects?: { id: string; name: string; code?: string }[];
}

export default function CoursesPage() {
  const [courses, setCourses] = useState<CourseWithSubjects[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    async function fetchCourses() {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("courses")
          .select("*, subjects(id, name, code)")
          .order("name");

        if (error) {
          console.error("Erro ao carregar cursos:", error);
        } else if (data) {
          setCourses(data);
        }
      } catch (err) {
        console.error("Erro ao procurar cursos:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchCourses();
  }, []);

  const filteredCourses = courses.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.description && c.description.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      {/* Header */}
      <header className="bg-card/90 backdrop-blur-md border-b border-border sticky top-0 z-50 shadow-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-3 group shrink-0">
            <div className="w-9 h-9 rounded-lg gradient-primary flex items-center justify-center text-primary-foreground font-bold text-sm shadow-sm group-hover:scale-105 transition-transform">
              UO
            </div>
            <span className="text-xl font-heading font-bold tracking-tight text-foreground">
              Uni<span className="text-primary">Online</span>
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeSwitcher variant="header" />
            <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
              <Link to="/login">Já tem conta? Entrar</Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/register">Inscrever-se Já</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Banner */}
      <section className="gradient-hero text-white py-14 px-4 sm:px-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-white/10 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-4xl mx-auto text-center relative z-10 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-white text-xs font-semibold uppercase tracking-wider border border-white/20">
            <Sparkles className="w-3.5 h-3.5" /> Oferta Formativa UniOnline
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-heading font-extrabold tracking-tight">
            Descubra os Nossos Cursos & Inicie a Sua Jornada
          </h1>
          <p className="text-white/80 text-base sm:text-lg max-w-2xl mx-auto font-normal leading-relaxed">
            Escolha o curso ideal para o seu futuro académico e profissional. Inscreva-se online de forma rápida e tenha acesso imediato a todas as disciplinas.
          </p>

          {/* Search bar */}
          <div className="pt-4 max-w-xl mx-auto">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Pesquisar por nome do curso ou palavra-chave..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-card text-card-foreground placeholder:text-muted-foreground font-medium border border-border focus:outline-none focus:ring-2 focus:ring-ring shadow-lg text-sm"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Content / Courses Grid */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-heading font-bold text-foreground tracking-tight">Cursos Disponíveis</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Explore o programa curricular e selecione um curso para se inscrever.
            </p>
          </div>
          <span className="text-xs font-semibold text-accent-foreground bg-accent border border-border px-3 py-1 rounded-full">
            {filteredCourses.length} {filteredCourses.length === 1 ? "Curso" : "Cursos"}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-card rounded-2xl p-6 border border-border shadow-card animate-pulse space-y-4">
                <div className="w-12 h-12 bg-muted rounded-xl" />
                <div className="h-6 bg-muted rounded w-3/4" />
                <div className="h-4 bg-muted rounded w-full" />
                <div className="h-4 bg-muted rounded w-2/3" />
                <div className="h-10 bg-muted rounded-xl pt-4" />
              </div>
            ))}
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-12 text-center max-w-md mx-auto my-8 shadow-card">
            <BookOpen className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-foreground">Nenhum curso encontrado</h3>
            <p className="text-sm text-muted-foreground mt-1">
              Não encontramos nenhum curso correspondente à pesquisa "{search}". Tente outros termos.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => {
              const subjectCount = course.subjects?.length || 0;
              return (
                <div
                  key={course.id}
                  className="bg-card border border-border rounded-2xl p-6 shadow-card hover:shadow-elevated hover:-translate-y-1 transition-all flex flex-col justify-between group"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between">
                      <div className="w-12 h-12 rounded-xl gradient-primary text-primary-foreground flex items-center justify-center group-hover:scale-110 transition-transform shadow-sm">
                        <GraduationCap className="w-6 h-6" />
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 px-2.5 py-1 rounded-full border border-emerald-500/20">
                        <CheckCircle2 className="w-3 h-3" /> Inscrição Aberta
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl font-heading font-bold text-foreground group-hover:text-primary transition-colors">
                        {course.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1.5 line-clamp-3 leading-relaxed">
                        {course.description ||
                          "Curso certificado com formação teórica e prática intensiva ministrada por corpo docente qualificado."}
                      </p>
                    </div>

                    {/* Disciplines Preview */}
                    <div className="pt-2 border-t border-border space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <BookOpen className="w-3.5 h-3.5 text-primary" />
                          Disciplinas incluídas:
                        </span>
                        <span className="bg-muted text-foreground px-2 py-0.5 rounded-full text-[11px]">
                          {subjectCount} {subjectCount === 1 ? "disciplina" : "disciplinas"}
                        </span>
                      </div>

                      {course.subjects && course.subjects.length > 0 ? (
                        <ul className="space-y-1">
                          {course.subjects.slice(0, 3).map((sub) => (
                            <li key={sub.id} className="text-xs text-muted-foreground flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                              <span className="truncate">{sub.name}</span>
                            </li>
                          ))}
                          {course.subjects.length > 3 && (
                            <li className="text-[11px] text-muted-foreground/80 italic pl-3.5">
                              + mais {course.subjects.length - 3} disciplinas no plano de estudo
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">
                          Plano curricular com disciplinas gerais e avançadas.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Enroll action */}
                  <div className="pt-5 mt-4 border-t border-border">
                    <Button
                      onClick={() => navigate(`/register?courseId=${course.id}`)}
                      className="w-full py-5 rounded-xl font-semibold gap-2"
                    >
                      Inscrever-me neste Curso
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-card text-muted-foreground text-xs py-8 border-t border-border mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center space-y-2">
          <div className="flex items-center justify-center gap-2 text-foreground font-semibold text-sm">
            <Shield className="w-4 h-4 text-primary" /> UniOnline — Plataforma de Ensino Superior Seguro
          </div>
          <p>{new Date().getFullYear()} &copy; UniOnline. Todos os direitos reservados.</p>
        </div>
      </footer>
    </div>
  );
}
