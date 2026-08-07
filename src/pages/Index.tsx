import { useNavigate } from "react-router-dom";
import { GraduationCap, Shield, BookOpen, Users } from "lucide-react";
import { motion } from "framer-motion";

const roles = [
  {
    role: "admin",
    title: "Administrador",
    subtitle: "Gerir toda a plataforma",
    icon: Shield,
    path: "/admin",
    gradient: "gradient-primary",
  },
  {
    role: "professor",
    title: "Professor",
    subtitle: "Criar conteúdos e exames",
    icon: BookOpen,
    path: "/professor",
    gradient: "gradient-accent",
  },
  {
    role: "student",
    title: "Estudante",
    subtitle: "Aprender e realizar exames",
    icon: Users,
    path: "/student",
    gradient: "gradient-hero",
  },
];

const Index = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6">
      <motion.div
        initial={{ opacity: 0, y: -30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="text-center mb-12"
      >
        <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl gradient-accent mb-6 shadow-glow animate-pulse-glow">
          <GraduationCap className="h-8 w-8 text-secondary-foreground" />
        </div>
        <h1 className="text-4xl md:text-5xl font-heading font-bold text-foreground mb-3">
          Uni<span className="text-secondary">Online</span>
        </h1>
        <p className="text-muted-foreground text-lg max-w-md mx-auto">
          Plataforma de ensino superior online com sistema avançado de segurança
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.3 }}
        className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl"
      >
        {roles.map((r, i) => (
          <motion.button
            key={r.role}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.4 + i * 0.1 }}
            whileHover={{ scale: 1.03, y: -4 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => navigate(r.path)}
            className={`${r.gradient} rounded-xl p-6 text-center shadow-elevated hover:shadow-glow transition-shadow cursor-pointer`}
          >
            <r.icon className="h-8 w-8 mx-auto mb-3 text-primary-foreground" />
            <h3 className="font-heading font-bold text-primary-foreground text-lg">{r.title}</h3>
            <p className="text-primary-foreground/70 text-xs mt-1">{r.subtitle}</p>
          </motion.button>
        ))}
      </motion.div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8 }}
        className="text-xs text-muted-foreground mt-8"
      >
        Selecione um perfil para aceder ao dashboard (modo demonstração)
      </motion.p>
    </div>
  );
};

export default Index;
