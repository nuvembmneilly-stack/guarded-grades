/**
 * Motor Inteligente de Gestão Curricular e Progressão Académica
 * ------------------------------------------------------------
 * Módulo puro e determinístico responsável pela lógica de negócio:
 * - Validação de integridade curso-disciplina e prevenção de duplicações
 * - Resolução de regras académicas configuráveis (globais ou por curso)
 * - Matrícula inteligente por plano curricular e ano curricular
 * - Verificação de pré-requisitos (incluindo deteção de ciclos)
 * - Avaliação e execução de progressão anual e conclusão de curso
 * - Gestão de disciplinas em atraso e inscrições para repetição
 * - Consolidação do histórico académico e painel inteligente do estudante
 */

export type AcademicRegime = "anual" | "semestral" | "trimestral" | "modular";
export type MatriculationStatus = "ativa" | "trancada" | "concluida" | "suspensa";
export type EnrollmentType = "regular" | "em_atraso" | "repeticao" | "equivalencia";
export type SubjectRecordStatus = "em_curso" | "aprovado" | "reprovado" | "em_atraso" | "dispensado";
export type ProgressionDecision =
  | "aprovado_avanca"
  | "avanca_com_atraso"
  | "retido"
  | "concluiu_curso";

export interface AcademicRuleConfig {
  id?: string;
  institution_id?: string | null;
  course_id?: string | null;
  name: string;
  max_carryover_subjects: number;
  min_passing_grade: number;
  min_progression_average: number;
  min_yearly_approval_rate: number;
  allow_carryover: boolean;
  block_next_year_if_mandatory_failed: boolean;
  enforce_prerequisites: boolean;
  max_retake_attempts: number;
  require_all_mandatory_for_graduation: boolean;
  min_graduation_average: number;
  auto_enroll_carryovers: boolean;
  is_active: boolean;
}

export const DEFAULT_ACADEMIC_RULES: AcademicRuleConfig = {
  name: "Regulamento Académico Padrão",
  course_id: null,
  institution_id: null,
  max_carryover_subjects: 2,
  min_passing_grade: 10,
  min_progression_average: 10,
  min_yearly_approval_rate: 60,
  allow_carryover: true,
  block_next_year_if_mandatory_failed: false,
  enforce_prerequisites: true,
  max_retake_attempts: 3,
  require_all_mandatory_for_graduation: true,
  min_graduation_average: 10,
  auto_enroll_carryovers: true,
  is_active: true,
};

export interface CurriculumPlanItem {
  id: string;
  course_id: string;
  version: string;
  name: string;
  regime: AcademicRegime | string;
  total_years: number;
  is_active: boolean;
}

export interface CurriculumSubjectItem {
  id: string;
  curriculum_plan_id: string;
  subject_id: string;
  subject_name: string;
  subject_code?: string | null;
  course_id?: string | null;
  curricular_year: number;
  semester: number;
  is_mandatory: boolean;
  credits: number;
  order_index: number;
}

export interface SubjectPrerequisiteItem {
  id?: string;
  curriculum_plan_id: string;
  subject_id: string;
  prerequisite_subject_id: string;
  requirement_type: "approved" | "completed_frequency" | string;
}

export interface StudentCourseMatriculationItem {
  id: string;
  student_id: string;
  course_id: string;
  curriculum_plan_id: string | null;
  academic_period_id: string | null;
  current_year: number;
  status: MatriculationStatus | string;
  enrolled_at: string;
  completed_at?: string | null;
}

export interface StudentSubjectRecordItem {
  id: string;
  matriculation_id: string;
  student_id: string;
  course_id: string;
  subject_id: string;
  subject_name?: string;
  curriculum_plan_id?: string | null;
  academic_period_id?: string | null;
  period_label: string;
  curricular_year: number;
  enrollment_type: EnrollmentType | string;
  status: SubjectRecordStatus | string;
  attempt_number: number;
  final_grade: number | null;
  frequency_score?: number | null;
  exam_score?: number | null;
  retake_score?: number | null;
  is_mandatory: boolean;
  credits: number;
  enrolled_at: string;
  completed_at?: string | null;
}

export interface AcademicProgressionItem {
  id: string;
  matriculation_id: string;
  student_id: string;
  course_id: string;
  from_year: number;
  to_year: number;
  academic_period_from?: string | null;
  academic_period_to?: string | null;
  decision: ProgressionDecision | string;
  average_grade: number;
  approved_subjects_count: number;
  failed_subjects_count: number;
  carryover_subject_ids: string[];
  reasons: string[];
  processed_at: string;
}

export interface BlockedSubjectInfo {
  subject: CurriculumSubjectItem;
  missingPrerequisites: { id: string; name: string }[];
  reason: string;
}

export interface PlannedSubjectEnrollment {
  curriculumSubject: CurriculumSubjectItem;
  enrollmentType: EnrollmentType;
  attemptNumber: number;
  isCarryover: boolean;
}

