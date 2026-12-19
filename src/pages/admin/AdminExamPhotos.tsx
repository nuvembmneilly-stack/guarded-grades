import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Camera, FileText, Trash2, User, Clock, Search,
  RefreshCw, ImageOff, Eye, Download, ChevronDown, ChevronUp,
  AlertTriangle, Shield, CheckCircle2, UserCheck, ShieldAlert, RotateCcw
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ExamProctoringReportModal } from "@/components/exam/ExamProctoringReportModal";
import { compareFaces } from "@/lib/faceVerification";
import { authorizeStudentRetake } from "@/lib/assessmentRetakeService";

type Photo = {
  id: string;
  photo_url: string;
  photo_path?: string | null;
  student_id: string;
  test_id: string;
  captured_at: string;
  similarity_score?: number | null;
  match_status?: "matched" | "warning" | "mismatch" | "no_face" | string;
};

export default function AdminExamPhotos() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [expandedExam, setExpandedExam] = useState<string | null>("__all__");
  const [lightboxPhoto, setLightboxPhoto] = useState<Photo | null>(null);
  const [selectedReport, setSelectedReport] = useState<{
    studentId: string;
    testId: string;
    studentName: string;
    testTitle: string;
  } | null>(null);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [retakingKey, setRetakingKey] = useState<string | null>(null);

  const handleQuickRetake = async (
    studentId: string,
    testId: string,
    studentName: string,
    testTitle: string
  ) => {
    const key = `${testId}_${studentId}`;
    setRetakingKey(key);
    try {
      await authorizeStudentRetake({
        studentId,
        testId,
        reason: "Repetição autorizada pela administração em Supervisão de Fotos",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${testTitle}".`,
      });
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({
        title: "Erro ao mandar repetir",
        description: err?.message || "Não foi possível autorizar a repetição.",
        variant: "destructive",
      });
    } finally {
      setRetakingKey((curr) => (curr === key ? null : curr));
    }
  };

  const handleReanalyze = async (photo: Photo) => {
    const refUrl = profiles[photo.student_id]?.reference_photo_url;
    if (!refUrl) {
      toast({
        title: "Foto de Referência Ausente",
        description: "O estudante ainda não possui foto oficial cadastrada no perfil.",
        variant: "destructive",
      });
      return;
    }
    setIsReanalyzing(true);
    try {
      const res = await compareFaces(refUrl, photo.photo_url);
      if (res.score !== null) {
        await (supabase as any)
          .from("exam_photos")
          .update({
            similarity_score: res.score,
            match_status: res.status,
          })
          .eq("id", photo.id);

        setLightboxPhoto({
          ...photo,
          similarity_score: res.score,
          match_status: res.status,
        });

        queryClient.invalidateQueries({ queryKey: ["admin-exam-photos"] });

        toast({
          title: "Análise Facial Concluída",
          description: `Correspondência: ${res.score}% (${res.label})`,
        });
      } else {
        toast({
          title: "Aviso de Deteção",
          description: res.label,
          variant: "destructive",
        });
      }
    } catch (err: any) {
      toast({
        title: "Erro na Análise",
        description: err.message || "Falha ao comparar imagens.",
        variant: "destructive",
      });
    } finally {
      setIsReanalyzing(false);
    }
  };

  // Buscar todas as fotos de exame
  const { data: photos = [], isLoading, refetch, error: photosError } = useQuery({
    queryKey: ["admin-exam-photos"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("exam_photos")
        .select("*")
        .order("captured_at", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return ((data || []) as any[]).map((p) => ({
        id: p.id,
        photo_url: p.photo_url,
        photo_path: p.photo_path || null,
        student_id: p.student_id,
        test_id: p.test_id || p.exam_id || "geral",
        captured_at: p.captured_at || p.taken_at || new Date().toISOString(),
        similarity_score: p.similarity_score !== undefined ? p.similarity_score : null,
        match_status: p.match_status || (p.similarity_score !== null ? "matched" : "no_reference"),
      })) as Photo[];
    },
    refetchInterval: 10000,
  });

  // Buscar perfis de estudantes (incluindo foto de referência para validação facial)
  const { data: profiles = {} } = useQuery({
    queryKey: ["admin-photo-profiles", photos.map((p) => p.student_id).join(",")],
    queryFn: async () => {
      if (!photos.length) return {} as Record<string, { full_name: string; reference_photo_url?: string | null }>;
      const ids = [...new Set(photos.map((p) => p.student_id))];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, reference_photo_url, avatar_url")
        .in("id", ids);
      const map: Record<string, { full_name: string; reference_photo_url?: string | null }> = {};
      (profs || []).forEach((p: any) => {
        map[p.id] = {
          full_name: p.full_name,
          reference_photo_url: p.reference_photo_url || p.avatar_url || null,
        };
      });
      return map;
    },
    enabled: photos.length > 0,
  });

  // Buscar títulos dos exames / testes
  const { data: tests = {} } = useQuery({
    queryKey: ["admin-photo-tests", photos.map((p) => p.test_id).join(",")],
    queryFn: async () => {
      if (!photos.length) return {} as Record<string, { title: string; subject?: string }>;
      const ids = [...new Set(photos.map((p) => p.test_id).filter((id) => id !== "geral"))];
      if (!ids.length) return {};

      const { data: ts } = await (supabase as any)
        .from("tests")
        .select("id, title, subjects(name)")
        .in("id", ids);

      const map: Record<string, { title: string; subject?: string }> = {};
      (ts || []).forEach((t: any) => {
        map[t.id] = { title: t.title, subject: t.subjects?.name };
      });
      return map;
    },
    enabled: photos.length > 0,
  });

  // Buscar PDFs submetidos
  const { data: submissions = [] } = useQuery({
    queryKey: ["admin-assessment-submissions"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("assessment_submissions")
        .select("*")
        .order("submitted_at", { ascending: false });
      if (error || !data?.length) return [];

      const studentIds = [...new Set(data.map((s: any) => s.student_id).filter(Boolean))];
      const profileMap: Record<string, { full_name: string }> = {};
      if (studentIds.length > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", studentIds);
        (profs || []).forEach((p: any) => {
          profileMap[p.id] = { full_name: p.full_name };
        });
      }

      return data.map((item: any) => ({
        ...item,
        profiles: item.student_id ? profileMap[item.student_id] || null : null,
      }));
    },
  });

  // Eliminar foto
  const deletePhoto = useMutation({
    mutationFn: async (photo: Photo) => {
      if (photo.photo_path) {
        await supabase.storage.from("exam_photos").remove([photo.photo_path]).catch(() => undefined);
      }
      const { error } = await (supabase as any).from("exam_photos").delete().eq("id", photo.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-exam-photos"] });
      toast({ title: "Foto eliminada", description: "A foto foi removida com sucesso." });
    },
    onError: (err: any) => {
      toast({ title: "Erro ao eliminar", description: err?.message || "Não foi possível eliminar a foto.", variant: "destructive" });
    },
  });

  // Filtrar fotos por pesquisa e por alertas de identidade
  const filteredPhotos = photos.filter((p) => {
    if (onlyAlerts && p.match_status !== "mismatch" && p.match_status !== "warning") {
      return false;
    }
    return true;
  });

  // Agrupar fotos por exame
  const photosByExam = filteredPhotos.reduce((acc: Record<string, Photo[]>, photo) => {
    const key = photo.test_id;
    if (!acc[key]) acc[key] = [];
    acc[key].push(photo);
    return acc;
  }, {});

  const filteredExamIds = Object.keys(photosByExam).filter((testId) => {
    if (!search.trim()) return true;
    const testInfo = tests[testId];
    const testTitle = testInfo?.title?.toLowerCase() || "";
    const subject = testInfo?.subject?.toLowerCase() || "";
    const studentNames = photosByExam[testId]
      .map((p) => profiles[p.student_id]?.full_name?.toLowerCase() || "")
      .join(" ");
    const q = search.toLowerCase();
    return testTitle.includes(q) || subject.includes(q) || studentNames.includes(q);
  });

  const totalPhotos = photos.length;
  const totalExams = Object.keys(photosByExam).length;
  const totalMismatches = photos.filter((p) => p.match_status === "mismatch" || p.match_status === "warning").length;
  const storagePhotos = photos.filter((p) => !p.photo_url?.startsWith("data:")).length;

  return (
    <DashboardLayout role="admin">
      <PageHeader
        title="Fotos de Exames & Reconhecimento Facial"
        subtitle={`Validação de identidade em tempo real · ${totalPhotos} fotos registadas`}
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="h-4 w-4" /> Atualizar
          </Button>
        }
      />

      {/* Estatísticas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-primary">{totalPhotos}</p>
            <p className="text-xs text-muted-foreground mt-1">Total de Fotos</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-secondary">{totalExams}</p>
            <p className="text-xs text-muted-foreground mt-1">Exames com Capturas</p>
          </CardContent>
        </Card>
        <Card className={totalMismatches > 0 ? "border-red-300 bg-red-50/50" : ""}>
          <CardContent className="p-4 text-center">
            <p className={`text-2xl font-bold ${totalMismatches > 0 ? "text-red-600" : "text-emerald-600"}`}>
              {totalMismatches}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Alertas de Identidade</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-emerald-600">{storagePhotos}</p>
            <p className="text-xs text-muted-foreground mt-1">No Storage</p>
          </CardContent>
        </Card>
      </div>

      {/* Barra de pesquisa e Filtros */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por exame, disciplina ou estudante..."
            className="pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button
          variant={onlyAlerts ? "destructive" : "outline"}
          size="sm"
          onClick={() => setOnlyAlerts(!onlyAlerts)}
          className="gap-2 shrink-0"
        >
          <ShieldAlert className="h-4 w-4" />
          {onlyAlerts ? "A mostrar: Apenas Alertas" : "Filtrar por Alertas de IA"}
        </Button>
        {search && (
          <Button variant="ghost" size="sm" onClick={() => setSearch("")}>
            Limpar
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="h-24 animate-pulse bg-muted" />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center text-muted-foreground">
            <Camera className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">Nenhuma foto de exame registada ainda.</p>
            <p className="text-sm mt-1">As fotos e análises de reconhecimento facial aparecem aqui à medida que os exames decorrem.</p>
          </CardContent>
        </Card>
      ) : filteredExamIds.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            <Search className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p>Nenhum resultado encontrado para os filtros selecionados.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {photosError && (
            <Card className="border-red-200 bg-red-50">
              <CardContent className="p-4 flex items-center gap-3 text-red-700">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <div>
                  <p className="font-medium text-sm">Erro ao carregar fotos</p>
                  <p className="text-xs mt-0.5">{String(photosError)}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {filteredExamIds.map((testId) => {
            const examPhotos = photosByExam[testId];
            const testInfo = tests[testId];
            const isExpanded = expandedExam === "__all__" || expandedExam === testId;

            // Agrupar por estudante
            const photosByStudent = examPhotos.reduce((acc: Record<string, Photo[]>, p) => {
              if (!acc[p.student_id]) acc[p.student_id] = [];
              acc[p.student_id].push(p);
              return acc;
            }, {});

            return (
              <Card key={testId} className="overflow-hidden border-border/60">
                {/* Cabeçalho do exame */}
                <CardHeader
                  className="py-4 px-5 cursor-pointer hover:bg-muted/40 transition-colors"
                  onClick={() => setExpandedExam(isExpanded ? null : testId)}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                        <Shield className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm truncate">
                          {testInfo?.title || (testId === "geral" ? "Capturas Gerais" : `Avaliação (${testId.slice(0, 8)})`)}
                        </h3>
                        {testInfo?.subject && (
                          <p className="text-xs text-muted-foreground truncate">{testInfo.subject}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="secondary" className="text-[10px]">
                        <Camera className="h-3 w-3 mr-1" />
                        {examPhotos.length} fotos
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        <User className="h-3 w-3 mr-1" />
                        {Object.keys(photosByStudent).length} estudantes
                      </Badge>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                </CardHeader>

                {/* Fotos dos estudantes */}
                {isExpanded && (
                  <CardContent className="px-5 pb-5 pt-0 space-y-5 border-t">
                    {Object.entries(photosByStudent).map(([studentId, studentPhotos]) => {
                      const studentProf = profiles[studentId];
                      const studentName = studentProf?.full_name || "Estudante";
                      return (
                        <div key={studentId}>
                          <div className="flex items-center justify-between gap-2 mb-3 mt-4">
                            <div className="flex items-center gap-2">
                              <div className="h-7 w-7 rounded-full bg-secondary/20 flex items-center justify-center text-[10px] font-bold text-secondary">
                                {studentName.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                              </div>
                              <span className="text-sm font-medium">{studentName}</span>
                              <Badge variant="outline" className="text-[9px]">{studentPhotos.length} fotos</Badge>
                            </div>
                            <div className="flex items-center gap-2">
                              {studentProf?.reference_photo_url && (
                                <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-[9px] gap-1">
                                  <UserCheck className="h-3 w-3" /> Foto Oficial Registada
                                </Badge>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1 border-slate-300 hover:bg-slate-100"
                                onClick={() =>
                                  setSelectedReport({
                                    studentId,
                                    testId,
                                    studentName,
                                    testTitle: testInfo?.title || "Avaliação",
                                  })
                                }
                              >
                                Relatório Análise Humana
                              </Button>
                              {testId !== "geral" && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={retakingKey === `${testId}_${studentId}`}
                                  className="h-7 text-xs gap-1"
                                  onClick={() =>
                                    handleQuickRetake(
                                      studentId,
                                      testId,
                                      studentName,
                                      testInfo?.title || "Avaliação"
                                    )
                                  }
                                >
                                  <RotateCcw className={`h-3 w-3 ${retakingKey === `${testId}_${studentId}` ? "animate-spin" : ""}`} />
                                  {retakingKey === `${testId}_${studentId}` ? "A libertar..." : "Mandar Repetir"}
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                            {studentPhotos.map((photo) => {
                              const score = photo.similarity_score;
                              const status = photo.match_status || "matched";
                              return (
                                <div
                                  key={photo.id}
                                  className={`group relative rounded-lg overflow-hidden border transition-all cursor-pointer aspect-[4/3] ${status === "mismatch"
                                      ? "border-red-500 shadow-md shadow-red-500/20"
                                      : status === "warning"
                                        ? "border-amber-400"
                                        : "border-border/50 bg-muted"
                                    }`}
                                  onClick={() => setLightboxPhoto(photo)}
                                >
                                  {photo.photo_url ? (
                                    <img
                                      src={photo.photo_url}
                                      alt={`Foto de ${studentName}`}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                      onError={(e) => {
                                        const target = e.target as HTMLImageElement;
                                        target.style.display = "none";
                                        const parent = target.parentElement;
                                        if (parent && !parent.querySelector(".img-error")) {
                                          const err = document.createElement("div");
                                          err.className = "img-error absolute inset-0 flex flex-col items-center justify-center";
                                          err.innerHTML = `<svg class="h-6 w-6 text-muted-foreground/40 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"/></svg><span class="text-[9px] text-muted-foreground">Erro ao carregar</span>`;
                                          parent.appendChild(err);
                                        }
                                      }}
                                    />
                                  ) : (
                                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                                      <ImageOff className="h-6 w-6 text-muted-foreground/40 mb-1" />
                                      <span className="text-[9px] text-muted-foreground">Sem imagem</span>
                                    </div>
                                  )}

                                  {/* Badge de Reconhecimento Facial */}
                                  <div className="absolute top-1.5 left-1.5 z-10">
                                    {score !== null && score !== undefined ? (
                                      <Badge
                                        className={`text-[8px] font-bold px-1.5 py-0.2 shadow-sm ${status === "mismatch"
                                            ? "bg-red-600 text-white animate-pulse"
                                            : status === "warning"
                                              ? "bg-amber-500 text-white"
                                              : "bg-black/75 text-emerald-300 backdrop-blur-sm"
                                          }`}
                                      >
                                         {score}% Match
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-[8px] bg-black/60 text-slate-300 border-white/20">
                                        Sem foto oficial
                                      </Badge>
                                    )}
                                  </div>

                                  {/* Overlay com ações */}
                                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center gap-1.5 opacity-0 group-hover:opacity-100">
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7 bg-white/20 hover:bg-white/40 text-white"
                                      onClick={(e) => { e.stopPropagation(); setLightboxPhoto(photo); }}
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7 bg-red-500/80 hover:bg-red-600 text-white"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (window.confirm(`Eliminar foto de ${studentName}?`)) {
                                          deletePhoto.mutate(photo);
                                        }
                                      }}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>

                                  {/* Timestamp */}
                                  <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-1.5 py-0.5">
                                    <span className="text-[8px] text-white/80 font-mono">
                                      {new Date(photo.captured_at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Lightbox com Comparação Facial Lado a Lado */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-card rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-sm">
                    {profiles[lightboxPhoto.student_id]?.full_name || "Estudante"}
                  </p>
                  <Badge
                    className={`text-[10px] ${lightboxPhoto.match_status === "mismatch"
                        ? "bg-red-600 text-white"
                        : lightboxPhoto.match_status === "warning"
                          ? "bg-amber-500 text-white"
                          : lightboxPhoto.match_status === "no_reference"
                            ? "bg-slate-700 text-slate-200"
                            : "bg-emerald-600 text-white"
                      }`}
                  >
                    {lightboxPhoto.similarity_score !== null && lightboxPhoto.similarity_score !== undefined
                      ? ` ${lightboxPhoto.similarity_score}% Correspondência Facial`
                      : " Sem foto oficial de referência"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {tests[lightboxPhoto.test_id]?.title || "Avaliação"} ·{" "}
                  {new Date(lightboxPhoto.captured_at).toLocaleString("pt-PT")}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs text-blue-600 border-blue-500/30 hover:bg-blue-500/10"
                  disabled={isReanalyzing}
                  onClick={() => handleReanalyze(lightboxPhoto)}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isReanalyzing ? "animate-spin" : ""}`} />
                  {isReanalyzing ? "A analisar..." : "Re-analisar Deteção"}
                </Button>

                {lightboxPhoto.photo_url && !lightboxPhoto.photo_url.startsWith("data:") && (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs" asChild>
                    <a href={lightboxPhoto.photo_url} target="_blank" rel="noreferrer" download>
                      <Download className="h-3.5 w-3.5" /> Download
                    </a>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  className="gap-1.5 text-xs"
                  onClick={() => {
                    if (window.confirm("Eliminar esta foto?")) {
                      deletePhoto.mutate(lightboxPhoto);
                      setLightboxPhoto(null);
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Eliminar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setLightboxPhoto(null)}>✕</Button>
              </div>
            </div>

            {/* Comparação Lado a Lado (Foto Oficial de Perfil vs Captura da Prova) */}
            <div className="bg-slate-950 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center justify-center">
              {/* Foto Oficial de Referência */}
              <div className="space-y-2 text-center">
                <p className="text-xs font-semibold text-blue-400 flex items-center justify-center gap-1.5">
                  <UserCheck className="h-4 w-4" /> Foto de Referência (Perfil Oficial)
                </p>
                <div className="h-64 rounded-xl overflow-hidden bg-black/60 border border-blue-500/30 flex items-center justify-center">
                  {profiles[lightboxPhoto.student_id]?.reference_photo_url ? (
                    <img
                      src={profiles[lightboxPhoto.student_id]?.reference_photo_url!}
                      alt="Foto de Referência Oficial"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="text-slate-400 text-center p-6 space-y-2">
                      <User className="h-12 w-12 mx-auto opacity-40" />
                      <p className="text-xs">O estudante ainda não carregou a foto oficial no perfil.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Captura do Exame */}
              <div className="space-y-2 text-center">
                <p className="text-xs font-semibold text-emerald-400 flex items-center justify-center gap-1.5">
                  <Camera className="h-4 w-4" /> Captura em Tempo Real (Webcam)
                </p>
                <div className="h-64 rounded-xl overflow-hidden bg-black/60 border border-emerald-500/30 flex items-center justify-center">
                  {lightboxPhoto.photo_url ? (
                    <img
                      src={lightboxPhoto.photo_url}
                      alt="Foto do Exame"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="text-slate-400 text-center p-6">
                      <ImageOff className="h-12 w-12 mx-auto opacity-40 mb-2" />
                      <p className="text-xs">Imagem não disponível</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {lightboxPhoto.photo_url?.startsWith("data:") && (
              <div className="px-4 py-2 bg-amber-50 border-t border-amber-100">
                <div className="flex items-center gap-1.5 text-[10px] text-amber-700">
                  <AlertTriangle className="h-3 w-3" />
                  Foto guardada localmente (fallback) — não está no Storage.
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PDFs Submetidos */}
      <Card className="mt-6">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="h-4 w-4" /> PDFs Submetidos
            <Badge variant="secondary" className="text-[10px]">{submissions.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {submissions.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Ainda não há PDFs submetidos.</p>
          ) : (
            <div className="space-y-2">
              {(submissions as any[]).map((item: any) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/30 transition-colors">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{item.profiles?.full_name || "Estudante"}</p>
                    <p className="text-xs text-muted-foreground truncate">{item.file_name}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {item.submitted_at ? new Date(item.submitted_at).toLocaleString("pt-PT") : "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    <Badge variant={item.status === "submitted" ? "outline" : "secondary"} className="text-[9px]">
                      {item.status === "submitted" ? "Submetido" : item.status}
                    </Badge>
                    <a
                      href={item.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary hover:underline underline-offset-2 text-xs font-medium"
                    >
                      Abrir PDF
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal de Relatório de Eventos para Análise Humana */}
      {selectedReport && (
        <ExamProctoringReportModal
          open={!!selectedReport}
          onOpenChange={(open) => !open && setSelectedReport(null)}
          studentId={selectedReport.studentId}
          testId={selectedReport.testId}
          studentName={selectedReport.studentName}
          testTitle={selectedReport.testTitle}
          onRetakeAuthorized={() => queryClient.invalidateQueries()}
        />
      )}
    </DashboardLayout>
  );
}
