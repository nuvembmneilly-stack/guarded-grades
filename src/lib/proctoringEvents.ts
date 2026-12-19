import { supabase } from "@/integrations/supabase/client";

export type ProctoringEventType =
  | "rosto_desaparecido"
  | "varios_rostos"
  | "pagina_abandonada"
  | "mudanca_separador"
  | "tentativa_copia"
  | "tentativa_cola"
  | "saida_modo_exame"
  | "sessao_anormal";

export interface ProctoringEventMeta {
  type: ProctoringEventType;
  title: string;
  description: string;
  icon: string;
  weight: number; // Peso na percentagem do Índice de Suspeição (0 a 100)
  severity: "baixo" | "medio" | "alto";
}

export const PROCTORING_EVENT_TYPES: Record<ProctoringEventType, ProctoringEventMeta> = {
  rosto_desaparecido: {
    type: "rosto_desaparecido",
    title: "Rosto Desaparecido",
    description: "Nenhum rosto identificado diante da câmera durante a amostragem.",
    icon: "camera",
    weight: 15,
    severity: "medio",
  },
  varios_rostos: {
    type: "varios_rostos",
    title: "Múltiplos Rostos Detetados",
    description: "Presença de duas ou mais pessoas identificadas no fotograma da webcam.",
    icon: "users",
    weight: 25,
    severity: "alto",
  },
  pagina_abandonada: {
    type: "pagina_abandonada",
    title: "Página Abandonada",
    description: "O estudante fechou ou navegou para fora da página de exame.",
    icon: "log-out",
    weight: 30,
    severity: "alto",
  },
  mudanca_separador: {
    type: "mudanca_separador",
    title: "Mudança de Separador / Janela",
    description: "A janela ou aba do exame perdeu o foco (Alt+Tab, clique fora ou minimização).",
    icon: "arrow-left-right",
    weight: 20,
    severity: "medio",
  },
  tentativa_copia: {
    type: "tentativa_copia",
    title: "Tentativa de Cópia",
    description: "Tentativa de copiar texto do exame (Ctrl+C, botão direito ou atalho).",
    icon: "copy",
    weight: 15,
    severity: "medio",
  },
  tentativa_cola: {
    type: "tentativa_cola",
    title: "Tentativa de Colagem",
    description: "Tentativa de colar conteúdo externo no formulário de prova.",
    icon: "clipboard",
    weight: 15,
    severity: "medio",
  },
  saida_modo_exame: {
    type: "saida_modo_exame",
    title: "Saida do Modo de Exame",
    description: "Saída do modo ecrã inteiro ou perda de foco das restrições de segurança.",
    icon: "monitor",
    weight: 15,
    severity: "medio",
  },
  sessao_anormal: {
    type: "sessao_anormal",
    title: "Alteração Anormal na Sessão",
    description: "Modificação suspeita de IP, resolução de ecrã, browser ou tentativa de abrir ferramentas de desenvolvimento.",
    icon: "globe",
    weight: 20,
    severity: "medio",
  },
};

export interface ProctoringLogEntry {
  id?: string;
  user_id: string;
  test_id: string;
  event_type: ProctoringEventType;
  details: string;
  timestamp: string;
  photo_url?: string | null;
  severity: "baixo" | "medio" | "alto";
  question_index?: number;
}

/**
 * Calcula o Índice de Suspeição acumulado (0% a 100%) a partir dos eventos registados.
 * NOTA REGULAMENTAR: Este índice serve apenas de apoio estatístico para Análise Humana do Professor.
 */
export function calculateSuspicionIndex(events: { event_type: ProctoringEventType }[]): {
  score: number;
  level: "Baixo" | "Moderado" | "Elevado";
  color: string;
  badgeBg: string;
} {
  if (!events || events.length === 0) {
    return { score: 0, level: "Baixo", color: "text-[#16a34a]", badgeBg: "bg-emerald-100 text-emerald-800 border-emerald-300" };
  }

  // Soma de pesos ponderados
  let totalWeight = 0;
  const eventCounts: Record<string, number> = {};

  for (const ev of events) {
    const meta = PROCTORING_EVENT_TYPES[ev.event_type as ProctoringEventType] || PROCTORING_EVENT_TYPES.mudanca_separador;
    const currentCount = (eventCounts[ev.event_type] || 0) + 1;
    eventCounts[ev.event_type] = currentCount;

    // Redução marginal para repetições do mesmo tipo de evento (ex: 2ª saída de aba adiciona 70% do peso)
    const factor = currentCount === 1 ? 1.0 : currentCount === 2 ? 0.7 : 0.4;
    totalWeight += meta.weight * factor;
  }

  const score = Math.min(100, Math.round(totalWeight));

  if (score >= 60) {
    return { score, level: "Elevado", color: "text-[#dc2626]", badgeBg: "bg-red-100 text-red-800 border-red-300" };
  }
  if (score >= 30) {
    return { score, level: "Moderado", color: "text-[#d97706]", badgeBg: "bg-amber-100 text-amber-800 border-amber-300" };
  }
  return { score, level: "Baixo", color: "text-[#16a34a]", badgeBg: "bg-emerald-100 text-emerald-800 border-emerald-300" };
}

export interface NormalizedProctoringEvent {
  id?: string;
  event_type: ProctoringEventType;
  title: string;
  description: string;
  timestamp: string;
  photo_url: string | null;
  severity: "baixo" | "medio" | "alto";
  icon: string;
}

const NON_VIOLATION_DESCRIPTIONS = new Set([
  "Início de sessão de avaliação supervisionada",
]);