export interface SmartEnrollmentPreview {
  valid: boolean;
  errors: string[];
  warnings: string[];
  targetYear: number;
  periodLabel: string;
  subjectsToEnroll: PlannedSubjectEnrollment[];
  blockedByPrerequisites: BlockedSubjectInfo[];
  alreadyApprovedSubjectIds: string[];
  carryoverSubjectsPending: CurriculumSubjectItem[];
}

export interface ProgressionEvaluationResult {
  canProcess: boolean;
  eligibleToAdvance: boolean;
  graduated: boolean;
  decision: ProgressionDecision;
  fromYear: number;
  toYear: number;
  averageGrade: number;
  overallCourseAverage: number;
  approvalRate: number;
  approvedInYear: CurriculumSubjectItem[];
  failedInYear: CurriculumSubjectItem[];
  pendingInYear: CurriculumSubjectItem[];
  carryoverBacklog: {
    subject: CurriculumSubjectItem;
    attempts: number;
    latestGrade: number | null;
    canRetake: boolean;
  }[];
  subjectsToEnrollNextYear: PlannedSubjectEnrollment[];
  blockedNextYearSubjects: BlockedSubjectInfo[];
  reasons: string[];
}

export interface StudentAcademicSummary {
  courseId: string;
  courseName: string;
  currentYear: number;
  totalYears: number;
  matriculationStatus: MatriculationStatus | string;
  currentYearSubjects: {
    subjectId: string;
    subjectName: string;
    curricularYear: number;
    isMandatory: boolean;
    credits: number;
    status: SubjectRecordStatus | string;
    enrollmentType: EnrollmentType | string;
    attemptNumber: number;
    finalGrade: number | null;
  }[];
  completedSubjects: {
    subjectId: string;
    subjectName: string;
    curricularYear: number;
    credits: number;
    finalGrade: number | null;
    attempts: number;
    periodLabel: string;
  }[];
  pendingSubjects: {
    subjectId: string;
    subjectName: string;
    curricularYear: number;
    credits: number;
    isMandatory: boolean;
    stateLabel: string;
  }[];
  carryoverSubjects: {
    subjectId: string;
    subjectName: string;
    originYear: number;
    credits: number;
    isMandatory: boolean;
    attempts: number;
    maxAttempts: number;
    latestGrade: number | null;
    canEnrollRetake: boolean;
    blockedReason?: string;
    alreadyActiveInPeriod: boolean;
  }[];
  generalAverage: number | null;
  courseCompletionPercentage: number;
  completedCredits: number;
  totalCurriculumCredits: number;
  totalSubjectsCount: number;
  completedSubjectsCount: number;
  fullAttemptHistory: StudentSubjectRecordItem[];
  progressions: AcademicProgressionItem[];
}

export function getEffectiveAcademicRules(
  rules: AcademicRuleConfig[],
  courseId?: string | null
): AcademicRuleConfig {
  const activeRules = (rules || []).filter((r) => r.is_active !== false);
  if (courseId) {
    const courseRule = activeRules.find((r) => r.course_id === courseId);
    if (courseRule) return { ...DEFAULT_ACADEMIC_RULES, ...courseRule };
  }
  const globalRule = activeRules.find((r) => !r.course_id);
  if (globalRule) return { ...DEFAULT_ACADEMIC_RULES, ...globalRule };
  return { ...DEFAULT_ACADEMIC_RULES };
}

export function evaluateGradeStatus(
  finalGrade: number,
  rules: AcademicRuleConfig
): "aprovado" | "reprovado" {
  return finalGrade >= rules.min_passing_grade ? "aprovado" : "reprovado";
}

export function validateSubjectCourseIntegrity(
  courseId: string,
  subjectCourseId: string | null | undefined,
  curriculumSubjects: CurriculumSubjectItem[],
  subjectId: string
): { valid: boolean; reason?: string } {
  const inPlan = curriculumSubjects.some((cs) => cs.subject_id === subjectId);
  if (inPlan) return { valid: true };
  if (subjectCourseId && subjectCourseId !== courseId) {
    return {
      valid: false,
      reason: `A disciplina selecionada pertence a outro curso e não faz parte deste plano curricular.`,
    };
  }
  return { valid: true };
}

export function detectPrerequisiteCycle(
  existingPrerequisites: SubjectPrerequisiteItem[],
  subjectId: string,
  prerequisiteSubjectId: string
): boolean {
  if (subjectId === prerequisiteSubjectId) return true;

  const adj = new Map<string, string[]>();
  for (const edge of existingPrerequisites) {
    const list = adj.get(edge.subject_id) || [];
    list.push(edge.prerequisite_subject_id);
    adj.set(edge.subject_id, list);
  }

  const visited = new Set<string>();
  const queue: string[] = [prerequisiteSubjectId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === subjectId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const deps = adj.get(current) || [];
    for (const dep of deps) {
      if (!visited.has(dep)) queue.push(dep);
    }
  }

  return false;
}

