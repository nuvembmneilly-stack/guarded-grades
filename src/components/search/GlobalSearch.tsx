import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Search, BookOpen, FolderOpen, FileText, ClipboardList, MessageSquare, Compass, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface GlobalSearchProps {
  role: "admin" | "professor" | "student";
}

interface SearchResult {
  id: string;
  title: string;
  subtitle?: string;
  category: "Disciplina" | "Módulo" | "Material" | "Teste/Exame" | "Fórum" | "Página";
  url: string;
  icon: any;
}

const staticNavPages = [
  { title: "Dashboard / Início", category: "Página" as const, url: "/student", role: "student", icon: Compass },
  { title: "Minhas Disciplinas", category: "Página" as const, url: "/student/subjects", role: "student", icon: BookOpen },
  { title: "Módulos de Estudo", category: "Página" as const, url: "/student/modules", role: "student", icon: FolderOpen },
  { title: "Aulas & Conteúdos", category: "Página" as const, url: "/student/classes", role: "student", icon: FileText },
  { title: "Autoavaliações", category: "Página" as const, url: "/student/self-assessments", role: "student", icon: ClipboardList },
  { title: "Fórum de Dúvidas", category: "Página" as const, url: "/student/forum", role: "student", icon: MessageSquare },
  { title: "Testes Online", category: "Página" as const, url: "/student/tests", role: "student", icon: ClipboardList },
  { title: "Exames Finais", category: "Página" as const, url: "/student/exams", role: "student", icon: ClipboardList },
  { title: "Resultados & Pauta", category: "Página" as const, url: "/student/results", role: "student", icon: FileText },
  { title: "Calendário Académico", category: "Página" as const, url: "/student/calendar", role: "student", icon: Compass },
  { title: "Inscrição de Cursos", category: "Página" as const, url: "/student/enroll", role: "student", icon: Compass },

  { title: "Dashboard Professor", category: "Página" as const, url: "/professor", role: "professor", icon: Compass },
  { title: "Disciplinas Lecionadas", category: "Página" as const, url: "/professor/subjects", role: "professor", icon: BookOpen },
  { title: "Gestão de Módulos", category: "Página" as const, url: "/professor/modules", role: "professor", icon: FolderOpen },
  { title: "Upload de Materiais", category: "Página" as const, url: "/professor/materials", role: "professor", icon: FileText },
  { title: "Criar Testes", category: "Página" as const, url: "/professor/tests", role: "professor", icon: ClipboardList },
  { title: "Criar Exames", category: "Página" as const, url: "/professor/exams", role: "professor", icon: ClipboardList },
  { title: "Lançar Notas", category: "Página" as const, url: "/professor/grades", role: "professor", icon: FileText },
  { title: "Monitoramento de Exames", category: "Página" as const, url: "/professor/monitor", role: "professor", icon: Compass },

  { title: "Painel de Administração", category: "Página" as const, url: "/admin", role: "admin", icon: Compass },
  { title: "Gestão de Cursos", category: "Página" as const, url: "/admin/courses", role: "admin", icon: BookOpen },
  { title: "Motor Curricular & Progressão", category: "Página" as const, url: "/admin/curriculum", role: "admin", icon: Compass },
  { title: "Gestão de Disciplinas", category: "Página" as const, url: "/admin/subjects", role: "admin", icon: FolderOpen },
  { title: "Gestão de Professores", category: "Página" as const, url: "/admin/professors", role: "admin", icon: Compass },
  { title: "Gestão de Estudantes", category: "Página" as const, url: "/admin/students", role: "admin", icon: Compass },
  { title: "Fotos de Exames", category: "Página" as const, url: "/admin/exam-photos", role: "admin", icon: FileText },
];

