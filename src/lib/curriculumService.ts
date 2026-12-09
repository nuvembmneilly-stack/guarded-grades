import { supabase } from "@/integrations/supabase/client";
import {
    AcademicProgressionItem,
    AcademicRuleConfig,
    CurriculumPlanItem,
    CurriculumSubjectItem,
    DEFAULT_ACADEMIC_RULES,
    ProgressionEvaluationResult,
    SmartEnrollmentPreview,
    StudentAcademicSummary,
    StudentCourseMatriculationItem,
    StudentSubjectRecordItem,
    SubjectPrerequisiteItem,
    computeStudentAcademicSummary,
    detectPrerequisiteCycle,
    evaluateGradeStatus,
    evaluateYearProgression,
    getEffectiveAcademicRules,
    planSmartEnrollment,
    validateRetakeEligibility,
    validateSubjectCourseIntegrity,
} from "./curriculumEngine";

export interface InstitutionRow {
    id: string;
    name: string;
    code: string;
    active: boolean;
    created_at: string;
}

export interface DepartmentRow {
    id: string;
    institution_id: string | null;
    name: string;
    code: string | null;
    description: string | null;
    created_at: string;
}

export interface AcademicPeriodRow {
    id: string;
    institution_id: string | null;
    name: string;
    code: string;
    regime: string;
    start_date: string | null;
    end_date: string | null;
    status: string;
    created_at: string;
}

export interface SchemaStatus {
    ready: boolean;
    missingTables: string[];
    errorMessage?: string;
}

const REQUIRED_TABLES = [
    "institutions",
    "departments",
    "academic_periods",
    "curriculum_plans",
    "curriculum_subjects",
    "subject_prerequisites",
    "academic_rules",
    "student_course_matriculations",
    "student_subject_records",
    "academic_progressions",
] as const;

function isMissingTableError(error: any): boolean {
    if (!error) return false;
    const code = String(error.code || "");
    const msg = String(error.message || "").toLowerCase();
    return (
        code === "42P01" ||
        code === "PGRST205" ||
        msg.includes("does not exist") ||
        msg.includes("could not find the table") ||
        msg.includes("schema cache")
    );
}

export async function checkCurriculumSchemaStatus(): Promise<SchemaStatus> {
    const missing: string[] = [];
    for (const tbl of REQUIRED_TABLES) {
        const { error } = await (supabase as any).from(tbl).select("id").limit(1);
        if (error && isMissingTableError(error)) {
            missing.push(tbl);
        }
    }
    return {
        ready: missing.length === 0,
        missingTables: missing,
    };
}

export async function fetchInstitutions(): Promise<InstitutionRow[]> {
    const { data, error } = await (supabase as any)
        .from("institutions")
        .select("*")
        .order("created_at", { ascending: true });
    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    return data || [];
}

export async function createInstitution(payload: { name: string; code: string }) {
    const { data, error } = await (supabase as any)
        .from("institutions")
        .insert({ name: payload.name.trim(), code: payload.code.trim().toUpperCase(), active: true })
        .select()
        .single();
    if (error) throw error;
    return data as InstitutionRow;
}

export async function fetchDepartments(): Promise<DepartmentRow[]> {
    const { data, error } = await (supabase as any)
        .from("departments")
        .select("*")
        .order("name", { ascending: true });
    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    return data || [];
}

export async function createDepartment(payload: {
    name: string;
    code?: string;
    description?: string;
    institution_id?: string | null;
}) {
    const { data, error } = await (supabase as any)
        .from("departments")
        .insert({
            name: payload.name.trim(),
            code: payload.code?.trim().toUpperCase() || null,
            description: payload.description?.trim() || null,
            institution_id: payload.institution_id || null,
        })
        .select()
        .single();
    if (error) throw error;
    return data as DepartmentRow;
}

export async function fetchAcademicPeriods(): Promise<AcademicPeriodRow[]> {
    const { data, error } = await (supabase as any)
        .from("academic_periods")
        .select("*")
        .order("code", { ascending: false });
    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    return data || [];
}

export async function createAcademicPeriod(payload: {
    name: string;
    code: string;
    regime: string;
    start_date?: string | null;
    end_date?: string | null;
    status?: string;
    institution_id?: string | null;
}) {
    const { data, error } = await (supabase as any)
        .from("academic_periods")
        .insert({
            name: payload.name.trim(),
            code: payload.code.trim(),
            regime: payload.regime || "anual",
            start_date: payload.start_date || null,
            end_date: payload.end_date || null,
            status: payload.status || "active",
            institution_id: payload.institution_id || null,
        })
        .select()
        .single();
    if (error) throw error;
    return data as AcademicPeriodRow;
}

