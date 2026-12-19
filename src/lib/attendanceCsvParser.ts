import {
  AttendancePolicyConfig,
  AttendanceStatus,
  DEFAULT_ATTENDANCE_POLICY,
  calculateDurationBasedAttendanceStatus,
} from "./attendanceGrading";

export interface EnrolledStudentRef {
  id: string;
  full_name: string;
  email: string;
}

export interface ParsedCsvMatchedRow {
  studentId: string;
  studentName: string;
  studentEmail: string;
  durationMinutes: number;
  joinedAtIso: string | null;
  minutesLate: number;
  derivedStatus: AttendanceStatus;
}

export interface ParsedCsvPreview {
  matched: ParsedCsvMatchedRow[];
  unmatchedNames: string[];
  totalRows: number;
}

function splitCsvRow(line: string, sep: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result.map((col) => col.replace(/^"|"$/g, "").trim());
}

function normalizeName(val: string): string {
  return val
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseDurationToMinutes(raw: string | undefined, fallbackMinutes: number): number {
  if (!raw) return fallbackMinutes;
  const trimmed = raw.trim();
  if (!trimmed) return fallbackMinutes;

  // Suporta formatos "00:45:30" (hh:mm:ss) ou "45:00" (mm:ss)
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(":").map((n) => parseInt(n, 10));
    if (parts.length === 3) {
      return Math.max(0, parts[0] * 60 + parts[1] + Math.round(parts[2] / 60));
    }
    return Math.max(0, parts[0] + Math.round(parts[1] / 60));
  }

  // Suporta formatos "1 h 15 min", "45 min", "45"
  const hourMatch = trimmed.match(/(\d+)\s*h/i);
  const minMatch = trimmed.match(/(\d+)\s*m/i);
  if (hourMatch || minMatch) {
    const hrs = hourMatch ? parseInt(hourMatch[1], 10) : 0;
    const mins = minMatch ? parseInt(minMatch[1], 10) : 0;
    return Math.max(0, hrs * 60 + mins);
  }

  const num = parseFloat(trimmed.replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : fallbackMinutes;
}

/**
 * Faz o parsing e pré-visualização de relatórios CSV exportados do Google Meet, Zoom, Teams ou CSV manual.
 */
export function parseVideoconferenceCsv(params: {
  csvText: string;
  students: EnrolledStudentRef[];
  sessionStartsAt: string;
  sessionDurationMinutes: number;
  policy?: AttendancePolicyConfig;
}): ParsedCsvPreview {
  const policy = params.policy || DEFAULT_ATTENDANCE_POLICY;
  const lines = params.csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("O ficheiro CSV precisa de cabeçalho e pelo menos uma linha de participante.");
  }

  const first = lines[0];
  const sep = first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  const headers = splitCsvRow(first, sep).map((h) => normalizeName(h));

  const nameIdx = headers.findIndex(
    (h) => h.includes("nome") || h.includes("name") || h.includes("participant") || h.includes("estudante")
  );
  const emailIdx = headers.findIndex(
    (h) => h.includes("email") || h.includes("e-mail") || h.includes("mail")
  );
  const durationIdx = headers.findIndex(
    (h) =>
      h.includes("durac") ||
      h.includes("duration") ||
      h.includes("time in session") ||
      h.includes("tempo") ||
      h.includes("minutos") ||
      h.includes("minutes")
  );
  const joinIdx = headers.findIndex(
    (h) => h.includes("entrada") || h.includes("join") || h.includes("hora de entrada") || h.includes("start")
  );

  const startMs = new Date(params.sessionStartsAt).getTime();
  const matchedByStudent = new Map<string, ParsedCsvMatchedRow>();
  const unmatchedNames: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i], sep);
    const rawEmail = emailIdx >= 0 ? (cols[emailIdx] || "").toLowerCase().trim() : "";
    const rawName = nameIdx >= 0 ? cols[nameIdx] || "" : cols[0] || "";
    const normalizedName = normalizeName(rawName);
    const durationMins = parseDurationToMinutes(
      durationIdx >= 0 ? cols[durationIdx] : undefined,
      params.sessionDurationMinutes
    );
    const rawJoin = joinIdx >= 0 ? cols[joinIdx] : "";

    const matchedProfile = params.students.find((p) => {
      if (rawEmail && p.email?.toLowerCase().trim() === rawEmail) return true;
      if (normalizedName && normalizeName(p.full_name || "") === normalizedName) return true;
      return false;
    });

    if (!matchedProfile) {
      unmatchedNames.push(rawEmail || rawName || `Linha ${i + 1}`);
      continue;
    }

    let minutesLate = 0;
    let joinedAtIso: string | null = null;
    if (rawJoin && Number.isFinite(startMs)) {
      const joinMs = new Date(rawJoin).getTime();
      if (Number.isFinite(joinMs)) {
        joinedAtIso = new Date(joinMs).toISOString();
        minutesLate = Math.max(0, Math.round((joinMs - startMs) / 60000));
      }
    }

    // Se o participante entrou/saiu mais que uma vez (Zoom/Meet), somar durações e guardar a entrada mais cedo
    const existing = matchedByStudent.get(matchedProfile.id);
    const totalDuration = existing ? existing.durationMinutes + durationMins : durationMins;
    const effectiveLate = existing ? Math.min(existing.minutesLate, minutesLate) : minutesLate;
    const effectiveJoin = existing?.joinedAtIso || joinedAtIso;

    const derived = calculateDurationBasedAttendanceStatus(
      totalDuration,
      params.sessionDurationMinutes,
      effectiveLate,
      policy
    );

    matchedByStudent.set(matchedProfile.id, {
      studentId: matchedProfile.id,
      studentName: matchedProfile.full_name,
      studentEmail: matchedProfile.email,
      durationMinutes: totalDuration,
      joinedAtIso: effectiveJoin,
      minutesLate: effectiveLate,
      derivedStatus: derived.status,
    });
  }

  return {
    matched: Array.from(matchedByStudent.values()),
    unmatchedNames,
    totalRows: lines.length - 1,
  };
}