export function GlobalSearch({ role }: GlobalSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const navigate = useNavigate();

  // Atalho de teclado Ctrl+K ou Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Pesquisa em tempo real na plataforma
  const executeSearch = useCallback(async (searchTerm: string) => {
    if (!searchTerm.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = searchTerm.trim().toLowerCase();
    const matches: SearchResult[] = [];

    // 1. Filtrar páginas estáticas de navegação
    staticNavPages
      .filter((p) => {
        const roleMatch = role === "admin" ? (p.role === "admin" || p.role === "professor") : p.role === role;
        return roleMatch && p.title.toLowerCase().includes(q);
      })
      .forEach((p) => {
        matches.push({
          id: p.url,
          title: p.title,
          subtitle: "Página da Plataforma",
          category: "Página",
          url: p.url,
          icon: p.icon,
        });
      });

    try {
      // 2. Pesquisar Disciplinas
      const { data: subjects } = await (supabase as any)
        .from("subjects")
        .select("id, name, description")
        .or(`name.ilike.%${q}%,description.ilike.%${q}%`)
        .limit(5);

      (subjects || []).forEach((s: any) => {
        matches.push({
          id: `subj-${s.id}`,
          title: s.name,
          subtitle: s.description || "Disciplina",
          category: "Disciplina",
          url: role === "student" ? `/student/subjects?subject=${s.id}` : `/professor/subjects`,
          icon: BookOpen,
        });
      });

      // 3. Pesquisar Módulos
      const { data: modules } = await (supabase as any)
        .from("modules")
        .select("id, title, description, subject_id")
        .or(`title.ilike.%${q}%,description.ilike.%${q}%`)
        .limit(5);

      (modules || []).forEach((m: any) => {
        matches.push({
          id: `mod-${m.id}`,
          title: m.title,
          subtitle: m.description || "Módulo de Estudo",
          category: "Módulo",
          url: role === "student" ? `/student/modules` : `/professor/modules`,
          icon: FolderOpen,
        });
      });

      // 4. Pesquisar Materiais & Ficheiros
      const { data: materials } = await (supabase as any)
        .from("materials")
        .select("id, title, file_url, file_type")
        .ilike("title", `%${q}%`)
        .limit(5);

      (materials || []).forEach((mat: any) => {
        matches.push({
          id: `mat-${mat.id}`,
          title: mat.title,
          subtitle: `Ficheiro ${mat.file_type || "PDF"}`,
          category: "Material",
          url: role === "student" ? `/student/classes` : `/professor/materials`,
          icon: FileText,
        });
      });

      // 5. Pesquisar Testes & Exames
      const { data: tests } = await (supabase as any)
        .from("tests")
        .select("id, title, test_type")
        .ilike("title", `%${q}%`)
        .limit(5);

      (tests || []).forEach((t: any) => {
        matches.push({
          id: `test-${t.id}`,
          title: t.title,
          subtitle: t.test_type === "exam" ? "Exame Final" : "Teste Online",
          category: "Teste/Exame",
          url: role === "student" ? `/student/exam/${t.id}` : `/professor/tests`,
          icon: ClipboardList,
        });
      });

      // 6. Pesquisar Fórum
      const { data: posts } = await (supabase as any)
        .from("forum_posts")
        .select("id, title, content")
        .or(`title.ilike.%${q}%,content.ilike.%${q}%`)
        .limit(5);

      (posts || []).forEach((p: any) => {
        matches.push({
          id: `post-${p.id}`,
          title: p.title,
          subtitle: p.content?.substring(0, 50) + "...",
          category: "Fórum",
          url: role === "student" ? `/student/forum` : `/professor/forum`,
          icon: MessageSquare,
        });
      });
    } catch (err) {
      console.warn("Erro durante pesquisa global:", err);
    }

    setResults(matches);
    setLoading(false);
  }, [role]);

  useEffect(() => {
    const timer = setTimeout(() => {
      executeSearch(query);
    }, 200);
    return () => clearTimeout(timer);
  }, [query, executeSearch]);

  const handleSelect = (url: string) => {
    setOpen(false);
    setQuery("");
    navigate(url);
  };

  return (
    <>
      {/* Botão / Input na Barra Superior do Layout */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:flex items-center gap-2.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-muted-foreground w-64 lg:w-80 border border-slate-200/60 dark:border-slate-700 transition-all text-left group"
      >
        <Search className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
        <span className="flex-1 truncate">Pesquisar na plataforma...</span>
        <kbd className="hidden lg:inline-flex items-center gap-0.5 rounded border bg-card px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground shadow-xs">
          Ctrl+K
        </kbd>
      </button>

      {/* Botão para telas pequenas */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="md:hidden p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
        title="Pesquisar"
      >
        <Search className="h-5 w-5" />
      </button>

      {/* Modal de Pesquisa Interativo (CmdK Dialog) */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden border shadow-2xl rounded-2xl">
          <DialogTitle className="sr-only">Pesquisa Global da Plataforma</DialogTitle>
          <DialogDescription className="sr-only">Pesquise disciplinas, módulos, materiais, testes e tópicos do fórum.</DialogDescription>
          <div className="flex items-center border-b px-4 py-3 bg-card">
            <Search className="h-4 w-4 text-primary mr-3 shrink-0" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Digite disciplinas, módulos, ficheiros, testes, fórum..."
              className="border-0 bg-transparent shadow-none focus-visible:ring-0 text-sm h-7 p-0"
              autoFocus
            />
            {loading && <Loader2 className="h-4 w-4 text-muted-foreground animate-spin ml-2" />}
          </div>

          <div className="max-h-96 overflow-y-auto p-2 space-y-1">
            {!query.trim() && (
              <div className="p-6 text-center text-xs text-muted-foreground space-y-2">
                <Search className="h-8 w-8 mx-auto opacity-30 text-primary" />
                <p className="font-medium text-foreground">Pesquisa Global da Plataforma</p>
                <p>Digite palavras para encontrar disciplinas, testes, documentos PDF, módulos e fóruns.</p>
              </div>
            )}

            {query.trim() && results.length === 0 && !loading && (
              <div className="p-6 text-center text-xs text-muted-foreground">
                Nenhum resultado encontrado para "<strong className="text-foreground">{query}</strong>".
              </div>
            )}

            {results.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelect(item.url)}
                  className="flex items-center justify-between p-2.5 rounded-xl hover:bg-accent/80 cursor-pointer transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                        {item.title}
                      </p>
                      {item.subtitle && (
                        <p className="text-[11px] text-muted-foreground truncate">{item.subtitle}</p>
                      )}
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0 font-normal ml-2">
                    {item.category}
                  </Badge>
                </div>
              );
            })}
          </div>

          <div className="border-t px-4 py-2 bg-muted/40 text-[11px] text-muted-foreground flex items-center justify-between">
            <span>Resultados em tempo real na plataforma</span>
            <kbd className="text-[9px] font-mono bg-card px-1.5 py-0.5 rounded border">ESC para fechar</kbd>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