export async function fetchAcademicRules(): Promise<AcademicRuleConfig[]> {
    const { data, error } = await (supabase as any)
        .from("academic_rules")
        .select("*")
        .order("updated_at", { ascending: false });
    if (error) {
        if (isMissingTableError(error)) return [DEFAULT_ACADEMIC_RULES];
        throw error;
    }
    return (data && data.length > 0 ? data : [DEFAULT_ACADEMIC_RULES]) as AcademicRuleConfig[];
}

export async function saveAcademicRule(rule: AcademicRuleConfig): Promise<AcademicRuleConfig> {
    const payload = {
        institution_id: rule.institution_id || null,
        course_id: rule.course_id || null,
        name: rule.name.trim() || "Regulamento Académico",
        max_carryover_subjects: Math.max(0, Number(rule.max_carryover_subjects) || 0),
        min_passing_grade: Math.min(20, Math.max(0, Number(rule.min_passing_grade) || 10)),
        min_progression_average: Math.min(20, Math.max(0, Number(rule.min_progression_average) || 10)),
        min_yearly_approval_rate: Math.min(100, Math.max(0, Number(rule.min_yearly_approval_rate) || 0)),
        allow_carryover: Boolean(rule.allow_carryover),
        block_next_year_if_mandatory_failed: Boolean(rule.block_next_year_if_mandatory_failed),
        enforce_prerequisites: Boolean(rule.enforce_prerequisites),
        max_retake_attempts: Math.max(1, Number(rule.max_retake_attempts) || 1),
        require_all_mandatory_for_graduation: Boolean(rule.require_all_mandatory_for_graduation),
        min_graduation_average: Math.min(20, Math.max(0, Number(rule.min_graduation_average) || 10)),
        auto_enroll_carryovers: Boolean(rule.auto_enroll_carryovers),
        is_active: true,
        updated_at: new Date().toISOString(),
    };

    if (rule.id) {
        const { data, error } = await (supabase as any)
            .from("academic_rules")
            .update(payload)
            .eq("id", rule.id)
            .select()
            .single();
        if (error) throw error;
        return data as AcademicRuleConfig;
    }

    let query = (supabase as any).from("academic_rules").select("id").eq("is_active", true);
    if (payload.course_id) {
        query = query.eq("course_id", payload.course_id);
    } else {
        query = query.is("course_id", null);
    }
    const { data: existing } = await query.maybeSingle();

    if (existing?.id) {
        const { data, error } = await (supabase as any)
            .from("academic_rules")
            .update(payload)
            .eq("id", existing.id)
            .select()
            .single();
        if (error) throw error;
        return data as AcademicRuleConfig;
    }

    const { data, error } = await (supabase as any)
        .from("academic_rules")
        .insert(payload)
        .select()
        .single();
    if (error) throw error;
    return data as AcademicRuleConfig;
}

export async function fetchCourseCurriculumData(courseId: string): Promise<{
    plans: CurriculumPlanItem[];
    activePlan: CurriculumPlanItem | null;
    curriculumSubjects: CurriculumSubjectItem[];
    prerequisites: SubjectPrerequisiteItem[];
    courseSubjects: any[];
    effectiveRules: AcademicRuleConfig;
}> {
    const [{ data: plansData }, { data: subjectsData }, rulesList] = await Promise.all([
        (supabase as any)
            .from("curriculum_plans")
            .select("*")
            .eq("course_id", courseId)
            .order("created_at", { ascending: false }),
        supabase
            .from("subjects")
            .select("*")
            .eq("course_id", courseId)
            .order("name", { ascending: true }),
        fetchAcademicRules(),
    ]);

    const plans = (plansData || []) as CurriculumPlanItem[];
    const activePlan = plans.find((p) => p.is_active) || plans[0] || null;
    const effectiveRules = getEffectiveAcademicRules(rulesList, courseId);

    if (!activePlan) {
        return {
            plans,
            activePlan: null,
            curriculumSubjects: [],
            prerequisites: [],
            courseSubjects: subjectsData || [],
            effectiveRules,
        };
    }

    const [{ data: csRows }, { data: prereqRows }] = await Promise.all([
        (supabase as any)
            .from("curriculum_subjects")
            .select("*")
            .eq("curriculum_plan_id", activePlan.id)
            .order("curricular_year", { ascending: true })
            .order("order_index", { ascending: true }),
        (supabase as any)
            .from("subject_prerequisites")
            .select("*")
            .eq("curriculum_plan_id", activePlan.id),
    ]);

    const subjectIds = [
        ...new Set((csRows || []).map((r: any) => r.subject_id).filter(Boolean)),
    ] as string[];
    const extraSubjectsMap = new Map<string, any>();
    (subjectsData || []).forEach((s: any) => extraSubjectsMap.set(s.id, s));

    const missingIds = subjectIds.filter((id) => !extraSubjectsMap.has(id));
    if (missingIds.length > 0) {
        const { data: extra } = await supabase
            .from("subjects")
            .select("*")
            .in("id", missingIds);
        (extra || []).forEach((s: any) => extraSubjectsMap.set(s.id, s));
    }

    const curriculumSubjects: CurriculumSubjectItem[] = (csRows || []).map((r: any) => {
        const sub = extraSubjectsMap.get(r.subject_id);
        return {
            id: r.id,
            curriculum_plan_id: r.curriculum_plan_id,
            subject_id: r.subject_id,
            subject_name: sub?.name || "Disciplina",
            subject_code: sub?.code || null,
            course_id: sub?.course_id || null,
            curricular_year: Number(r.curricular_year) || 1,
            semester: Number(r.semester) || 0,
            is_mandatory: r.is_mandatory !== false,
            credits: Number(r.credits ?? sub?.credits ?? 6),
            order_index: Number(r.order_index) || 0,
        };
    });

    return {
        plans,
        activePlan,
        curriculumSubjects,
        prerequisites: (prereqRows || []) as SubjectPrerequisiteItem[],
        courseSubjects: subjectsData || [],
        effectiveRules,
    };
}

