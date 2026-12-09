export const MAPUTO_TIME_ZONE = "Africa/Maputo";
export const MAPUTO_UTC_OFFSET = "+02:00";

export interface MaputoDateParts {
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
}

/**
 * Converte data local (YYYY-MM-DD) e hora local (HH:mm) em Africa/Maputo (UTC+02:00)
 * para string ISO-8601 com offset explícito (+02:00), evitando desvios do fuso do navegador.
 */
export function dateTimeToMaputoIso(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error(`Data inválida: ${dateStr}`);
  }
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(cleanTime)) {
    throw new Error(`Hora inválida: ${timeStr}`);
  }
  const normalizedTime = cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime;
  return `${cleanDate}T${normalizedTime}${MAPUTO_UTC_OFFSET}`;
}

/**
 * Extrai componentes de data e hora no fuso horário Africa/Maputo.
 */
export function getMaputoDateParts(input: string | Date): MaputoDateParts {
  const date = typeof input === "string" ? new Date(input) : input;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: MAPUTO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = p.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const rawHour = Number(map.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute);

  return {
    dateStr: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    timeStr: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    year,
    month,
    day,
    hour,
    minute,
  };
}

export function getMaputoTodayStr(now: Date = new Date()): string {
  return getMaputoDateParts(now).dateStr;
}

export function formatMaputoDate(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: MAPUTO_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatMaputoDateLong(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: MAPUTO_TIME_ZONE,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatMaputoTime(input: string | Date): string {
  return getMaputoDateParts(input).timeStr;
}

export function formatMaputoDateTime(input: string | Date): string {
  return `${formatMaputoDate(input)} às ${formatMaputoTime(input)}`;
}

/**
 * Calcula duração em minutos entre duas horas HH:mm no mesmo dia.
 * Retorna 0 se a hora de término for igual ou anterior à hora de início.
 */
export function computeDurationFromTimes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? diff : 0;
}

export function formatDurationMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return "0 min";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, "0")}min`;
}

/**
 * Retorna limites (YYYY-MM-DD) da semana (domingo a sábado) contendo dateStr.
 */
export function getWeekBoundsForDateStr(dateStr: string): { startDateStr: string; endDateStr: string; days: string[] } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = anchor.getUTCDay(); // 0=Dom..6=Sab
  const sunday = new Date(anchor.getTime() - dow * 86400000);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(sunday.getTime() + i * 86400000);
    days.push(cur.toISOString().slice(0, 10));
  }
  return {
    startDateStr: days[0],
    endDateStr: days[6],
    days,
  };
}

/**
 * Calcula os instantes de disparo dos 4 lembretes (24h, 1h, 15m, start) para uma aula.
 */
export function computeReminderScheduleIso(startsAtIso: string): {
  "24h": string;
  "1h": string;
  "15m": string;
  start: string;
} {
  const startMs = new Date(startsAtIso).getTime();
  return {
    "24h": new Date(startMs - 24 * 60 * 60 * 1000).toISOString(),
    "1h": new Date(startMs - 60 * 60 * 1000).toISOString(),
    "15m": new Date(startMs - 15 * 60 * 1000).toISOString(),
    start: new Date(startMs).toISOString(),
  };
}
