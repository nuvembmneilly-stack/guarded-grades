import { supabase } from "@/integrations/supabase/client";

export type ProgressState = "not_started" | "in_progress" | "completed";
export type LmsItemType =
  | "material"
  | "topic"
  | "module"
  | "self_assessment"
  | "test"
  | "forum"
  | "class_session"
  | "custom_activity";

export type ResourceCategory =
  | "plano_analitico"
  | "bibliografia"
  | "manual"
  | "manual_complementar"
  | "recurso_tema"
  | "link_externo"
  | "video"
  | "pdf"
  | "documento"
  | "imagem"
  | "outro";

export const RESOURCE_CATEGORY_LABELS: Record<ResourceCategory, string> = {
  plano_analitico: "Plano Analítico",
  bibliografia: "Bibliografia Recomendada",
  manual: "Manual da Disciplina",
  manual_complementar: "Manual Complementar",
  recurso_tema: "Recurso do Tema",
  link_externo: "Link Externo",
  video: "Vídeo",
  pdf: "Documento PDF",
  documento: "Documento",
  imagem: "Imagem",
  outro: "Outro Recurso",
};

export const DISCIPLINE_GENERAL_CATEGORIES: ResourceCategory[] = [
  "plano_analitico",
  "bibliografia",
  "manual",
  "manual_complementar",
];

export interface SubjectLmsWorkspaceData {
  subject: any;
  courseName: string;
  professorName: string;
  customSections: any[];
  announcements: any[];
  modules: any[];
  topics: any[];
  materials: any[];
  forums: any[];
  selfAssessments: any[];
  tests: any[];
  classSessions: any[];
  progressMap: Record<string, { status: ProgressState; completed_at?: string | null }>;
  overallProgress: {
    completed: number;
    inProgress: number;
    total: number;
    percent: number;
  };
}

export function progressKey(itemType: LmsItemType, itemId: string): string {
  return `${itemType}:${itemId}`;
}