export async function ensureCurriculumPlan(params: {
    courseId: string;
    name?: string;
    version?: string;
    regime?: string;
    totalYears?: number;
}): Promise<CurriculumPlanItem> {
    const { courseId, name, version = "v1", regime = "anual", totalYears = 3 } = params;

    const { data: existing } = await (supabase as any)
        .from("curriculum_plans")
        .select("*")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .maybeSingle();

    if (existing) {
        if (
            (name && existing.name !== name) ||
            (totalYears && existing.total_years !== totalYears) ||
            (regime && existing.regime !== regime)
        ) {
            const { data: updated, error } = await (supabase as any)
                .from("curriculum_plans")
                .update({
                    name: name || existing.name,
                    total_years: totalYears,
                    regime,
                    updated_at: new Date().toISOString(),
                })
                .eq("id", existing.id)
                .select()
                .single();
            if (error) throw error;
            await supabase
                .from("courses")
                .update({ duration_years: totalYears, regime } as any)
                .eq("id", courseId);
            return updated as CurriculumPlanItem;
        }
        return existing as CurriculumPlanItem;
    }

    const { data: created, error } = await (supabase as any)
        .from("curriculum_plans")
        .insert({
            course_id: courseId,
            version,
            name: name || "Plano Curricular Padrão",
            regime,
            total_years: totalYears,
            is_active: true,
        })
        .select()
        .single();
    if (error) throw error;

    await supabase
        .from("courses")
        .update({ duration_years: totalYears, regime } as any)
        .eq("id", courseId);

    return created as CurriculumPlanItem;
}

export async function assignSubjectToCurriculumPlan(params: {
    courseId: string;
    planId: string;
    subjectId: string;
    curricularYear: number;
    semester?: number;
    isMandatory?: boolean;
    credits?: number;
    orderIndex?: number;
}) {
    const {
        courseId,
        planId,
        subjectId,
        curricularYear,
        semester = 0,
        isMandatory = true,
        credits = 6,
        orderIndex = 0,
    } = params;

    const { data: sub } = await supabase
        .from("subjects")
        .select("id, course_id")
        .eq("id", subjectId)
        .single();

    if (!sub) throw new Error("Disciplina não encontrada.");

    const integrity = validateSubjectCourseIntegrity(courseId, sub.course_id, [], subjectId);
    if (!integrity.valid) {
        throw new Error(integrity.reason);
    }

    if (!sub.course_id) {
        await supabase.from("subjects").update({ course_id: courseId }).eq("id", subjectId);
    }

    const { data, error } = await (supabase as any)
        .from("curriculum_subjects")
        .upsert(
            {
                curriculum_plan_id: planId,
                subject_id: subjectId,
                curricular_year: curricularYear,
                semester,
                is_mandatory: isMandatory,
                credits,
                order_index: orderIndex,
            },
            { onConflict: "curriculum_plan_id,subject_id" }
        )
        .select()
        .single();

    if (error) throw error;
    return data;
}

