import { useState, useEffect, useCallback } from "react";
import { BellRing, BellOff, AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import {
  getPushStatus,
  enablePushNotifications,
  disablePushNotifications,
  PushSupportStatus,
} from "@/lib/pushNotifications";
import { toast } from "sonner";

export function PushNotificationToggle() {
  const { user } = useAuth();
  const [status, setStatus] = useState<PushSupportStatus>({
    supported: false,
    permission: "unsupported",
    vapidConfigured: false,
    subscribedInBrowser: false,
    subscribedInDb: false,
    active: false,
  });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const next = await getPushStatus(user?.id);
    setStatus(next);
  }, [user?.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleToggle = async (checked: boolean) => {
    if (!user?.id) return;
    setBusy(true);
    try {
      if (checked) {
        const updated = await enablePushNotifications(user.id);
        setStatus(updated);
        toast.success("Notificações Push ativadas neste dispositivo.");
      } else {
        const updated = await disablePushNotifications(user.id);
        setStatus(updated);
        toast.success("Notificações Push desativadas neste dispositivo.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível atualizar as notificações push.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const canInteract = status.supported && status.vapidConfigured && status.permission !== "denied" && !busy;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-muted/40 border border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Label className="text-sm font-medium flex items-center gap-1.5">
              {status.active ? (
                <BellRing className="h-4 w-4 text-emerald-600" />
              ) : (
                <BellOff className="h-4 w-4 text-muted-foreground" />
              )}
              Notificações Push no dispositivo
            </Label>
            {status.active ? (
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] gap-1">
                <CheckCircle2 className="h-3 w-3" /> Ativas
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px]">
                {!status.supported
                  ? "Indisponível"
                  : status.permission === "denied"
                  ? "Bloqueadas"
                  : "Desativadas"}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Recebe alertas de aulas (24h, 1h, 15 min e início) mesmo com a plataforma fechada.
          </p>
        </div>

        <Switch
          checked={status.active}
          disabled={!canInteract}
          onCheckedChange={handleToggle}
          aria-label="Ativar notificações push"
        />
      </div>

      {!status.supported && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs flex items-start gap-2 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{status.reason || "O navegador atual não suporta notificações push."}</span>
        </div>
      )}

      {status.supported && status.permission === "denied" && (
        <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs flex items-start gap-2 text-destructive">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            As notificações estão bloqueadas nas definições deste navegador. Autoriza o site nas permissões do navegador e recarrega a página.
          </span>
        </div>
      )}

      {status.supported && status.permission !== "denied" && !status.vapidConfigured && (
        <div className="p-3 rounded-lg bg-muted border text-xs flex items-start gap-2 text-muted-foreground">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            Configuração VAPID pendente (<code className="text-foreground">VITE_VAPID_PUBLIC_KEY</code>). As notificações em tempo real dentro da plataforma continuam ativas normalmente.
          </span>
        </div>
      )}
    </div>
  );
}
