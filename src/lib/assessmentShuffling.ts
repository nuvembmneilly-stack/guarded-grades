/**
 * Gera um hash determinístico (FNV-1a 32-bit) a partir de uma string semente.
 */
function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Gerador pseudo-aleatório determinístico Mulberry32.
 */
function mulberry32(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Baralha uma lista de forma determinística por estudante e avaliação,
 * garantindo que retomar a sessão preserva a mesma ordem.
 */
export function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const copy = [...items];
  if (copy.length <= 1) return copy;

  const rand = mulberry32(hashSeed(seed));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Aplica baralhamento às questões e respetivas opções conforme configuração do teste.
 */
export function applyAssessmentShuffling<T extends { id?: string; question_options?: any[] }>(
  questions: T[],
  options: {
    shuffleQuestions?: boolean | null;
    shuffleOptions?: boolean | null;
    seed: string;
  }
): T[] {
  if (!Array.isArray(questions) || questions.length === 0) return [];

  const baseOrder = options.shuffleQuestions
    ? deterministicShuffle(questions, `${options.seed}_questions`)
    : [...questions];

  if (!options.shuffleOptions) {
    return baseOrder;
  }

  return baseOrder.map((q, idx) => ({
    ...q,
    question_options: Array.isArray(q.question_options)
      ? deterministicShuffle(q.question_options, `${options.seed}_opts_${q.id || idx}`)
      : q.question_options,
  }));
}