export async function createAndAssignSubjectToPlan(params: {
    courseId: string;
    planId: string;
    name: string;
    description?: string;
    curricularYear: number;
    semester?: number;
    isMandatory?: boolean;
    credits?: number;
    professorId?: string | null;
}) {
    const { data: subject, error: subErr } = await supabase
        .from("subjects")
        .insert({
            name: params.name.trim(),
            description: params.description?.trim() || null,
            course_id: params.courseId,
            professor_id: params.professorId || null,
            credits: params.credits ?? 6,
        } as any)
        .select()
        .single();

    if (subErr || !subject) throw subErr || new Error("Erro ao criar disciplina.");

    return assignSubjectToCurriculumPlan({
        courseId: params.courseId,
        planId: params.planId,
        subjectId: subject.id,
        curricularYear: params.curricularYear,
        semester: params.semester ?? 0,
        isMandatory: params.isMandatory ?? true,
        credits: params.credits ?? 6,
    });
}

export async function removeSubjectFromCurriculumPlan(curriculumSubjectId: string) {
    const { error } = await (supabase as any)
        .from("curriculum_subjects")
        .delete()
        .eq("id", curriculumSubjectId);
    if (error) throw error;
}

export async function addSubjectPrerequisite(params: {
    planId: string;
    subjectId: string;
    prerequisiteSubjectId: string;
    requirementType?: "approved" | "completed_frequency";
    existingPrerequisites: SubjectPrerequisiteItem[];
}) {
    if (
        detectPrerequisiteCycle(
            params.existingPrerequisites,
            params.subjectId,
            params.prerequisiteSubjectId
        )
    ) {
        throw new Error(
            "Dependência circular detetada: este pré-requisito criaria um ciclo entre disciplinas."
        );
    }

    const { data, error } = await (supabase as any)
        .from("subject_prerequisites")
        .insert({
            curriculum_plan_id: params.planId,
            subject_id: params.subjectId,
            prerequisite_subject_id: params.prerequisiteSubjectId,
            requirement_type: params.requirementType || "approved",
        })
        .select()
        .single();

    if (error) throw error;
    return data;
}

export async function removeSubjectPrerequisite(prerequisiteId: string) {
    const { error } = await (supabase as any)
        .from("subject_prerequisites")
        .delete()
        .eq("id", prerequisiteId);
    if (error) throw error;
}

export async function seedInformaticaSampleCourse(userId?: string): Promise<string> {
    const { data: existingCourse } = await supabase
        .from("courses")
        .select("id")
        .ilike("name", "Informática")
        .maybeSingle();

    let courseId = existingCourse?.id;
    if (!courseId) {
        const { data: created, error } = await supabase
            .from("courses")
            .insert({
                name: "Informática",
                description: "Licenciatura em Informática — Plano curricular estruturado de 3 anos.",
                code: "INF-LIC",
                duration_years: 3,
                regime: "anual",
                total_credits: 180,
                created_by: userId || null,
            } as any)
            .select()
            .single();
        if (error) throw error;
        courseId = created.id;
    }

    const plan = await ensureCurriculumPlan({
        courseId,
        name: "Plano Curricular de Informática (3 Anos)",
        regime: "anual",
        totalYears: 3,
    });

    const sampleStructure: {
        year: number;
        name: string;
        mandatory: boolean;
        credits: number;
        order: number;
    }[] = [
            { year: 1, name: "Matemática", mandatory: true, credits: 6, order: 1 },
            { year: 1, name: "Introdução à Informática", mandatory: true, credits: 6, order: 2 },
            { year: 1, name: "Programação I", mandatory: true, credits: 6, order: 3 },
            { year: 1, name: "Inglês", mandatory: false, credits: 4, order: 4 },
            { year: 1, name: "Sistemas Digitais", mandatory: true, credits: 6, order: 5 },
            { year: 2, name: "Programação II", mandatory: true, credits: 6, order: 1 },
            { year: 2, name: "Base de Dados", mandatory: true, credits: 6, order: 2 },
            { year: 2, name: "Redes de Computadores", mandatory: true, credits: 6, order: 3 },
            { year: 2, name: "Sistemas Operativos", mandatory: true, credits: 6, order: 4 },
            { year: 2, name: "Estatística", mandatory: true, credits: 6, order: 5 },
            { year: 3, name: "Engenharia de Software", mandatory: true, credits: 6, order: 1 },
            { year: 3, name: "Segurança Informática", mandatory: true, credits: 6, order: 2 },
            { year: 3, name: "Desenvolvimento Web", mandatory: true, credits: 6, order: 3 },
            { year: 3, name: "Gestão de Projetos", mandatory: true, credits: 6, order: 4 },
        ];

    const { data: existingCourseSubjects } = await supabase
        .from("subjects")
        .select("id, name")
        .eq("course_id", courseId);

    const subByName = new Map<string, string>();
    (existingCourseSubjects || []).forEach((s: any) =>
        subByName.set(s.name.toLowerCase(), s.id)
    );

    for (const item of sampleStructure) {
        let subjectId = subByName.get(item.name.toLowerCase());
        if (!subjectId) {
            const { data: newSub, error } = await supabase
                .from("subjects")
                .insert({
                    name: item.name,
                    description: `${item.year}.º Ano do curso de Informática`,
                    course_id: courseId,
                    credits: item.credits,
                } as any)
                .select()
                .single();
            if (error) throw error;
            subjectId = newSub.id;
            subByName.set(item.name.toLowerCase(), subjectId);
        }

        await assignSubjectToCurriculumPlan({
            courseId,
            planId: plan.id,
            subjectId,
            curricularYear: item.year,
            isMandatory: item.mandatory,
            credits: item.credits,
            orderIndex: item.order,
        });
    }

    const prog1Id = subByName.get("programação i");
    const prog2Id = subByName.get("programação ii");
    if (prog1Id && prog2Id) {
        await (supabase as any)
            .from("subject_prerequisites")
            .upsert(
                {
                    curriculum_plan_id: plan.id,
                    subject_id: prog2Id,
                    prerequisite_subject_id: prog1Id,
                    requirement_type: "approved",
                },
                { onConflict: "curriculum_plan_id,subject_id,prerequisite_subject_id" }
            );
    }

    return courseId;
}