export function validateNoDuplicateEnrollment(
  existingRecords: StudentSubjectRecordItem[],
  studentId: string,
  courseId: string,
  subjectId: string,
  periodLabel: string
): { valid: boolean; reason?: string } {
  const subjectRecords = existingRecords.filter(
    (r) => r.student_id === studentId && r.course_id === courseId && r.subject_id === subjectId
  );

  if (subjectRecords.some((r) => r.status === "aprovado" || r.status === "dispensado")) {
    return {
      valid: false,
      reason: "O estudante já obteve aprovação nesta disciplina.",
    };
  }

  if (
    subjectRecords.some(
      (r) => r.period_label === periodLabel && r.status === "em_curso"
    )
  ) {
    return {
      valid: false,
      reason: `O estudante já possui uma inscrição ativa nesta disciplina para o período ${periodLabel}.`,
    };
  }

  return { valid: true };
}

function buildApprovedSet(records: StudentSubjectRecordItem[]) {
  const approvedIds = new Set<string>();
  for (const r of records) {
    if (r.status === "aprovado" || r.status === "dispensado") {
      approvedIds.add(r.subject_id);
    }
  }
  return approvedIds;
}

function getMissingPrerequisites(
  subjectId: string,
  prerequisites: SubjectPrerequisiteItem[],
  curriculumSubjects: CurriculumSubjectItem[],
  records: StudentSubjectRecordItem[],
  rules: AcademicRuleConfig
): { id: string; name: string }[] {
  if (!rules.enforce_prerequisites) return [];

  const requiredEdges = prerequisites.filter((p) => p.subject_id === subjectId);
  if (requiredEdges.length === 0) return [];

  const approvedIds = buildApprovedSet(records);
  const subjectNameMap = new Map(
    curriculumSubjects.map((cs) => [cs.subject_id, cs.subject_name])
  );

  const missing: { id: string; name: string }[] = [];
  for (const edge of requiredEdges) {
    if (edge.requirement_type === "completed_frequency") {
      const hasFreq = records.some(
        (r) =>
          r.subject_id === edge.prerequisite_subject_id &&
          (r.status === "aprovado" ||
            r.status === "dispensado" ||
            (r.frequency_score !== null &&
              r.frequency_score !== undefined &&
              r.frequency_score >= rules.min_passing_grade))
      );
      if (!hasFreq) {
        missing.push({
          id: edge.prerequisite_subject_id,
          name: subjectNameMap.get(edge.prerequisite_subject_id) || "Disciplina pré-requisito",
        });
      }
    } else if (!approvedIds.has(edge.prerequisite_subject_id)) {
      missing.push({
        id: edge.prerequisite_subject_id,
        name: subjectNameMap.get(edge.prerequisite_subject_id) || "Disciplina pré-requisito",
      });
    }
  }

  return missing;
}

function getLatestRecordsBySubject(
  records: StudentSubjectRecordItem[]
): Map<string, StudentSubjectRecordItem> {
  const map = new Map<string, StudentSubjectRecordItem>();
  const sorted = [...records].sort((a, b) => {
    if (a.attempt_number !== b.attempt_number) {
      return a.attempt_number - b.attempt_number;
    }
    return new Date(a.enrolled_at).getTime() - new Date(b.enrolled_at).getTime();
  });
  for (const r of sorted) {
    map.set(r.subject_id, r);
  }
  return map;
}

