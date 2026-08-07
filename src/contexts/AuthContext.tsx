import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

const SESSION_STORAGE_KEY = "guarded-grades-auth-session";

type AppRole = "admin" | "professor" | "student";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: { full_name: string; email: string; avatar_url: string | null } | null;
  roles: AppRole[];
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, role: AppRole) => Promise<{ error: any }>;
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
  const [loading, setLoading] = useState(true);

  const fetchProfile = async (userId: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("full_name, email, avatar_url")
      .eq("id", userId)
      .single();
    setProfile(data);
  };

  const fetchRoles = async (userId: string) => {
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    setRoles((data || []).map((r: any) => r.role as AppRole));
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

  const signUp = async (email: string, password: string, fullName: string, role: AppRole) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, role },
      },
    });
    if (!error && data.user) {
      await supabase.from("user_roles").insert({
        user_id: data.user.id,
        role: role,
      });
      await logActivity(data.user.id, "Registo realizado", `Novo utilizador registado: ${email} (${role})`);
    }
    return { error };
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
    }
    await supabase.auth.signOut();
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setUser(null);
    setSession(null);
    setProfile(null);
    setRoles([]);
  };

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error };
  };

  return (
    <AuthContext.Provider value={{ user, session, profile, roles, loading, signUp, signIn, signOut, resetPassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}