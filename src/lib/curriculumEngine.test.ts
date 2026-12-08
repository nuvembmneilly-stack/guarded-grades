import { describe, it, expect } from "vitest";
import {
  AcademicRuleConfig,
  CurriculumPlanItem,
  CurriculumSubjectItem,
  DEFAULT_ACADEMIC_RULES,
  StudentCourseMatriculationItem,
  StudentSubjectRecordItem,
  SubjectPrerequisiteItem,
  computeStudentAcademicSummary,
  detectPrerequisiteCycle,
  evaluateGradeStatus,
  evaluateYearProgression,
  getEffectiveAcademicRules,
  planSmartEnrollment,
  validateNoDuplicateEnrollment,
  validateRetakeEligibility,
  validateSubjectCourseIntegrity,
} from "./curriculumEngine";

const COURSE_ID = "course-informatica";
const OTHER_COURSE_ID = "course-direito";
const PLAN_ID = "plan-inf-v1";
const STUDENT_ID = "student-joao";
const MAT_ID = "mat-joao-inf";

const plan: CurriculumPlanItem = {
  id: PLAN_ID,
  course_id: COURSE_ID,
  version: "v1",
  name: "Plano Curricular Informática 2026",
  regime: "anual",
  total_years: 3,
  is_active: true,
};

const makeSubject = (
  id: string,
  name: string,
  year: number,
  options?: { isMandatory?: boolean; credits?: number; courseId?: string; order?: number }
): CurriculumSubjectItem => ({
  id: `cs-${id}`,
  curriculum_plan_id: PLAN_ID,
  subject_id: id,
  subject_name: name,
  course_id: options?.courseId ?? COURSE_ID,
  curricular_year: year,
  semester: 0,
  is_mandatory: options?.isMandatory ?? true,
  credits: options?.credits ?? 6,
  order_index: options?.order ?? 1,
});

const informaticaSubjects: CurriculumSubjectItem[] = [
  makeSubject("mat", "Matemática", 1, { order: 1 }),
  makeSubject("intro", "Introdução à Informática", 1, { order: 2 }),
  makeSubject("prog1", "Programação I", 1, { order: 3 }),
  makeSubject("ing", "Inglês", 1, { isMandatory: false, order: 4 }),
  makeSubject("sd", "Sistemas Digitais", 1, { order: 5 }),
  makeSubject("prog2", "Programação II", 2, { order: 1 }),
  makeSubject("bd", "Base de Dados", 2, { order: 2 }),
  makeSubject("redes", "Redes de Computadores", 2, { order: 3 }),
  makeSubject("so", "Sistemas Operativos", 2, { order: 4 }),
  makeSubject("est", "Estatística", 2, { order: 5 }),
  makeSubject("es", "Engenharia de Software", 3, { order: 1 }),
  makeSubject("seg", "Segurança Informática", 3, { order: 2 }),
  makeSubject("web", "Desenvolvimento Web", 3, { order: 3 }),
  makeSubject("gp", "Gestão de Projetos", 3, { order: 4 }),
];

const prerequisites: SubjectPrerequisiteItem[] = [
  {
    curriculum_plan_id: PLAN_ID,
    subject_id: "prog2",
    prerequisite_subject_id: "prog1",
    requirement_type: "approved",
  },
];

const makeRecord = (
  subjectId: string,
  year: number,
  status: StudentSubjectRecordItem["status"],
  finalGrade: number | null,
  attempt = 1,
  periodLabel = "2026"
): StudentSubjectRecordItem => ({
  id: `rec-${subjectId}-${attempt}-${periodLabel}`,
  matriculation_id: MAT_ID,
  student_id: STUDENT_ID,
  course_id: COURSE_ID,
  subject_id: subjectId,
  subject_name: informaticaSubjects.find((s) => s.subject_id === subjectId)?.subject_name,
  curriculum_plan_id: PLAN_ID,
  period_label: periodLabel,
  curricular_year: year,
  enrollment_type: attempt > 1 ? "repeticao" : "regular",
  status,
  attempt_number: attempt,
  final_grade: finalGrade,
  is_mandatory: informaticaSubjects.find((s) => s.subject_id === subjectId)?.is_mandatory ?? true,
  credits: 6,
  enrolled_at: `2026-0${attempt}-10T10:00:00Z`,
});