export async function fetchStudentRecordsForCourse(
    studentId: string,
    courseId: string
): Promise<{
    matriculation: StudentCourseMatriculationItem | null;
    records: StudentSubjectRecordItem[];
    progressions: AcademicProgressionItem[];
}> {
    const [{ data: mat }, { data: rec }, { data: prog }] = await Promise.all([
        (supabase as any)
            .from("student_course_matriculations")
            .select("*")
            .eq("student_id", studentId)
            .eq("course_id", courseId)
            .maybeSingle(),
        (supabase as any)
            .from("student_subject_records")
            .select("*")
            .eq("student_id", studentId)
            .eq("course_id", courseId)
            .order("enrolled_at", { ascending: false }),
        (supabase as any)
            .from("academic_progressions")
            .select("*")
            .eq("student_id", studentId)
            .eq("course_id", courseId)
            .order("processed_at", { ascending: false }),
    ]);

    return {
        matriculation: (mat || null) as StudentCourseMatriculationItem | null,
        records: (rec || []) as StudentSubjectRecordItem[],
        progressions: (prog || []) as AcademicProgressionItem[],
    };
}

export async function previewSmartEnrollment(params: {
    studentId: string;
    courseId: string;
    targetYear?: number;
    periodLabel?: string;
}): Promise<SmartEnrollmentPreview> {
    const { studentId, courseId, targetYear = 1, periodLabel = "2026" } = params;
    const [curriculumData, studentData] = await Promise.all([
        fetchCourseCurriculumData(courseId),
        fetchStudentRecordsForCourse(studentId, courseId),
    ]);

    return planSmartEnrollment({
        studentId,
        courseId,
        targetYear,
        periodLabel,
        curriculumPlan: curriculumData.activePlan,
        curriculumSubjects: curriculumData.curriculumSubjects,
        prerequisites: curriculumData.prerequisites,
        existingRecords: studentData.records,
        rules: curriculumData.effectiveRules,
    });
}

