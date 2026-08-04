import { computed, watchEffect } from "vue";
import { useSettingsStore } from "../stores/settingsStore";

const ACCENTS: Record<string, { primary: string; vibrant: string; light: string }> = {
  purple:  { primary: "#6366f1", vibrant: "#8b5cf6", light: "#818cf8" },
  blue:    { primary: "#1e88e5", vibrant: "#42a5f5", light: "#64b5f6" },
  green:   { primary: "#10b981", vibrant: "#34d399", light: "#6ee7b7" },
  orange:  { primary: "#fb8c00", vibrant: "#ffa726", light: "#ffb74d" },
  pink:    { primary: "#ec4899", vibrant: "#f472b6", light: "#f9a8d4" },
  cyan:    { primary: "#06b6d4", vibrant: "#22d3ee", light: "#67e8f9" },
  red:     { primary: "#e53935", vibrant: "#ef5350", light: "#e57373" },
  teal:    { primary: "#14b8a6", vibrant: "#2dd4bf", light: "#5eead4" },
  amber:   { primary: "#f59e0b", vibrant: "#fbbf24", light: "#fcd34d" },
  indigo:  { primary: "#4f46e5", vibrant: "#6366f1", light: "#818cf8" },
  rose:    { primary: "#f43f5e", vibrant: "#fb7185", light: "#fda4af" },
  lime:    { primary: "#84cc16", vibrant: "#a3e635", light: "#bef264" },
  sky:     { primary: "#0ea5e9", vibrant: "#38bdf8", light: "#7dd3fc" },
  fuchsia: { primary: "#d946ef", vibrant: "#e879f9", light: "#f0abfc" },
};

export const THEME_KEYS = Object.keys(ACCENTS);

export function accentColors(key: string) {
  return ACCENTS[key] ?? ACCENTS.purple;
}

export function useTheme() {
  const settings = useSettingsStore();
  const brandColor = computed(() => accentColors(settings.themeColor).primary);
  watchEffect(() => {
    const a = ACCENTS[settings.themeColor] ?? ACCENTS.purple;
    const root = document.documentElement;
    root.style.setProperty("--color-brand-500", a.primary);
    root.style.setProperty("--color-brand-400", a.vibrant);
    root.style.setProperty("--color-brand-300", a.light);
    root.style.setProperty("--color-brand-700", a.primary);
  });
  return { brandColor };
}
