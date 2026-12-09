import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { executeSmartEnrollment, fetchCourseCurriculumData } from "@/lib/curriculumService";

const SESSION_STORAGE_KEY = "guarded-grades-auth-session";
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "http://127.0.0.1:54321";
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

type AppRole = "admin" | "professor" | "student";

interface AdminCreateUserOptions {
  courseId?: string;
  subjectId?: string;
  referencePhotoFile?: File | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: { full_name: string; email: string; avatar_url: string | null; reference_photo_url?: string | null } | null;
  roles: AppRole[];
  loading: boolean;
  isFaciallyVerified: boolean;
  setFacialVerificationVerified: (verified: boolean, verificationId?: string, userIdOverride?: string) => void;
  refreshProfile: () => Promise<void>;
  signUp: (email: string, password: string, fullName: string, role: AppRole, courseId?: string) => Promise<{ error: any }>;
  adminCreateUser: (
    email: string,
    password: string,
    fullName: string,
    role: AppRole,
    options?: AdminCreateUserOptions
  ) => Promise<{ userId?: string; error: any }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: any }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthContextType["profile"]>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [isFaciallyVerified, setIsFaciallyVerified] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async (userId: string) => {
    const { data, error } = await (supabase as any)
      .from("profiles")
      .select("full_name, email, avatar_url, reference_photo_url")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      const { data: fallback } = await supabase
        .from("profiles")
        .select("full_name, email, avatar_url")
        .eq("id", userId)
        .maybeSingle();
      setProfile(fallback ? { ...fallback, reference_photo_url: null } : null);
      return;
    }

    setProfile(data ?? null);
  };

  const refreshProfile = async () => {
    if (!user?.id) return;
    await fetchProfile(user.id);
  };

  const fetchRoles = async (userId: string) => {
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const assignedRoles = (data || []).map((r: any) => r.role as AppRole);
    setRoles(assignedRoles);

    // Se o utilizador não for estudante (for admin ou professor), a verificação facial de estudante não é exigida
    if (assignedRoles.length > 0 && !assignedRoles.includes("student")) {
      setIsFaciallyVerified(true);
    } else if (assignedRoles.includes("student")) {
      // Verificar se esta sessão já foi validada
      const sessionVerified = window.sessionStorage.getItem(`facial_verified_${userId}`);
      if (sessionVerified) {
        setIsFaciallyVerified(true);
      } else {
        setIsFaciallyVerified(false);
      }
    }
  };

  const setFacialVerificationVerified = (verified: boolean, verificationId?: string, userIdOverride?: string) => {
    setIsFaciallyVerified(verified);
    const targetUserId = userIdOverride || user?.id;
    if (targetUserId) {
      if (verified) {
        window.sessionStorage.setItem(`facial_verified_${targetUserId}`, verificationId || "verified");
      } else {
        window.sessionStorage.removeItem(`facial_verified_${targetUserId}`);
      }
    }
  };

  const logActivity = async (userId: string, action: string, details: string) => {
    try {
      await (supabase as any).from("activity_logs").insert({
        user_id: userId,
        action,
        details,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.error("Erro ao registar log:", e);
    }
  };

  useEffect(() => {
    const restoreSession = async () => {
      const stored = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          setSession(parsed.session);
          setUser(parsed.user ?? null);
          if (parsed.user) {
            fetchProfile(parsed.user.id);
            fetchRoles(parsed.user.id);
          }
        } catch {
          window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
        }
      }

      const { data: { session } } = await supabase.auth.getSession();
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ user: session.user, session }));
        fetchProfile(session.user.id);
        fetchRoles(session.user.id);
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
        setProfile(null);
        setRoles([]);
      }
      setLoading(false);
    };

    restoreSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (session?.user) {
          window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ user: session.user, session }));
          setTimeout(() => {
            fetchProfile(session.user.id);
            fetchRoles(session.user.id);
          }, 0);
        } else {
          window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
          setProfile(null);
          setRoles([]);
        }
        setLoading(false);
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string, fullName: string, role: AppRole, courseId?: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, role },
      },
    });
    if (!error && data.user) {
      await (supabase as any)
        .from("profiles")
        .upsert(
          {
            id: data.user.id,
            full_name: fullName,
            email,
          },
          { onConflict: "id" }
        );

      await supabase.from("user_roles").insert({
        user_id: data.user.id,
        role: role,
      });

      if (courseId && role === "student") {
        let smartDone = false;
        try {
          const curriculumData = await fetchCourseCurriculumData(courseId);
          if (curriculumData.activePlan) {
            await executeSmartEnrollment({
              studentId: data.user.id,
              courseId,
              targetYear: 1,
            });
            smartDone = true;
          }
        } catch {}

        if (!smartDone) {
          try {
            await supabase.from("course_enrollments").insert({
              student_id: data.user.id,
              course_id: courseId,
            });
            const { data: courseSubjects } = await supabase.from("subjects").select("id").eq("course_id", courseId);
            if (courseSubjects?.length) {
              const enrollRecords = courseSubjects.map((s: any) => ({
                student_id: data.user.id,
                subject_id: s.id,
              }));
              await supabase.from("enrollments").insert(enrollRecords);
            }
          } catch {}
        }
      }

      await logActivity(data.user.id, "Registo realizado", `Novo utilizador registado: ${email} (${role})`);
    }
    return { error };
  };

  /**
   * Cria conta e perfil completo de estudante/professor pelo Administrador
   * sem substituir a sessão ativa do administrador no navegador.
   */
  const adminCreateUser = async (
    email: string,
    password: string,
    fullName: string,
    role: AppRole,
    options?: AdminCreateUserOptions
  ): Promise<{ userId?: string; error: any }> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();

    const isolatedClient = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: `ephemeral-admin-create-${Date.now()}`,
      },
    });

    const { data, error } = await isolatedClient.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { full_name: cleanName, role },
      },
    });

    if (error || !data.user) {
      return { error: error || new Error("Não foi possível criar a conta.") };
    }

    const newUserId = data.user.id;

    // 1. Atribuir papel em user_roles
    const { error: roleErr } = await supabase.from("user_roles").insert({
      user_id: newUserId,
      role,
    });
    if (roleErr) {
      console.warn("Aviso ao inserir role:", roleErr.message);
    }

    // 2. Upload opcional de fotografia de referência biométrica do perfil
    let referencePhotoUrl: string | null = null;
    if (options?.referencePhotoFile) {
      try {
        const file = options.referencePhotoFile;
        const ext = file.name.split(".").pop() || "jpg";
        const path = `profiles/${newUserId}/reference_${Date.now()}.${ext}`;
        const uploader = data.session ? isolatedClient : supabase;
        const { error: uploadErr } = await uploader.storage
          .from("exam_photos")
          .upload(path, file, { contentType: file.type || "image/jpeg", upsert: true });

        if (!uploadErr) {
          const { data: pub } = uploader.storage.from("exam_photos").getPublicUrl(path);
          referencePhotoUrl = pub?.publicUrl || null;
        } else {
          // Fallback para bucket materials caso exam_photos esteja restrito
          const { error: matErr } = await uploader.storage
            .from("materials")
            .upload(path, file, { contentType: file.type || "image/jpeg", upsert: true });
          if (!matErr) {
            const { data: pub } = uploader.storage.from("materials").getPublicUrl(path);
            referencePhotoUrl = pub?.publicUrl || null;
          }
        }
      } catch (e) {
        console.warn("Aviso no upload da foto de referência:", e);
      }
    }

    // 3. Garantir perfil completo atualizado (usando cliente da conta criada se houver sessão para passar Own profile RLS, e fallback pelo admin)
    const profileWriter = data.session ? isolatedClient : supabase;
    const profilePatch: Record<string, any> = {
      full_name: cleanName,
      email: cleanEmail,
    };
    if (referencePhotoUrl) {
      profilePatch.reference_photo_url = referencePhotoUrl;
      profilePatch.avatar_url = referencePhotoUrl;
    }

    const { error: profUpsertErr } = await (profileWriter as any)
      .from("profiles")
      .upsert({ id: newUserId, ...profilePatch }, { onConflict: "id" });

    if (profUpsertErr) {
      await (supabase as any)
        .from("profiles")
        .upsert({ id: newUserId, ...profilePatch }, { onConflict: "id" });
    }

    // 4. Matricular em curso e respetivas disciplinas (para estudante) — usa Matrícula Inteligente quando existir plano curricular
    if (options?.courseId && role === "student") {
      let smartDone = false;
      try {
        const curriculumData = await fetchCourseCurriculumData(options.courseId);
        if (curriculumData.activePlan) {
          await executeSmartEnrollment({
            studentId: newUserId,
            courseId: options.courseId,
            targetYear: 1,
          });
          smartDone = true;
        }
      } catch {}

      if (!smartDone) {
        try {
          await supabase.from("course_enrollments").insert({
            student_id: newUserId,
            course_id: options.courseId,
          });
          const { data: courseSubjects } = await supabase
            .from("subjects")
            .select("id")
            .eq("course_id", options.courseId);

          if (courseSubjects?.length) {
            const enrollRecords = courseSubjects.map((s: any) => ({
              student_id: newUserId,
              subject_id: s.id,
            }));
            await supabase.from("enrollments").insert(enrollRecords);
          }
        } catch {}
      }
    }

    // 5. Atribuir disciplina (para professor)
    if (options?.subjectId && role === "professor") {
      await supabase
        .from("subjects")
        .update({ professor_id: newUserId })
        .eq("id", options.subjectId)
        .catch(() => undefined);
    }

    await logActivity(
      user?.id || newUserId,
      `Perfil de ${role === "student" ? "estudante" : role} criado pelo administrador`,
      `Conta criada: ${cleanName} (${cleanEmail})`
    );

    return { userId: newUserId, error: null };
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error && data.user) {
      await logActivity(data.user.id, "Login realizado", `Utilizador ${email} entrou no sistema`);
    }
    return { error };
  };

  const signOut = async () => {
    if (user) {
      await logActivity(user.id, "Logout realizado", `Utilizador saiu do sistema`);
      window.sessionStorage.removeItem(`facial_verified_${user.id}`);
    }
    await supabase.auth.signOut();
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setUser(null);
    setSession(null);
    setProfile(null);
    setRoles([]);
    setIsFaciallyVerified(false);
  };

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        roles,
        loading,
        isFaciallyVerified,
        setFacialVerificationVerified,
        refreshProfile,
        signUp,
        adminCreateUser,
        signIn,
        signOut,
        resetPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}