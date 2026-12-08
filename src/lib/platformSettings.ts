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

export async function savePlatformSettings(newSettings: Partial<PlatformSettings>): Promise<PlatformSettings> {
  const current = getPlatformSettings();
  const merged: PlatformSettings = { ...current, ...newSettings };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      // Dispatch storage event for other components in same window
      window.dispatchEvent(new CustomEvent("platformSettingsUpdated", { detail: merged }));
    } catch (e) {
      console.warn("Erro ao salvar configurações no localStorage:", e);
    }
  }

  // Tentar persistir na base de dados (activity_logs ou tabela de configurações)
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await (supabase as any).from("activity_logs").insert({
        user_id: user.id,
        action: "platform_settings_updated",
        details: merged,
      });
    }
  } catch (err) {
    // Ignora se não conseguir logar, mantendo persistência no localStorage
  }

  return merged;
}

export function usePlatformSettings() {
  const [settings, setSettings] = useState<PlatformSettings>(getPlatformSettings);

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) setSettings(e.detail);
    };
    window.addEventListener("platformSettingsUpdated", handleUpdate);
    return () => window.removeEventListener("platformSettingsUpdated", handleUpdate);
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

