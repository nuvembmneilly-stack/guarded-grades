import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { GraduationCap, UserPlus, Mail, Lock, User, BookOpen, CheckCircle2, ArrowRight, Eye, EyeOff } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface CourseItem {
  id: string;
  name: string;
  description?: string | null;
  subjects?: { id: string; name: string }[];
}

export default function RegisterPage() {
  const [searchParams] = useSearchParams();
  const initialCourseId = searchParams.get("courseId") || "";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [role, setRole] = useState<"student" | "professor">("student");
  const [selectedCourseId, setSelectedCourseId] = useState<string>(initialCourseId);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const { signUp } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    async function fetchCourses() {
      setLoadingCourses(true);
      try {
        const { data } = await supabase
          .from("courses")
          .select("id, name, description, subjects(id, name)")
          .order("name");
        if (data) {
          setCourses(data);
          if (initialCourseId && data.some(c => c.id === initialCourseId)) {
            setSelectedCourseId(initialCourseId);
          } else if (data.length > 0 && !selectedCourseId) {
            setSelectedCourseId(data[0].id);
          }
        }
      } catch (e) {
        console.error("Erro ao carregar cursos:", e);
      } finally {
        setLoadingCourses(false);
      }
    }
    fetchCourses();
  }, [initialCourseId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!fullName.trim()) {
      toast({ title: "Nome obrigatório", description: "Por favor introduza o seu nome completo.", variant: "destructive" });
      return;
    }
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) {
      toast({ title: "E-mail inválido", description: "Por favor introduza um endereço de e-mail válido.", variant: "destructive" });
      return;
    }
    if (password.length < 6) {
      toast({ title: "Senha fraca", description: "A senha deve ter pelo menos 6 caracteres.", variant: "destructive" });
      return;
    }
    if (role === "student" && !selectedCourseId) {
      toast({ title: "Curso não selecionado", description: "Por favor selecione um curso para se inscrever.", variant: "destructive" });
      return;
    }

    setLoading(true);
    const { error } = await signUp(email, password, fullName, role, role === "student" ? selectedCourseId : undefined);
    setLoading(false);

    if (error) {
      toast({ title: "Erro no registo", description: error.message, variant: "destructive" });
    } else {
      setSuccess(true);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-[#0b1a33] text-white flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-[#0d2247] border border-slate-700/60 rounded-2xl p-8 text-center shadow-2xl space-y-6">
          <div className="w-16 h-16 rounded-full bg-[#f5a623]/20 text-[#f5a623] flex items-center justify-center mx-auto shadow-inner">
            <Mail className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold">Conta criada com sucesso!</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Enviámos as instruções para <strong>{email}</strong>. Caso seja necessária confirmação, verifique a sua caixa de entrada.
          </p>
          <div className="pt-2">
            <button
              onClick={() => navigate("/login")}
              className="w-full bg-[#f5a623] hover:bg-[#e0951c] text-[#0b1a33] font-bold py-3 px-6 rounded-xl transition-all shadow-md"
            >
              Iniciar Sessão Agora
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedCourse = courses.find(c => c.id === selectedCourseId);

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col font-sans">
      {/* Header Bar */}
      <header className="bg-[#0b1a33] text-white py-4 px-6 border-b border-slate-800 flex items-center justify-between">
        <Link to="/login" className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#f5a623] flex items-center justify-center text-[#0b1a33] font-bold text-sm">
            UO
          </div>
          <span className="text-xl font-bold text-white">
            Uni<span className="text-[#f5a623]">Online</span>
          </span>
        </Link>
        <div className="flex items-center gap-4 text-xs font-semibold">
          <Link to="/courses" className="text-slate-300 hover:text-white transition-colors">
            Ver Todos os Cursos
          </Link>
          <Link to="/login" className="bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg transition-colors">
            Entrar
          </Link>
        </div>
      </header>

      {/* Main Registration Section */}
      <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col lg:flex-row gap-8 items-start justify-center">
        
        {/* Left Side: Course Information & Perks */}
        <div className="w-full lg:w-5/12 space-y-6">
          <div className="bg-[#0b1a33] text-white rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden space-y-6">
            <div className="absolute -top-12 -right-12 w-48 h-48 bg-[#f5a623]/10 rounded-full blur-2xl" />
            
            <div className="flex items-center gap-2 text-[#f5a623] text-xs font-bold uppercase tracking-wider">
              <GraduationCap className="w-4 h-4" /> Inscrição Académica
            </div>
            
            <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
              Crie a sua conta e garanta a sua vaga num curso
            </h1>
            
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Ao inscrever-se como estudante, terá acesso instantâneo ao plano curricular completo e à sala de aula virtual com segurança avançada.
            </p>

            {/* Selected Course Quick Card */}
            {role === "student" && (
              <div className="bg-[#0d2247] border border-[#f5a623]/30 rounded-xl p-4 space-y-2">
                <span className="text-[10px] font-bold text-[#f5a623] uppercase tracking-wider block">
                  Curso Selecionado:
                </span>
                <p className="text-base font-bold text-white">
                  {selectedCourse ? selectedCourse.name : "Carregando curso..."}
                </p>
                {selectedCourse?.description && (
                  <p className="text-xs text-slate-300 line-clamp-2">{selectedCourse.description}</p>
                )}
                {selectedCourse?.subjects && selectedCourse.subjects.length > 0 && (
                  <div className="pt-2 flex items-center gap-1.5 text-xs text-slate-300">
                    <BookOpen className="w-3.5 h-3.5 text-[#f5a623]" />
                    Inscrição automática em {selectedCourse.subjects.length} disciplinas
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3 pt-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#f5a623]" /> Acesso 24/7 aos conteúdos do curso
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#f5a623]" /> Avaliações e exames protegidos
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#f5a623]" /> Certificado oficial ao concluir
              </div>
            </div>

            <div className="pt-4 border-t border-slate-700/60">
              <Link to="/courses" className="text-xs text-[#f5a623] hover:underline font-semibold flex items-center gap-1.5">
                Deseja consultar o catálogo de cursos? Clique aqui <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Right Side: Form */}
        <div className="w-full lg:w-7/12 bg-white rounded-2xl p-6 sm:p-8 shadow-md border border-slate-200 space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-[#0b1a33]">Criar Conta & Inscrição</h2>
            <p className="text-xs text-slate-500 mt-1">
              Preencha os seus dados abaixo para se registar na plataforma UniOnline.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Account Role Selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700">Tipo de Perfil</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRole("student")}
                  className={`py-3 px-4 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-2 ${
                    role === "student"
                      ? "bg-[#0b1a33] text-white border-[#0b1a33] shadow-sm"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <GraduationCap className="w-4 h-4" /> Estudante
                </button>
                <button
                  type="button"
                  onClick={() => setRole("professor")}
                  className={`py-3 px-4 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-2 ${
                    role === "professor"
                      ? "bg-[#0b1a33] text-white border-[#0b1a33] shadow-sm"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <BookOpen className="w-4 h-4" /> Professor
                </button>
              </div>
            </div>

            {/* Course Selector for Student */}
            {role === "student" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">Selecione o seu Curso</label>
                  <Link to="/courses" className="text-[11px] text-[#0b1a33] font-semibold hover:underline">
                    Ver detalhes dos cursos
                  </Link>
                </div>

                {loadingCourses ? (
                  <div className="py-3 px-4 rounded-xl bg-slate-100 text-slate-400 text-xs animate-pulse">
                    A carregar lista de cursos...
                  </div>
                ) : courses.length === 0 ? (
                  <div className="py-3 px-4 rounded-xl bg-amber-50 text-amber-800 text-xs border border-amber-200">
                    Nenhum curso disponível de momento. Contacte a administração.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-48 overflow-y-auto pr-1">
                    {courses.map((c) => {
                      const isSelected = c.id === selectedCourseId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCourseId(c.id)}
                          className={`p-3 rounded-xl text-left border transition-all flex flex-col justify-between ${
                            isSelected
                              ? "border-[#0b1a33] bg-[#0b1a33]/5 ring-2 ring-[#0b1a33]/20"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <span className="text-xs font-bold text-slate-900 leading-tight">{c.name}</span>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-[#0b1a33] shrink-0 ml-1" />}
                          </div>
                          <span className="text-[10px] text-slate-500 mt-2 block">
                            {c.subjects?.length || 0} disciplinas
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Nome Completo</label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Seu nome completo"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b1a33]"
                  required
                />
              </div>
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">E-mail</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  placeholder="seu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b1a33]"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Senha</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type={showPass ? "text" : "password"}
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b1a33]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
                  aria-label={showPass ? "Ocultar senha" : "Mostrar senha"}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#0b1a33] hover:bg-[#0d2247] text-white text-sm font-bold py-3 px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? (
                "A efetuar registo..."
              ) : (
                <>
                  <UserPlus className="w-4 h-4" /> Inscrever & Criar Conta
                </>
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500 pt-2">
            Já tem uma conta registada?{" "}
            <Link to="/login" className="text-[#0b1a33] font-bold hover:underline">
              Iniciar sessão
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
