import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";

export type ThemeMode = "red" | "blue" | "dark" | "auto";
export type ResolvedTheme = "red" | "blue" | "dark";

export const THEME_STORAGE_KEY = "unionline_theme_mode_v1";
export const LIGHT_VARIANT_STORAGE_KEY = "unionline_light_variant_v1";

export interface ThemeMeta {
  id: ThemeMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: "red",
    label: "Vermelho e Branco",
    shortLabel: "Vermelho",
    description: "Identidade institucional em vermelho vibrante sobre fundo branco limpo.",
  },
  {
    id: "blue",
    label: "Azul e Branco",
    shortLabel: "Azul",
    description: "Visual corporativo em azul clássico com tons suaves e fundos claros.",
  },
  {
    id: "dark",
    label: "Tema Escuro",
    shortLabel: "Escuro",
    description: "Fundo escuro confortável com elevado contraste para uso prolongado e noturno.",
  },
  {
    id: "auto",
    label: "Automático",
    shortLabel: "Auto",
    description: "Adapta automaticamente o tema claro ou escuro às definições do dispositivo.",
  },
];

const CHART_PALETTES: Record<ResolvedTheme, string[]> = {
  red: [
    "hsl(0, 74%, 46%)",
    "hsl(350, 68%, 56%)",
    "hsl(16, 80%, 52%)",
    "hsl(340, 60%, 42%)",
    "hsl(152, 60%, 40%)",
  ],
  blue: [
    "hsl(217, 78%, 42%)",
    "hsl(199, 84%, 46%)",
    "hsl(230, 65%, 54%)",
    "hsl(175, 60%, 40%)",
    "hsl(37, 92%, 52%)",
  ],
  dark: [
    "hsl(210, 92%, 58%)",
    "hsl(190, 82%, 50%)",
    "hsl(245, 78%, 68%)",
    "hsl(152, 62%, 50%)",
    "hsl(38, 92%, 58%)",
  ],
};

function isValidThemeMode(val: unknown): val is ThemeMode {
  return val === "red" || val === "blue" || val === "dark" || val === "auto";
}

function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function readStoredThemeMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeMode(raw)) return raw;
  } catch {}
  return "blue";
}

export function readStoredLightVariant(): "red" | "blue" {
  try {
    const raw = window.localStorage.getItem(LIGHT_VARIANT_STORAGE_KEY);
    if (raw === "red" || raw === "blue") return raw;
  } catch {}
  return "blue";
}

export function resolveEffectiveTheme(
  mode: ThemeMode,
  lastLightVariant: "red" | "blue",
  systemPrefersDark: boolean
): ResolvedTheme {
  if (mode === "auto") {
    return systemPrefersDark ? "dark" : lastLightVariant;
  }
  return mode;
}

export function applyThemeToDocument(resolved: ResolvedTheme, animate = false): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  if (animate) {
    root.classList.add("theme-transition");
    window.setTimeout(() => {
      root.classList.remove("theme-transition");
    }, 350);
  }

  root.setAttribute("data-theme", resolved);
  if (resolved === "dark") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }
}

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  lightVariant: "red" | "blue";
  setTheme: (next: ThemeMode) => void;
  chartPalette: string[];
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => readStoredThemeMode());
  const [lightVariant, setLightVariant] = useState<"red" | "blue">(() => readStoredLightVariant());
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemPrefersDark());

  const resolvedTheme = resolveEffectiveTheme(theme, lightVariant, systemDark);

  // Aplicar no DOM imediatamente na montagem e quando o tema resolvido mudar
  useEffect(() => {
    applyThemeToDocument(resolvedTheme, false);
  }, [resolvedTheme]);

  // Escutar mudanças de aparência do sistema operativo (modo automático)
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => {
      setSystemDark(e.matches);
    };
    setSystemDark(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  // Sincronizar preferência guardada na conta do utilizador ao iniciar sessão
  useEffect(() => {
    let active = true;
    const syncFromUser = (user: any) => {
      const saved = user?.user_metadata?.preferred_theme;
      if (isValidThemeMode(saved) && active) {
        setThemeState(saved);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, saved);
          if (saved === "red" || saved === "blue") {
            setLightVariant(saved);
            window.localStorage.setItem(LIGHT_VARIANT_STORAGE_KEY, saved);
          }
        } catch {}
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) syncFromUser(data.session.user);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) syncFromUser(session.user);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const setTheme = useCallback(
    (next: ThemeMode) => {
      const nextLight = next === "red" || next === "blue" ? next : lightVariant;
      if (next === "red" || next === "blue") {
        setLightVariant(next);
        try {
          window.localStorage.setItem(LIGHT_VARIANT_STORAGE_KEY, next);
        } catch {}
      }

      setThemeState(next);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {}

      const nextResolved = resolveEffectiveTheme(next, nextLight, getSystemPrefersDark());
      applyThemeToDocument(nextResolved, true);

      // Guardar na conta do utilizador se estiver autenticado (sem bloquear a UI)
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data?.session?.user) {
            supabase.auth.updateUser({ data: { preferred_theme: next } }).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    },
    [lightVariant]
  );

  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        lightVariant,
        setTheme,
        chartPalette: CHART_PALETTES[resolvedTheme],
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
