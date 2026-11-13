import { create } from "zustand";
import { normalizeOrganizationType, type OrganizationType } from "@/lib/types/organization";

export const APP_MODE_STORAGE_KEY = "soccer_sidepanel_club_type";

interface AppModeState {
  activeMode: string; // "" means all, or specific OrganizationType
  setActiveMode: (mode: string) => void;
  isModeActive: (type: OrganizationType | string) => boolean;
}

const getInitialMode = (): string => {
  if (typeof window === "undefined") return "";
  try {
    const saved =
      localStorage.getItem(APP_MODE_STORAGE_KEY) ||
      localStorage.getItem("leagues_selected_program_type") ||
      "";
    return saved;
  } catch {
    return "";
  }
};

export const useAppModeStore = create<AppModeState>((set, get) => ({
  activeMode: getInitialMode(),

  setActiveMode: (mode: string) => {
    const cleanMode = mode ? normalizeOrganizationType(mode) : "";
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(APP_MODE_STORAGE_KEY, cleanMode);
        localStorage.setItem("leagues_selected_program_type", cleanMode);
      } catch (err) {
        console.warn("Failed to persist app mode to localStorage:", err);
      }
    }
    set({ activeMode: cleanMode });
  },

  isModeActive: (type: OrganizationType | string) => {
    const current = get().activeMode;
    if (!current) return true;
    return current === type;
  },
}));

