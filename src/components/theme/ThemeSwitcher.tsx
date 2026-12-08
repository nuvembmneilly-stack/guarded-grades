import { Moon, Monitor, Check, Palette } from "lucide-react";
import { THEME_OPTIONS, ThemeMode, useTheme } from "@/contexts/ThemeContext";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useState } from "react";

interface ThemeSwitcherProps {
  variant?: "header" | "cards";
}

function ThemeSwatch({ mode }: { mode: ThemeMode }) {
  if (mode === "red") {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
        style={{
          background: "linear-gradient(135deg, #c81e1e 52%, #ffffff 52%)",
        }}
      />
    );
  }
  if (mode === "blue") {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
        style={{
          background: "linear-gradient(135deg, #1d4ed8 52%, #ffffff 52%)",
        }}
      />
    );
  }
  if (mode === "dark") {
    return <Moon className="h-3.5 w-3.5 shrink-0" />;
  }
  return <Monitor className="h-3.5 w-3.5 shrink-0" />;
}

export function ThemeSwitcher({ variant = "header" }: ThemeSwitcherProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  if (variant === "cards") {
    const previews: Record<
      ThemeMode,
      { bg: string; sidebar: string; card: string; primary: string; text: string; border: string }
    > = {
      red: {
        bg: "#fdfafa",
        sidebar: "#5c1414",
        card: "#ffffff",
        primary: "#c81e1e",
        text: "#291414",
        border: "#f0dada",
      },
      blue: {
        bg: "#f6f9fd",
        sidebar: "#10284d",
        card: "#ffffff",
        primary: "#1a56db",
        text: "#0f172a",
        border: "#dce5f2",
      },
      dark: {
        bg: "#0e121b",
        sidebar: "#121722",
        card: "#171d2b",
        primary: "#3b9eff",
        text: "#f1f5f9",
        border: "#263044",
      },
      auto: {
        bg: resolvedTheme === "dark" ? "#0e121b" : "#f6f9fd",
        sidebar: resolvedTheme === "dark" ? "#121722" : "#10284d",
        card: resolvedTheme === "dark" ? "#171d2b" : "#ffffff",
        primary: resolvedTheme === "dark" ? "#3b9eff" : "#1a56db",
        text: resolvedTheme === "dark" ? "#f1f5f9" : "#0f172a",
        border: resolvedTheme === "dark" ? "#263044" : "#dce5f2",
      },
    };

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {THEME_OPTIONS.map((opt) => {
          const isActive = theme === opt.id;
          const p = previews[opt.id];

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              aria-pressed={isActive}
              className={`group text-left rounded-xl border p-3 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isActive
                  ? "border-primary bg-primary/5 ring-1 ring-primary shadow-sm"
                  : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
              }`}
            >
              {/* Miniatura visual do tema */}
              <div
                className="h-20 w-full rounded-lg border overflow-hidden flex mb-3 shadow-xs"
                style={{ backgroundColor: p.bg, borderColor: p.border }}
              >
                <div className="w-6 h-full shrink-0 p-1.5 flex flex-col gap-1" style={{ backgroundColor: p.sidebar }}>
                  <div className="h-1.5 w-3 rounded-sm opacity-90" style={{ backgroundColor: p.primary }} />
                  <div className="h-1 w-full rounded-sm bg-white/30" />
                  <div className="h-1 w-4/5 rounded-sm bg-white/20" />
                </div>
                <div className="flex-1 p-2 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <div className="h-1.5 w-10 rounded-full opacity-80" style={{ backgroundColor: p.text }} />
                    <div className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: p.primary }} />
                  </div>
                  <div
                    className="h-9 rounded-md border p-1.5 flex flex-col justify-between"
                    style={{ backgroundColor: p.card, borderColor: p.border }}
                  >
                    <div className="h-1.5 w-12 rounded-sm opacity-75" style={{ backgroundColor: p.text }} />
                    <div className="h-1 w-8 rounded-sm opacity-45" style={{ backgroundColor: p.text }} />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ThemeSwatch mode={opt.id} />
                  <span className="text-sm font-semibold text-foreground truncate">{opt.label}</span>
                </div>
                {isActive && (
                  <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                {opt.description}
              </p>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex items-center">
      {/* Desktop: alternância instantânea com 1 clique diretamente no cabeçalho */}
      <div
        role="group"
        aria-label="Selecionar tema da plataforma"
        className="hidden md:inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 gap-0.5"
      >
        {THEME_OPTIONS.map((opt) => {
          const isActive = theme === opt.id;
          return (
            <Tooltip key={opt.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  aria-pressed={isActive}
                  aria-label={`Ativar ${opt.label}`}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                    isActive
                      ? "bg-card text-foreground shadow-sm border border-border/60"
                      : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                  }`}
                >
                  <ThemeSwatch mode={opt.id} />
                  <span className="hidden xl:inline">{opt.shortLabel}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                {opt.label}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>

      {/* Mobile / Tablets: botão compacto com seleção direta em 1 toque */}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Personalizar tema"
            className="md:hidden h-8 px-2.5 gap-1.5 text-xs"
          >
            <ThemeSwatch mode={theme} />
            <Palette className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 p-1.5">
          <div className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
            Aparência
          </div>
          <div className="space-y-0.5">
            {THEME_OPTIONS.map((opt) => {
              const isActive = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTheme(opt.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors ${
                    isActive
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <ThemeSwatch mode={opt.id} />
                    {opt.label}
                  </span>
                  {isActive && <Check className="h-3.5 w-3.5" />}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
