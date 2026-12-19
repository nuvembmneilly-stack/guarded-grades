import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface PlatformSettings {
  platformName: string;
  contactEmail: string;
  webcamRequired: boolean;
  tabDetection: boolean;
  copyBlock: boolean;
  periodicPhoto: boolean;
  photoIntervalSeconds: number;
  maxTabSwitches: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: "UniOnline",
  contactEmail: "admin@uni.pt",
  webcamRequired: true,
  tabDetection: true,
  copyBlock: true,
  periodicPhoto: true,
  photoIntervalSeconds: 30,
  maxTabSwitches: 3,
};

const STORAGE_KEY = "guarded_grades_platform_settings";
const REMOTE_SETTING_KEY = "platform_general";

export function getPlatformSettings(): PlatformSettings {
  if (typeof window === "undefined") return DEFAULT_PLATFORM_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PLATFORM_SETTINGS, ...parsed };
    }
  } catch (err) {
    console.warn("Erro ao ler configurações do localStorage:", err);
  }
  return DEFAULT_PLATFORM_SETTINGS;
}

export async function fetchRemotePlatformSettings(): Promise<PlatformSettings> {
  const localFallback = getPlatformSettings();
  try {
    const { data, error } = await (supabase as any)
      .from("platform_settings")
      .select("setting_value")
      .eq("setting_key", REMOTE_SETTING_KEY)
      .maybeSingle();

    if (error || !data?.setting_value) {
      return localFallback;
    }

    const merged: PlatformSettings = {
      ...DEFAULT_PLATFORM_SETTINGS,
      ...(data.setting_value as Partial<PlatformSettings>),
    };

    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent("platformSettingsUpdated", { detail: merged }));
      } catch {
        // Ignorar falha de cache local
      }
    }

    return merged;
  } catch {
    return localFallback;
  }
}

export async function savePlatformSettings(newSettings: Partial<PlatformSettings>): Promise<PlatformSettings> {
  const current = getPlatformSettings();
  const merged: PlatformSettings = { ...current, ...newSettings };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent("platformSettingsUpdated", { detail: merged }));
    } catch (e) {
      console.warn("Erro ao salvar configurações no localStorage:", e);
    }
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { error } = await (supabase as any)
      .from("platform_settings")
      .upsert(
        {
          setting_key: REMOTE_SETTING_KEY,
          setting_value: merged,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "setting_key" }
      );

    if (error) {
      throw new Error(error.message || "Erro ao guardar configurações no Supabase.");
    }

    await (supabase as any)
      .from("activity_logs")
      .insert({
        user_id: user.id,
        action: "platform_settings_updated",
        details: merged,
      })
      .then(undefined, () => undefined);
  }

  return merged;
}

export function usePlatformSettings() {
  const [settings, setSettings] = useState<PlatformSettings>(getPlatformSettings);

  useEffect(() => {
    let active = true;
    fetchRemotePlatformSettings().then((remote) => {
      if (active) setSettings(remote);
    });

    const handleUpdate = (e: any) => {
      if (e.detail) setSettings(e.detail);
    };
    window.addEventListener("platformSettingsUpdated", handleUpdate);
    return () => {
      active = false;
      window.removeEventListener("platformSettingsUpdated", handleUpdate);
    };
  }, []);

  return {
    settings,
    updateSettings: async (updates: Partial<PlatformSettings>) => {
      const saved = await savePlatformSettings(updates);
      setSettings(saved);
      return saved;
    },
  };
}