export async function executeSmartEnrollment(params: {
    studentId: string;
    courseId: string;
    targetYear?: number;
    periodLabel?: string;
    academicPeriodId?: string | null;
}): Promise<{
    enrolledCount: number;
    matriculation: StudentCourseMatriculationItem;
    preview: SmartEnrollmentPreview;
}> {
    const {
        studentId,
        courseId,
        targetYear = 1,
        periodLabel = "2026",
        academicPeriodId = null,
    } = params;

    const [curriculumData, studentData] = await Promise.all([
        fetchCourseCurriculumData(courseId),
        fetchStudentRecordsForCourse(studentId, courseId),
    ]);

    const preview = planSmartEnrollment({
        studentId,
        courseId,
        targetYear,
        periodLabel,
        curriculumPlan: curriculumData.activePlan,
        curriculumSubjects: curriculumData.curriculumSubjects,
        prerequisites: curriculumData.prerequisites,
        existingRecords: studentData.records,
        rules: curriculumData.effectiveRules,
    });

    if (!preview.valid) {
        throw new Error(preview.errors.join(" "));
    }

    let matriculation = studentData.matriculation;
    if (!matriculation) {
        const { data: createdMat, error: matErr } = await (supabase as any)
            .from("student_course_matriculations")
            .insert({
                student_id: studentId,
                course_id: courseId,
                curriculum_plan_id: curriculumData.activePlan?.id || null,
                academic_period_id: academicPeriodId,
                current_year: targetYear,
                status: "ativa",
            })
            .select()
            .single();
        if (matErr) throw matErr;
        matriculation = createdMat as StudentCourseMatriculationItem;

        try {
            await (supabase as any)
                .from("course_enrollments")
                .upsert(
                    { student_id: studentId, course_id: courseId },
                    { onConflict: "student_id,course_id" }
                );
        } catch { }
    } else if (matriculation.current_year !== targetYear) {
        const { data: updatedMat, error: updErr } = await (supabase as any)
            .from("student_course_matriculations")
            .update({
                current_year: targetYear,
                curriculum_plan_id: curriculumData.activePlan?.id || matriculation.curriculum_plan_id,
                updated_at: new Date().toISOString(),
            })
            .eq("id", matriculation.id)
            .select()
            .single();
        if (!updErr && updatedMat) matriculation = updatedMat;
    }

    let enrolledCount = 0;
    if (preview.subjectsToEnroll.length > 0) {
        const recordsToInsert = preview.subjectsToEnroll.map((planned) => ({
            matriculation_id: matriculation!.id,
            student_id: studentId,
            course_id: courseId,
            subject_id: planned.curriculumSubject.subject_id,
            curriculum_plan_id: curriculumData.activePlan?.id || null,
            academic_period_id: academicPeriodId,
            period_label: periodLabel,
            curricular_year: planned.curriculumSubject.curricular_year,
            enrollment_type: planned.enrollmentType,
            status: "em_curso",
            attempt_number: planned.attemptNumber,
            is_mandatory: planned.curriculumSubject.is_mandatory,
            credits: planned.curriculumSubject.credits,
        }));

        const { error: recErr } = await (supabase as any)
            .from("student_subject_records")
            .insert(recordsToInsert);
        if (recErr) throw recErr;
        enrolledCount = recordsToInsert.length;

        const legacyEnrollRows = preview.subjectsToEnroll.map((p) => ({
            student_id: studentId,
            subject_id: p.curriculumSubject.subject_id,
        }));
        try {
            await (supabase as any)
                .from("enrollments")
                .upsert(legacyEnrollRows, { onConflict: "student_id,subject_id" });
        } catch { }
    }

    try {
        await (supabase as any).from("notifications").insert({
            user_id: studentId,
            title: "Matrícula Curricular Realizada",
            message: `Foste matriculado(a) no ${targetYear}.º ano (${periodLabel}) com ${enrolledCount} disciplina(s) associada(s) automaticamente.`,
            link: "/student/history",
        });
    } catch { }

    return {
        enrolledCount,
        matriculation: matriculation!,
        preview,
    };
}

export async function syncStudentGradesToCurriculum(studentId: string, courseId: string) {
    const [curriculumData, studentData] = await Promise.all([
        fetchCourseCurriculumData(courseId),
        fetchStudentRecordsForCourse(studentId, courseId),
    ]);

    const subjectIds = studentData.records.map((r) => r.subject_id);
    if (subjectIds.length === 0) return;

    const { data: grades } = await (supabase as any)
        .from("grades")
        .select("*")
        .eq("student_id", studentId)
        .in("subject_id", subjectIds);

    if (!grades || grades.length === 0) return;

    const latestBySubject = new Map<string, StudentSubjectRecordItem>();
    for (const r of studentData.records) {
        const cur = latestBySubject.get(r.subject_id);
        if (!cur || r.attempt_number > cur.attempt_number) {
            latestBySubject.set(r.subject_id, r);
        }
    }

    for (const g of grades) {
        const rec = latestBySubject.get(g.subject_id);
        if (!rec) continue;
        if (g.final_score === null || g.final_score === undefined) continue;

        const computedStatus = evaluateGradeStatus(Number(g.final_score), curriculumData.effectiveRules);
        if (rec.status === "em_curso" || rec.final_grade !== Number(g.final_score)) {
            await (supabase as any)
                .from("student_subject_records")
                .update({
                    frequency_score: g.frequency_score ?? null,
                    exam_score: g.exam_score ?? null,
                    retake_score: g.retake_score ?? null,
                    final_grade: Number(g.final_score),
                    status: computedStatus,
                    completed_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                })
                .eq("id", rec.id);
        }
    }
}

