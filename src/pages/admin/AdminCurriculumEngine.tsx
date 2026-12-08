import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  GitBranch,
  GraduationCap,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  Scale,
  Settings2,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  AcademicRuleConfig,
  DEFAULT_ACADEMIC_RULES,
  ProgressionEvaluationResult,
} from "@/lib/curriculumEngine";
import {
  addSubjectPrerequisite,
  assignSubjectToCurriculumPlan,
  checkCurriculumSchemaStatus,
  createAcademicPeriod,
  createAndAssignSubjectToPlan,
  createDepartment,
  createInstitution,
  ensureCurriculumPlan,
  evaluateStudentYearProgressionFromDB,
  executeSmartEnrollment,
  executeStudentYearProgression,
  fetchAcademicPeriods,
  fetchAcademicRules,
  fetchCourseCurriculumData,
  fetchCourseMatriculatedStudents,
  fetchDepartments,
  fetchInstitutions,
  previewSmartEnrollment,
  removeSubjectFromCurriculumPlan,
  removeSubjectPrerequisite,
  saveAcademicRule,
  seedInformaticaSampleCourse,
} from "@/lib/curriculumService";

export default function AdminCurriculumEngine() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCourse = searchParams.get("course") || "";

  const [selectedCourseId, setSelectedCourseId] = useState<string>(initialCourse);
  const [activeTab, setActiveTab] = useState("curriculum");

  // Plan edit state
  const [planName, setPlanName] = useState("Plano Curricular Padrão");
  const [planRegime, setPlanRegime] = useState("anual");
  const [planYears, setPlanYears] = useState(3);

  // Add subject modal
  const [addSubOpen, setAddSubOpen] = useState(false);
  const [targetYearForSub, setTargetYearForSub] = useState(1);
  const [subMode, setSubMode] = useState<"new" | "existing">("new");
  const [existingSubId, setExistingSubId] = useState("");
  const [newSubName, setNewSubName] = useState("");
  const [newSubCredits, setNewSubCredits] = useState(6);
  const [newSubMandatory, setNewSubMandatory] = useState(true);
  const [newSubProfessorId, setNewSubProfessorId] = useState("none");

  // Add prerequisite modal
  const [prereqOpen, setPrereqOpen] = useState(false);
  const [prereqTargetSubId, setPrereqTargetSubId] = useState("");
  const [prereqReqSubId, setPrereqReqSubId] = useState("");
  const [prereqReqType, setPrereqReqType] = useState<"approved" | "completed_frequency">("approved");

  // Academic rules state
  const [ruleScope, setRuleScope] = useState<"global" | "course">("course");
  const [ruleForm, setRuleForm] = useState<AcademicRuleConfig>(DEFAULT_ACADEMIC_RULES);

  // Smart enrollment state
  const [enrollStudentId, setEnrollStudentId] = useState("");
  const [enrollYear, setEnrollYear] = useState(1);
  const [enrollPeriod, setEnrollPeriod] = useState("2026");

  // Progression evaluation state
  const [progStudentId, setProgStudentId] = useState("");
  const [progFromPeriod, setProgFromPeriod] = useState("2026");
  const [progToPeriod, setProgToPeriod] = useState("2027");
  const [progEval, setProgEval] = useState<{
    matriculation: any;
    evaluation: ProgressionEvaluationResult;
    rules: AcademicRuleConfig;
  } | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  // Organization (Future-ready) inputs
  const [instName, setInstName] = useState("");
  const [instCode, setInstCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [periodName, setPeriodName] = useState("");
  const [periodCode, setPeriodCode] = useState("");
  const [periodRegime, setPeriodRegime] = useState("anual");

  // Queries
  const { data: schemaStatus } = useQuery({
    queryKey: ["curriculum-schema-status"],
    queryFn: checkCurriculumSchemaStatus,
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["admin-courses-engine"],
    queryFn: async () => {
      const { data } = await supabase.from("courses").select("*").order("name");
      return data || [];
    },
  });

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      const match = initialCourse && courses.some((c: any) => c.id === initialCourse);
      setSelectedCourseId(match ? initialCourse : courses[0].id);
    }
  }, [courses, initialCourse, selectedCourseId]);

  const { data: allSubjects = [] } = useQuery({
    queryKey: ["admin-all-subjects-engine"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("*").order("name");
      return data || [];
    },
  });

  const { data: professors = [] } = useQuery({
    queryKey: ["admin-professors-engine"],
    queryFn: async () => {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "professor");
      if (!roles?.length) return [];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", roles.map((r) => r.user_id));
      return profiles || [];
    },
  });

  const { data: students = [] } = useQuery({
    queryKey: ["admin-students-engine"],
    queryFn: async () => {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "student");
      if (!roles?.length) return [];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", roles.map((r) => r.user_id))
        .order("full_name");
      return profiles || [];
    },
  });

  const { data: courseCurriculum, isLoading: loadingCurriculum } = useQuery({
    queryKey: ["course-curriculum-data", selectedCourseId],
    queryFn: () => fetchCourseCurriculumData(selectedCourseId),
    enabled: !!selectedCourseId && schemaStatus?.ready !== false,
  });

  const { data: allRules = [] } = useQuery({
    queryKey: ["academic-rules-all"],
    queryFn: fetchAcademicRules,
    enabled: schemaStatus?.ready !== false,
  });

  const { data: courseMatriculations = [] } = useQuery({
    queryKey: ["course-matriculated-students", selectedCourseId],
    queryFn: () => fetchCourseMatriculatedStudents(selectedCourseId),
    enabled: !!selectedCourseId && schemaStatus?.ready !== false,
  });

  const { data: institutions = [] } = useQuery({
    queryKey: ["academic-institutions"],
    queryFn: fetchInstitutions,
    enabled: schemaStatus?.ready !== false,
  });

  const { data: departments = [] } = useQuery({
    queryKey: ["academic-departments"],
    queryFn: fetchDepartments,
    enabled: schemaStatus?.ready !== false,
  });

  const { data: periods = [] } = useQuery({
    queryKey: ["academic-periods"],
    queryFn: fetchAcademicPeriods,
    enabled: schemaStatus?.ready !== false,
  });

  useEffect(() => {
    const activePeriod = periods.find((p) => p.status === "active");
    if (activePeriod?.code) {
      setEnrollPeriod(activePeriod.code);
      setProgFromPeriod(activePeriod.code);
      const nextNum = parseInt(activePeriod.code, 10);
      if (!isNaN(nextNum)) setProgToPeriod(String(nextNum + 1));
    }
  }, [periods]);

  useEffect(() => {
    if (courseCurriculum?.activePlan) {
      setPlanName(courseCurriculum.activePlan.name);
      setPlanRegime(courseCurriculum.activePlan.regime || "anual");
      setPlanYears(courseCurriculum.activePlan.total_years || 3);
    } else {
      const course = courses.find((c: any) => c.id === selectedCourseId) as any;
      setPlanName(course ? `Plano Curricular — ${course.name}` : "Plano Curricular Padrão");
      setPlanRegime(course?.regime || "anual");
      setPlanYears(course?.duration_years || 3);
    }
  }, [courseCurriculum, courses, selectedCourseId]);

  useEffect(() => {
    if (ruleScope === "global") {
      const globalRule = allRules.find((r) => !r.course_id) || DEFAULT_ACADEMIC_RULES;
      setRuleForm({ ...DEFAULT_ACADEMIC_RULES, ...globalRule, course_id: null });
    } else {
      const courseRule = allRules.find((r) => r.course_id === selectedCourseId);
      const globalRule = allRules.find((r) => !r.course_id) || DEFAULT_ACADEMIC_RULES;
      if (courseRule) {
        setRuleForm({ ...DEFAULT_ACADEMIC_RULES, ...courseRule });
      } else {
        setRuleForm({
          ...DEFAULT_ACADEMIC_RULES,
          ...globalRule,
          id: undefined,
          course_id: selectedCourseId || null,
          name: `Regra Específica do Curso`,
        });
      }
    }
  }, [allRules, ruleScope, selectedCourseId]);

  const { data: enrollPreview } = useQuery({
    queryKey: ["smart-enroll-preview", enrollStudentId, selectedCourseId, enrollYear, enrollPeriod],
    queryFn: () =>
      previewSmartEnrollment({
        studentId: enrollStudentId,
        courseId: selectedCourseId,
        targetYear: enrollYear,
        periodLabel: enrollPeriod,
      }),
    enabled: !!enrollStudentId && !!selectedCourseId && schemaStatus?.ready === true,
  });

  const invalidateCurriculumQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["course-curriculum-data"] });
    queryClient.invalidateQueries({ queryKey: ["admin-all-subjects-engine"] });
    queryClient.invalidateQueries({ queryKey: ["admin-courses-engine"] });
    queryClient.invalidateQueries({ queryKey: ["admin-subjects"] });
    queryClient.invalidateQueries({ queryKey: ["course-matriculated-students"] });
    queryClient.invalidateQueries({ queryKey: ["smart-enroll-preview"] });
  };

  // Mutations
  const seedMutation = useMutation({
    mutationFn: () => seedInformaticaSampleCourse(user?.id),
    onSuccess: (createdCourseId) => {
      invalidateCurriculumQueries();
      setSelectedCourseId(createdCourseId);
      setSearchParams({ course: createdCourseId });
      toast.success("Estrutura modelo de Informática (1.º, 2.º e 3.º Ano) criada com sucesso!");
    },
    onError: (e: any) => toast.error("Erro ao criar modelo: " + (e?.message || "")),
  });

  const savePlanMutation = useMutation({
    mutationFn: () =>
      ensureCurriculumPlan({
        courseId: selectedCourseId,
        name: planName,
        regime: planRegime,
        totalYears: planYears,
      }),
    onSuccess: () => {
      invalidateCurriculumQueries();
      toast.success("Plano curricular guardado!");
    },
    onError: (e: any) => toast.error("Erro ao guardar plano: " + (e?.message || "")),
  });

  const addSubjectMutation = useMutation({
    mutationFn: async () => {
      const plan =
        courseCurriculum?.activePlan ||
        (await ensureCurriculumPlan({
          courseId: selectedCourseId,
          name: planName,
          regime: planRegime,
          totalYears: planYears,
        }));

      if (subMode === "existing") {
        if (!existingSubId) throw new Error("Seleciona uma disciplina.");
        await assignSubjectToCurriculumPlan({
          courseId: selectedCourseId,
          planId: plan.id,
          subjectId: existingSubId,
          curricularYear: targetYearForSub,
          isMandatory: newSubMandatory,
          credits: newSubCredits,
        });
      } else {
        if (!newSubName.trim()) throw new Error("Indica o nome da disciplina.");
        await createAndAssignSubjectToPlan({
          courseId: selectedCourseId,
          planId: plan.id,
          name: newSubName,
          curricularYear: targetYearForSub,
          isMandatory: newSubMandatory,
          credits: newSubCredits,
          professorId: newSubProfessorId !== "none" ? newSubProfessorId : null,
        });
      }
    },
    onSuccess: () => {
      invalidateCurriculumQueries();
      setAddSubOpen(false);
      setNewSubName("");
      setExistingSubId("");
      toast.success("Disciplina associada ao plano curricular!");
    },
    onError: (e: any) => toast.error(e?.message || "Erro ao adicionar disciplina."),
  });

  const removeSubjectMutation = useMutation({
    mutationFn: (id: string) => removeSubjectFromCurriculumPlan(id),
    onSuccess: () => {
      invalidateCurriculumQueries();
      toast.success("Disciplina removida do plano curricular.");
    },
    onError: (e: any) => toast.error(e?.message || "Erro ao remover."),
  });

  const addPrereqMutation = useMutation({
    mutationFn: async () => {
      if (!courseCurriculum?.activePlan) throw new Error("Plano curricular não encontrado.");
      if (!prereqTargetSubId || !prereqReqSubId) throw new Error("Seleciona ambas as disciplinas.");
      await addSubjectPrerequisite({
        planId: courseCurriculum.activePlan.id,
        subjectId: prereqTargetSubId,
        prerequisiteSubjectId: prereqReqSubId,
        requirementType: prereqReqType,
        existingPrerequisites: courseCurriculum.prerequisites,
      });
    },
    onSuccess: () => {
      invalidateCurriculumQueries();
      setPrereqOpen(false);
      setPrereqReqSubId("");
      toast.success("Pré-requisito adicionado!");
    },
    onError: (e: any) => toast.error(e?.message || "Erro ao configurar pré-requisito."),
  });

  const saveRuleMutation = useMutation({
    mutationFn: () =>
      saveAcademicRule({
        ...ruleForm,
        course_id: ruleScope === "course" ? selectedCourseId : null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["academic-rules-all"] });
      queryClient.invalidateQueries({ queryKey: ["course-curriculum-data"] });
      toast.success("Regras académicas atualizadas com sucesso!");
    },
    onError: (e: any) => toast.error("Erro ao guardar regras: " + (e?.message || "")),
  });

  const smartEnrollMutation = useMutation({
    mutationFn: () =>
      executeSmartEnrollment({
        studentId: enrollStudentId,
        courseId: selectedCourseId,
        targetYear: enrollYear,
        periodLabel: enrollPeriod,
      }),
    onSuccess: (res) => {
      invalidateCurriculumQueries();
      toast.success(
        `Matrícula inteligente concluída! ${res.enrolledCount} disciplina(s) associada(s) ao ${res.matriculation.current_year}.º ano.`
      );
    },
    onError: (e: any) => toast.error("Erro na matrícula inteligente: " + (e?.message || "")),
  });

  const runProgressionEvaluation = async (studentId: string) => {
    if (!studentId || !selectedCourseId) return;
    setProgStudentId(studentId);
    setEvalLoading(true);
    try {
      const res = await evaluateStudentYearProgressionFromDB({
        studentId,
        courseId: selectedCourseId,
        targetPeriod: progToPeriod,
      });
      setProgEval(res);
    } catch (e: any) {
      toast.error("Erro ao avaliar progressão: " + (e?.message || ""));
    } finally {
      setEvalLoading(false);
    }
  };

  const confirmProgressionMutation = useMutation({
    mutationFn: () =>
      executeStudentYearProgression({
        studentId: progStudentId,
        courseId: selectedCourseId,
        fromPeriod: progFromPeriod,
        toPeriod: progToPeriod,
        processedBy: user?.id,
      }),
    onSuccess: (res) => {
      invalidateCurriculumQueries();
      runProgressionEvaluation(progStudentId);
      toast.success(
        res.graduated
          ? "Estudante concluído no curso com sucesso!"
          : res.eligibleToAdvance
          ? `Estudante progrediu para o ${res.toYear}.º ano!`
          : "Avaliação registada: estudante retido segundo as regras."
      );
    },
    onError: (e: any) => toast.error(e?.message || "Erro ao executar progressão."),
  });

  const yearsArray = useMemo(
    () => Array.from({ length: Math.max(1, planYears) }, (_, idx) => idx + 1),
    [planYears]
  );

  const curriculumSubjects = courseCurriculum?.curriculumSubjects || [];
  const prerequisites = courseCurriculum?.prerequisites || [];
  const subjectNameMap = useMemo(() => {
    const map = new Map<string, string>();
    allSubjects.forEach((s: any) => map.set(s.id, s.name));
    curriculumSubjects.forEach((cs) => map.set(cs.subject_id, cs.subject_name));
    return map;
  }, [allSubjects, curriculumSubjects]);

  const unlinkedSubjectsForCourse = allSubjects.filter(
    (s: any) =>
      (!s.course_id || s.course_id === selectedCourseId) &&
      !curriculumSubjects.some((cs) => cs.subject_id === s.id)
  );

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Motor Curricular & Progressão Académica"
        subtitle="Planos curriculares por ano, matrícula inteligente, regras configuráveis e progressão automática"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedCourseId}
              onValueChange={(v) => {
                setSelectedCourseId(v);
                setSearchParams({ course: v });
                setProgEval(null);
              }}
            >
              <SelectTrigger className="w-[240px] bg-card">
                <SelectValue placeholder="Selecionar curso" />
              </SelectTrigger>
              <SelectContent>
                {courses.map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              onClick={() => seedMutation.mutate()}
              disabled={seedMutation.isPending || schemaStatus?.ready === false}
              className="gap-1.5 text-xs"
              title="Cria ou completa o curso modelo Informática (1º, 2º e 3º ano)"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              {seedMutation.isPending ? "A criar..." : "Modelo Informática"}
            </Button>
          </div>
        }
      />

      {schemaStatus && !schemaStatus.ready && (
        <Card className="mb-6 border-amber-500/40 bg-amber-500/10">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold text-foreground">
                  Migração SQL Pendente na Base de Dados
                </p>
                <p className="text-muted-foreground">
                  Aplica o ficheiro{" "}
                  <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">
                    supabase/migrations/20261208_curriculum_progression_engine.sql
                  </code>{" "}
                  no teu Supabase local/remoto para ativar todas as tabelas relacionais ({schemaStatus.missingTables.length} em falta).
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 shrink-0"
              onClick={() => {
                navigator.clipboard.writeText("supabase/migrations/20261208_curriculum_progression_engine.sql");
                toast.success("Caminho do ficheiro SQL copiado!");
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copiar Caminho SQL
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-2 lg:grid-cols-4 h-auto gap-1 bg-muted/60 p-1">
          <TabsTrigger value="curriculum" className="gap-1.5 py-2 text-xs">
            <Layers className="h-3.5 w-3.5" /> Planos Curriculares
          </TabsTrigger>
          <TabsTrigger value="rules" className="gap-1.5 py-2 text-xs">
            <Scale className="h-3.5 w-3.5" /> Motor de Regras
          </TabsTrigger>
          <TabsTrigger value="progression" className="gap-1.5 py-2 text-xs">
            <TrendingUp className="h-3.5 w-3.5" /> Matrícula & Progressão
          </TabsTrigger>
          <TabsTrigger value="organization" className="gap-1.5 py-2 text-xs">
            <Building2 className="h-3.5 w-3.5" /> Estrutura Académica
          </TabsTrigger>
        </TabsList>

        {/* ============================================================
            TAB 1: PLANO CURRICULAR DO CURSO (ANOS, DISCIPLINAS, PRÉ-REQS)
            ============================================================ */}
        <TabsContent value="curriculum" className="space-y-6">
          {!selectedCourseId ? (
            <Card>
              <CardContent className="p-10 text-center text-muted-foreground text-sm">
                Cria um curso primeiro ou clica em <strong>Modelo Informática</strong> para começar.
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="border-border bg-card">
                <CardContent className="p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                  <div className="space-y-1.5 md:col-span-2">
                    <Label className="text-xs">Nome do Plano Curricular</Label>
                    <Input value={planName} onChange={(e) => setPlanName(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Regime Académico</Label>
                    <Select value={planRegime} onValueChange={setPlanRegime}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="anual">Anual</SelectItem>
                        <SelectItem value="semestral">Semestral</SelectItem>
                        <SelectItem value="trimestral">Trimestral</SelectItem>
                        <SelectItem value="modular">Modular</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="space-y-1.5 flex-1">
                      <Label className="text-xs">Duração (Anos)</Label>
                      <Input
                        type="number"
                        min={1}
                        max={8}
                        value={planYears}
                        onChange={(e) => setPlanYears(Math.max(1, Number(e.target.value) || 1))}
                      />
                    </div>
                    <Button
                      onClick={() => savePlanMutation.mutate()}
                      disabled={savePlanMutation.isPending || schemaStatus?.ready === false}
                    >
                      {savePlanMutation.isPending ? "A guardar..." : "Guardar Plano"}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {loadingCurriculum ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[1, 2, 3].map((n) => (
                    <Card key={n} className="h-48 animate-pulse bg-muted/50" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {yearsArray.map((year) => {
                    const yearSubs = curriculumSubjects.filter(
                      (cs) => cs.curricular_year === year
                    );
                    const totalYearCredits = yearSubs.reduce((a, b) => a + b.credits, 0);

                    return (
                      <Card key={year} className="border-border bg-card flex flex-col justify-between">
                        <CardHeader className="pb-3 border-b border-border/60">
                          <div className="flex items-center justify-between">
                            <div>
                              <CardTitle className="font-heading text-base flex items-center gap-2">
                                <GraduationCap className="h-4 w-4 text-primary" />
                                {year}.º Ano Curricular
                              </CardTitle>
                              <CardDescription className="text-xs mt-0.5">
                                {yearSubs.length} disciplina(s) · {totalYearCredits} créditos
                              </CardDescription>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 text-xs"
                              disabled={schemaStatus?.ready === false}
                              onClick={() => {
                                setTargetYearForSub(year);
                                setAddSubOpen(true);
                              }}
                            >
                              <Plus className="h-3.5 w-3.5" /> Disciplina
                            </Button>
                          </div>
                        </CardHeader>

                        <CardContent className="p-4 space-y-2.5 flex-1">
                          {yearSubs.length === 0 ? (
                            <p className="text-xs text-muted-foreground text-center py-6">
                              Sem disciplinas associadas a este ano.
                            </p>
                          ) : (
                            yearSubs.map((cs) => {
                              const subPrereqs = prerequisites.filter(
                                (p) => p.subject_id === cs.subject_id
                              );
                              return (
                                <div
                                  key={cs.id}
                                  className="p-3 rounded-xl border border-border bg-muted/30 space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-semibold text-foreground">
                                        {cs.subject_name}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                        <Badge
                                          variant={cs.is_mandatory ? "default" : "secondary"}
                                          className="text-[10px]"
                                        >
                                          {cs.is_mandatory ? "Obrigatória" : "Opcional"}
                                        </Badge>
                                        <Badge variant="outline" className="text-[10px]">
                                          {cs.credits} cr.
                                        </Badge>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                                        title="Adicionar pré-requisito"
                                        onClick={() => {
                                          setPrereqTargetSubId(cs.subject_id);
                                          setPrereqOpen(true);
                                        }}
                                      >
                                        <Link2 className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                        title="Remover do ano"
                                        onClick={() => removeSubjectMutation.mutate(cs.id)}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  </div>

                                  {subPrereqs.length > 0 && (
                                    <div className="pt-1 border-t border-border/50 flex flex-wrap gap-1.5">
                                      {subPrereqs.map((pr) => (
                                        <Badge
                                          key={pr.id || pr.prerequisite_subject_id}
                                          variant="outline"
                                          className="text-[10px] gap-1 bg-card"
                                        >
                                          <GitBranch className="h-2.5 w-2.5 text-primary" />
                                          Req: {subjectNameMap.get(pr.prerequisite_subject_id) || "—"}
                                          {pr.id && (
                                            <button
                                              type="button"
                                              className="ml-1 hover:text-destructive"
                                              onClick={() =>
                                                removeSubjectPrerequisite(pr.id!).then(() =>
                                                  invalidateCurriculumQueries()
                                                )
                                              }
                                            >
                                              ×
                                            </button>
                                          )}
                                        </Badge>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ============================================================
            TAB 2: MOTOR DE REGRAS ACADÉMICAS CONFIGURÁVEIS
            ============================================================ */}
        <TabsContent value="rules" className="space-y-6">
          <Card className="border-border bg-card">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="font-heading text-lg flex items-center gap-2">
                    <Settings2 className="h-5 w-5 text-primary" />
                    Motor de Regras Académicas Configuráveis
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Define critérios oficiais de aprovação, atrasos, pré-requisitos, repetições e conclusão sem alterar código.
                  </CardDescription>
                </div>
                <Select
                  value={ruleScope}
                  onValueChange={(v: "global" | "course") => setRuleScope(v)}
                >
                  <SelectTrigger className="w-[230px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="course">Regra do Curso Selecionado</SelectItem>
                    <SelectItem value="global">Regra Institucional Global</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Nome da Política Académica</Label>
                  <Input
                    value={ruleForm.name}
                    onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Nota Mínima por Disciplina (0–20)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    value={ruleForm.min_passing_grade}
                    onChange={(e) =>
                      setRuleForm({ ...ruleForm, min_passing_grade: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Média Mínima de Progressão (0–20)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    value={ruleForm.min_progression_average}
                    onChange={(e) =>
                      setRuleForm({ ...ruleForm, min_progression_average: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Máximo de Disciplinas em Atraso</Label>
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    value={ruleForm.max_carryover_subjects}
                    onChange={(e) =>
                      setRuleForm({ ...ruleForm, max_carryover_subjects: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Taxa Mínima de Aprovação Anual (%)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={ruleForm.min_yearly_approval_rate}
                    onChange={(e) =>
                      setRuleForm({
                        ...ruleForm,
                        min_yearly_approval_rate: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Máximo de Tentativas por Disciplina</Label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={ruleForm.max_retake_attempts}
                    onChange={(e) =>
                      setRuleForm({ ...ruleForm, max_retake_attempts: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Média Mínima de Conclusão de Curso</Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    value={ruleForm.min_graduation_average}
                    onChange={(e) =>
                      setRuleForm({ ...ruleForm, min_graduation_average: Number(e.target.value) })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-border">
                {[
                  {
                    key: "allow_carryover",
                    title: "Permitir progressão com disciplinas em atraso",
                    desc: "Permite transição de ano respeitando o limite máximo de atrasos.",
                  },
                  {
                    key: "block_next_year_if_mandatory_failed",
                    title: "Bloquear transição se reprovar disciplina obrigatória",
                    desc: "Retém o estudante se alguma disciplina obrigatória do ano reprovar.",
                  },
                  {
                    key: "enforce_prerequisites",
                    title: "Validar pré-requisitos entre disciplinas",
                    desc: "Impede inscrição no ano seguinte em cadeiras com pré-requisito por aprovar.",
                  },
                  {
                    key: "auto_enroll_carryovers",
                    title: "Associar repetições de atrasos automaticamente",
                    desc: "Cria inscrição automática de repetição das cadeiras em atraso ao avançar.",
                  },
                  {
                    key: "require_all_mandatory_for_graduation",
                    title: "Exigir aprovação em todas obrigatórias para concluir curso",
                    desc: "Impede conclusão do curso enquanto houver cadeiras obrigatórias pendentes.",
                  },
                ].map((toggle) => (
                  <div
                    key={toggle.key}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-muted/20 gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground">{toggle.title}</p>
                      <p className="text-[11px] text-muted-foreground">{toggle.desc}</p>
                    </div>
                    <Switch
                      checked={Boolean((ruleForm as any)[toggle.key])}
                      onCheckedChange={(checked) =>
                        setRuleForm({ ...ruleForm, [toggle.key]: checked })
                      }
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => saveRuleMutation.mutate()}
                  disabled={saveRuleMutation.isPending || schemaStatus?.ready === false}
                  className="gap-2"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {saveRuleMutation.isPending ? "A guardar regras..." : "Guardar Regras Académicas"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============================================================
            TAB 3: MATRÍCULA INTELIGENTE & PROGRESSÃO AUTOMÁTICA
            ============================================================ */}
        <TabsContent value="progression" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Matrícula Inteligente */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="font-heading text-base flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-primary" />
                  Matrícula Inteligente Automática
                </CardTitle>
                <CardDescription className="text-xs">
                  Identifica o curso, consulta o plano do ano escolhido, valida pré-requisitos e associa todas as disciplinas automaticamente.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-3 space-y-1.5">
                    <Label className="text-xs">Estudante</Label>
                    <Select value={enrollStudentId} onValueChange={setEnrollStudentId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecionar estudante..." />
                      </SelectTrigger>
                      <SelectContent>
                        {students.map((st: any) => (
                          <SelectItem key={st.id} value={st.id}>
                            {st.full_name} ({st.email})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Ano Curricular</Label>
                    <Select
                      value={String(enrollYear)}
                      onValueChange={(v) => setEnrollYear(Number(v))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {yearsArray.map((y) => (
                          <SelectItem key={y} value={String(y)}>
                            {y}.º Ano
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="sm:col-span-2 space-y-1.5">
                    <Label className="text-xs">Período Académico</Label>
                    <Input
                      value={enrollPeriod}
                      onChange={(e) => setEnrollPeriod(e.target.value)}
                      placeholder="Ex: 2026"
                    />
                  </div>
                </div>

                {enrollPreview && (
                  <div className="p-3.5 rounded-xl border border-border bg-muted/30 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        Pré-visualização da Matrícula ({enrollPreview.targetYear}.º Ano)
                      </span>
                      <Badge variant="outline">
                        {enrollPreview.subjectsToEnroll.length} a associar
                      </Badge>
                    </div>

                    {enrollPreview.errors.map((err, i) => (
                      <p key={i} className="text-destructive flex items-center gap-1.5">
                        <XCircle className="h-3.5 w-3.5 shrink-0" /> {err}
                      </p>
                    ))}

                    {enrollPreview.subjectsToEnroll.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {enrollPreview.subjectsToEnroll.map((p) => (
                          <Badge
                            key={p.curriculumSubject.subject_id}
                            className="bg-primary/10 text-primary border-primary/25 text-[11px]"
                            variant="outline"
                          >
                            {p.curriculumSubject.subject_name}
                            {p.isCarryover ? " (Em Atraso)" : ""}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {enrollPreview.blockedByPrerequisites.length > 0 && (
                      <div className="pt-2 border-t border-border space-y-1">
                        <p className="font-semibold text-amber-600 dark:text-amber-400">
                          Bloqueadas por pré-requisitos:
                        </p>
                        {enrollPreview.blockedByPrerequisites.map((b) => (
                          <p key={b.subject.subject_id} className="text-muted-foreground">
                            • {b.subject.subject_name}: {b.reason}
                          </p>
                        ))}
                      </div>
                    )}

                    {enrollPreview.warnings.map((w, i) => (
                      <p key={i} className="text-muted-foreground italic">
                        • {w}
                      </p>
                    ))}
                  </div>
                )}

                <Button
                  className="w-full gap-2"
                  disabled={
                    !enrollStudentId ||
                    !selectedCourseId ||
                    smartEnrollMutation.isPending ||
                    (enrollPreview && !enrollPreview.valid) ||
                    schemaStatus?.ready === false
                  }
                  onClick={() => smartEnrollMutation.mutate()}
                >
                  <Sparkles className="h-4 w-4" />
                  {smartEnrollMutation.isPending
                    ? "A matricular..."
                    : "Executar Matrícula Inteligente"}
                </Button>
              </CardContent>
            </Card>

            {/* Motor de Progressão Automática Anual */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="font-heading text-base flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-primary" />
                  Avaliação & Progressão Anual
                </CardTitle>
                <CardDescription className="text-xs">
                  Analisa notas reais, aplica o regulamento, deteta cadeiras em atraso e executa a transição de ano preservando todo o histórico.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Período a Fechar</Label>
                    <Input
                      value={progFromPeriod}
                      onChange={(e) => setProgFromPeriod(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Novo Período Destino</Label>
                    <Input
                      value={progToPeriod}
                      onChange={(e) => setProgToPeriod(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {courseMatriculations.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      Nenhum estudante matriculado via motor curricular neste curso ainda.
                    </p>
                  ) : (
                    courseMatriculations.map((m: any) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                          progStudentId === m.student_id
                            ? "border-primary bg-primary/5"
                            : "border-border bg-muted/20"
                        }`}
                      >
                        <div>
                          <p className="text-sm font-semibold text-foreground">{m.studentName}</p>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                            <span>{m.current_year}.º Ano</span>
                            <span>•</span>
                            <Badge variant="outline" className="text-[10px]">
                              {m.status}
                            </Badge>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => runProgressionEvaluation(m.student_id)}
                          disabled={evalLoading}
                        >
                          <ClipboardCheck className="h-3.5 w-3.5 mr-1.5" />
                          Analisar
                        </Button>
                      </div>
                    ))
                  )}
                </div>

                {progEval && (
                  <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3 text-xs">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-bold text-foreground">
                        Diagnóstico ({progEval.evaluation.fromYear}.º → {progEval.evaluation.toYear}.º Ano)
                      </span>
                      <Badge
                        className={
                          progEval.evaluation.decision === "retido"
                            ? "bg-destructive/15 text-destructive border-destructive/30"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        }
                        variant="outline"
                      >
                        {progEval.evaluation.decision === "concluiu_curso"
                          ? "Conclui Curso"
                          : progEval.evaluation.decision === "aprovado_avanca"
                          ? "Aprovado — Avança"
                          : progEval.evaluation.decision === "avanca_com_atraso"
                          ? "Avança c/ Atraso"
                          : "Retido no Ano"}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-lg bg-card border border-border">
                        <span className="text-muted-foreground block text-[10px]">Média Ano</span>
                        <span className="font-bold text-sm">{progEval.evaluation.averageGrade}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-card border border-border">
                        <span className="text-muted-foreground block text-[10px]">Aprovação</span>
                        <span className="font-bold text-sm">{progEval.evaluation.approvalRate}%</span>
                      </div>
                      <div className="p-2 rounded-lg bg-card border border-border">
                        <span className="text-muted-foreground block text-[10px]">Em Atraso</span>
                        <span className="font-bold text-sm">
                          {progEval.evaluation.carryoverBacklog.length}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      {progEval.evaluation.reasons.map((r, i) => (
                        <p key={i} className="text-muted-foreground leading-relaxed">
                          • {r}
                        </p>
                      ))}
                    </div>

                    <Button
                      className="w-full gap-2"
                      disabled={
                        !progEval.evaluation.canProcess || confirmProgressionMutation.isPending
                      }
                      onClick={() => confirmProgressionMutation.mutate()}
                    >
                      <Award className="h-4 w-4" />
                      {confirmProgressionMutation.isPending
                        ? "A processar..."
                        : "Confirmar & Registar Progressão Oficial"}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ============================================================
            TAB 4: ARQUITETURA FUTURA (INSTITUIÇÕES, DEPTOS, PERÍODOS)
            ============================================================ */}
        <TabsContent value="organization" className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Instituições */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base font-heading">Instituições</CardTitle>
              <CardDescription className="text-xs">Suporte multi-institucional</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <Input
                  placeholder="Nome da instituição"
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                />
                <div className="flex gap-2">
                  <Input
                    placeholder="Código (ex: UNI-N)"
                    value={instCode}
                    onChange={(e) => setInstCode(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={!instName.trim() || !instCode.trim()}
                    onClick={async () => {
                      try {
                        await createInstitution({ name: instName, code: instCode });
                        setInstName("");
                        setInstCode("");
                        queryClient.invalidateQueries({ queryKey: ["academic-institutions"] });
                        toast.success("Instituição adicionada!");
                      } catch (e: any) {
                        toast.error(e?.message || "Erro ao criar instituição.");
                      }
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5 pt-2">
                {institutions.map((i) => (
                  <div
                    key={i.id}
                    className="p-2.5 rounded-lg border border-border bg-muted/20 flex items-center justify-between text-xs"
                  >
                    <span className="font-medium">{i.name}</span>
                    <Badge variant="outline">{i.code}</Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Departamentos */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base font-heading">Departamentos</CardTitle>
              <CardDescription className="text-xs">Unidades orgânicas e faculdades</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <Input
                  placeholder="Ex: Engenharia e Tecnologias"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                />
                <div className="flex gap-2">
                  <Input
                    placeholder="Sigla (ex: DET)"
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={!deptName.trim()}
                    onClick={async () => {
                      try {
                        await createDepartment({
                          name: deptName,
                          code: deptCode,
                          institution_id: institutions[0]?.id || null,
                        });
                        setDeptName("");
                        setDeptCode("");
                        queryClient.invalidateQueries({ queryKey: ["academic-departments"] });
                        toast.success("Departamento criado!");
                      } catch (e: any) {
                        toast.error(e?.message || "Erro ao criar departamento.");
                      }
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5 pt-2">
                {departments.map((d) => (
                  <div
                    key={d.id}
                    className="p-2.5 rounded-lg border border-border bg-muted/20 flex items-center justify-between text-xs"
                  >
                    <span className="font-medium">{d.name}</span>
                    {d.code && <Badge variant="outline">{d.code}</Badge>}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Períodos Académicos */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base font-heading">Períodos Letivos</CardTitle>
              <CardDescription className="text-xs">Anos letivos e regimes</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <Input
                  placeholder="Ex: Ano Letivo 2027"
                  value={periodName}
                  onChange={(e) => setPeriodName(e.target.value)}
                />
                <div className="flex gap-2">
                  <Input
                    placeholder="Código (ex: 2027)"
                    value={periodCode}
                    onChange={(e) => setPeriodCode(e.target.value)}
                  />
                  <Select value={periodRegime} onValueChange={setPeriodRegime}>
                    <SelectTrigger className="w-[130px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="anual">Anual</SelectItem>
                      <SelectItem value="semestral">Semestral</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    disabled={!periodName.trim() || !periodCode.trim()}
                    onClick={async () => {
                      try {
                        await createAcademicPeriod({
                          name: periodName,
                          code: periodCode,
                          regime: periodRegime,
                          institution_id: institutions[0]?.id || null,
                        });
                        setPeriodName("");
                        setPeriodCode("");
                        queryClient.invalidateQueries({ queryKey: ["academic-periods"] });
                        toast.success("Período letivo criado!");
                      } catch (e: any) {
                        toast.error(e?.message || "Erro ao criar período.");
                      }
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5 pt-2">
                {periods.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-lg border border-border bg-muted/20 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted-foreground ml-1.5">({p.regime})</span>
                    </div>
                    <Badge variant="outline">{p.code}</Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog: Adicionar Disciplina ao Ano Curricular */}
      <Dialog open={addSubOpen} onOpenChange={setAddSubOpen}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              Associar Disciplina ao {targetYearForSub}.º Ano
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={subMode === "new" ? "default" : "outline"}
                onClick={() => setSubMode("new")}
                className="flex-1 text-xs"
              >
                Criar Nova Disciplina
              </Button>
              <Button
                type="button"
                size="sm"
                variant={subMode === "existing" ? "default" : "outline"}
                onClick={() => setSubMode("existing")}
                className="flex-1 text-xs"
              >
                Usar Existente
              </Button>
            </div>

            {subMode === "new" ? (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs">Nome da Disciplina</Label>
                  <Input
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder="Ex: Base de Dados"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Professor Responsável (Opcional)</Label>
                  <Select value={newSubProfessorId} onValueChange={setNewSubProfessorId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecionar professor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem professor atribuído</SelectItem>
                      {professors.map((p: any) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs">Disciplina Disponível</Label>
                <Select value={existingSubId} onValueChange={setExistingSubId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar disciplina..." />
                  </SelectTrigger>
                  <SelectContent>
                    {unlinkedSubjectsForCourse.map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="space-y-1.5">
                <Label className="text-xs">Créditos</Label>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={newSubCredits}
                  onChange={(e) => setNewSubCredits(Number(e.target.value) || 6)}
                />
              </div>
              <div className="flex items-center justify-between pt-5">
                <Label className="text-xs">Obrigatória</Label>
                <Switch checked={newSubMandatory} onCheckedChange={setNewSubMandatory} />
              </div>
            </div>

            <Button
              className="w-full"
              onClick={() => addSubjectMutation.mutate()}
              disabled={addSubjectMutation.isPending}
            >
              {addSubjectMutation.isPending ? "A guardar..." : "Associar ao Plano"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Configurar Pré-requisito */}
      <Dialog open={prereqOpen} onOpenChange={setPrereqOpen}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-primary" />
              Configurar Pré-requisito
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-muted-foreground">
              Disciplina alvo:{" "}
              <strong className="text-foreground">
                {subjectNameMap.get(prereqTargetSubId) || "—"}
              </strong>
            </p>
            <div className="space-y-1.5">
              <Label className="text-xs">Exige aprovação prévia em:</Label>
              <Select value={prereqReqSubId} onValueChange={setPrereqReqSubId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecionar disciplina pré-requisito..." />
                </SelectTrigger>
                <SelectContent>
                  {curriculumSubjects
                    .filter((cs) => cs.subject_id !== prereqTargetSubId)
                    .map((cs) => (
                      <SelectItem key={cs.subject_id} value={cs.subject_id}>
                        {cs.subject_name} ({cs.curricular_year}.º Ano)
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Tipo de Requisito</Label>
              <Select
                value={prereqReqType}
                onValueChange={(v: "approved" | "completed_frequency") => setPrereqReqType(v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="approved">Aprovação Completa</SelectItem>
                  <SelectItem value="completed_frequency">Frequência Atingida</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              className="w-full"
              onClick={() => addPrereqMutation.mutate()}
              disabled={addPrereqMutation.isPending || !prereqReqSubId}
            >
              {addPrereqMutation.isPending ? "A validar..." : "Adicionar Pré-requisito"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