export async function fetchSubjectLmsWorkspace(
  subjectId: string,
  userId?: string | null
): Promise<SubjectLmsWorkspaceData> {
  const [
    { data: subject, error: subErr },
    { data: customSections },
    { data: announcements },
    { data: modules },
    { data: materials },
    { data: forums },
    { data: tests },
    { data: classSessions },
  ] = await Promise.all([
    (supabase as any).from("subjects").select("*").eq("id", subjectId).single(),
    (supabase as any)
      .from("subject_custom_sections")
      .select("*")
      .eq("subject_id", subjectId)
      .order("order_index", { ascending: true }),
    (supabase as any)
      .from("subject_announcements")
      .select("*")
      .eq("subject_id", subjectId)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false }),
    (supabase as any)
      .from("modules")
      .select("*")
      .eq("subject_id", subjectId)
      .order("order_index", { ascending: true }),
    (supabase as any)
      .from("materials")
      .select("*")
      .eq("subject_id", subjectId)
      .order("order_index", { ascending: true }),
    (supabase as any)
      .from("forum_posts")
      .select("*, forum_replies(id)")
      .eq("subject_id", subjectId)
      .order("created_at", { ascending: false }),
    (supabase as any)
      .from("tests")
      .select("id, title, name, description, test_type, assessment_type, assessment_number, duration_minutes, start_date, end_date, topic_id, is_hidden")
      .eq("subject_id", subjectId)
      .order("created_at", { ascending: true }),
    (supabase as any)
      .from("class_sessions")
      .select("*")
      .eq("subject_id", subjectId)
      .order("starts_at", { ascending: true }),
  ]);

  if (subErr) throw subErr;

  const moduleIds = (modules || []).map((m: any) => m.id);
  const [{ data: topics }, { data: selfAssessmentsByMod }, { data: selfAssessmentsBySub }] =
    await Promise.all([
      moduleIds.length
        ? (supabase as any)
            .from("topics")
            .select("*")
            .in("module_id", moduleIds)
            .order("order_index", { ascending: true })
        : Promise.resolve({ data: [] }),
      moduleIds.length
        ? (supabase as any)
            .from("self_assessments")
            .select("*, self_assessment_questions(id)")
            .in("module_id", moduleIds)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] }),
      (supabase as any)
        .from("self_assessments")
        .select("*, self_assessment_questions(id)")
        .eq("subject_id", subjectId)
        .order("created_at", { ascending: true }),
    ]);

  const mergedSelfAssessmentsMap = new Map<string, any>();
  [...(selfAssessmentsByMod || []), ...(selfAssessmentsBySub || [])].forEach((sa: any) => {
    mergedSelfAssessmentsMap.set(sa.id, sa);
  });
  const selfAssessments = Array.from(mergedSelfAssessmentsMap.values());

  // Fallback for materials connected via module_id without subject_id populated
  let allMaterials = materials || [];
  if (moduleIds.length > 0) {
    const { data: modMaterials } = await (supabase as any)
      .from("materials")
      .select("*")
      .in("module_id", moduleIds)
      .order("order_index", { ascending: true });
    const matMap = new Map<string, any>();
    [...allMaterials, ...(modMaterials || [])].forEach((m: any) => matMap.set(m.id, m));
    allMaterials = Array.from(matMap.values()).sort(
      (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)
    );
  }

  // Course & professor display names
  let courseName = "Curso Geral";
  let professorName = "Docente Responsável";
  const [courseRes, profRes] = await Promise.all([
    subject?.course_id
      ? (supabase as any).from("courses").select("name").eq("id", subject.course_id).maybeSingle()
      : Promise.resolve({ data: null }),
    subject?.professor_id
      ? (supabase as any).from("profiles").select("full_name").eq("id", subject.professor_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (courseRes?.data?.name) courseName = courseRes.data.name;
  if (profRes?.data?.full_name) professorName = profRes.data.full_name;

  // Individual student progress & real evaluation completion verification
  const progressMap: Record<string, { status: ProgressState; completed_at?: string | null }> = {};
  if (userId) {
    const testIds = (tests || []).map((t: any) => t.id);
    const saIds = selfAssessments.map((sa: any) => sa.id);

    const [
      { data: progressRows },
      { data: examResults },
      { data: submissions },
      { data: saAttempts },
    ] = await Promise.all([
      (supabase as any)
        .from("lms_item_progress")
        .select("*")
        .eq("student_id", userId)
        .eq("subject_id", subjectId),
      testIds.length
        ? (supabase as any)
            .from("exam_results")
            .select("test_id, status, finished_at")
            .eq("student_id", userId)
            .in("test_id", testIds)
        : Promise.resolve({ data: [] }),
      testIds.length
        ? (supabase as any)
            .from("assessment_submissions")
            .select("test_id, submitted_at")
            .eq("student_id", userId)
            .in("test_id", testIds)
        : Promise.resolve({ data: [] }),
      saIds.length
        ? (supabase as any)
            .from("self_assessment_attempts")
            .select("assessment_id, completed_at")
            .eq("student_id", userId)
            .in("assessment_id", saIds)
        : Promise.resolve({ data: [] }),
    ]);

    (progressRows || []).forEach((row: any) => {
      // Never honor test completed unless verified below
      if (row.item_type === "test" && row.status === "completed") return;
      progressMap[progressKey(row.item_type, row.item_id)] = {
        status: row.status,
        completed_at: row.completed_at,
      };
    });

    (examResults || []).forEach((er: any) => {
      const key = progressKey("test", er.test_id);
      if (er.status === "completed" || er.status === "approved") {
        progressMap[key] = { status: "completed", completed_at: er.finished_at };
      } else if (er.status === "in_progress") {
        progressMap[key] = { status: "in_progress" };
      }
    });

    (submissions || []).forEach((sub: any) => {
      progressMap[progressKey("test", sub.test_id)] = {
        status: "completed",
        completed_at: sub.submitted_at,
      };
    });

    (saAttempts || []).forEach((att: any) => {
      progressMap[progressKey("self_assessment", att.assessment_id)] = {
        status: "completed",
        completed_at: att.completed_at,
      };
    });
  }

  // Overall progress count across trackable non-hidden resources, self-assessments, and tests
  const trackableKeys: string[] = [
    ...allMaterials.filter((m: any) => !m.is_hidden && m.completion_required !== false).map((m: any) => progressKey("material", m.id)),
    ...selfAssessments.filter((sa: any) => !sa.is_hidden).map((sa: any) => progressKey("self_assessment", sa.id)),
    ...(tests || []).filter((t: any) => !t.is_hidden).map((t: any) => progressKey("test", t.id)),
  ];

  let completed = 0;
  let inProgress = 0;
  for (const key of trackableKeys) {
    const state = progressMap[key]?.status || "not_started";
    if (state === "completed") completed += 1;
    else if (state === "in_progress") inProgress += 1;
  }

  const total = trackableKeys.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    subject,
    courseName,
    professorName,
    customSections: customSections || [],
    announcements: announcements || [],
    modules: modules || [],
    topics: topics || [],
    materials: allMaterials,
    forums: forums || [],
    selfAssessments,
    tests: tests || [],
    classSessions: classSessions || [],
    progressMap,
    overallProgress: { completed, inProgress, total, percent },
  };
}

export async function setLmsItemProgress(params: {
  studentId: string;
  subjectId: string;
  itemType: LmsItemType;
  itemId: string;
  status: ProgressState;
}): Promise<void> {
  // Segurança extra no cliente (além do trigger no BD): não marcar avaliações formais por clique/abertura
  if (params.itemType === "test" && params.status === "completed") {
    throw new Error("Avaliações formais só são concluídas após submissão da prova.");
  }

  const { error } = await (supabase as any)
    .from("lms_item_progress")
    .upsert(
      {
        student_id: params.studentId,
        subject_id: params.subjectId,
        item_type: params.itemType,
        item_id: params.itemId,
        status: params.status,
        completed_at: params.status === "completed" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id,item_type,item_id" }
    );

  if (error) throw error;
}

export async function updateSubjectPedagogicalInfo(
  subjectId: string,
  patch: {
    introduction?: string | null;
    general_objective?: string | null;
    expected_outcomes?: string | null;
    syllabus_summary?: string | null;
  }
) {
  const { error } = await (supabase as any)
    .from("subjects")
    .update(patch)
    .eq("id", subjectId);
  if (error) throw error;
}

export async function createSubjectAnnouncement(params: {
  subjectId: string;
  authorId: string;
  title: string;
  content: string;
  isPinned?: boolean;
}) {
  const { data, error } = await (supabase as any)
    .from("subject_announcements")
    .insert({
      subject_id: params.subjectId,
      author_id: params.authorId,
      title: params.title.trim(),
      content: params.content.trim(),
      is_pinned: Boolean(params.isPinned),
    })
    .select()
    .single();
  if (error) throw error;

  // Notificar estudantes inscritos através do sistema atual de notificações
  try {
    const [{ data: enrolls }, { data: sub }] = await Promise.all([
      (supabase as any)
        .from("enrollments")
        .select("student_id")
        .eq("subject_id", params.subjectId),
      (supabase as any).from("subjects").select("name").eq("id", params.subjectId).maybeSingle(),
    ]);
    const studentIds = Array.from(new Set((enrolls || []).map((e: any) => e.student_id).filter(Boolean)));
    if (studentIds.length > 0) {
      await (supabase as any).from("notifications").insert(
        studentIds.map((uid) => ({
          user_id: uid,
          title: `Anúncio: ${params.title.trim()}`,
          message: `${sub?.name ? `${sub.name} — ` : ""}${params.content.trim().slice(0, 140)}`,
          type: "announcement",
          link: `/student/subjects?subject=${params.subjectId}`,
        }))
      );
    }
  } catch {
    // Notificação secundária não impede criação do anúncio
  }

  return data;
}

export async function updateAnnouncementVisibility(id: string, isHidden: boolean) {
  const { error } = await (supabase as any)
    .from("subject_announcements")
    .update({ is_hidden: isHidden })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteAnnouncement(id: string) {
  const { error } = await (supabase as any).from("subject_announcements").delete().eq("id", id);
  if (error) throw error;
}

export async function createOrUpdateLmsModule(params: {
  id?: string;
  subjectId: string;
  title: string;
  description?: string;
  objectives?: string;
  orderIndex?: number;
  isHidden?: boolean;
}) {
  if (params.id) {
    const { error } = await (supabase as any)
      .from("modules")
      .update({
        title: params.title.trim(),
        name: params.title.trim(),
        description: params.description?.trim() || null,
        objectives: params.objectives?.trim() || null,
        is_hidden: Boolean(params.isHidden),
      })
      .eq("id", params.id);
    if (error) throw error;
    return;
  }

  const { error } = await (supabase as any).from("modules").insert({
    subject_id: params.subjectId,
    title: params.title.trim(),
    name: params.title.trim(),
    description: params.description?.trim() || null,
    objectives: params.objectives?.trim() || null,
    order_index: params.orderIndex ?? 0,
    is_hidden: Boolean(params.isHidden),
  });
  if (error) throw error;
}

export async function createOrUpdateLmsTopic(params: {
  id?: string;
  moduleId: string;
  title: string;
  description?: string;
  objectives?: string;
  orderIndex?: number;
  isHidden?: boolean;
}) {
  if (params.id) {
    const { error } = await (supabase as any)
      .from("topics")
      .update({
        title: params.title.trim(),
        name: params.title.trim(),
        description: params.description?.trim() || null,
        objectives: params.objectives?.trim() || null,
        is_hidden: Boolean(params.isHidden),
      })
      .eq("id", params.id);
    if (error) throw error;
    return;
  }

  const { error } = await (supabase as any).from("topics").insert({
    module_id: params.moduleId,
    title: params.title.trim(),
    name: params.title.trim(),
    description: params.description?.trim() || null,
    objectives: params.objectives?.trim() || null,
    order_index: params.orderIndex ?? 0,
    is_hidden: Boolean(params.isHidden),
  });
  if (error) throw error;
}

export async function createCustomSection(params: {
  subjectId: string;
  title: string;
  description?: string;
  orderIndex?: number;
  createdBy?: string;
}) {
  const { error } = await (supabase as any).from("subject_custom_sections").insert({
    subject_id: params.subjectId,
    title: params.title.trim(),
    description: params.description?.trim() || null,
    order_index: params.orderIndex ?? 0,
    created_by: params.createdBy || null,
  });
  if (error) throw error;
}

export async function toggleEntityVisibility(
  table: "modules" | "topics" | "materials" | "subject_custom_sections" | "forum_posts" | "tests" | "self_assessments",
  id: string,
  isHidden: boolean
) {
  const { error } = await (supabase as any)
    .from(table)
    .update({ is_hidden: isHidden })
    .eq("id", id);
  if (error) throw error;
}

export async function reorderEntities(
  table: "modules" | "topics" | "materials" | "subject_custom_sections",
  orderedIds: string[]
) {
  await Promise.all(
    orderedIds.map((id, index) =>
      (supabase as any).from(table).update({ order_index: index }).eq("id", id)
    )
  );
}

export async function addLmsMaterialResource(params: {
  subjectId: string;
  moduleId?: string | null;
  topicId?: string | null;
  customSectionId?: string | null;
  title: string;
  description?: string;
  resourceCategory: ResourceCategory;
  file?: File | null;
  externalUrl?: string;
  uploadedBy: string;
  completionRequired?: boolean;
  orderIndex?: number;
}) {
  let finalUrl = params.externalUrl?.trim() || "";
  let fileType = "link";

  if (params.file) {
    const safeName = params.file.name.replace(/\s+/g, "_");
    const path = `lms/${params.subjectId}/${Date.now()}-${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from("materials")
      .upload(path, params.file, { contentType: params.file.type || "application/octet-stream" });
    if (uploadErr) throw uploadErr;
    const { data: pub } = supabase.storage.from("materials").getPublicUrl(path);
    finalUrl = pub.publicUrl;

    if (params.file.type.includes("video")) fileType = "video";
    else if (params.file.type.includes("image")) fileType = "image";
    else if (params.file.name.match(/\.pptx?$/i)) fileType = "slides";
    else fileType = "pdf";
  } else if (finalUrl) {
    if (finalUrl.match(/(youtube\.com|youtu\.be|vimeo\.com|\.mp4)/i)) fileType = "video";
    else if (finalUrl.match(/\.pdf(\?|$)/i)) fileType = "pdf";
    else fileType = "link";
  }

  if (!finalUrl) {
    throw new Error("Selecione um ficheiro ou indique um link externo válido.");
  }

  const { error } = await (supabase as any).from("materials").insert({
    subject_id: params.subjectId,
    module_id: params.moduleId || null,
    topic_id: params.topicId || null,
    custom_section_id: params.customSectionId || null,
    title: params.title.trim(),
    name: params.title.trim(),
    description: params.description?.trim() || null,
    file_url: finalUrl,
    file_type: fileType,
    resource_category: params.resourceCategory,
    completion_required: params.completionRequired ?? true,
    order_index: params.orderIndex ?? 0,
    uploaded_by: params.uploadedBy,
  });

  if (error) throw error;
}

export async function safeDeleteOrHideLmsEntity(params: {
  type: "module" | "topic" | "material" | "custom_section";
  id: string;
}): Promise<{ action: "deleted" | "hidden"; message: string }> {
  if (params.type === "module") {
    const [{ count: matCount }, { count: topicCount }, { count: saCount }] = await Promise.all([
      (supabase as any).from("materials").select("id", { count: "exact", head: true }).eq("module_id", params.id),
      (supabase as any).from("topics").select("id", { count: "exact", head: true }).eq("module_id", params.id),
      (supabase as any).from("self_assessments").select("id", { count: "exact", head: true }).eq("module_id", params.id),
    ]);
    if ((matCount || 0) + (topicCount || 0) + (saCount || 0) > 0) {
      await toggleEntityVisibility("modules", params.id, true);
      return {
        action: "hidden",
        message: "Este módulo possui recursos/tópicos associados. Para proteger registos existentes, foi ocultado.",
      };
    }
    const { error } = await (supabase as any).from("modules").delete().eq("id", params.id);
    if (error) throw error;
    return { action: "deleted", message: "Módulo eliminado com sucesso." };
  }

  if (params.type === "topic") {
    const [{ count: matCount }, { count: testCount }, { count: classCount }] = await Promise.all([
      (supabase as any).from("materials").select("id", { count: "exact", head: true }).eq("topic_id", params.id),
      (supabase as any).from("tests").select("id", { count: "exact", head: true }).eq("topic_id", params.id),
      (supabase as any).from("class_sessions").select("id", { count: "exact", head: true }).eq("topic_id", params.id),
    ]);
    if ((matCount || 0) + (testCount || 0) + (classCount || 0) > 0) {
      await toggleEntityVisibility("topics", params.id, true);
      return {
        action: "hidden",
        message: "Este tema possui actividades/materiais associados e foi ocultado com segurança.",
      };
    }
    const { error } = await (supabase as any).from("topics").delete().eq("id", params.id);
    if (error) throw error;
    return { action: "deleted", message: "Tema eliminado com sucesso." };
  }

  if (params.type === "custom_section") {
    const { count } = await (supabase as any)
      .from("materials")
      .select("id", { count: "exact", head: true })
      .eq("custom_section_id", params.id);
    if ((count || 0) > 0) {
      await toggleEntityVisibility("subject_custom_sections", params.id, true);
      return { action: "hidden", message: "Secção ocultada para preservar recursos associados." };
    }
    const { error } = await (supabase as any).from("subject_custom_sections").delete().eq("id", params.id);
    if (error) throw error;
    return { action: "deleted", message: "Secção eliminada com sucesso." };
  }

  const { error } = await (supabase as any).from("materials").delete().eq("id", params.id);
  if (error) throw error;
  return { action: "deleted", message: "Recurso eliminado com sucesso." };
}