export function planSmartEnrollment(params: {
  studentId: string;
  courseId: string;
  targetYear: number;
  periodLabel: string;
  curriculumPlan: CurriculumPlanItem | null;
  curriculumSubjects: CurriculumSubjectItem[];
  prerequisites: SubjectPrerequisiteItem[];
  existingRecords: StudentSubjectRecordItem[];
  rules: AcademicRuleConfig;
}): SmartEnrollmentPreview {
  const {
    studentId,
    courseId,
    targetYear,
    periodLabel,
    curriculumPlan,
    curriculumSubjects,
    prerequisites,
    existingRecords,
    rules,
  } = params;

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!curriculumPlan) {
    return {
      valid: false,
      errors: ["O curso ainda não possui um plano curricular ativo configurado."],
      warnings: [],
      targetYear,
      periodLabel,
      subjectsToEnroll: [],
      blockedByPrerequisites: [],
      alreadyApprovedSubjectIds: [],
      carryoverSubjectsPending: [],
    };
  }

  if (targetYear < 1 || targetYear > curriculumPlan.total_years) {
    errors.push(
      `Ano curricular inválido (${targetYear}.º ano). Este plano possui duração de ${curriculumPlan.total_years} ano(s).`
    );
  }

  const courseRecords = existingRecords.filter(
    (r) => r.student_id === studentId && r.course_id === courseId
  );
  const approvedIds = buildApprovedSet(courseRecords);

  const yearSubjects = curriculumSubjects
    .filter((cs) => cs.curricular_year === targetYear)
    .sort((a, b) => a.order_index - b.order_index || a.subject_name.localeCompare(b.subject_name));

  if (yearSubjects.length === 0) {
    warnings.push(`Nenhuma disciplina configurada no plano curricular para o ${targetYear}.º ano.`);
  }

  const subjectsToEnroll: PlannedSubjectEnrollment[] = [];
  const blockedByPrerequisites: BlockedSubjectInfo[] = [];

  for (const cs of yearSubjects) {
    const integrity = validateSubjectCourseIntegrity(
      courseId,
      cs.course_id,
      curriculumSubjects,
      cs.subject_id
    );
    if (!integrity.valid) {
      errors.push(integrity.reason || "Disciplina inconsistente com o curso.");
      continue;
    }

    if (approvedIds.has(cs.subject_id)) {
      continue;
    }

    const dupCheck = validateNoDuplicateEnrollment(
      courseRecords,
      studentId,
      courseId,
      cs.subject_id,
      periodLabel
    );
    if (!dupCheck.valid) {
      warnings.push(`${cs.subject_name}: ${dupCheck.reason}`);
      continue;
    }

    const missingPrereqs = getMissingPrerequisites(
      cs.subject_id,
      prerequisites,
      curriculumSubjects,
      courseRecords,
      rules
    );
    if (missingPrereqs.length > 0) {
      blockedByPrerequisites.push({
        subject: cs,
        missingPrerequisites: missingPrereqs,
        reason: `Requer aprovação prévia em: ${missingPrereqs.map((m) => m.name).join(", ")}`,
      });
      continue;
    }

    const previousAttempts = courseRecords.filter((r) => r.subject_id === cs.subject_id);
    const nextAttempt =
      previousAttempts.length > 0
        ? Math.max(...previousAttempts.map((p) => p.attempt_number)) + 1
        : 1;

    if (previousAttempts.length > 0 && nextAttempt > rules.max_retake_attempts) {
      warnings.push(
        `${cs.subject_name}: limite máximo de tentativas (${rules.max_retake_attempts}) atingido.`
      );
      continue;
    }

    subjectsToEnroll.push({
      curriculumSubject: cs,
      enrollmentType: previousAttempts.length > 0 ? "repeticao" : "regular",
      attemptNumber: nextAttempt,
      isCarryover: false,
    });
  }

  const latestMap = getLatestRecordsBySubject(courseRecords);
  const carryoverSubjectsPending: CurriculumSubjectItem[] = [];
  for (const cs of curriculumSubjects) {
    if (cs.curricular_year >= targetYear) continue;
    if (approvedIds.has(cs.subject_id)) continue;
    const latest = latestMap.get(cs.subject_id);
    if (latest && (latest.status === "reprovado" || latest.status === "em_atraso")) {
      carryoverSubjectsPending.push(cs);
      if (rules.auto_enroll_carryovers) {
        const dup = validateNoDuplicateEnrollment(
          courseRecords,
          studentId,
          courseId,
          cs.subject_id,
          periodLabel
        );
        const attempts = courseRecords.filter((r) => r.subject_id === cs.subject_id).length;
        if (dup.valid && attempts < rules.max_retake_attempts) {
          subjectsToEnroll.push({
            curriculumSubject: cs,
            enrollmentType: "em_atraso",
            attemptNumber: attempts + 1,
            isCarryover: true,
          });
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    targetYear,
    periodLabel,
    subjectsToEnroll,
    blockedByPrerequisites,
    alreadyApprovedSubjectIds: Array.from(approvedIds),
    carryoverSubjectsPending,
  };
}

export function evaluateYearProgression(params: {
  studentId: string;
  courseId: string;
  currentYear: number;
  targetPeriod: string;
  curriculumPlan: CurriculumPlanItem | null;
  curriculumSubjects: CurriculumSubjectItem[];
  prerequisites: SubjectPrerequisiteItem[];
  subjectRecords: StudentSubjectRecordItem[];
  rules: AcademicRuleConfig;
}): ProgressionEvaluationResult {
  const {
    studentId,
    courseId,
    currentYear,
    targetPeriod,
    curriculumPlan,
    curriculumSubjects,
    prerequisites,
    subjectRecords,
    rules,
  } = params;

  const totalYears = curriculumPlan?.total_years ?? 3;
  const courseRecords = subjectRecords.filter(
    (r) => r.student_id === studentId && r.course_id === courseId
  );
  const approvedIds = buildApprovedSet(courseRecords);
  const latestMap = getLatestRecordsBySubject(courseRecords);

  const yearSubjects = curriculumSubjects
    .filter((cs) => cs.curricular_year === currentYear)
    .sort((a, b) => a.order_index - b.order_index);

  const approvedInYear: CurriculumSubjectItem[] = [];
  const failedInYear: CurriculumSubjectItem[] = [];
  const pendingInYear: CurriculumSubjectItem[] = [];

  for (const cs of yearSubjects) {
    if (approvedIds.has(cs.subject_id)) {
      approvedInYear.push(cs);
      continue;
    }
    const latest = latestMap.get(cs.subject_id);
    if (!latest || latest.status === "em_curso") {
      pendingInYear.push(cs);
    } else if (latest.status === "reprovado" || latest.status === "em_atraso") {
      failedInYear.push(cs);
    } else {
      pendingInYear.push(cs);
    }
  }

  let weightedSum = 0;
  let totalWeight = 0;
  for (const cs of yearSubjects) {
    const latest = latestMap.get(cs.subject_id);
    if (latest && latest.final_grade !== null && latest.final_grade !== undefined) {
      const w = cs.credits > 0 ? cs.credits : 1;
      weightedSum += latest.final_grade * w;
      totalWeight += w;
    }
  }
  const averageGrade = totalWeight > 0 ? parseFloat((weightedSum / totalWeight).toFixed(2)) : 0;

  let globalWeightedSum = 0;
  let globalTotalWeight = 0;
  for (const cs of curriculumSubjects) {
    const latest = latestMap.get(cs.subject_id);
    if (latest && latest.final_grade !== null && latest.final_grade !== undefined) {
      const w = cs.credits > 0 ? cs.credits : 1;
      globalWeightedSum += latest.final_grade * w;
      globalTotalWeight += w;
    }
  }
  const overallCourseAverage =
    globalTotalWeight > 0 ? parseFloat((globalWeightedSum / globalTotalWeight).toFixed(2)) : 0;

  const approvalRate =
    yearSubjects.length > 0
      ? parseFloat(((approvedInYear.length / yearSubjects.length) * 100).toFixed(1))
      : 0;

  const carryoverBacklog: ProgressionEvaluationResult["carryoverBacklog"] = [];
  for (const cs of curriculumSubjects) {
    if (cs.curricular_year > currentYear) continue;
    if (approvedIds.has(cs.subject_id)) continue;
    const latest = latestMap.get(cs.subject_id);
    if (latest && (latest.status === "reprovado" || latest.status === "em_atraso")) {
      const attempts = courseRecords.filter((r) => r.subject_id === cs.subject_id).length;
      carryoverBacklog.push({
        subject: cs,
        attempts,
        latestGrade: latest.final_grade,
        canRetake: attempts < rules.max_retake_attempts,
      });
    }
  }

  const reasons: string[] = [];
  let blockingFailure = false;

  if (yearSubjects.length === 0) {
    blockingFailure = true;
    reasons.push(`Não existem disciplinas configuradas para o ${currentYear}.º ano neste plano curricular.`);
  }

  if (pendingInYear.length > 0) {
    blockingFailure = true;
    reasons.push(
      `Existem ${pendingInYear.length} disciplina(s) do ${currentYear}.º ano ainda sem nota final fechada (${pendingInYear.map((p) => p.subject_name).join(", ")}).`
    );
  }

  const mandatoryFailedInYear = failedInYear.filter((f) => f.is_mandatory);
  if (rules.block_next_year_if_mandatory_failed && mandatoryFailedInYear.length > 0) {
    blockingFailure = true;
    reasons.push(
      `Regra institucional bloqueia transição por reprovação em disciplina(s) obrigatória(s): ${mandatoryFailedInYear.map((m) => m.subject_name).join(", ")}.`
    );
  }

  if (!rules.allow_carryover && carryoverBacklog.length > 0) {
    blockingFailure = true;
    reasons.push(
      `O regulamento não permite transição com disciplinas em atraso (${carryoverBacklog.length} pendente(s)).`
    );
  } else if (carryoverBacklog.length > rules.max_carryover_subjects) {
    blockingFailure = true;
    reasons.push(
      `Número de disciplinas em atraso (${carryoverBacklog.length}) excede o máximo permitido (${rules.max_carryover_subjects}).`
    );
  }

  if (averageGrade < rules.min_progression_average) {
    blockingFailure = true;
    reasons.push(
      `Média do ano (${averageGrade.toFixed(2)}) inferior à média mínima exigida para progressão (${rules.min_progression_average.toFixed(2)}).`
    );
  }

  if (approvalRate < rules.min_yearly_approval_rate) {
    blockingFailure = true;
    reasons.push(
      `Taxa de aprovação anual (${approvalRate}%) inferior ao mínimo exigido (${rules.min_yearly_approval_rate}%).`
    );
  }

  const isFinalYear = currentYear >= totalYears;
  let graduated = false;
  let decision: ProgressionDecision = "retido";
  let toYear = currentYear;

  if (isFinalYear) {
    const mandatoryUnfinished = curriculumSubjects.filter(
      (cs) => cs.is_mandatory && !approvedIds.has(cs.subject_id)
    );
    const allCurriculumUnfinished = curriculumSubjects.filter(
      (cs) => !approvedIds.has(cs.subject_id)
    );

    const graduationSubjectsOk = rules.require_all_mandatory_for_graduation
      ? mandatoryUnfinished.length === 0 && carryoverBacklog.length === 0
      : allCurriculumUnfinished.length === 0;

    if (!blockingFailure && graduationSubjectsOk && overallCourseAverage >= rules.min_graduation_average) {
      graduated = true;
      decision = "concluiu_curso";
      toYear = currentYear;
      reasons.push(
        `Todos os requisitos de conclusão do curso foram cumpridos com média global de ${overallCourseAverage.toFixed(2)} valores.`
      );
    } else {
      decision = "retido";
      toYear = currentYear;
      if (!graduationSubjectsOk) {
        const missingNames = (rules.require_all_mandatory_for_graduation
          ? mandatoryUnfinished
          : allCurriculumUnfinished
        )
          .slice(0, 5)
          .map((s) => s.subject_name)
          .join(", ");
        reasons.push(
          `Para concluir o curso, o estudante precisa aprovar todas as disciplinas pendentes/em atraso (${missingNames}).`
        );
      }
      if (overallCourseAverage < rules.min_graduation_average) {
        reasons.push(
          `Média global (${overallCourseAverage.toFixed(2)}) abaixo da média mínima de conclusão (${rules.min_graduation_average.toFixed(2)}).`
        );
      }
    }

    return {
      canProcess: yearSubjects.length > 0 && pendingInYear.length === 0,
      eligibleToAdvance: graduated,
      graduated,
      decision,
      fromYear: currentYear,
      toYear,
      averageGrade,
      overallCourseAverage,
      approvalRate,
      approvedInYear,
      failedInYear,
      pendingInYear,
      carryoverBacklog,
      subjectsToEnrollNextYear: [],
      blockedNextYearSubjects: [],
      reasons,
    };
  }

  const eligibleToAdvance = !blockingFailure;
  let subjectsToEnrollNextYear: PlannedSubjectEnrollment[] = [];
  let blockedNextYearSubjects: BlockedSubjectInfo[] = [];

  if (eligibleToAdvance) {
    toYear = currentYear + 1;
    decision = carryoverBacklog.length > 0 ? "avanca_com_atraso" : "aprovado_avanca";

    if (decision === "aprovado_avanca") {
      reasons.push(
        `Aprovado em todas as disciplinas do ${currentYear}.º ano (média ${averageGrade.toFixed(2)}). Elegível para o ${toYear}.º ano.`
      );
    } else {
      reasons.push(
        `Avança para o ${toYear}.º ano mantendo ${carryoverBacklog.length} disciplina(s) em atraso (${carryoverBacklog.map((c) => c.subject.subject_name).join(", ")}).`
      );
    }

    const nextPlan = planSmartEnrollment({
      studentId,
      courseId,
      targetYear: toYear,
      periodLabel: targetPeriod,
      curriculumPlan,
      curriculumSubjects,
      prerequisites,
      existingRecords: courseRecords,
      rules,
    });
    subjectsToEnrollNextYear = nextPlan.subjectsToEnroll;
    blockedNextYearSubjects = nextPlan.blockedByPrerequisites;

    if (blockedNextYearSubjects.length > 0) {
      reasons.push(
        `${blockedNextYearSubjects.length} disciplina(s) do ${toYear}.º ano ficaram bloqueadas por pré-requisitos não cumpridos: ${blockedNextYearSubjects.map((b) => b.subject.subject_name).join(", ")}.`
      );
    }
  } else {
    decision = "retido";
    toYear = currentYear;
  }

  return {
    canProcess: yearSubjects.length > 0 && pendingInYear.length === 0,
    eligibleToAdvance,
    graduated: false,
    decision,
    fromYear: currentYear,
    toYear,
    averageGrade,
    overallCourseAverage,
    approvalRate,
    approvedInYear,
    failedInYear,
    pendingInYear,
    carryoverBacklog,
    subjectsToEnrollNextYear,
    blockedNextYearSubjects,
    reasons,
  };
}

export function validateRetakeEligibility(params: {
  studentId: string;
  courseId: string;
  subjectId: string;
  periodLabel: string;
  curriculumSubjects: CurriculumSubjectItem[];
  prerequisites: SubjectPrerequisiteItem[];
  subjectRecords: StudentSubjectRecordItem[];
  rules: AcademicRuleConfig;
}): {
  eligible: boolean;
  nextAttemptNumber: number;
  reason?: string;
} {
  const {
    studentId,
    courseId,
    subjectId,
    periodLabel,
    curriculumSubjects,
    prerequisites,
    subjectRecords,
    rules,
  } = params;

  const courseRecords = subjectRecords.filter(
    (r) => r.student_id === studentId && r.course_id === courseId
  );

  const dup = validateNoDuplicateEnrollment(
    courseRecords,
    studentId,
    courseId,
    subjectId,
    periodLabel
  );
  if (!dup.valid) {
    return { eligible: false, nextAttemptNumber: 1, reason: dup.reason };
  }

  const attempts = courseRecords.filter((r) => r.subject_id === subjectId);
  if (attempts.length === 0) {
    return {
      eligible: false,
      nextAttemptNumber: 1,
      reason: "A disciplina não possui histórico anterior de reprovação ou atraso.",
    };
  }

  const nextAttemptNumber = Math.max(...attempts.map((a) => a.attempt_number)) + 1;
  if (nextAttemptNumber > rules.max_retake_attempts) {
    return {
      eligible: false,
      nextAttemptNumber,
      reason: `Limite máximo de repetições (${rules.max_retake_attempts} tentativas) atingido.`,
    };
  }

  const missingPrereqs = getMissingPrerequisites(
    subjectId,
    prerequisites,
    curriculumSubjects,
    courseRecords,
    rules
  );
  if (missingPrereqs.length > 0) {
    return {
      eligible: false,
      nextAttemptNumber,
      reason: `Pré-requisitos pendentes: ${missingPrereqs.map((m) => m.name).join(", ")}`,
    };
  }

  return { eligible: true, nextAttemptNumber };
}

export function computeStudentAcademicSummary(params: {
  matriculation: StudentCourseMatriculationItem;
  courseName: string;
  curriculumPlan: CurriculumPlanItem | null;
  curriculumSubjects: CurriculumSubjectItem[];
  prerequisites: SubjectPrerequisiteItem[];
  subjectRecords: StudentSubjectRecordItem[];
  progressions: AcademicProgressionItem[];
  rules: AcademicRuleConfig;
  currentPeriodLabel?: string;
}): StudentAcademicSummary {
  const {
    matriculation,
    courseName,
    curriculumPlan,
    curriculumSubjects,
    prerequisites,
    subjectRecords,
    progressions,
    rules,
    currentPeriodLabel = "2026",
  } = params;

  const totalYears = curriculumPlan?.total_years ?? 3;
  const courseRecords = subjectRecords.filter(
    (r) => r.student_id === matriculation.student_id && r.course_id === matriculation.course_id
  );
  const approvedIds = buildApprovedSet(courseRecords);
  const latestMap = getLatestRecordsBySubject(courseRecords);

  const currentYearSubjectMap = new Map<
    string,
    StudentAcademicSummary["currentYearSubjects"][number]
  >();

  for (const cs of curriculumSubjects.filter((s) => s.curricular_year === matriculation.current_year)) {
    const latest = latestMap.get(cs.subject_id);
    currentYearSubjectMap.set(cs.subject_id, {
      subjectId: cs.subject_id,
      subjectName: cs.subject_name,
      curricularYear: cs.curricular_year,
      isMandatory: cs.is_mandatory,
      credits: cs.credits,
      status: latest?.status || "em_curso",
      enrollmentType: latest?.enrollment_type || "regular",
      attemptNumber: latest?.attempt_number || 1,
      finalGrade: latest?.final_grade ?? null,
    });
  }

  for (const r of courseRecords) {
    if (r.status === "em_curso" && !currentYearSubjectMap.has(r.subject_id)) {
      const planMatch = curriculumSubjects.find((s) => s.subject_id === r.subject_id);
      currentYearSubjectMap.set(r.subject_id, {
        subjectId: r.subject_id,
        subjectName: r.subject_name || planMatch?.subject_name || "Disciplina",
        curricularYear: r.curricular_year,
        isMandatory: r.is_mandatory,
        credits: r.credits,
        status: r.status,
        enrollmentType: r.enrollment_type,
        attemptNumber: r.attempt_number,
        finalGrade: r.final_grade,
      });
    }
  }

  const completedSubjects: StudentAcademicSummary["completedSubjects"] = [];
  for (const subjectId of approvedIds) {
    const planMatch = curriculumSubjects.find((s) => s.subject_id === subjectId);
    const approvedRec = [...courseRecords]
      .filter((r) => r.subject_id === subjectId && (r.status === "aprovado" || r.status === "dispensado"))
      .sort((a, b) => b.attempt_number - a.attempt_number)[0];

    completedSubjects.push({
      subjectId,
      subjectName: approvedRec?.subject_name || planMatch?.subject_name || "Disciplina",
      curricularYear: planMatch?.curricular_year || approvedRec?.curricular_year || 1,
      credits: planMatch?.credits ?? approvedRec?.credits ?? 6,
      finalGrade: approvedRec?.final_grade ?? null,
      attempts: courseRecords.filter((r) => r.subject_id === subjectId).length,
      periodLabel: approvedRec?.period_label || "—",
    });
  }

  const carryoverSubjects: StudentAcademicSummary["carryoverSubjects"] = [];
  for (const cs of curriculumSubjects) {
    if (approvedIds.has(cs.subject_id)) continue;
    const subjectAttempts = courseRecords.filter((r) => r.subject_id === cs.subject_id);
    if (subjectAttempts.length === 0) continue;

    const latest = latestMap.get(cs.subject_id);
    const hasFailedHistory = subjectAttempts.some(
      (a) => a.status === "reprovado" || a.status === "em_atraso"
    );

    if (hasFailedHistory) {
      const alreadyActiveInPeriod = subjectAttempts.some(
        (a) => a.period_label === currentPeriodLabel && a.status === "em_curso"
      );
      const retakeCheck = validateRetakeEligibility({
        studentId: matriculation.student_id,
        courseId: matriculation.course_id,
        subjectId: cs.subject_id,
        periodLabel: currentPeriodLabel,
        curriculumSubjects,
        prerequisites,
        subjectRecords: courseRecords,
        rules,
      });

      carryoverSubjects.push({
        subjectId: cs.subject_id,
        subjectName: cs.subject_name,
        originYear: cs.curricular_year,
        credits: cs.credits,
        isMandatory: cs.is_mandatory,
        attempts: subjectAttempts.length,
        maxAttempts: rules.max_retake_attempts,
        latestGrade:
          latest?.final_grade ??
          subjectAttempts.find((a) => a.final_grade !== null)?.final_grade ??
          null,
        canEnrollRetake: retakeCheck.eligible,
        blockedReason: retakeCheck.reason,
        alreadyActiveInPeriod,
      });
    }
  }

  const carryoverIds = new Set(carryoverSubjects.map((c) => c.subjectId));
  const pendingSubjects: StudentAcademicSummary["pendingSubjects"] = [];
  for (const cs of curriculumSubjects) {
    if (approvedIds.has(cs.subject_id)) continue;
    const latest = latestMap.get(cs.subject_id);
    if (latest?.status === "em_curso") {
      pendingSubjects.push({
        subjectId: cs.subject_id,
        subjectName: cs.subject_name,
        curricularYear: cs.curricular_year,
        credits: cs.credits,
        isMandatory: cs.is_mandatory,
        stateLabel:
          latest.enrollment_type === "em_atraso" || latest.enrollment_type === "repeticao"
            ? "Em repetição"
            : "Em curso",
      });
    } else if (!carryoverIds.has(cs.subject_id)) {
      pendingSubjects.push({
        subjectId: cs.subject_id,
        subjectName: cs.subject_name,
        curricularYear: cs.curricular_year,
        credits: cs.credits,
        isMandatory: cs.is_mandatory,
        stateLabel: `${cs.curricular_year}.º ano (por cursar)`,
      });
    }
  }

  let gradeWeightedSum = 0;
  let gradeWeightSum = 0;
  for (const r of latestMap.values()) {
    if (r.final_grade !== null && r.final_grade !== undefined) {
      const w = r.credits > 0 ? r.credits : 1;
      gradeWeightedSum += r.final_grade * w;
      gradeWeightSum += w;
    }
  }
  const generalAverage =
    gradeWeightSum > 0 ? parseFloat((gradeWeightedSum / gradeWeightSum).toFixed(2)) : null;

  const totalCurriculumCredits = curriculumSubjects.reduce(
    (sum, s) => sum + (s.credits > 0 ? s.credits : 6),
    0
  );
  const completedCredits = completedSubjects.reduce(
    (sum, s) => sum + (s.credits > 0 ? s.credits : 6),
    0
  );
  const totalSubjectsCount = curriculumSubjects.length;
  const completedSubjectsCount = completedSubjects.length;

  const courseCompletionPercentage =
    totalCurriculumCredits > 0
      ? Math.min(100, parseFloat(((completedCredits / totalCurriculumCredits) * 100).toFixed(1)))
      : totalSubjectsCount > 0
      ? Math.min(100, parseFloat(((completedSubjectsCount / totalSubjectsCount) * 100).toFixed(1)))
      : 0;

  const fullAttemptHistory = [...courseRecords].sort(
    (a, b) => new Date(b.enrolled_at).getTime() - new Date(a.enrolled_at).getTime()
  );

  return {
    courseId: matriculation.course_id,
    courseName,
    currentYear: matriculation.current_year,
    totalYears,
    matriculationStatus: matriculation.status,
    currentYearSubjects: Array.from(currentYearSubjectMap.values()),
    completedSubjects,
    pendingSubjects,
    carryoverSubjects,
    generalAverage,
    courseCompletionPercentage,
    completedCredits,
    totalCurriculumCredits,
    totalSubjectsCount,
    completedSubjectsCount,
    fullAttemptHistory,
    progressions: [...progressions].sort(
      (a, b) => new Date(b.processed_at).getTime() - new Date(a.processed_at).getTime()
    ),
  };
}
