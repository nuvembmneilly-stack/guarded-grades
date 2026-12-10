import { CheckCircle2, Circle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ProgressState } from "@/lib/lmsService";

interface LmsProgressBadgeProps {
  status: ProgressState;
  interactive?: boolean;
  onToggle?: () => void;
  title?: string;
}

const META: Record<ProgressState, { label: string; className: string; Icon: any }> = {
  not_started: {
    label: "Por concluir",
    className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
    Icon: Circle,
  },
  in_progress: {
    label: "Em andamento",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
    Icon: Clock,
  },
  completed: {
    label: "Concluído",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    Icon: CheckCircle2,
  },
};

export function LmsProgressBadge({
  status,
  interactive = false,
  onToggle,
  title,
}: LmsProgressBadgeProps) {
  const cfg = META[status] || META.not_started;
  const Icon = cfg.Icon;

  if (interactive && onToggle) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        title={title || "Alternar estado de conclusão"}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors hover:opacity-80 ${cfg.className}`}
      >
        <Icon className="h-3 w-3 shrink-0" />
        <span>{cfg.label}</span>
      </button>
    );
  }

  return (
    <Badge variant="outline" className={`gap-1 text-[10px] font-medium ${cfg.className}`}>
      <Icon className="h-3 w-3 shrink-0" />
      <span>{cfg.label}</span>
    </Badge>
  );
}
