export interface AutoDeleteConfig {
  enabled: boolean;
  durationSeconds: number;
}

export interface PhotoScheduleEntry {
  deleteAt: number; // epoch ms
  paused?: boolean;
}

export const AUTO_DELETE_CONFIG_KEY = "identity_photo_auto_delete_config_v1";
export const AUTO_DELETE_SCHEDULES_KEY = "identity_photo_auto_delete_schedules_v1";

export const RETENTION_PRESETS = [
  { label: "30 segundos", seconds: 30 },
  { label: "1 minuto", seconds: 60 },
  { label: "5 minutos", seconds: 300 },
  { label: "30 minutos", seconds: 1800 },
  { label: "24 horas", seconds: 86400 },
  { label: "7 dias", seconds: 604800 },
];

export const DEFAULT_AUTO_DELETE_CONFIG: AutoDeleteConfig = {
  enabled: true,
  durationSeconds: 86400, // 24 horas por defeito
};

export function loadAutoDeleteConfig(): AutoDeleteConfig {
  try {
    const raw = window.localStorage.getItem(AUTO_DELETE_CONFIG_KEY);
    if (!raw) return DEFAULT_AUTO_DELETE_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
      durationSeconds:
        typeof parsed.durationSeconds === "number" && parsed.durationSeconds > 0
          ? parsed.durationSeconds
          : DEFAULT_AUTO_DELETE_CONFIG.durationSeconds,
    };
  } catch {
    return DEFAULT_AUTO_DELETE_CONFIG;
  }
}

export function saveAutoDeleteConfig(config: AutoDeleteConfig): void {
  try {
    window.localStorage.setItem(AUTO_DELETE_CONFIG_KEY, JSON.stringify(config));
  } catch {}
}

export function loadPhotoSchedules(): Record<string, PhotoScheduleEntry> {
  try {
    const raw = window.localStorage.getItem(AUTO_DELETE_SCHEDULES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function savePhotoSchedules(schedules: Record<string, PhotoScheduleEntry>): void {
  try {
    window.localStorage.setItem(AUTO_DELETE_SCHEDULES_KEY, JSON.stringify(schedules));
  } catch {}
}

/**
 * Calcula a data-alvo inicial para eliminação automática de uma foto capturada.
 * Para registos recentes, baseia-se na data da verificação; para registos antigos sem agenda prévia,
 * garante pelo menos a janela configurada a partir da primeira visualização para evitar apagamento inesperado.
 */
export function computeInitialDeleteAt(
  capturedAtIso: string,
  durationSeconds: number,
  nowMs: number = Date.now()
): number {
  const capturedMs = new Date(capturedAtIso).getTime();
  const safeCaptured = Number.isFinite(capturedMs) ? capturedMs : nowMs;
  const fromCapture = safeCaptured + durationSeconds * 1000;
  // Se o registo já for mais antigo que o prazo quando o cronómetro é iniciado pela 1.ª vez,
  // conta a partir de agora para o administrador ver a contagem e poder agir.
  return fromCapture > nowMs ? fromCapture : nowMs + durationSeconds * 1000;
}

/**
 * Formata milissegundos restantes num cronómetro decrescente legível (ex: 00:45, 04:59, 23:59:12, 2d 04:10:00).
 */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");

  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Extrai bucket e caminho de ficheiro de um URL público do Supabase Storage.
 */
export function extractStorageLocationFromUrl(
  url?: string | null
): { bucket: string; path: string } | null {
  if (!url || url.startsWith("data:")) return null;
  try {
    const marker = "/storage/v1/object/public/";
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    const after = url.slice(idx + marker.length).split("?")[0];
    const slashIdx = after.indexOf("/");
    if (slashIdx <= 0) return null;
    const bucket = after.slice(0, slashIdx);
    const path = decodeURIComponent(after.slice(slashIdx + 1));
    if (!bucket || !path) return null;
    return { bucket, path };
  } catch {
    return null;
  }
}
