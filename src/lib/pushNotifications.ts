import { supabase } from "@/integrations/supabase/client";

export interface PushSupportStatus {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  vapidConfigured: boolean;
  subscribedInBrowser: boolean;
  subscribedInDb: boolean;
  active: boolean;
  reason?: string;
}

const VAPID_PUBLIC_KEY = (import.meta as any).env?.VITE_VAPID_PUBLIC_KEY || "";

export function isPushApiSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function getPushStatus(userId?: string): Promise<PushSupportStatus> {
  if (!isPushApiSupported()) {
    const reason =
      typeof window !== "undefined" && !window.isSecureContext
        ? "Notificações Push exigem HTTPS ou http://localhost."
        : "Este navegador ou dispositivo não suporta Web Push API.";
    return {
      supported: false,
      permission: "unsupported",
      vapidConfigured: Boolean(VAPID_PUBLIC_KEY),
      subscribedInBrowser: false,
      subscribedInDb: false,
      active: false,
      reason,
    };
  }

  const permission = Notification.permission;
  const vapidConfigured = Boolean(VAPID_PUBLIC_KEY && VAPID_PUBLIC_KEY.trim().length > 20);

  let browserSub: PushSubscription | null = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    if (reg) {
      browserSub = await reg.pushManager.getSubscription();
    }
  } catch {
    browserSub = null;
  }

  let subscribedInDb = false;
  if (userId && browserSub) {
    try {
      const { data } = await (supabase as any)
        .from("push_subscriptions")
        .select("id, enabled")
        .eq("user_id", userId)
        .eq("endpoint", browserSub.endpoint)
        .eq("enabled", true)
        .maybeSingle();
      subscribedInDb = Boolean(data);
    } catch {
      subscribedInDb = false;
    }
  }

  const active =
    permission === "granted" &&
    vapidConfigured &&
    Boolean(browserSub) &&
    subscribedInDb;

  let reason: string | undefined;
  if (permission === "denied") {
    reason = "Permissão de notificações bloqueada nas definições do navegador.";
  } else if (!vapidConfigured) {
    reason = "Chave pública VAPID (VITE_VAPID_PUBLIC_KEY) ainda não configurada no servidor.";
  }

  return {
    supported: true,
    permission,
    vapidConfigured,
    subscribedInBrowser: Boolean(browserSub),
    subscribedInDb,
    active,
    reason,
  };
}

export async function enablePushNotifications(userId: string): Promise<PushSupportStatus> {
  if (!isPushApiSupported()) {
    throw new Error("O dispositivo ou contexto atual não suporta Notificações Push.");
  }
  if (!VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY.trim().length <= 20) {
    throw new Error("A chave pública VAPID (VITE_VAPID_PUBLIC_KEY) não está configurada.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("É necessário conceder permissão explícita no navegador para ativar notificações push.");
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const appServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY.trim());
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const p256dh = arrayBufferToBase64Url(subscription.getKey("p256dh"));
  const auth = arrayBufferToBase64Url(subscription.getKey("auth"));

  if (!p256dh || !auth) {
    throw new Error("Não foi possível extrair as chaves criptográficas da subscrição push.");
  }

  const { error } = await (supabase as any)
    .from("push_subscriptions")
    .upsert(
      {
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        user_agent: navigator.userAgent,
        enabled: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,endpoint" }
    );

  if (error) throw error;

  return getPushStatus(userId);
}

export async function disablePushNotifications(userId: string): Promise<PushSupportStatus> {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await (supabase as any)
          .from("push_subscriptions")
          .delete()
          .eq("user_id", userId)
          .eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
    } catch {
      // Ainda desativa na BD se o navegador falhar
    }
  }

  await (supabase as any)
    .from("push_subscriptions")
    .update({ enabled: false, updated_at: new Date().toISOString() })
    .eq("user_id", userId);

  return getPushStatus(userId);
}