describe("Motor Inteligente de Gestão Curricular e Progressão Académica", () => {
  it("associa automaticamente apenas as disciplinas do 1.º ano na matrícula inicial", () => {
    const preview = planSmartEnrollment({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      targetYear: 1,
      periodLabel: "2026",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      existingRecords: [],
      rules: DEFAULT_ACADEMIC_RULES,
    });

    expect(preview.valid).toBe(true);
    expect(preview.subjectsToEnroll).toHaveLength(5);
    expect(preview.subjectsToEnroll.map((s) => s.curriculumSubject.subject_name)).toEqual([
      "Matemática",
      "Introdução à Informática",
      "Programação I",
      "Inglês",
      "Sistemas Digitais",
    ]);
  });

  it("impede associação de disciplina pertencente a outro curso fora do plano", () => {
    const invalidIntegrity = validateSubjectCourseIntegrity(
      COURSE_ID,
      OTHER_COURSE_ID,
      informaticaSubjects,
      "direito-civil"
    );
    expect(invalidIntegrity.valid).toBe(false);
    expect(invalidIntegrity.reason).toContain("outro curso");
  });

  it("impede matrícula duplicada na mesma disciplina e período ou já aprovada", () => {
    const activeRecords = [
      makeRecord("mat", 1, "em_curso", null, 1, "2026"),
      makeRecord("intro", 1, "aprovado", 15, 1, "2025"),
    ];

    const dupActive = validateNoDuplicateEnrollment(activeRecords, STUDENT_ID, COURSE_ID, "mat", "2026");
    expect(dupActive.valid).toBe(false);
    expect(dupActive.reason).toContain("inscrição ativa");

    const dupApproved = validateNoDuplicateEnrollment(activeRecords, STUDENT_ID, COURSE_ID, "intro", "2026");
    expect(dupApproved.valid).toBe(false);
    expect(dupApproved.reason).toContain("aprovação");
  });

  it("deteta ciclos no grafo de pré-requisitos", () => {
    const edges: SubjectPrerequisiteItem[] = [
      { curriculum_plan_id: PLAN_ID, subject_id: "prog2", prerequisite_subject_id: "prog1", requirement_type: "approved" },
      { curriculum_plan_id: PLAN_ID, subject_id: "es", prerequisite_subject_id: "prog2", requirement_type: "approved" },
    ];
    expect(detectPrerequisiteCycle(edges, "prog1", "es")).toBe(true);
    expect(detectPrerequisiteCycle(edges, "es", "bd")).toBe(false);
  });

  it("permite progressão do 1.º para o 2.º ano com Inglês em atraso quando as regras permitem", () => {
    const records: StudentSubjectRecordItem[] = [
      makeRecord("mat", 1, "aprovado", 14),
      makeRecord("intro", 1, "aprovado", 15),
      makeRecord("prog1", 1, "aprovado", 13),
      makeRecord("ing", 1, "reprovado", 7),
      makeRecord("sd", 1, "aprovado", 14),
    ];

    const evalResult = evaluateYearProgression({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      currentYear: 1,
      targetPeriod: "2027",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: records,
      rules: {
        ...DEFAULT_ACADEMIC_RULES,
        max_carryover_subjects: 1,
        allow_carryover: true,
        min_progression_average: 10,
        min_yearly_approval_rate: 60,
        auto_enroll_carryovers: true,
      },
    });

    expect(evalResult.eligibleToAdvance).toBe(true);
    expect(evalResult.decision).toBe("avanca_com_atraso");
    expect(evalResult.toYear).toBe(2);
    expect(evalResult.carryoverBacklog).toHaveLength(1);
    expect(evalResult.carryoverBacklog[0].subject.subject_id).toBe("ing");
    expect(evalResult.subjectsToEnrollNextYear).toHaveLength(6);
    expect(
      evalResult.subjectsToEnrollNextYear.find((s) => s.curriculumSubject.subject_id === "ing")?.enrollmentType
    ).toBe("em_atraso");
  });

  it("retém o estudante quando as regras institucionais proíbem cadeiras em atraso ou bloqueiam obrigatórias", () => {
    const records: StudentSubjectRecordItem[] = [
      makeRecord("mat", 1, "aprovado", 14),
      makeRecord("intro", 1, "aprovado", 15),
      makeRecord("prog1", 1, "reprovado", 7),
      makeRecord("ing", 1, "aprovado", 13),
      makeRecord("sd", 1, "aprovado", 14),
    ];

    const strictCarryoverRule: AcademicRuleConfig = {
      ...DEFAULT_ACADEMIC_RULES,
      allow_carryover: false,
      max_carryover_subjects: 0,
    };

    const retainedA = evaluateYearProgression({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      currentYear: 1,
      targetPeriod: "2027",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: records,
      rules: strictCarryoverRule,
    });

    expect(retainedA.eligibleToAdvance).toBe(false);
    expect(retainedA.decision).toBe("retido");
    expect(retainedA.toYear).toBe(1);

    const mandatoryBlockRule: AcademicRuleConfig = {
      ...DEFAULT_ACADEMIC_RULES,
      allow_carryover: true,
      max_carryover_subjects: 2,
      block_next_year_if_mandatory_failed: true,
    };

    const retainedB = evaluateYearProgression({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      currentYear: 1,
      targetPeriod: "2027",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: records,
      rules: mandatoryBlockRule,
    });

    expect(retainedB.eligibleToAdvance).toBe(false);
    expect(retainedB.decision).toBe("retido");
    expect(retainedB.reasons.some((r) => r.includes("obrigatória"))).toBe(true);
  });

  it("bloqueia disciplina do 2.º ano cujo pré-requisito do 1.º ano esteja reprovado ao avançar com atraso", () => {
    const records: StudentSubjectRecordItem[] = [
      makeRecord("mat", 1, "aprovado", 14),
      makeRecord("intro", 1, "aprovado", 15),
      makeRecord("prog1", 1, "reprovado", 8),
      makeRecord("ing", 1, "aprovado", 14),
      makeRecord("sd", 1, "aprovado", 14),
    ];

    const res = evaluateYearProgression({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      currentYear: 1,
      targetPeriod: "2027",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: records,
      rules: {
        ...DEFAULT_ACADEMIC_RULES,
        max_carryover_subjects: 1,
        enforce_prerequisites: true,
        block_next_year_if_mandatory_failed: false,
      },
    });

    expect(res.eligibleToAdvance).toBe(true);
    expect(res.blockedNextYearSubjects).toHaveLength(1);
    expect(res.blockedNextYearSubjects[0].subject.subject_id).toBe("prog2");
    expect(res.blockedNextYearSubjects[0].reason).toContain("Programação I");
  });

  it("controla repetição até aprovação preservando o histórico completo de tentativas", () => {
    const records: StudentSubjectRecordItem[] = [
      makeRecord("ing", 1, "em_atraso", 7, 1, "2026"),
    ];

    const eligibility = validateRetakeEligibility({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      subjectId: "ing",
      periodLabel: "2027",
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: records,
      rules: DEFAULT_ACADEMIC_RULES,
    });

    expect(eligibility.eligible).toBe(true);
    expect(eligibility.nextAttemptNumber).toBe(2);

    const afterRetakeRecords = [
      ...records,
      makeRecord("ing", 1, "aprovado", 14, 2, "2027"),
    ];

    const matriculation: StudentCourseMatriculationItem = {
      id: MAT_ID,
      student_id: STUDENT_ID,
      course_id: COURSE_ID,
      curriculum_plan_id: PLAN_ID,
      academic_period_id: null,
      current_year: 2,
      status: "ativa",
      enrolled_at: "2026-01-15T10:00:00Z",
    };

    const summary = computeStudentAcademicSummary({
      matriculation,
      courseName: "Informática",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: afterRetakeRecords,
      progressions: [],
      rules: DEFAULT_ACADEMIC_RULES,
      currentPeriodLabel: "2027",
    });

    expect(summary.carryoverSubjects).toHaveLength(0);
    expect(summary.completedSubjectsCount).toBe(1);
    expect(summary.fullAttemptHistory).toHaveLength(2);
    expect(summary.generalAverage).toBe(14);
  });

  it("conclui o curso apenas quando todas as disciplinas e requisitos finais estão aprovados", () => {
    const allApprovedExceptOne = informaticaSubjects
      .filter((s) => s.subject_id !== "web")
      .map((s) => makeRecord(s.subject_id, s.curricular_year, "aprovado", 14));
    allApprovedExceptOne.push(makeRecord("web", 3, "reprovado", 8));

    const blockedGrad = evaluateYearProgression({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      currentYear: 3,
      targetPeriod: "2029",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: allApprovedExceptOne,
      rules: DEFAULT_ACADEMIC_RULES,
    });
    expect(blockedGrad.graduated).toBe(false);
    expect(blockedGrad.decision).toBe("retido");

    const allApproved = informaticaSubjects.map((s) =>
      makeRecord(s.subject_id, s.curricular_year, "aprovado", 15)
    );
    const graduated = evaluateYearProgression({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      currentYear: 3,
      targetPeriod: "2029",
      curriculumPlan: plan,
      curriculumSubjects: informaticaSubjects,
      prerequisites,
      subjectRecords: allApproved,
      rules: DEFAULT_ACADEMIC_RULES,
    });
    expect(graduated.graduated).toBe(true);
    expect(graduated.decision).toBe("concluiu_curso");
    expect(graduated.overallCourseAverage).toBe(15);
  });

  it("seleciona regra específica do curso antes da regra institucional global", () => {
    const globalRule: AcademicRuleConfig = {
      ...DEFAULT_ACADEMIC_RULES,
      name: "Global",
      min_passing_grade: 10,
      max_carryover_subjects: 2,
    };
    const courseRule: AcademicRuleConfig = {
      ...DEFAULT_ACADEMIC_RULES,
      course_id: COURSE_ID,
      name: "Regra Informática",
      min_passing_grade: 12,
      max_carryover_subjects: 1,
    };

    const effective = getEffectiveAcademicRules([globalRule, courseRule], COURSE_ID);
    expect(effective.name).toBe("Regra Informática");
    expect(effective.min_passing_grade).toBe(12);
    expect(evaluateGradeStatus(11, effective)).toBe("reprovado");
    expect(evaluateGradeStatus(12, effective)).toBe("aprovado");
  });
});