export function parseActivityDetails(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, any>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function isProctoringViolationLog(log: any, details?: Record<string, any>): boolean {
  const action = typeof log?.action === "string" ? log.action : "";
  if (!action) return false;
  if (action !== "tab_switch" && !action.startsWith("proctoring_")) {
    return false;
  }

  const parsedDetails = details ?? parseActivityDetails(log?.details);
  if (typeof parsedDetails.description === "string" && NON_VIOLATION_DESCRIPTIONS.has(parsedDetails.description)) {
    return false;
  }

  return true;
}

export function resolveProctoringEventType(
  action: string,
  details: Record<string, any>
): ProctoringEventType {
  if (action === "tab_switch") return "mudanca_separador";
  if (action === "proctoring_rosto_desaparecido") return "rosto_desaparecido";
  if (action === "proctoring_varios_rostos") return "varios_rostos";
  if (action === "proctoring_pagina_abandonada") return "pagina_abandonada";
  if (action === "proctoring_tentativa_copia") return "tentativa_copia";
  if (action === "proctoring_tentativa_cola") return "tentativa_cola";
  if (action === "proctoring_saida_modo_exame") return "saida_modo_exame";
  if (action === "proctoring_sessao_anormal") return "sessao_anormal";

  if (typeof details.event_type === "string" && details.event_type in PROCTORING_EVENT_TYPES) {
    return details.event_type as ProctoringEventType;
  }
  return "mudanca_separador";
}

export interface FilterProctoringOptions {
  sessionStartedAt?: string | null;
  dedupeWindowMs?: number;
}

export function filterAndNormalizeProctoringEvents(
  logs: any[],
  testId: string,
  options: FilterProctoringOptions = {}
): {
  events: NormalizedProctoringEvent[];
  previousEvents: NormalizedProctoringEvent[];
} {
  if (!Array.isArray(logs) || !testId) {
    return { events: [], previousEvents: [] };
  }

  const dedupeWindowMs = options.dedupeWindowMs ?? 1500;
  const sessionStartMs = options.sessionStartedAt
    ? new Date(options.sessionStartedAt).getTime()
    : NaN;
  const hasSessionBoundary = Number.isFinite(sessionStartMs);

  const normalized: Array<NormalizedProctoringEvent & { timeMs: number }> = [];

  for (const l of logs) {
    const details = parseActivityDetails(l?.details);
    if (!isProctoringViolationLog(l, details)) continue;
    // Exigir correspondência estrita ao exame/teste selecionado
    if (details.test_id !== testId) continue;

    const timestamp = l.created_at || details.timestamp || new Date().toISOString();
    const timeMs = new Date(timestamp).getTime();
    if (!Number.isFinite(timeMs)) continue;

    const eventType = resolveProctoringEventType(l.action || "", details);
    const meta = PROCTORING_EVENT_TYPES[eventType] || PROCTORING_EVENT_TYPES.mudanca_separador;

    normalized.push({
      id: l.id,
      event_type: eventType,
      title: details.title || meta.title,
      description: details.description || meta.description,
      timestamp,
      photo_url: details.photo_url || null,
      severity: details.severity || meta.severity,
      icon: meta.icon,
      timeMs,
    });
  }

  // Ordenar do mais recente para o mais antigo
  normalized.sort((a, b) => b.timeMs - a.timeMs);

  // Remover rajadas duplicadas do mesmo tipo dentro da janela de deduplicação (ex: duplo disparo tecla/evento)
  const lastSeenByType: Record<string, number> = {};
  const deduplicated: Array<NormalizedProctoringEvent & { timeMs: number }> = [];

  for (const ev of normalized) {
    const prevMs = lastSeenByType[ev.event_type];
    if (prevMs !== undefined && Math.abs(prevMs - ev.timeMs) < dedupeWindowMs) {
      continue;
    }
    lastSeenByType[ev.event_type] = ev.timeMs;
    deduplicated.push(ev);
  }

  const events: NormalizedProctoringEvent[] = [];
  const previousEvents: NormalizedProctoringEvent[] = [];

  for (const { timeMs, ...ev } of deduplicated) {
    if (hasSessionBoundary && timeMs < sessionStartMs - 5000) {
      previousEvents.push(ev);
    } else {
      events.push(ev);
    }
  }

  return { events, previousEvents };
}

/**
 * Regista um evento neutro de início de sessão supervisionada (não constitui violação nem aumenta suspeição).
 */
export async function logExamSessionStarted(userId: string, testId: string) {
  try {
    const timestamp = new Date().toISOString();
    await (supabase as any).from("activity_logs").insert({
      user_id: userId,
      action: "exam_session_started",
      details: {
        test_id: testId,
        title: "Início de sessão de avaliação supervisionada",
        timestamp,
      },
      created_at: timestamp,
    });
  } catch (err) {
    console.warn("Erro ao registar início de sessão de exame:", err);
  }
}

/**
 * Regista um evento de proctoring na base de dados Supabase (tabela activity_logs)
 */
export async function logProctoringEvent(
  userId: string,
  testId: string,
  eventType: ProctoringEventType,
  details: string,
  photoUrl?: string | null,
  extraMeta?: Record<string, any>
) {
  try {
    const meta = PROCTORING_EVENT_TYPES[eventType];
    const timestamp = new Date().toISOString();

    await (supabase as any).from("activity_logs").insert({
      user_id: userId,
      action: `proctoring_${eventType}`,
      details: {
        test_id: testId,
        event_type: eventType,
        title: meta.title,
        description: details || meta.description,
        photo_url: photoUrl || null,
        severity: meta.severity,
        weight: meta.weight,
        timestamp,
        ...extraMeta,
      },
      created_at: timestamp,
    });
  } catch (err) {
    console.warn("Erro ao registar evento de proctoring:", err);
  }
}
