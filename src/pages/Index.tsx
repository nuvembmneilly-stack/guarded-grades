import { Link, useNavigate } from "react-router-dom";
import {
  GraduationCap,
  Shield,
  BookOpen,
  Users,
  ArrowRight,
  Calendar,
  Award,
  LogIn,
  UserPlus,
  Sparkles,
} from "lucide-react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";

export default function Index() {
  const navigate = useNavigate();
  const { user, roles } = useAuth();

  const getDashboardPath = () => {
    if (roles.includes("admin")) return "/admin";
    if (roles.includes("professor")) return "/professor";
    if (roles.includes("student")) return "/student";
    return "/login";
  };

  const rolePortals = [
    {
      role: "student",
      title: "Portal do Estudante",
      subtitle: "Aulas, autoavaliações, exames e calendário",
      description:
        "Aceda às suas disciplinas, resolva quizzes de autoavaliação, consulte o calendário de testes e acompanhe o seu histórico de notas.",
      icon: Users,
      path: "/student",
      gradient: "gradient-primary",
      actionText: "Entrar como Estudante",
    },
    {
      role: "professor",
      title: "Portal do Docente",
      subtitle: "Criação de conteúdos, testes e pautas",
      description:
        "Estruture módulos, publique materiais didáticos, formule autoavaliações com perguntas de escolha múltipla e supervisione avaliações.",
      icon: BookOpen,
      path: "/professor",
      gradient: "gradient-accent",
      actionText: "Entrar como Docente",
    },
    {
      role: "admin",
      title: "Painel de Administração",
      subtitle: "Gestão académica e regras de segurança",
      description:
        "Gerencie cursos, associe docentes às disciplinas, controle matrículas de estudantes e configure parâmetros globais anti-fraude.",
      icon: Shield,
      path: "/admin",
      gradient: "gradient-hero",
      actionText: "Aceder à Administração",
    },
  ];

  const features = [
    {
      icon: Shield,
      title: "Supervisão Inteligente de Exames",
      description:
        "Ambiente seguro com deteção de troca de separadores, bloqueio de copiar/colar e verificação de integridade.",
    },
    {
      icon: Sparkles,
      title: "Autoavaliações & Quizzes",
      description:
        "Prática contínua por módulo com questões interativas, cronómetro e pontuação calculada na hora.",
    },
    {
      icon: Calendar,
      title: "Calendário Académico Ativo",
      description:
        "Acompanhe datas de exames, entregas e agende lembretes de estudo personalizados.",
    },
    {
      icon: Award,
      title: "Acompanhamento de Desempenho",
      description:
        "Pautas de notas, estatísticas de aprovação e relatórios de progresso individual por disciplina.",
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary selection:text-primary-foreground">
      {/* Top Navigation */}
      <header className="bg-card/85 backdrop-blur-md border-b border-border sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="h-10 w-10 rounded-xl gradient-primary flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
              <GraduationCap className="h-6 w-6 text-primary-foreground" />
            </div>
            <span className="font-heading font-bold text-2xl tracking-tight text-foreground">
              Uni<span className="text-primary">Online</span>
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <ThemeSwitcher variant="header" />

            <Button variant="ghost" asChild className="hidden sm:inline-flex text-muted-foreground hover:text-foreground">
              <Link to="/courses">
                <BookOpen className="h-4 w-4 mr-2" />
                Cursos Disponíveis
              </Link>
            </Button>

            {user ? (
              <Button asChild className="shadow-sm">
                <Link to={getDashboardPath()}>
                  O Meu Painel
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Link>
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="outline" asChild>
                  <Link to="/login">
                    <LogIn className="h-4 w-4 mr-1.5" />
                    Entrar
                  </Link>
                </Button>
                <Button asChild className="shadow-sm">
                  <Link to="/register">
                    <UserPlus className="h-4 w-4 mr-1.5" />
                    Registar
                  </Link>
                </Button>
              </div>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-20 lg:pt-24 lg:pb-28 bg-gradient-to-b from-muted/60 to-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-accent border border-border text-accent-foreground mb-6 shadow-sm"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            Plataforma Universitária com Avaliação Segura & Anti-Fraude
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="text-4xl sm:text-5xl lg:text-6xl font-heading font-extrabold text-foreground tracking-tight max-w-4xl mx-auto leading-tight"
          >
            Educação Superior Digital com <span className="text-primary">Rigor</span> e{" "}
            <span className="text-secondary">Integridade</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="mt-6 text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed"
          >
            Ambiente completo para estudantes, docentes e gestão académica. Aulas, autoavaliações, acompanhamento em tempo real e exames remotos com máxima confiabilidade.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4"
          >
            <Button size="lg" asChild className="px-8 h-12 shadow-md hover:shadow-lg transition-all text-base font-medium">
              <Link to="/courses">
                <BookOpen className="h-5 w-5 mr-2" />
                Explorar Cursos
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild className="h-12 px-8 text-base font-medium">
              <Link to="/login">
                <LogIn className="h-5 w-5 mr-2" />
                Aceder ao Portal
              </Link>
            </Button>
          </motion.div>
        </div>
      </section>

      {/* Role Selection Portals */}
      <section className="py-16 bg-card border-y border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-heading font-bold text-foreground">
              Áreas de Acesso da Comunidade Académica
            </h2>
            <p className="mt-2 text-muted-foreground max-w-xl mx-auto">
              Selecione o seu perfil para aceder às ferramentas específicas do seu percurso universitário.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {rolePortals.map((portal, index) => {
              const Icon = portal.icon;
              return (
                <motion.div
                  key={portal.role}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.2 + index * 0.1 }}
                  whileHover={{ y: -6 }}
                  className="bg-background border border-border rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-card hover:shadow-elevated transition-all"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className={`p-3 rounded-xl ${portal.gradient} text-primary-foreground shadow-sm`}>
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full border border-border bg-accent text-accent-foreground">
                        {portal.subtitle}
                      </span>
                    </div>

                    <h3 className="text-xl font-heading font-bold text-foreground mb-2">
                      {portal.title}
                    </h3>

                    <p className="text-sm text-muted-foreground leading-relaxed mb-6">
                      {portal.description}
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    onClick={() => navigate(portal.path)}
                    className="w-full justify-between font-medium"
                  >
                    <span>{portal.actionText}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="py-20 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <span className="text-primary font-semibold text-sm tracking-wide uppercase">
              Funcionalidades Principais
            </span>
            <h2 className="text-3xl font-heading font-bold text-foreground mt-2">
              Tudo o que precisa para um Ensino Superior Confiável
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <div key={idx} className="bg-card p-6 rounded-xl border border-border shadow-card">
                  <div className="h-10 w-10 rounded-lg bg-accent border border-border flex items-center justify-center text-primary mb-4">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-heading font-semibold text-base text-foreground mb-2">
                    {feat.title}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Call To Action Footer Banner */}
      <section className="gradient-hero text-white py-14">
        <div className="max-w-5xl mx-auto px-4 text-center">
          <h2 className="text-2xl sm:text-3xl font-heading font-bold mb-3">
            Pronto para transformar a sua experiência académica?
          </h2>
          <p className="text-white/80 max-w-xl mx-auto mb-8 text-sm sm:text-base">
            Consulte a lista completa de cursos disponíveis e inicie o seu percurso no UniOnline.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" variant="secondary" asChild className="font-medium shadow-md">
              <Link to="/courses">
                Ver Catálogo de Cursos
                <ArrowRight className="h-4 w-4 ml-2" />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              asChild
              className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              <Link to="/register">Criar Nova Conta</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-card text-muted-foreground py-8 border-t border-border text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-primary" />
            <span className="font-heading font-semibold text-foreground">UniOnline</span>
            <span>&copy; {new Date().getFullYear()} Todos os direitos reservados.</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/courses" className="hover:text-foreground transition-colors">
              Cursos
            </Link>
            <Link to="/login" className="hover:text-foreground transition-colors">
              Entrar
            </Link>
            <Link to="/register" className="hover:text-foreground transition-colors">
              Registo
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
