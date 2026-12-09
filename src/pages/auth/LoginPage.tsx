import { useState, useEffect, useRef } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { FacialVerificationModal } from "@/components/auth/FacialVerificationModal";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { Eye, EyeOff, GraduationCap } from "lucide-react";

/* ─────────────────────────────────────────────
   Institutional CSS — clean, sober, academic
───────────────────────────────────────────── */
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  .ui-root {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    background: hsl(var(--background));
    color: hsl(var(--foreground));
  }

  /* ── Page wrapper ── */
  .ui-page {
    flex: 1;
    display: flex;
    align-items: stretch;
    min-height: 100vh;
  }

  /* ══════════════════════════════════════
     LEFT COLUMN — Brand / Identity
  ══════════════════════════════════════ */
  .ui-left {
    width: 42%;
    flex-shrink: 0;
    background: var(--gradient-hero);
    display: flex;
    flex-direction: column;
    padding: 3rem 3.5rem;
    position: relative;
    overflow: hidden;
  }

  /* Subtle decorative arc */
  .ui-left::after {
    content: '';
    position: absolute;
    width: 320px;
    height: 320px;
    border-radius: 50%;
    border: 1px solid rgba(245, 166, 35, 0.10);
    bottom: -80px;
    right: -80px;
    pointer-events: none;
  }
  .ui-left::before {
    content: '';
    position: absolute;
    width: 180px;
    height: 180px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.05);
    top: 60px;
    right: 40px;
    pointer-events: none;
  }

  /* Logo */
  .ui-logo-block {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    margin-bottom: 3.5rem;
  }
  .ui-logo-mark {
    width: 48px;
    height: 48px;
    border-radius: 10px;
    background: #f5a623;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1rem;
    font-weight: 700;
    color: #0b1a33;
    letter-spacing: -0.5px;
    flex-shrink: 0;
  }
  .ui-logo-name {
    font-size: 1.35rem;
    font-weight: 700;
    color: #fff;
    letter-spacing: -0.3px;
    line-height: 1;
  }
  .ui-logo-name span { color: #f5a623; }

  /* Welcome text */
  .ui-brand-content { flex: 1; display: flex; flex-direction: column; justify-content: center; }

  .ui-brand-title {
    font-size: 2rem;
    font-weight: 700;
    color: #ffffff;
    line-height: 1.25;
    margin-bottom: 1rem;
  }
  .ui-brand-sub {
    font-size: 0.9375rem;
    color: rgba(255, 255, 255, 0.55);
    line-height: 1.7;
    font-weight: 400;
    margin-bottom: 2.5rem;
  }

  /* Benefits list */
  .ui-benefits { display: flex; flex-direction: column; gap: 0.85rem; }
  .ui-benefit {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.875rem;
    color: rgba(255, 255, 255, 0.72);
    font-weight: 400;
  }
  .ui-benefit-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #f5a623;
    flex-shrink: 0;
  }

  /* Quote */
  .ui-quote {
    border-left: 3px solid rgba(245, 166, 35, 0.50);
    padding: 0.85rem 1.25rem;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 0 6px 6px 0;
    margin-top: 3rem;
  }
  .ui-quote p {
    font-size: 0.8125rem;
    color: rgba(255, 255, 255, 0.45);
    font-style: italic;
    line-height: 1.6;
  }
  .ui-quote strong { color: rgba(245, 166, 35, 0.80); font-style: normal; }

  /* ══════════════════════════════════════
     RIGHT COLUMN — Login Form
  ══════════════════════════════════════ */
  .ui-right {
    flex: 1;
    background: hsl(var(--card));
    color: hsl(var(--card-foreground));
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem 4rem;
    position: relative;
  }

  .ui-form-wrap {
    width: 100%;
    max-width: 400px;
  }

  .ui-form-title {
    font-size: 1.5rem;
    font-weight: 700;
    color: hsl(var(--foreground));
    margin-bottom: 0.35rem;
    letter-spacing: -0.3px;
  }
  .ui-form-sub {
    font-size: 0.875rem;
    color: hsl(var(--muted-foreground));
    margin-bottom: 2rem;
    line-height: 1.5;
  }

  /* Fields */
  .ui-field { margin-bottom: 1.125rem; }
  .ui-label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 600;
    color: hsl(var(--foreground));
    margin-bottom: 0.45rem;
    letter-spacing: 0.01em;
  }

  .ui-input-wrap { position: relative; }
  .ui-input {
    width: 100%;
    padding: 0.75rem 1rem;
    border: 1.5px solid hsl(var(--input));
    border-radius: 8px;
    font-family: inherit;
    font-size: 0.9rem;
    color: hsl(var(--foreground));
    background: hsl(var(--background));
    outline: none;
    transition: border-color 0.18s, box-shadow 0.18s;
    line-height: 1.5;
  }
  .ui-input::placeholder { color: hsl(var(--muted-foreground)); }
  .ui-input:focus {
    border-color: hsl(var(--primary));
    box-shadow: 0 0 0 3px hsl(var(--primary) / 0.16);
  }
  .ui-input.has-error {
    border-color: #dc2626;
    box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.07);
  }
  .ui-input-eye {
    position: absolute;
    right: 12px;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    cursor: pointer;
    padding: 4px;
    color: #9ca3af;
    transition: color 0.15s;
    font-size: 1rem;
    display: flex;
    align-items: center;
  }
  .ui-input-eye:hover { color: #374151; }

  .ui-input-with-eye { padding-right: 2.5rem; }

  .ui-field-error {
    font-size: 0.775rem;
    color: #dc2626;
    margin-top: 0.35rem;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  /* Remember + forgot */
  .ui-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1.5rem;
    gap: 0.5rem;
  }
  .ui-checkbox-label {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8125rem;
    color: hsl(var(--muted-foreground));
    cursor: pointer;
    user-select: none;
  }
  .ui-checkbox {
    width: 15px;
    height: 15px;
    border-radius: 3px;
    accent-color: hsl(var(--primary));
    cursor: pointer;
  }
  .ui-forgot {
    font-size: 0.8125rem;
    color: hsl(var(--primary));
    text-decoration: none;
    font-weight: 500;
    border-bottom: 1px solid transparent;
    transition: border-color 0.15s, color 0.15s;
  }
  .ui-forgot:hover { opacity: 0.85; border-color: hsl(var(--primary)); }

  /* Submit button */
  .ui-btn {
    width: 100%;
    padding: 0.825rem 1.5rem;
    background: hsl(var(--primary));
    color: hsl(var(--primary-foreground));
    border: none;
    border-radius: 8px;
    font-family: inherit;
    font-size: 0.9375rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.625rem;
    transition: opacity 0.2s, transform 0.15s;
    line-height: 1;
  }
  .ui-btn:hover:not(:disabled) { opacity: 0.92; }
  .ui-btn:active:not(:disabled) { transform: scale(0.985); }
  .ui-btn:disabled { opacity: 0.65; cursor: not-allowed; }

  /* Spinner */
  .ui-spinner {
    width: 17px;
    height: 17px;
    border: 2px solid rgba(255, 255, 255, 0.35);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: uiSpin 0.65s linear infinite;
    flex-shrink: 0;
  }
  @keyframes uiSpin { to { transform: rotate(360deg); } }

  /* Divider */
  .ui-divider {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 1.5rem 0;
    color: #d1d5db;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .ui-divider::before,
  .ui-divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: hsl(var(--border));
  }

  /* Register link */
  .ui-register {
    text-align: center;
    font-size: 0.8125rem;
    color: hsl(var(--muted-foreground));
  }
  .ui-register a {
    color: hsl(var(--primary));
    font-weight: 600;
    text-decoration: none;
    border-bottom: 1px solid transparent;
    transition: color 0.15s, border-color 0.15s;
  }
  .ui-register a:hover { opacity: 0.85; border-color: hsl(var(--primary)); }

  /* ── Right footer ── */
  .ui-right-footer {
    position: absolute;
    bottom: 1.75rem;
    left: 0; right: 0;
    text-align: center;
    font-size: 0.72rem;
    color: #9ca3af;
  }

  /* ══════════════════════════════════════
     TOAST SYSTEM
  ══════════════════════════════════════ */
  .ui-toast-container {
    position: fixed;
    top: 1.25rem;
    right: 1.25rem;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    pointer-events: none;
  }
  .ui-toast {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.9rem 1.1rem;
    background: #ffffff;
    border-radius: 10px;
    border: 1px solid #e5e7eb;
    border-left-width: 4px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.10);
    min-width: 270px;
    max-width: 340px;
    pointer-events: all;
    animation: toastSlide 0.35s cubic-bezier(.22,1,.36,1) both;
  }
  .ui-toast.success { border-left-color: #16a34a; }
  .ui-toast.error   { border-left-color: #dc2626; }

  .ui-toast-icon {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.75rem;
    font-weight: 700;
    flex-shrink: 0;
    margin-top: 1px;
  }
  .ui-toast.success .ui-toast-icon { background: #dcfce7; color: #16a34a; }
  .ui-toast.error   .ui-toast-icon { background: #fee2e2; color: #dc2626; }

  .ui-toast-body { flex: 1; }
  .ui-toast-title {
    font-size: 0.825rem;
    font-weight: 700;
    color: #111827;
    margin-bottom: 2px;
  }
  .ui-toast-desc {
    font-size: 0.775rem;
    color: #6b7280;
    line-height: 1.4;
  }
  .ui-toast-close {
    background: none;
    border: none;
    cursor: pointer;
    color: #9ca3af;
    font-size: 1rem;
    line-height: 1;
    padding: 0;
    flex-shrink: 0;
    transition: color 0.15s;
  }
  .ui-toast-close:hover { color: #374151; }

  @keyframes toastSlide {
    from { opacity: 0; transform: translateX(24px); }
    to   { opacity: 1; transform: translateX(0); }
  }

  /* ══════════════════════════════════════
     RESPONSIVE
  ══════════════════════════════════════ */
  @media (max-width: 1024px) {
    .ui-left { width: 46%; padding: 2.5rem 2.5rem; }
    .ui-right { padding: 2.5rem 2.5rem; }
  }
  @media (max-width: 820px) {
    .ui-page { flex-direction: column; }
    .ui-left {
      width: 100%;
      padding: 2rem 2rem 1.75rem;
      flex-direction: row;
      align-items: center;
      gap: 2rem;
    }
    .ui-left::after, .ui-left::before { display: none; }
    .ui-brand-content { flex: 1; }
    .ui-brand-title { font-size: 1.35rem; margin-bottom: 0.35rem; }
    .ui-brand-sub { display: none; }
    .ui-benefits { display: none; }
    .ui-quote { display: none; }
    .ui-logo-block { margin-bottom: 0; }
    .ui-right { padding: 2rem 1.5rem; }
  }
  @media (max-width: 480px) {
    .ui-left { padding: 1.5rem 1.25rem; }
    .ui-right { padding: 1.75rem 1.25rem; align-items: flex-start; justify-content: flex-start; padding-top: 2rem; }
    .ui-form-wrap { max-width: 100%; }
    .ui-brand-title { font-size: 1.2rem; }
  }
`;

/* ─────────────────────────────────────────────
   Types
───────────────────────────────────────────── */
interface ToastItem {
  id: number;
  title: string;
  desc: string;
  type: "success" | "error";
}

let _tid = 0;

/* ─────────────────────────────────────────────
   Component
───────────────────────────────────────────── */
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailErr, setEmailErr] = useState("");
  const [passErr, setPassErr] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const { user, roles, profile, isFaciallyVerified, setFacialVerificationVerified, signIn, signOut } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const styleRef = useRef(false);

  // Estado para controlo da verificação facial no login de estudantes
  const [showFaceVerification, setShowFaceVerification] = useState(false);
  const [pendingStudent, setPendingStudent] = useState<{
    id: string;
    name: string;
    email: string;
    referencePhotoUrl: string | null;
  } | null>(null);

  /* Se o estudante já estiver autenticado por credenciais mas necessitar de verificação facial */
  useEffect(() => {
    if (user && roles.includes("student") && !isFaciallyVerified) {
      const resolvedRef = (profile as any)?.reference_photo_url || profile?.avatar_url || null;
      setPendingStudent((prev) => {
        if (prev && prev.id === user.id) {
          return {
            ...prev,
            name: profile?.full_name || prev.name,
            email: profile?.email || prev.email,
            referencePhotoUrl: resolvedRef || prev.referencePhotoUrl,
          };
        }
        return {
          id: user.id,
          name: profile?.full_name || "Estudante",
          email: profile?.email || user.email || "",
          referencePhotoUrl: resolvedRef,
        };
      });
      setShowFaceVerification(true);
    }
  }, [user, roles, isFaciallyVerified, profile]);

  /* Inject CSS once */
  useEffect(() => {
    if (styleRef.current) return;
    styleRef.current = true;
    const el = document.createElement("style");
    el.dataset.id = "uiLoginCss";
    el.textContent = CSS;
    document.head.appendChild(el);
    return () => { try { document.head.removeChild(el); } catch {} };
  }, []);

  const addToast = (title: string, desc: string, type: "success" | "error") => {
    const id = ++_tid;
    setToasts(prev => [...prev, { id, title, desc, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  const dismissToast = (id: number) =>
    setToasts(prev => prev.filter(t => t.id !== id));

  const validate = (): boolean => {
    let ok = true;
    if (!email.trim()) {
      setEmailErr("O campo de e-mail é obrigatório.");
      ok = false;
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      setEmailErr("Endereço de e-mail inválido.");
      ok = false;
    } else {
      setEmailErr("");
    }
    if (!password) {
      setPassErr("O campo de senha é obrigatório.");
      ok = false;
    } else if (password.length < 4) {
      setPassErr("A senha deve ter pelo menos 4 caracteres.");
      ok = false;
    } else {
      setPassErr("");
    }
    if (!ok) addToast("Campos inválidos", "Por favor corrija os erros no formulário.", "error");
    return ok;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);

    // Etapa 1 — Validação de Credenciais existente
    const { error } = await signIn(email, password);
    setLoading(false);

    if (error) {
      const msg = error.message?.includes("Invalid")
        ? "E-mail ou senha incorretos. Verifique e tente novamente."
        : error.message;
      addToast("Erro de autenticação", msg, "error");
      toast({ title: "Erro no login", description: msg, variant: "destructive" });
      return;
    }

    // Identificar o utilizador e papel
    const { data: { user: authedUser } } = await supabase.auth.getUser();
    if (!authedUser) {
      navigate("/");
      return;
    }

    const { data: rolesData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", authedUser.id);
    const userRoles = (rolesData || []).map((r: any) => r.role);

    // Se for administrador ou professor, avança imediatamente sem verificação facial de estudante
    if (userRoles.includes("admin")) {
      addToast("Acesso autorizado", "A redirecionar para o painel de administração...", "success");
      setTimeout(() => navigate("/admin"), 800);
      return;
    }
    if (userRoles.includes("professor")) {
      addToast("Acesso autorizado", "A redirecionar para a área do professor...", "success");
      setTimeout(() => navigate("/professor"), 800);
      return;
    }

    // Se for estudante: Etapa 2 — Consultar fotografia de referência e abrir fluxo de verificação facial
    if (userRoles.includes("student")) {
      let profileData: any = null;
      const { data: fullProfile, error: profErr } = await (supabase as any)
        .from("profiles")
        .select("full_name, email, reference_photo_url, avatar_url")
        .eq("id", authedUser.id)
        .maybeSingle();

      if (profErr) {
        const { data: basicProfile } = await supabase
          .from("profiles")
          .select("full_name, email, avatar_url")
          .eq("id", authedUser.id)
          .maybeSingle();
        profileData = basicProfile;
      } else {
        profileData = fullProfile;
      }

      setPendingStudent({
        id: authedUser.id,
        name: profileData?.full_name || "Estudante",
        email: profileData?.email || email,
        referencePhotoUrl: profileData?.reference_photo_url || profileData?.avatar_url || null,
      });
      setShowFaceVerification(true);
    } else {
      setTimeout(() => navigate("/"), 800);
    }
  };

  const handleVerificationSuccess = (verificationId?: string, isPendingReview?: boolean) => {
    setFacialVerificationVerified(true, verificationId, pendingStudent?.id);
    setShowFaceVerification(false);
    if (isPendingReview) {
      addToast(
        "Acesso Autorizado",
        "A tua fotografia e análise neural foram enviadas ao administrador para validação.",
        "success"
      );
    } else {
      addToast("Identidade confirmada", "Acesso ao portal do estudante autorizado!", "success");
    }
    setTimeout(() => navigate("/student"), 800);
  };

  const handleVerificationCancel = async () => {
    setShowFaceVerification(false);
    setPendingStudent(null);
    await signOut();
  };

  return (
    <div className="ui-root">
      {/* ── Toast container ── */}
      <div className="ui-toast-container" role="region" aria-live="polite" aria-label="Notificações">
        {toasts.map(t => (
          <div key={t.id} className={`ui-toast ${t.type}`} role="alert">
            <div className="ui-toast-icon" aria-hidden="true">
              {t.type === "success" ? "✓" : "✕"}
            </div>
            <div className="ui-toast-body">
              <p className="ui-toast-title">{t.title}</p>
              <p className="ui-toast-desc">{t.desc}</p>
            </div>
            <button
              className="ui-toast-close"
              onClick={() => dismissToast(t.id)}
              aria-label="Fechar notificação"
            >×</button>
          </div>
        ))}
      </div>

      {/* ── Main layout ── */}
      <div className="ui-page">

        {/* ── LEFT: Brand Panel ── */}
        <aside className="ui-left" aria-label="Identidade visual UniOnline">
          {/* Logo */}
          <div className="ui-logo-block">
            <div className="ui-logo-mark" aria-hidden="true">UO</div>
            <span className="ui-logo-name">Uni<span>Online</span></span>
          </div>

          {/* Welcome + benefits */}
          <div className="ui-brand-content">
            <h1 className="ui-brand-title">Bem-vindo<br />de Volta</h1>
            <p className="ui-brand-sub">
              Acesse sua conta para continuar<br />sua jornada de conhecimento.
            </p>
            <ul className="ui-benefits" role="list">
              <li className="ui-benefit"><span className="ui-benefit-dot" aria-hidden="true" />Acesso 24/7 a qualquer hora</li>
              <li className="ui-benefit"><span className="ui-benefit-dot" aria-hidden="true" />Biblioteca Digital completa</li>
              <li className="ui-benefit"><span className="ui-benefit-dot" aria-hidden="true" />Certificação reconhecida</li>
              <li className="ui-benefit"><span className="ui-benefit-dot" aria-hidden="true" />Suporte dedicado ao estudante</li>
            </ul>
            <blockquote className="ui-quote">
              <p>"Estudar já não tem hora nem lugar! Descubra o ensino mais prático da <strong>UniOnline</strong>."</p>
            </blockquote>
            <div style={{ marginTop: "1.75rem" }}>
              <Link
                to="/courses"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  background: "rgba(245, 166, 35, 0.15)",
                  color: "#f5a623",
                  border: "1px solid rgba(245, 166, 35, 0.35)",
                  padding: "0.65rem 1.15rem",
                  borderRadius: "8px",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  textDecoration: "none",
                  transition: "background 0.2s"
                }}
              >
                <GraduationCap size={16} aria-hidden="true" /> Explorar Cursos Disponíveis →
              </Link>
            </div>
          </div>
        </aside>

        {/* ── RIGHT: Form Panel ── */}
        <main className="ui-right">
          <div style={{ position: "absolute", top: "1.25rem", right: "1.5rem" }}>
            <ThemeSwitcher variant="header" />
          </div>
          <div className="ui-form-wrap">
            <h2 className="ui-form-title">Entrar na sua conta</h2>
            <p className="ui-form-sub">Preencha os seus dados de acesso para continuar</p>

            <form onSubmit={handleSubmit} noValidate>
              {/* E-mail */}
              <div className="ui-field">
                <label className="ui-label" htmlFor="login-email">E-mail</label>
                <div className="ui-input-wrap">
                  <input
                    id="login-email"
                    type="email"
                    className={`ui-input${emailErr ? " has-error" : ""}`}
                    placeholder="seu@email.com"
                    value={email}
                    onChange={e => { setEmail(e.target.value); setEmailErr(""); }}
                    autoComplete="email"
                    aria-required="true"
                    aria-invalid={!!emailErr}
                    aria-describedby={emailErr ? "login-email-err" : undefined}
                  />
                </div>
                {emailErr && (
                  <p id="login-email-err" className="ui-field-error" role="alert">
                    <span aria-hidden="true">✕</span> {emailErr}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="ui-field">
                <label className="ui-label" htmlFor="login-password">Senha</label>
                <div className="ui-input-wrap">
                  <input
                    id="login-password"
                    type={showPass ? "text" : "password"}
                    className={`ui-input ui-input-with-eye${passErr ? " has-error" : ""}`}
                    placeholder="••••••••"
                    value={password}
                    onChange={e => { setPassword(e.target.value); setPassErr(""); }}
                    autoComplete="current-password"
                    aria-required="true"
                    aria-invalid={!!passErr}
                    aria-describedby={passErr ? "login-pass-err" : undefined}
                  />
                  <button
                    type="button"
                    className="ui-input-eye"
                    onClick={() => setShowPass(v => !v)}
                    aria-label={showPass ? "Ocultar senha" : "Mostrar senha"}
                  >
                    {showPass ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
                {passErr && (
                  <p id="login-pass-err" className="ui-field-error" role="alert">
                    <span aria-hidden="true">✕</span> {passErr}
                  </p>
                )}
              </div>

              {/* Remember me + forgot */}
              <div className="ui-row">
                <label className="ui-checkbox-label">
                  <input
                    type="checkbox"
                    className="ui-checkbox"
                    checked={remember}
                    onChange={e => setRemember(e.target.checked)}
                    aria-label="Lembrar-me neste dispositivo"
                  />
                  Lembrar-me
                </label>
                <Link to="/forgot-password" className="ui-forgot">Esqueceu a senha?</Link>
              </div>

              {/* Submit */}
              <button
                type="submit"
                className="ui-btn"
                disabled={loading}
                aria-busy={loading}
              >
                {loading
                  ? <><div className="ui-spinner" aria-hidden="true" /> A autenticar...</>
                  : "ENTRAR"
                }
              </button>

              {/* Divider */}
              <div className="ui-divider" aria-hidden="true">ou</div>

              {/* Register link */}
              <p className="ui-register">
                Ainda não tem uma conta?{" "}
                <Link to="/register">
                  Inscreva-se já
                </Link>
              </p>

              {/* Public Course Catalog Direct Action */}
              <div style={{ textAlign: "center", marginTop: "1.25rem" }}>
                <Link
                  to="/courses"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    width: "100%",
                    padding: "0.7rem 1rem",
                    borderRadius: "8px",
                    border: "1.5px solid #0b1a33",
                    color: "#0b1a33",
                    fontWeight: 600,
                    fontSize: "0.8125rem",
                    textDecoration: "none",
                    transition: "all 0.15s ease",
                    background: "#ffffff"
                  }}
                >
                  <GraduationCap size={16} aria-hidden="true" /> Ver Cursos Disponíveis & Inscrever-se
                </Link>
              </div>
            </form>
          </div>

          {/* Bottom copyright */}
          <p className="ui-right-footer">
            2026 © UniOnline — Todos os direitos reservados.
          </p>
        </main>
      </div>

      {/* Modal institucional de verificação facial durante o login */}
      {showFaceVerification && pendingStudent && (
        <FacialVerificationModal
          isOpen={showFaceVerification}
          studentId={pendingStudent.id}
          studentName={pendingStudent.name}
          studentEmail={pendingStudent.email}
          referencePhotoUrl={pendingStudent.referencePhotoUrl}
          onSuccess={handleVerificationSuccess}
          onCancel={handleVerificationCancel}
        />
      )}
    </div>
  );
}
