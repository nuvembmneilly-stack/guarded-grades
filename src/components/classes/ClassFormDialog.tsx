import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock, Link as LinkIcon, MapPin } from "lucide-react";
import {
  ClassFormPayload,
  ClassSessionRecord,
  ClassStatus,
  ClassType,
  createClassSession,
  rescheduleClassSession,
  updateClassSession,
} from "@/lib/classService";
import {
  computeDurationFromTimes,
  formatDurationMinutes,
  getMaputoDateParts,
  getMaputoTodayStr,
} from "@/lib/dateTimeMaputo";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface ClassFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit" | "reschedule";
  initialSession?: ClassSessionRecord | null;
  courses: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string; course_id: string | null; professor_id: string | null }>;
  professors: Array<{ id: string; full_name: string; email: string }>;
  isAdmin: boolean;
  onSaved: () => void;
}

export function ClassFormDialog({
  open,
  onOpenChange,
  mode,
  initialSession,
  courses,
  subjects,
  professors,
  isAdmin,
  onSaved,
}: ClassFormDialogProps) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [courseId, setCourseId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [professorId, setProfessorId] = useState("");
  const [date, setDate] = useState(() => getMaputoTodayStr());
  const [startTime, setStartTime] = useState("14:00");
  const [endTime, setEndTime] = useState("15:30");
  const [classType, setClassType] = useState<ClassType>("online");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [moduleId, setModuleId] = useState<string>("__none__");
  const [topicId, setTopicId] = useState<string>("__none__");
  const [subjectModules, setSubjectModules] = useState<Array<{ id: string; title: string }>>([]);
  const [subjectTopics, setSubjectTopics] = useState<Array<{ id: string; title: string; module_id: string }>>([]);
  const [status, setStatus] = useState<ClassStatus>("agendada");

  useEffect(() => {
    if (!open) return;
    if (initialSession && (mode === "edit" || mode === "reschedule")) {
      const sp = getMaputoDateParts(initialSession.starts_at);
      const ep = getMaputoDateParts(initialSession.ends_at);
      setTitle(initialSession.title);
      setDescription(initialSession.description || "");
      setCourseId(initialSession.course_id);
      setSubjectId(initialSession.subject_id);
      setProfessorId(initialSession.professor_id);
      setDate(sp.dateStr);
      setStartTime(sp.timeStr);
      setEndTime(ep.timeStr);
      setClassType(initialSession.class_type);
      setMeetingUrl(initialSession.meeting_url || "");
      setLocation(initialSession.location || "");
      setModuleId(initialSession.module_id || "__none__");
      setTopicId(initialSession.topic_id || "__none__");
      setStatus(initialSession.status);
    } else {
      const defaultCourse = courses[0]?.id || "";
      const defaultSub = subjects.find((s) => !defaultCourse || s.course_id === defaultCourse) || subjects[0];
      setTitle("");
      setDescription("");
      setCourseId(defaultSub?.course_id || defaultCourse);
      setSubjectId(defaultSub?.id || "");
      setProfessorId(
        isAdmin
          ? defaultSub?.professor_id || professors[0]?.id || user?.id || ""
          : user?.id || defaultSub?.professor_id || ""
      );
      setDate(getMaputoTodayStr());
      setStartTime("14:00");
      setEndTime("15:30");
      setClassType("online");
      setMeetingUrl("");
      setLocation("");
      setModuleId("__none__");
      setTopicId("__none__");
      setStatus("agendada");
    }
  }, [open, mode, initialSession, courses, subjects, professors, isAdmin, user?.id]);

  useEffect(() => {
    if (!open || !subjectId) {
      setSubjectModules([]);
      setSubjectTopics([]);
      return;
    }
    let active = true;
    (async () => {
      const { data: mods } = await (supabase as any)
        .from("modules")
        .select("id, title")
        .eq("subject_id", subjectId)
        .order("order_index");
      if (!active) return;
      const modList = mods || [];
      setSubjectModules(modList);
      const modIds = modList.map((m: any) => m.id);
      if (modIds.length > 0) {
        const { data: tops } = await (supabase as any)
          .from("topics")
          .select("id, title, module_id")
          .in("module_id", modIds)
          .order("order_index");
        if (active) setSubjectTopics(tops || []);
      } else {
        setSubjectTopics([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, subjectId]);

  const availableSubjects = useMemo(() => {
    if (!courseId) return subjects;
    const filtered = subjects.filter((s) => s.course_id === courseId || !s.course_id);
    return filtered.length > 0 ? filtered : subjects;
  }, [subjects, courseId]);

  const handleSubjectChange = (newSubjectId: string) => {
    setSubjectId(newSubjectId);
    const sub = subjects.find((s) => s.id === newSubjectId);
    if (sub?.course_id) {
      setCourseId(sub.course_id);
    }
    if (isAdmin && sub?.professor_id) {
      setProfessorId(sub.professor_id);
    }
  };

  const durationMinutes = computeDurationFromTimes(startTime, endTime);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (durationMinutes <= 0) {
      toast.error("A hora de término deve ser posterior à hora de início.");
      return;
    }

    setSaving(true);
    try {
      if (mode === "reschedule" && initialSession) {
        await rescheduleClassSession(initialSession.id, date, startTime, endTime);
        toast.success("Aula reagendada e lembretes atualizados automaticamente!");
      } else {
        const payload: ClassFormPayload = {
          title,
          description,
          course_id: courseId,
          subject_id: subjectId,
          professor_id: professorId,
          date,
          start_time: startTime,
          end_time: endTime,
          class_type: classType,
          meeting_url: meetingUrl,
          location,
          module_id: moduleId === "__none__" ? null : moduleId,
          topic_id: topicId === "__none__" ? null : topicId,
          status,
        };
        if (mode === "edit" && initialSession) {
          await updateClassSession(initialSession.id, payload);
          toast.success("Aula atualizada com sucesso!");
        } else {
          await createClassSession(payload, user?.id);
          toast.success("Aula agendada com sucesso e lembretes programados!");
        }
      }
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar aula.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            {mode === "create"
              ? "Agendar Aula"
              : mode === "reschedule"
              ? "Reagendar Aula"
              : "Editar Aula"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Fuso horário oficial: Africa/Maputo (UTC+02:00). Lembretes automáticos serão programados para 24h, 1h, 15 min antes e no início.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode !== "reschedule" && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Título da Aula *</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Introdução a Estruturas de Dados"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Curso *</Label>
                  <Select
                    value={courseId}
                    onValueChange={(val) => {
                      setCourseId(val);
                      const firstSub = subjects.find((s) => s.course_id === val);
                      if (firstSub) {
                        setSubjectId(firstSub.id);
                        if (isAdmin && firstSub.professor_id) setProfessorId(firstSub.professor_id);
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecionar curso" />
                    </SelectTrigger>
                    <SelectContent>
                      {courses.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Disciplina *</Label>
                  <Select value={subjectId} onValueChange={handleSubjectChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecionar disciplina" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableSubjects.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Docente Responsável *</Label>
                  <Select
                    value={professorId}
                    onValueChange={setProfessorId}
                    disabled={!isAdmin}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecionar docente" />
                    </SelectTrigger>
                    <SelectContent>
                      {professors.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Tipo de Aula *</Label>
                  <Select value={classType} onValueChange={(v: ClassType) => setClassType(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="online">Online (Meet / Zoom / Teams)</SelectItem>
                      <SelectItem value="presencial">Presencial</SelectItem>
                      <SelectItem value="gravada">Gravada (Vídeo)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}

          {/* Data e Horário (Maputo) */}
          <div className="p-3.5 rounded-xl bg-muted/40 border space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" />
                Data e Horário (Africa/Maputo)
              </span>
              <Badge variant={durationMinutes > 0 ? "secondary" : "destructive"} className="text-[11px]">
                Duração: {durationMinutes > 0 ? formatDurationMinutes(durationMinutes) : "Horário inválido"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Data *</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hora de início *</Label>
                <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hora de término *</Label>
                <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
              </div>
            </div>
          </div>

          {mode !== "reschedule" && (
            <>
              {(classType === "online" || classType === "gravada") && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold flex items-center gap-1.5">
                    <LinkIcon className="h-3.5 w-3.5 text-primary" />
                    Link de Acesso (Google Meet, Zoom, Microsoft Teams ou vídeo) *
                  </Label>
                  <Input
                    type="url"
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/... ou https://zoom.us/j/... ou https://teams.microsoft.com/..."
                    required
                  />
                </div>
              )}

              {classType === "presencial" && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-primary" />
                    Sala / Local da Aula
                  </Label>
                  <Input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ex: Bloco B — Sala 204"
                  />
                </div>
              )}

              {mode === "edit" && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Estado</Label>
                  <Select value={status} onValueChange={(v: ClassStatus) => setStatus(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="agendada">Agendada</SelectItem>
                      <SelectItem value="em_andamento">Em andamento</SelectItem>
                      <SelectItem value="concluida">Concluída</SelectItem>
                      <SelectItem value="cancelada">Cancelada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {subjectModules.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Módulo Associado (Opcional)</Label>
                    <Select
                      value={moduleId}
                      onValueChange={(v) => {
                        setModuleId(v);
                        setTopicId("__none__");
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Geral da Disciplina" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Geral da Disciplina</SelectItem>
                        {subjectModules.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Tema / Tópico (Opcional)</Label>
                    <Select value={topicId} onValueChange={setTopicId}>
                      <SelectTrigger><SelectValue placeholder="Nenhum tema" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Sem tema específico</SelectItem>
                        {subjectTopics
                          .filter((t) => moduleId === "__none__" || t.module_id === moduleId)
                          .map((t) => (
                            <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Descrição / Conteúdo Programático</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Objetivos, tópicos abordados e orientações para os estudantes..."
                  rows={3}
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || durationMinutes <= 0}>
              {saving
                ? "A guardar..."
                : mode === "reschedule"
                ? "Confirmar Reagendamento"
                : mode === "edit"
                ? "Guardar Alterações"
                : "Agendar Aula"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
