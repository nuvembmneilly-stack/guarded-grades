import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  Download,
  RefreshCw,
  User,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  UserX,
  UserCheck,
  Clock,
  CameraOff,
  X,
  Trash2,
  Pause,
  Play,
  Timer,
} from "lucide-react";
import { NeuralFaceTestModal } from "@/components/admin/NeuralFaceTestModal";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { format, formatDistanceToNow, isWithinInterval, startOfDay, endOfDay, subDays } from "date-fns";
import { pt } from "date-fns/locale";
import {
  AutoDeleteConfig,
  PhotoScheduleEntry,
  RETENTION_PRESETS,
  computeInitialDeleteAt,
  extractStorageLocationFromUrl,
  formatCountdown,
  isValidUuid,
  sanitizeLegacyStorageUrl,
  loadAutoDeleteConfig,
  loadPhotoSchedules,
  saveAutoDeleteConfig,
  savePhotoSchedules,
  fetchRemoteRetentionState,
  saveRemoteRetentionState,
} from "@/lib/identityPhotoRetention";

export interface VerificationRecord {
  id: string;
  estudante_id: string;
  data_verificacao: string;
  resultado: "correspondencia" | "nao_correspondencia" | "inconclusivo";
  pontuacao_similaridade: number | null;
  limiar_aplicado: number;
  motivo: string | null;
  estado_revisao: "pendente" | "revista" | "encerrada";
  revisto_por: string | null;
  data_revisao: string | null;
  notas_revisao: string | null;
  foto_capturada_url: string | null;
  foto_referencia_url?: string | null;
  suspeita?: boolean;
  nivel_alerta?: "normal" | "atencao" | "critico";
  user_agent?: string | null;
  ip_address?: string | null;
  metadados: any;
  estudante?: {
    full_name: string;
    email: string;
    avatar_url: string | null;
    reference_photo_url: string | null;
  } | null;
  revisor?: {
    full_name: string;
  } | null;
}

const ITEMS_PER_PAGE = 10;

type QuickViewTab = "todas" | "suspeitas" | "pendentes" | "revistas";