export async function evaluateStudentYearProgressionFromDB(params: {
    studentId: string;
    courseId: string;
    targetPeriod: string;
}): Promise<{
    matriculation: StudentCourseMatriculationItem | null;
    evaluation: ProgressionEvaluationResult;
    rules: AcademicRuleConfig;
}> {
    const { studentId, courseId, targetPeriod } = params;
    await syncStudentGradesToCurriculum(studentId, courseId);

    const [curriculumData, studentData] = await Promise.all([
        fetchCourseCurriculumData(courseId),
        fetchStudentRecordsForCourse(studentId, courseId),
    ]);

    const currentYear = studentData.matriculation?.current_year ?? 1;
    const evaluation = evaluateYearProgression({
        studentId,
        courseId,
        currentYear,
        targetPeriod,
        curriculumPlan: curriculumData.activePlan,
        curriculumSubjects: curriculumData.curriculumSubjects,
        prerequisites: curriculumData.prerequisites,
        subjectRecords: studentData.records,
        rules: curriculumData.effectiveRules,
    });

    return {
        matriculation: studentData.matriculation,
        evaluation,
        rules: curriculumData.effectiveRules,
    };
}

export async function executeStudentYearProgression(params: {
    studentId: string;
    courseId: string;
    fromPeriod: string;
    toPeriod: string;
    processedBy?: string;
}): Promise<ProgressionEvaluationResult> {
    const { studentId, courseId, fromPeriod, toPeriod, processedBy } = params;

    const { matriculation, evaluation, rules } = await evaluateStudentYearProgressionFromDB({
        studentId,
        courseId,
        targetPeriod: toPeriod,
    });

    if (!matriculation) {
        throw new Error("Estudante não possui matrícula curricular ativa neste curso.");
    }

    if (!evaluation.canProcess) {
        throw new Error(evaluation.reasons[0] || "Ainda existem disciplinas por avaliar neste ano.");
    }

    if (evaluation.failedInYear.length > 0) {
        const failedIds = evaluation.failedInYear.map((f) => f.subject_id);
        await (supabase as any)
            .from("student_subject_records")
            .update({
                status: "em_atraso",
                updated_at: new Date().toISOString(),
            })
            .eq("matriculation_id", matriculation.id)
            .eq("status", "reprovado")
            .in("subject_id", failedIds);
    }

    await (supabase as any).from("academic_progressions").insert({
        matriculation_id: matriculation.id,
        student_id: studentId,
        course_id: courseId,
        from_year: evaluation.fromYear,
        to_year: evaluation.toYear,
        academic_period_from: fromPeriod,
        academic_period_to: toPeriod,
        decision: evaluation.decision,
        average_grade: evaluation.averageGrade,
        approved_subjects_count: evaluation.approvedInYear.length,
        failed_subjects_count: evaluation.failedInYear.length,
        carryover_subject_ids: evaluation.carryoverBacklog.map((c) => c.subject.subject_id),
        rule_snapshot: rules,
        reasons: evaluation.reasons,
        processed_by: processedBy || null,
    });

    if (evaluation.graduated) {
        await (supabase as any)
            .from("student_course_matriculations")
            .update({
                status: "concluida",
                completed_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            })
            .eq("id", matriculation.id);
    } else if (evaluation.eligibleToAdvance) {
        await (supabase as any)
            .from("student_course_matriculations")
            .update({
                current_year: evaluation.toYear,
                updated_at: new Date().toISOString(),
            })
            .eq("id", matriculation.id);

        if (evaluation.subjectsToEnrollNextYear.length > 0) {
            const nextRecords = evaluation.subjectsToEnrollNextYear.map((p) => ({
                matriculation_id: matriculation.id,
                student_id: studentId,
                course_id: courseId,
                subject_id: p.curriculumSubject.subject_id,
                curriculum_plan_id: matriculation.curriculum_plan_id,
                period_label: toPeriod,
                curricular_year: p.curriculumSubject.curricular_year,
                enrollment_type: p.enrollmentType,
                status: "em_curso",
                attempt_number: p.attemptNumber,
                is_mandatory: p.curriculumSubject.is_mandatory,
                credits: p.curriculumSubject.credits,
            }));

            await (supabase as any).from("student_subject_records").insert(nextRecords);

            const enrollRows = evaluation.subjectsToEnrollNextYear.map((p) => ({
                student_id: studentId,
                subject_id: p.curriculumSubject.subject_id,
            }));
            try {
                await (supabase as any)
                    .from("enrollments")
                    .upsert(enrollRows, { onConflict: "student_id,subject_id" });
            } catch { }
        }
    }

    const title = evaluation.graduated
        ? "Curso Concluído com Sucesso!"
        : evaluation.eligibleToAdvance
            ? `Progressão para o ${evaluation.toYear}.º Ano`
            : "Resultado da Avaliação Anual (Retenção)";

    try {
        await (supabase as any).from("notifications").insert({
            user_id: studentId,
            title,
            message: evaluation.reasons[0] || "A tua situação académica foi atualizada.",
            link: "/student/history",
        });
    } catch { }

    return evaluation;
}

export async function enrollStudentInRetakeSubject(params: {
    studentId: string;
    courseId: string;
    subjectId: string;
    periodLabel: string;
}) {
    const { studentId, courseId, subjectId, periodLabel } = params;

    const [curriculumData, studentData] = await Promise.all([
        fetchCourseCurriculumData(courseId),
        fetchStudentRecordsForCourse(studentId, courseId),
    ]);

    if (!studentData.matriculation) {
        throw new Error("Matrícula no curso não encontrada.");
    }

    const check = validateRetakeEligibility({
        studentId,
        courseId,
        subjectId,
        periodLabel,
        curriculumSubjects: curriculumData.curriculumSubjects,
        prerequisites: curriculumData.prerequisites,
        subjectRecords: studentData.records,
        rules: curriculumData.effectiveRules,
    });

    if (!check.eligible) {
        throw new Error(check.reason || "Não é possível inscrever para repetição desta disciplina.");
    }

    const planSub = curriculumData.curriculumSubjects.find((cs) => cs.subject_id === subjectId);

    const { error } = await (supabase as any).from("student_subject_records").insert({
        matriculation_id: studentData.matriculation.id,
        student_id: studentId,
        course_id: courseId,
        subject_id: subjectId,
        curriculum_plan_id: curriculumData.activePlan?.id || null,
        period_label: periodLabel,
        curricular_year: planSub?.curricular_year || studentData.matriculation.current_year,
        enrollment_type: "repeticao",
        status: "em_curso",
        attempt_number: check.nextAttemptNumber,
        is_mandatory: planSub?.is_mandatory ?? true,
        credits: planSub?.credits ?? 6,
    });

    if (error) throw error;

    try {
        await (supabase as any)
            .from("enrollments")
            .upsert(
                { student_id: studentId, subject_id: subjectId },
                { onConflict: "student_id,subject_id" }
            );
    } catch { }
}

export async function fetchStudentAcademicOverviews(
    studentId: string
): Promise<StudentAcademicSummary[]> {
    const { data: matriculations, error } = await (supabase as any)
        .from("student_course_matriculations")
        .select("*")
        .eq("student_id", studentId)
        .order("enrolled_at", { ascending: false });

    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    if (!matriculations || matriculations.length === 0) return [];

    const courseIds = [...new Set(matriculations.map((m: any) => m.course_id))] as string[];
    const { data: coursesData } = await supabase
        .from("courses")
        .select("id, name")
        .in("id", courseIds);
    const courseNameMap = new Map((coursesData || []).map((c: any) => [c.id, c.name]));

    const periods = await fetchAcademicPeriods();
    const activePeriodCode = periods.find((p) => p.status === "active")?.code || "2026";

    const summaries: StudentAcademicSummary[] = [];

    for (const mat of matriculations as StudentCourseMatriculationItem[]) {
        await syncStudentGradesToCurriculum(studentId, mat.course_id).catch(() => undefined);

        const [curriculumData, studentData] = await Promise.all([
            fetchCourseCurriculumData(mat.course_id),
            fetchStudentRecordsForCourse(studentId, mat.course_id),
        ]);

        const subjectNameMap = new Map(
            curriculumData.curriculumSubjects.map((cs) => [cs.subject_id, cs.subject_name])
        );

        const enrichedRecords: StudentSubjectRecordItem[] = studentData.records.map((r) => ({
            ...r,
            subject_name: subjectNameMap.get(r.subject_id) || "Disciplina",
        }));

        const summary = computeStudentAcademicSummary({
            matriculation: mat,
            courseName: courseNameMap.get(mat.course_id) || "Curso",
            curriculumPlan: curriculumData.activePlan,
            curriculumSubjects: curriculumData.curriculumSubjects,
            prerequisites: curriculumData.prerequisites,
            subjectRecords: enrichedRecords,
            progressions: studentData.progressions,
            rules: curriculumData.effectiveRules,
            currentPeriodLabel: activePeriodCode,
        });

        summaries.push(summary);
    }

    return summaries;
}

export async function fetchCourseMatriculatedStudents(courseId: string) {
    const { data: mats, error } = await (supabase as any)
        .from("student_course_matriculations")
        .select("*")
        .eq("course_id", courseId)
        .order("current_year", { ascending: true });

    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    if (!mats?.length) return [];

    const studentIds = mats.map((m: any) => m.student_id);
    const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", studentIds);

    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
    return mats.map((m: any) => ({
        ...m,
        studentName: profileMap.get(m.student_id)?.full_name || "Estudante",
        studentEmail: profileMap.get(m.student_id)?.email || "—",
    }));
}