function getInitials(name?: string | null) {
  if (!name) return "E";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function AdminIdentityVerifications() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Filtros e vista ativa
  const [activeTab, setActiveTab] = useState<QuickViewTab>("todas");
  const [searchTerm, setSearchTerm] = useState("");
  const [resultadoFilter, setResultadoFilter] = useState<string>("todos");
  const [periodoFilter, setPeriodoFilter] = useState<string>("todos");
  const [dataInicio, setDataInicio] = useState<string>("");
  const [dataFim, setDataFim] = useState<string>("");

  // Paginação
  const [currentPage, setCurrentPage] = useState(1);

  // Modal de revisão e teste do modelo
  const [selectedRecord, setSelectedRecord] = useState<VerificationRecord | null>(null);
  const [reviewState, setReviewState] = useState<"pendente" | "revista" | "encerrada">("revista");
  const [reviewNotes, setReviewNotes] = useState("");
  const [showNeuralTestModal, setShowNeuralTestModal] = useState(false);

  // Eliminação de foto e cronómetro decrescente automático
  const [autoDeleteConfig, setAutoDeleteConfig] = useState<AutoDeleteConfig>(() => loadAutoDeleteConfig());
  const [photoSchedules, setPhotoSchedules] = useState<Record<string, PhotoScheduleEntry>>(() =>
    loadPhotoSchedules()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const deletingIdsRef = useRef<Set<string>>(new Set());
  const invalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleBatchedInvalidate = useCallback(() => {
    if (invalidateTimerRef.current) clearTimeout(invalidateTimerRef.current);
    invalidateTimerRef.current = setTimeout(() => {
      queryClient.invalidateQueries({ queryKey: ["admin-identity-verifications"] });
    }, 600);
  }, [queryClient]);

  useEffect(() => {
    return () => {
      if (invalidateTimerRef.current) clearTimeout(invalidateTimerRef.current);
    };
  }, []);

  // Sincronizar configuração e cronómetros de retenção com o Supabase entre administradores
  useEffect(() => {
    let active = true;
    fetchRemoteRetentionState().then((remote) => {
      if (!active || !remote) return;
      setAutoDeleteConfig(remote.config);
      setPhotoSchedules(remote.schedules);
    });
    return () => {
      active = false;
    };
  }, []);

  const {
    data: verifications = [],
    isLoading,
    isRefetching,
    refetch,
  } = useQuery<VerificationRecord[]>({
    queryKey: ["admin-identity-verifications"],
    retry: 1,
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      // Selecionar apenas colunas necessárias (omitem-se metadados pesados para evitar statement timeout)
      const { data: dbData, error } = await (supabase as any)
        .from("verificacoes_identidade")
        .select(
          "id, estudante_id, data_verificacao, resultado, pontuacao_similaridade, limiar_aplicado, motivo, estado_revisao, revisto_por, data_revisao, notas_revisao, foto_capturada_url, foto_referencia_url, suspeita, nivel_alerta, user_agent, ip_address, created_at"
        )
        .order("data_verificacao", { ascending: false })
        .limit(150);

      if (error) {
        console.warn("Aviso ao carregar verificacoes_identidade da BD:", error.message);
      }

      const rawRecords: any[] = [...(dbData || [])];

      try {
        const localRecords: any[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith("verification_history_")) {
            const rawList = JSON.parse(window.localStorage.getItem(key) || "[]");
            if (Array.isArray(rawList)) {
              // Limpar URLs antigas do Docker local (127.0.0.1:54321) para não gerar ERR_CONNECTION_REFUSED
              let localChanged = false;
              const cleaned = rawList.map((item: any) => {
                const safeCap = sanitizeLegacyStorageUrl(item?.foto_capturada_url);
                const safeRef = sanitizeLegacyStorageUrl(item?.foto_referencia_url);
                if (safeCap !== (item?.foto_capturada_url ?? null) || safeRef !== (item?.foto_referencia_url ?? null)) {
                  localChanged = true;
                  return {
                    ...item,
                    foto_capturada_url: safeCap,
                    foto_referencia_url: safeRef,
                  };
                }
                return item;
              });
              if (localChanged) {
                window.localStorage.setItem(key, JSON.stringify(cleaned));
              }
              localRecords.push(...cleaned);
            }
          }
        }
        if (localRecords.length > 0) {
          const existingIds = new Set(rawRecords.map((r: any) => r.id));
          for (const lr of localRecords) {
            const hasDbMatch = rawRecords.some(
              (dbRow: any) =>
                dbRow.estudante_id === lr.estudante_id &&
                Math.abs(
                  new Date(dbRow.data_verificacao).getTime() -
                    new Date(lr.data_verificacao).getTime()
                ) < 15000
            );
            if (!existingIds.has(lr.id) && !hasDbMatch) {
              rawRecords.push(lr);
            }
          }
        }
      } catch {}

      rawRecords.sort(
        (a: any, b: any) =>
          new Date(b.data_verificacao).getTime() - new Date(a.data_verificacao).getTime()
      );

      const studentIds = Array.from(new Set(rawRecords.map((r: any) => r.estudante_id).filter(Boolean)));
      const profileMap: Record<string, any> = {};

      if (studentIds.length > 0) {
        const { data: profiles } = await (supabase as any)
          .from("profiles")
          .select("id, full_name, email, avatar_url, reference_photo_url")
          .in("id", studentIds);

        if (profiles) {
          for (const p of profiles) {
            profileMap[p.id] = p;
          }
        }
      }

      return rawRecords.map((r: any) => {
        const isSuspicious =
          r.suspeita === true ||
          r.resultado === "nao_correspondencia" ||
          (r.metadados && r.metadados.alerta_intruso === true);

        const safeCaptured = sanitizeLegacyStorageUrl(r.foto_capturada_url);
        const safeRef = sanitizeLegacyStorageUrl(
          r.foto_referencia_url ||
            profileMap[r.estudante_id]?.reference_photo_url ||
            profileMap[r.estudante_id]?.avatar_url ||
            null
        );

        const prof = profileMap[r.estudante_id];

        return {
          ...r,
          foto_capturada_url: safeCaptured,
          foto_referencia_url: safeRef,
          suspeita: isSuspicious,
          nivel_alerta: r.nivel_alerta || (r.resultado === "nao_correspondencia" ? "critico" : "normal"),
          estudante: prof
            ? {
                ...prof,
                avatar_url: sanitizeLegacyStorageUrl(prof.avatar_url),
                reference_photo_url: sanitizeLegacyStorageUrl(prof.reference_photo_url),
              }
            : {
                full_name: "Estudante",
                email: "—",
                avatar_url: null,
                reference_photo_url: null,
              },
        };
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async ({
      id,
      estado,
      notas,
      decision = "manual",
      record,
    }: {
      id: string;
      estado: "pendente" | "revista" | "encerrada";
      notas: string;
      decision?: "approve" | "diverge" | "homologate" | "manual";
      record?: VerificationRecord;
    }) => {
      const nowIso = new Date().toISOString();
      const updatePayload: Record<string, any> = {
        estado_revisao: estado,
        notas_revisao: notas,
        revisto_por: user?.id || null,
        data_revisao: nowIso,
      };

      if (decision === "approve" || decision === "homologate") {
        updatePayload.resultado = "correspondencia";
        updatePayload.suspeita = false;
        updatePayload.nivel_alerta = "normal";
      } else if (decision === "diverge") {
        updatePayload.resultado = "nao_correspondencia";
        updatePayload.suspeita = true;
        updatePayload.nivel_alerta = "critico";
      }

      const isUuid = isValidUuid(id);
      let persistedId = id;

      if (isUuid) {
        const { data: updatedRow, error } = await (supabase as any)
          .from("verificacoes_identidade")
          .update(updatePayload)
          .eq("id", id)
          .select("id")
          .maybeSingle();

        if (error) {
          throw new Error(`Erro na base de dados: ${error.message}`);
        }
        if (!updatedRow) {
          throw new Error("Registo não encontrado ou sem permissão de administrador para atualizar.");
        }
      } else if (record?.estudante_id) {
        const { data: insertedRow, error: insertErr } = await (supabase as any)
          .from("verificacoes_identidade")
          .insert({
            estudante_id: record.estudante_id,
            data_verificacao: record.data_verificacao || nowIso,
            resultado: updatePayload.resultado || record.resultado || "inconclusivo",
            pontuacao_similaridade: record.pontuacao_similaridade ?? null,
            limiar_aplicado: record.limiar_aplicado ?? 68,
            motivo: record.motivo || null,
            foto_capturada_url: record.foto_capturada_url || null,
            foto_referencia_url: record.foto_referencia_url || null,
            suspeita: updatePayload.suspeita ?? record.suspeita ?? false,
            nivel_alerta: updatePayload.nivel_alerta || record.nivel_alerta || "normal",
            metadados: record.metadados || {},
            ...updatePayload,
          })
          .select("id")
          .single();

        if (insertErr) {
          throw new Error(`Não foi possível persistir o registo local na base de dados: ${insertErr.message}`);
        }
        persistedId = insertedRow.id;
      }

      const targetStudentId = record?.estudante_id || selectedRecord?.estudante_id;
      if (targetStudentId) {
        await (supabase as any)
          .from("activity_logs")
          .insert({
            user_id: targetStudentId,
            action: "admin_identity_review",
            details: {
              verification_id: persistedId,
              estado_revisao: estado,
              decision,
              notes: notas,
              reviewed_by: user?.id || null,
              timestamp: nowIso,
            },
          })
          .then(undefined, () => undefined);

        if (decision === "approve" || decision === "diverge" || decision === "homologate") {
          const notifTitle =
            decision === "diverge"
              ? "Divergência de identidade sinalizada"
              : decision === "homologate"
              ? "Fotografia oficial de perfil atualizada"
              : "Verificação de identidade aprovada";
          const notifMessage =
            decision === "diverge"
              ? "A administração registou uma divergência na tua verificação facial. Atualiza a tua fotografia oficial ou contacta a secretaria."
              : decision === "homologate"
              ? "A administração definiu a tua captura mais recente como fotografia oficial do perfil."
              : "A tua verificação de identidade foi revista e confirmada pela administração.";

          await (supabase as any)
            .from("notifications")
            .insert({
              user_id: targetStudentId,
              title: notifTitle,
              message: notifMessage,
              type: "general",
              link: "/student",
              metadata: {
                verification_id: persistedId,
                decision,
              },
            })
            .then(undefined, () => undefined);
        }
      }

      try {
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith("verification_history_")) {
            const list = JSON.parse(window.localStorage.getItem(key) || "[]");
            const updated = list.map((item: any) =>
              item.id === id ? { ...item, id: persistedId, ...updatePayload } : item
            );
            window.localStorage.setItem(key, JSON.stringify(updated));
          }
        }
      } catch {}

      return { id: persistedId, ...updatePayload };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-identity-verifications"] });
      queryClient.invalidateQueries({ queryKey: ["admin-students"] });
      toast({
        title: "Revisão guardada",
        description: "O parecer administrativo foi gravado com sucesso na base de dados.",
      });
      setSelectedRecord(null);
    },
    onError: (err: any) => {
      toast({
        title: "Erro ao guardar revisão",
        description: err?.message || "Não foi possível atualizar o registo.",
        variant: "destructive",
      });
    },
  });

  // Eliminação manual ou automática da foto capturada (Storage + BD + histórico local)
  const deleteCapturedPhoto = useCallback(
    async (record: VerificationRecord, options?: { automatic?: boolean }) => {
      if (!record?.foto_capturada_url) return;
      if (deletingIdsRef.current.has(record.id)) return;

      deletingIdsRef.current.add(record.id);
      setDeletingPhotoId(record.id);

      try {
        const storageLoc = extractStorageLocationFromUrl(record.foto_capturada_url);
        if (storageLoc) {
          await supabase.storage
            .from(storageLoc.bucket)
            .remove([storageLoc.path])
            .catch(() => undefined);
        }

        const deletedAt = new Date().toISOString();
        const updatedMeta = {
          ...(record.metadados || {}),
          historico_fotos_sessao: undefined,
          foto_eliminada_em: deletedAt,
          foto_eliminada_modo: options?.automatic ? "automatico" : "manual",
        };

        // Apenas atualizar na BD quando o id for um UUID real (evita erro 400 para registos "local_*")
        if (isValidUuid(record.id)) {
          const { error } = await (supabase as any)
            .from("verificacoes_identidade")
            .update({
              foto_capturada_url: null,
              metadados: updatedMeta,
            })
            .eq("id", record.id);

          if (error) {
            console.warn("Aviso ao atualizar eliminação da foto na BD:", error.message);
          }
        }

        try {
          for (let i = 0; i < window.localStorage.length; i++) {
            const key = window.localStorage.key(i);
            if (key && key.startsWith("verification_history_")) {
              const list = JSON.parse(window.localStorage.getItem(key) || "[]");
              if (Array.isArray(list)) {
                const updatedList = list.map((item: any) =>
                  item.id === record.id
                    ? { ...item, foto_capturada_url: null, metadados: updatedMeta }
                    : item
                );
                window.localStorage.setItem(key, JSON.stringify(updatedList));
              }
            }
          }
        } catch {}

        setPhotoSchedules((prev) => {
          const next = { ...prev };
          delete next[record.id];
          savePhotoSchedules(next);
          return next;
        });

        setSelectedRecord((prev) =>
          prev && prev.id === record.id
            ? { ...prev, foto_capturada_url: null, metadados: updatedMeta }
            : prev
        );

        if (options?.automatic) {
          scheduleBatchedInvalidate();
        } else {
          queryClient.invalidateQueries({ queryKey: ["admin-identity-verifications"] });
          toast({
            title: "Foto capturada eliminada",
            description: "A fotografia capturada foi removida permanentemente do registo.",
          });
        }
      } catch (err: any) {
        if (!options?.automatic) {
          toast({
            title: "Erro ao eliminar fotografia",
            description: err?.message || "Não foi possível remover a fotografia.",
            variant: "destructive",
          });
        }
      } finally {
        deletingIdsRef.current.delete(record.id);
        setDeletingPhotoId((curr) => (curr === record.id ? null : curr));
      }
    },
    [queryClient, scheduleBatchedInvalidate, toast]
  );

  // Inicializar agendas de eliminação automática para registos com foto capturada
  useEffect(() => {
    if (!autoDeleteConfig.enabled || verifications.length === 0) return;
    const currentNow = Date.now();
    let changed = false;
    const nextSchedules = { ...photoSchedules };

    for (const r of verifications) {
      if (r.foto_capturada_url && !nextSchedules[r.id]) {
        nextSchedules[r.id] = {
          deleteAt: computeInitialDeleteAt(
            r.data_verificacao,
            autoDeleteConfig.durationSeconds,
            currentNow
          ),
          paused: false,
        };
        changed = true;
      }
    }

    if (changed) {
      setPhotoSchedules(nextSchedules);
      savePhotoSchedules(nextSchedules);
      saveRemoteRetentionState(autoDeleteConfig, nextSchedules, user?.id);
    }
  }, [verifications, autoDeleteConfig, photoSchedules, user?.id]);

  // Cronómetro em tempo real (tick 1s) e disparo controlado de eliminação automática
  useEffect(() => {
    const interval = window.setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      if (!autoDeleteConfig.enabled) return;

      const expired = verifications.filter((record) => {
        if (!record.foto_capturada_url) return false;
        const entry = photoSchedules[record.id];
        if (!entry || entry.paused) return false;
        return entry.deleteAt <= currentNow && !deletingIdsRef.current.has(record.id);
      });

      if (expired.length > 0) {
        // Processar em lote moderado (máx. 5 por ciclo) para não saturar ligações
        for (const record of expired.slice(0, 5)) {
          deleteCapturedPhoto(record, { automatic: true });
        }
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [autoDeleteConfig.enabled, verifications, photoSchedules, deleteCapturedPhoto]);

  const handleToggleAutoDelete = (enabled: boolean) => {
    const nextConfig = { ...autoDeleteConfig, enabled };
    setAutoDeleteConfig(nextConfig);
    saveAutoDeleteConfig(nextConfig);
    saveRemoteRetentionState(nextConfig, photoSchedules, user?.id);
    toast({
      title: enabled ? "Eliminação automática ativada" : "Eliminação automática pausada",
      description: enabled
        ? "As fotografias capturadas serão removidas quando o cronómetro expirar."
        : "Os cronómetros de eliminação automática foram interrompidos.",
    });
  };

  const handleChangeRetentionSeconds = (secondsStr: string) => {
    const seconds = parseInt(secondsStr, 10);
    if (!seconds || seconds <= 0) return;

    const nextConfig: AutoDeleteConfig = { enabled: true, durationSeconds: seconds };
    setAutoDeleteConfig(nextConfig);
    saveAutoDeleteConfig(nextConfig);

    const targetTime = Date.now() + seconds * 1000;
    const updatedSchedules: Record<string, PhotoScheduleEntry> = { ...photoSchedules };
    for (const r of verifications) {
      if (r.foto_capturada_url) {
        updatedSchedules[r.id] = {
          deleteAt: targetTime,
          paused: photoSchedules[r.id]?.paused ?? false,
        };
      }
    }
    setPhotoSchedules(updatedSchedules);
    savePhotoSchedules(updatedSchedules);
    saveRemoteRetentionState(nextConfig, updatedSchedules, user?.id);

    const preset = RETENTION_PRESETS.find((p) => p.seconds === seconds);
    toast({
      title: "Prazo de retenção atualizado",
      description: `Cronómetros redefinidos para ${preset?.label || `${seconds}s`}.`,
    });
  };

  const handleToggleRecordPause = (recordId: string) => {
    const current = photoSchedules[recordId];
    const currentNow = Date.now();
    const updated: Record<string, PhotoScheduleEntry> = {
      ...photoSchedules,
      [recordId]: current
        ? {
            deleteAt: current.paused
              ? currentNow + autoDeleteConfig.durationSeconds * 1000
              : current.deleteAt,
            paused: !current.paused,
          }
        : {
            deleteAt: currentNow + autoDeleteConfig.durationSeconds * 1000,
            paused: true,
          },
    };
    setPhotoSchedules(updated);
    savePhotoSchedules(updated);
    saveRemoteRetentionState(autoDeleteConfig, updated, user?.id);
  };

  const handleSetRecordCountdown = (recordId: string, seconds: number) => {
    const target = Date.now() + seconds * 1000;
    const updated: Record<string, PhotoScheduleEntry> = {
      ...photoSchedules,
      [recordId]: {
        deleteAt: target,
        paused: false,
      },
    };
    setPhotoSchedules(updated);
    savePhotoSchedules(updated);
    let nextCfg = autoDeleteConfig;
    if (!autoDeleteConfig.enabled) {
      nextCfg = { ...autoDeleteConfig, enabled: true };
      setAutoDeleteConfig(nextCfg);
      saveAutoDeleteConfig(nextCfg);
    }
    saveRemoteRetentionState(nextCfg, updated, user?.id);
  };

  // Estatísticas globais para os cartões e contadores das abas
  const globalStats = useMemo(() => {
    const total = verifications.length;
    const correspondencias = verifications.filter((r) => r.resultado === "correspondencia").length;
    const naoCorrespondencias = verifications.filter((r) => r.resultado === "nao_correspondencia").length;
    const inconclusivas = verifications.filter((r) => r.resultado === "inconclusivo").length;
    const pendentesRevisao = verifications.filter((r) => r.estado_revisao === "pendente").length;
    const revistas = verifications.filter((r) => r.estado_revisao !== "pendente").length;
    const tentativasSuspeitas = verifications.filter(
      (r) => r.suspeita === true || r.resultado === "nao_correspondencia"
    ).length;

    const avaliaveis = correspondencias + naoCorrespondencias;
    const taxaCorrespondencia = avaliaveis > 0 ? Math.round((correspondencias / avaliaveis) * 100) : 0;

    return {
      total,
      correspondencias,
      naoCorrespondencias,
      inconclusivas,
      pendentesRevisao,
      revistas,
      tentativasSuspeitas,
      taxaCorrespondencia,
    };
  }, [verifications]);

  // Filtragem combinada (aba + pesquisa + selects)
  const filteredRecords = useMemo(() => {
    return verifications.filter((record) => {
      if (activeTab === "suspeitas" && !record.suspeita && record.resultado !== "nao_correspondencia") {
        return false;
      }
      if (activeTab === "pendentes" && record.estado_revisao !== "pendente") {
        return false;
      }
      if (activeTab === "revistas" && record.estado_revisao === "pendente") {
        return false;
      }

      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const nameMatch = record.estudante?.full_name?.toLowerCase().includes(query);
        const emailMatch = record.estudante?.email?.toLowerCase().includes(query);
        const idMatch = record.estudante_id?.toLowerCase().includes(query);
        if (!nameMatch && !emailMatch && !idMatch) return false;
      }

      if (resultadoFilter !== "todos" && record.resultado !== resultadoFilter) {
        return false;
      }

      const recordDate = new Date(record.data_verificacao);
      const now = new Date();

      if (periodoFilter === "hoje") {
        if (!isWithinInterval(recordDate, { start: startOfDay(now), end: endOfDay(now) })) return false;
      } else if (periodoFilter === "7dias") {
        if (recordDate < startOfDay(subDays(now, 7))) return false;
      } else if (periodoFilter === "30dias") {
        if (recordDate < startOfDay(subDays(now, 30))) return false;
      } else if (periodoFilter === "personalizado") {
        if (dataInicio && recordDate < startOfDay(new Date(dataInicio))) return false;
        if (dataFim && recordDate > endOfDay(new Date(dataFim))) return false;
      }

      return true;
    });
  }, [verifications, activeTab, searchTerm, resultadoFilter, periodoFilter, dataInicio, dataFim]);

  const hasActiveFilters =
    activeTab !== "todas" ||
    searchTerm.trim() !== "" ||
    resultadoFilter !== "todos" ||
    periodoFilter !== "todos" ||
    dataInicio !== "" ||
    dataFim !== "";

  const resetFilters = () => {
    setActiveTab("todas");
    setSearchTerm("");
    setResultadoFilter("todos");
    setPeriodoFilter("todos");
    setDataInicio("");
    setDataFim("");
    setCurrentPage(1);
  };

  const totalPages = Math.ceil(filteredRecords.length / ITEMS_PER_PAGE) || 1;
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredRecords.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredRecords, currentPage]);

  const handleExportCSV = () => {
    if (filteredRecords.length === 0) {
      toast({
        title: "Sem registos para exportar",
        description: "Ajuste os filtros para incluir pelo menos um registo.",
        variant: "destructive",
      });
      return;
    }

    const headers = [
      "ID da Verificacao",
      "Nome do Estudante",
      "Codigo do Estudante",
      "Email Institucional",
      "Data e Hora",
      "Resultado",
      "Similaridade (%)",
      "Limiar Aplicado (%)",
      "Tentativa Suspeita",
      "Nivel de Alerta",
      "Motivo da Ocorrencia",
      "Estado da Revisao",
      "Notas de Revisao",
    ];

    const escapeCsv = (str: any) => {
      if (str === null || str === undefined) return '""';
      return `"${String(str).replace(/"/g, '""')}"`;
    };

    const rows = filteredRecords.map((r) => [
      escapeCsv(r.id),
      escapeCsv(r.estudante?.full_name || "Estudante"),
      escapeCsv(r.estudante_id ? r.estudante_id.slice(0, 8).toUpperCase() : "N/D"),
      escapeCsv(r.estudante?.email || "—"),
      escapeCsv(format(new Date(r.data_verificacao), "yyyy-MM-dd HH:mm:ss")),
      escapeCsv(
        r.resultado === "correspondencia"
          ? "Correspondência"
          : r.resultado === "nao_correspondencia"
          ? "Não correspondente"
          : "Inconclusivo"
      ),
      escapeCsv(r.pontuacao_similaridade !== null ? `${r.pontuacao_similaridade}%` : "N/D"),
      escapeCsv(`${r.limiar_aplicado}%`),
      escapeCsv(r.suspeita ? "SIM" : "NÃO"),
      escapeCsv(r.nivel_alerta || "normal"),
      escapeCsv(r.motivo || "—"),
      escapeCsv(r.estado_revisao),
      escapeCsv(r.notas_revisao || "—"),
    ]);

    const csvContent = "\uFEFF" + [headers.join(";"), ...rows.map((row) => row.join(";"))].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `verificacoes_identidade_${format(new Date(), "yyyyMMdd_HHmm")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: "Relatório exportado",
      description: `${filteredRecords.length} registos exportados em formato CSV.`,
    });
  };

  const openDetails = (record: VerificationRecord) => {
    setSelectedRecord(record);
    setReviewState(record.estado_revisao);
    setReviewNotes(record.notas_revisao || "");
  };

  const handleHomologatePhoto = async (record: VerificationRecord) => {
    if (!record.foto_capturada_url) return;
    try {
      const { error: profileError } = await (supabase as any)
        .from("profiles")
        .update({ reference_photo_url: record.foto_capturada_url })
        .eq("id", record.estudante_id);

      if (profileError) {
        throw new Error(profileError.message);
      }

      const note = "Captura homologada como fotografia oficial do perfil pelo administrador.";
      setReviewState("revista");
      setReviewNotes(note);
      await reviewMutation.mutateAsync({
        id: record.id,
        estado: "revista",
        notas: note,
        decision: "homologate",
        record,
      });

      toast({
        title: "Foto oficial atualizada",
        description: "A imagem capturada foi definida como referência do perfil.",
      });
    } catch (err: any) {
      toast({
        title: "Erro ao atualizar foto oficial",
        description: err?.message || "Não foi possível atualizar o perfil.",
        variant: "destructive",
      });
    }
  };

  return (
    <DashboardLayout role="admin">
      <div className="space-y-6 max-w-7xl mx-auto">
        <PageHeader
          title="Verificação de Identidade Facial"
          subtitle="Revisão de confirmações biométricas, comparação visual e gestão de alertas"
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isLoading || isRefetching}
                className="gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
                Atualizar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowNeuralTestModal(true)}
                className="gap-1.5"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Testar modelo
              </Button>
              <Button size="sm" onClick={handleExportCSV} className="gap-1.5">
                <Download className="h-3.5 w-3.5" />
                Exportar CSV
              </Button>
            </>
          }
        />

        {/* Resumo operacional limpo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border rounded-xl p-5 shadow-card">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">Total de verificações</span>
              <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-heading font-bold mt-2 tabular-nums">{globalStats.total}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Taxa de correspondência: {globalStats.taxaCorrespondencia}%
            </p>
          </div>

          <div className="bg-card border rounded-xl p-5 shadow-card">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">Confirmadas</span>
              <div className="h-9 w-9 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-heading font-bold mt-2 tabular-nums">{globalStats.correspondencias}</p>
            <p className="text-xs text-muted-foreground mt-1">Identidade validada sem divergências</p>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab("suspeitas");
              setCurrentPage(1);
            }}
            className="text-left bg-card border rounded-xl p-5 shadow-card hover:border-border/80 hover:bg-muted/20 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">Alertas / Suspeitas</span>
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center ${
                  globalStats.tentativasSuspeitas > 0
                    ? "bg-destructive/10 text-destructive"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <ShieldAlert className="h-4 w-4" />
              </div>
            </div>
            <p
              className={`text-2xl font-heading font-bold mt-2 tabular-nums ${
                globalStats.tentativasSuspeitas > 0 ? "text-destructive" : "text-foreground"
              }`}
            >
              {globalStats.tentativasSuspeitas}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {globalStats.tentativasSuspeitas > 0
                ? "Clique para filtrar ocorrências"
                : "Nenhuma divergência registada"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("pendentes");
              setCurrentPage(1);
            }}
            className="text-left bg-card border rounded-xl p-5 shadow-card hover:border-border/80 hover:bg-muted/20 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">Pendentes de revisão</span>
              <div className="h-9 w-9 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-heading font-bold mt-2 tabular-nums">{globalStats.pendentesRevisao}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {globalStats.inconclusivas} inconclusivas no histórico
            </p>
          </button>
        </div>

        {/* Tabela principal + barra de filtros integrada */}
        <Card className="border shadow-card overflow-hidden">
          <div className="p-4 border-b space-y-3 bg-card">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Abas de triagem rápida */}
              <Tabs
                value={activeTab}
                onValueChange={(val) => {
                  setActiveTab(val as QuickViewTab);
                  setCurrentPage(1);
                }}
              >
                <TabsList className="h-9">
                  <TabsTrigger value="todas" className="text-xs px-3">
                    Todas ({globalStats.total})
                  </TabsTrigger>
                  <TabsTrigger value="suspeitas" className="text-xs px-3 gap-1.5">
                    Suspeitas
                    {globalStats.tentativasSuspeitas > 0 && (
                      <span className="inline-flex items-center justify-center px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-destructive/15 text-destructive">
                        {globalStats.tentativasSuspeitas}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="pendentes" className="text-xs px-3">
                    Pendentes ({globalStats.pendentesRevisao})
                  </TabsTrigger>
                  <TabsTrigger value="revistas" className="text-xs px-3">
                    Revistas ({globalStats.revistas})
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {/* Controlos de pesquisa e filtro */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Pesquisar estudante..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="pl-8 h-9 text-xs"
                  />
                </div>

                <Select
                  value={resultadoFilter}
                  onValueChange={(val) => {
                    setResultadoFilter(val);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-9 text-xs w-[150px]">
                    <SelectValue placeholder="Resultado" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos resultados</SelectItem>
                    <SelectItem value="correspondencia">Confirmada</SelectItem>
                    <SelectItem value="nao_correspondencia">Não correspondente</SelectItem>
                    <SelectItem value="inconclusivo">Inconclusivo</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={periodoFilter}
                  onValueChange={(val) => {
                    setPeriodoFilter(val);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-9 text-xs w-[145px]">
                    <SelectValue placeholder="Período" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todo o histórico</SelectItem>
                    <SelectItem value="hoje">Hoje</SelectItem>
                    <SelectItem value="7dias">Últimos 7 dias</SelectItem>
                    <SelectItem value="30dias">Últimos 30 dias</SelectItem>
                    <SelectItem value="personalizado">Personalizado</SelectItem>
                  </SelectContent>
                </Select>

                {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={resetFilters}
                    className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar
                  </Button>
                )}
              </div>
            </div>

            {periodoFilter === "personalizado" && (
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">De</span>
                  <Input
                    type="date"
                    value={dataInicio}
                    onChange={(e) => {
                      setDataInicio(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-8 w-auto text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Até</span>
                  <Input
                    type="date"
                    value={dataFim}
                    onChange={(e) => {
                      setDataFim(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-8 w-auto text-xs"
                  />
                </div>
              </div>
            )}

            {/* Barra de retenção e eliminação automática de fotos capturadas */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t text-xs">
              <div className="flex items-center gap-2.5">
                <Switch
                  checked={autoDeleteConfig.enabled}
                  onCheckedChange={handleToggleAutoDelete}
                  aria-label="Ativar eliminação automática de fotos capturadas"
                />
                <span className="font-medium text-foreground flex items-center gap-1.5">
                  <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                  Eliminação automática das capturas
                </span>
                <span className="text-muted-foreground hidden sm:inline">
                  {autoDeleteConfig.enabled
                    ? "— contagem decrescente ativa"
                    : "— desativada"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">Prazo após registo:</span>
                <Select
                  value={String(autoDeleteConfig.durationSeconds)}
                  onValueChange={handleChangeRetentionSeconds}
                >
                  <SelectTrigger className="h-8 text-xs w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RETENTION_PRESETS.map((preset) => (
                      <SelectItem key={preset.seconds} value={String(preset.seconds)}>
                        {preset.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                  <th className="py-3 px-4">Estudante</th>
                  <th className="py-3 px-4">Referência / Captura</th>
                  <th className="py-3 px-4">Resultado</th>
                  <th className="py-3 px-4">Ocorrência</th>
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Revisão</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-muted-foreground text-sm">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-muted-foreground" />
                      A carregar registos de verificação...
                    </td>
                  </tr>
                ) : paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-muted-foreground text-sm">
                      Nenhuma verificação encontrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((record) => {
                    const studentName = record.estudante?.full_name || "Estudante";
                    const photoRef =
                      record.foto_referencia_url ||
                      record.estudante?.reference_photo_url ||
                      record.estudante?.avatar_url;
                    const photoCaptured = record.foto_capturada_url;
                    const isSuspicious =
                      record.suspeita === true || record.resultado === "nao_correspondencia";

                    return (
                      <tr
                        key={record.id}
                        onClick={() => openDetails(record)}
                        className="cursor-pointer transition-colors hover:bg-muted/40"
                      >
                        {/* Estudante */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-9 w-9 border shrink-0">
                              {photoRef ? <AvatarImage src={photoRef} alt={studentName} className="object-cover" /> : null}
                              <AvatarFallback className="text-xs font-medium bg-muted text-muted-foreground">
                                {getInitials(studentName)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-foreground truncate">{studentName}</span>
                                {isSuspicious && (
                                  <span className="inline-flex h-2 w-2 rounded-full bg-destructive shrink-0" title="Alerta de divergência" />
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                                {record.estudante?.email || "—"}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Miniaturas limpas + cronómetro de eliminação */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {(() => {
                            const sched = photoSchedules[record.id];
                            const remainingMs = sched ? Math.max(0, sched.deleteAt - nowMs) : null;
                            const isUrgent = remainingMs !== null && remainingMs <= 60_000;

                            return (
                              <div className="flex items-center gap-2">
                                <div
                                  className="w-10 h-10 rounded-md overflow-hidden bg-muted border shrink-0 flex items-center justify-center"
                                  title="Foto oficial de perfil"
                                >
                                  {photoRef ? (
                                    <img src={photoRef} alt="Referência" className="w-full h-full object-cover" />
                                  ) : (
                                    <User className="w-4 h-4 text-muted-foreground/60" />
                                  )}
                                </div>

                                <div
                                  className="w-10 h-10 rounded-md overflow-hidden bg-muted border shrink-0 flex items-center justify-center"
                                  title={photoCaptured ? "Captura durante o acesso" : "Captura eliminada"}
                                >
                                  {photoCaptured ? (
                                    <img
                                      src={photoCaptured}
                                      alt="Captura"
                                      className="w-full h-full object-cover transform -scale-x-100"
                                    />
                                  ) : (
                                    <CameraOff className="w-4 h-4 text-muted-foreground/60" />
                                  )}
                                </div>

                                {photoCaptured ? (
                                  autoDeleteConfig.enabled && sched && !sched.paused && remainingMs !== null ? (
                                    <span
                                      className={`text-[11px] font-mono tabular-nums inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                                        isUrgent
                                          ? "border-destructive/30 bg-destructive/10 text-destructive font-semibold"
                                          : "border-border bg-muted/40 text-muted-foreground"
                                      }`}
                                      title="Tempo restante para eliminação automática da foto capturada"
                                    >
                                      <Clock className="w-3 h-3" />
                                      {formatCountdown(remainingMs)}
                                    </span>
                                  ) : sched?.paused ? (
                                    <span className="text-[11px] text-muted-foreground">Pausado</span>
                                  ) : null
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">Eliminada</span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Resultado + Similaridade */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-medium">
                              {record.resultado === "correspondencia" && (
                                <>
                                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                  <span className="text-foreground">Confirmada</span>
                                </>
                              )}
                              {record.resultado === "nao_correspondencia" && (
                                <>
                                  <span className="h-2 w-2 rounded-full bg-destructive" />
                                  <span className="text-destructive">Divergência</span>
                                </>
                              )}
                              {record.resultado === "inconclusivo" && (
                                <>
                                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                                  <span className="text-amber-700">Inconclusivo</span>
                                </>
                              )}
                              {record.pontuacao_similaridade !== null && (
                                <span className="text-muted-foreground font-normal tabular-nums">
                                  · {record.pontuacao_similaridade}%
                                </span>
                              )}
                            </div>

                            {record.pontuacao_similaridade !== null && (
                              <div className="w-24 bg-muted h-1 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    record.pontuacao_similaridade >= record.limiar_aplicado
                                      ? "bg-emerald-500"
                                      : "bg-destructive"
                                  }`}
                                  style={{ width: `${Math.min(100, record.pontuacao_similaridade)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Motivo */}
                        <td className="py-3.5 px-4 max-w-[220px]">
                          <p className="text-xs text-muted-foreground truncate" title={record.motivo || ""}>
                            {record.motivo || "Verificação automática de acesso"}
                          </p>
                        </td>

                        {/* Data */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-xs font-medium text-foreground">
                            {format(new Date(record.data_verificacao), "dd/MM/yyyy HH:mm")}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {formatDistanceToNow(new Date(record.data_verificacao), {
                              addSuffix: true,
                              locale: pt,
                            })}
                          </div>
                        </td>

                        {/* Estado Revisão */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {record.estado_revisao === "pendente" && (
                            <Badge variant="outline" className="text-xs font-normal border-amber-300 text-amber-700 bg-amber-50/50">
                              Pendente
                            </Badge>
                          )}
                          {record.estado_revisao === "revista" && (
                            <Badge variant="outline" className="text-xs font-normal text-foreground bg-muted/40">
                              Revista
                            </Badge>
                          )}
                          {record.estado_revisao === "encerrada" && (
                            <Badge variant="secondary" className="text-xs font-normal">
                              Encerrada
                            </Badge>
                          )}
                        </td>

                        {/* Ações */}
                        <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openDetails(record)}
                            className="h-8 text-xs"
                          >
                            {isSuspicious ? "Analisar" : "Rever"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t flex items-center justify-between text-xs text-muted-foreground bg-card">
              <span>
                A mostrar {Math.min(filteredRecords.length, (currentPage - 1) * ITEMS_PER_PAGE + 1)}–
                {Math.min(filteredRecords.length, currentPage * ITEMS_PER_PAGE)} de {filteredRecords.length} registos
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="h-8 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                  Anterior
                </Button>
                <span className="px-2 tabular-nums">
                  {currentPage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="h-8 text-xs"
                >
                  Seguinte
                  <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Modal de inspeção e decisão */}
        {selectedRecord && (
          <Dialog open={Boolean(selectedRecord)} onOpenChange={() => setSelectedRecord(null)}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0">
              <DialogHeader className="px-6 py-5 border-b">
                <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
                  <div>
                    <DialogTitle className="text-lg font-heading font-semibold">
                      {selectedRecord.estudante?.full_name || "Estudante"}
                    </DialogTitle>
                    <DialogDescription className="text-xs mt-1">
                      {selectedRecord.estudante?.email || "Sem e-mail"} · Código{" "}
                      <span className="font-mono">
                        {selectedRecord.estudante_id ? selectedRecord.estudante_id.slice(0, 8).toUpperCase() : "N/D"}
                      </span>{" "}
                      · {format(new Date(selectedRecord.data_verificacao), "dd/MM/yyyy 'às' HH:mm")}
                    </DialogDescription>
                  </div>

                  {selectedRecord.resultado === "correspondencia" && (
                    <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-200 hover:bg-emerald-500/15">
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      Correspondência confirmada
                    </Badge>
                  )}
                  {selectedRecord.resultado === "nao_correspondencia" && (
                    <Badge variant="destructive">
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      Divergência facial
                    </Badge>
                  )}
                  {selectedRecord.resultado === "inconclusivo" && (
                    <Badge variant="outline" className="border-amber-300 text-amber-700 bg-amber-50">
                      <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                      Inconclusivo
                    </Badge>
                  )}
                </div>
              </DialogHeader>

              <div className="p-6 space-y-6">
                {(selectedRecord.suspeita || selectedRecord.resultado === "nao_correspondencia") && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3.5 flex items-start gap-3 text-xs">
                    <ShieldAlert className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-destructive">
                        Divergência detetada entre a fotografia de acesso e o perfil oficial
                      </p>
                      <p className="text-muted-foreground leading-relaxed">
                        Compare as duas imagens abaixo para validar se se trata de substituição de pessoa ou variação de iluminação/ângulo.
                      </p>
                    </div>
                  </div>
                )}

                {/* Comparação visual lado a lado */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">Foto oficial do perfil</span>
                      <span className="text-muted-foreground">Referência</span>
                    </div>
                    <div className="aspect-[4/3] rounded-lg overflow-hidden border bg-muted flex items-center justify-center">
                      {selectedRecord.foto_referencia_url ||
                      selectedRecord.estudante?.reference_photo_url ||
                      selectedRecord.estudante?.avatar_url ? (
                        <img
                          src={
                            selectedRecord.foto_referencia_url ||
                            selectedRecord.estudante?.reference_photo_url ||
                            selectedRecord.estudante?.avatar_url ||
                            ""
                          }
                          alt="Foto oficial do perfil"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center text-muted-foreground text-xs p-4">
                          <User className="w-8 h-8 mx-auto mb-1.5 opacity-40" />
                          Sem fotografia de referência registada
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">Captura durante o acesso</span>
                      {selectedRecord.foto_capturada_url ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={deletingPhotoId === selectedRecord.id}
                              className="h-6 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              {deletingPhotoId === selectedRecord.id ? "A eliminar..." : "Eliminar foto"}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Eliminar fotografia capturada?</AlertDialogTitle>
                              <AlertDialogDescription>
                                A imagem capturada durante a verificação de{" "}
                                <strong>{selectedRecord.estudante?.full_name || "Estudante"}</strong> será apagada
                                permanentemente. O histórico da análise biométrica será preservado.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteCapturedPhoto(selectedRecord, { automatic: false })}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Eliminar foto
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : (
                        <span className="text-muted-foreground">Eliminada</span>
                      )}
                    </div>
                    <div className="aspect-[4/3] rounded-lg overflow-hidden border bg-muted flex items-center justify-center">
                      {selectedRecord.foto_capturada_url ? (
                        <img
                          src={selectedRecord.foto_capturada_url}
                          alt="Foto capturada no acesso"
                          className="w-full h-full object-cover transform -scale-x-100"
                        />
                      ) : (
                        <div className="text-center text-muted-foreground text-xs p-4 space-y-1">
                          <CameraOff className="w-8 h-8 mx-auto mb-1 opacity-40" />
                          <p>Fotografia capturada eliminada</p>
                          {selectedRecord.metadados?.foto_eliminada_em && (
                            <p className="text-[11px] opacity-75">
                              {selectedRecord.metadados?.foto_eliminada_modo === "automatico"
                                ? "Removida automaticamente em "
                                : "Removida em "}
                              {format(new Date(selectedRecord.metadados.foto_eliminada_em), "dd/MM/yyyy HH:mm")}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Cronómetro decrescente para eliminação automática desta foto */}
                    {selectedRecord.foto_capturada_url && (
                      (() => {
                        const recSched = photoSchedules[selectedRecord.id];
                        const recRemaining = recSched ? Math.max(0, recSched.deleteAt - nowMs) : null;
                        const isPaused = !autoDeleteConfig.enabled || recSched?.paused;
                        const isUrgent = !isPaused && recRemaining !== null && recRemaining <= 60_000;

                        return (
                          <div
                            className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                              isUrgent
                                ? "border-destructive/30 bg-destructive/5"
                                : "border-border bg-muted/40"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <Timer
                                className={`w-3.5 h-3.5 ${
                                  isUrgent ? "text-destructive" : "text-muted-foreground"
                                }`}
                              />
                              {!isPaused && recRemaining !== null ? (
                                <span className="text-muted-foreground">
                                  Eliminação automática em{" "}
                                  <strong
                                    className={`font-mono tabular-nums ${
                                      isUrgent ? "text-destructive" : "text-foreground"
                                    }`}
                                  >
                                    {formatCountdown(recRemaining)}
                                  </strong>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  Cronómetro {recSched?.paused ? "pausado" : "desativado"}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <Select
                                value=""
                                onValueChange={(v) =>
                                  handleSetRecordCountdown(selectedRecord.id, parseInt(v, 10))
                                }
                              >
                                <SelectTrigger className="h-7 text-[11px] w-[105px] bg-background">
                                  <SelectValue placeholder="Definir prazo" />
                                </SelectTrigger>
                                <SelectContent>
                                  {RETENTION_PRESETS.map((preset) => (
                                    <SelectItem key={preset.seconds} value={String(preset.seconds)}>
                                      {preset.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleToggleRecordPause(selectedRecord.id)}
                                className="h-7 px-2 text-[11px] gap-1 bg-background"
                                title={recSched?.paused ? "Retomar contagem decrescente" : "Pausar eliminação automática"}
                              >
                                {recSched?.paused ? (
                                  <>
                                    <Play className="w-3 h-3" />
                                    Retomar
                                  </>
                                ) : (
                                  <>
                                    <Pause className="w-3 h-3" />
                                    Pausar
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>
                </div>

                {/* Métricas biométricas e diagnóstico */}
                <div className="rounded-lg border bg-muted/30 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <span className="text-muted-foreground block">Similaridade calculada</span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-base font-semibold text-foreground tabular-nums">
                        {selectedRecord.pontuacao_similaridade !== null
                          ? `${selectedRecord.pontuacao_similaridade}%`
                          : "N/D"}
                      </span>
                      <span className="text-muted-foreground">
                        (limiar {selectedRecord.limiar_aplicado}%)
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground block">Motivo registado</span>
                    <p className="mt-1 text-foreground leading-relaxed">
                      {selectedRecord.motivo || "Verificação automática concluída sem observações adicionais."}
                    </p>
                  </div>

                  {selectedRecord.user_agent && (
                    <div className="sm:col-span-3 pt-2 border-t text-[11px] text-muted-foreground truncate" title={selectedRecord.user_agent}>
                      Dispositivo: {selectedRecord.user_agent}
                    </div>
                  )}
                </div>

                {/* Ações de revisão */}
                <div className="border-t pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-medium text-foreground">Parecer administrativo</h4>
                    {selectedRecord.data_revisao && (
                      <span className="text-xs text-muted-foreground">
                        Última revisão em {format(new Date(selectedRecord.data_revisao), "dd/MM/yyyy HH:mm")}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={reviewMutation.isPending}
                      onClick={() => {
                        const note =
                          "Identidade confirmada manualmente após comparação visual (variação de iluminação ou ângulo).";
                        setReviewState("revista");
                        setReviewNotes(note);
                        reviewMutation.mutate({
                          id: selectedRecord.id,
                          estado: "revista",
                          notas: note,
                          decision: "approve",
                          record: selectedRecord,
                        });
                      }}
                      className="text-xs gap-1.5"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Aprovar verificação
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={reviewMutation.isPending}
                      onClick={() => {
                        const note = "Divergência confirmada após análise visual. Ocorrência sinalizada.";
                        setReviewState("encerrada");
                        setReviewNotes(note);
                        reviewMutation.mutate({
                          id: selectedRecord.id,
                          estado: "encerrada",
                          notas: note,
                          decision: "diverge",
                          record: selectedRecord,
                        });
                      }}
                      className="text-xs gap-1.5 text-destructive hover:text-destructive"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      Confirmar divergência
                    </Button>

                    {selectedRecord.foto_capturada_url && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleHomologatePhoto(selectedRecord)}
                        className="text-xs gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Definir captura como foto oficial
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">Estado da revisão</label>
                      <Select value={reviewState} onValueChange={(val: any) => setReviewState(val)}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pendente">Pendente</SelectItem>
                          <SelectItem value="revista">Revista</SelectItem>
                          <SelectItem value="encerrada">Encerrada</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="text-xs font-medium text-foreground">Observações</label>
                      <Textarea
                        placeholder="Adicione notas sobre a conferência visual ou medidas tomadas..."
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        className="text-xs min-h-[76px]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedRecord(null)}
                      className="text-xs"
                    >
                      Fechar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={reviewMutation.isPending}
                      onClick={() => {
                        reviewMutation.mutate({
                          id: selectedRecord.id,
                          estado: reviewState,
                          notas: reviewNotes,
                          decision: "manual",
                          record: selectedRecord,
                        });
                      }}
                      className="text-xs"
                    >
                      {reviewMutation.isPending ? "A guardar..." : "Guardar revisão"}
                    </Button>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}

        <NeuralFaceTestModal
          isOpen={showNeuralTestModal}
          onClose={() => setShowNeuralTestModal(false)}
        />
      </div>
    </DashboardLayout>
  );
}
