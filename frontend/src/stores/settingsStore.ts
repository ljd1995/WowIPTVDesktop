import { defineStore } from "pinia";
import { ref, watch } from "vue";
import type { Locale } from "../i18n";

interface Settings {
  language: Locale;
  defaultSpeed: number;
  showPlayerStatus: boolean;
  autoplayNext: boolean;
  themeColor: string;
  tmdbApiKey: string;
  autoCheckUpdate: boolean;
  globalUserAgent: string;
}

const KEY = "wowiptv_settings";

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaults(), ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return defaults();
}

function defaults(): Settings {
  return {
    language: "system",
    defaultSpeed: 1,
    showPlayerStatus: true,
    autoplayNext: true,
    themeColor: "purple",
    tmdbApiKey: "",
    autoCheckUpdate: true,
    globalUserAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36 Edg/151.0.0.0",
  };
}

export const useSettingsStore = defineStore("settings", () => {
  const settings = ref<Settings>(load());
  const language = ref(settings.value.language);
  const defaultSpeed = ref(settings.value.defaultSpeed);
  const showPlayerStatus = ref(settings.value.showPlayerStatus);
  const autoplayNext = ref(settings.value.autoplayNext);
  const themeColor = ref(settings.value.themeColor);
  const tmdbApiKey = ref(settings.value.tmdbApiKey);
  const autoCheckUpdate = ref(settings.value.autoCheckUpdate);
  const globalUserAgent = ref(settings.value.globalUserAgent);

  function persist() {
    localStorage.setItem(KEY, JSON.stringify({
      language: language.value, defaultSpeed: defaultSpeed.value,
      showPlayerStatus: showPlayerStatus.value, autoplayNext: autoplayNext.value,
      themeColor: themeColor.value, tmdbApiKey: tmdbApiKey.value,
      autoCheckUpdate: autoCheckUpdate.value, globalUserAgent: globalUserAgent.value,
    }));
  }
  watch([language, defaultSpeed, showPlayerStatus, autoplayNext, themeColor, tmdbApiKey, autoCheckUpdate, globalUserAgent], persist);

  function setLanguage(v: Locale) { language.value = v; }
  function setDefaultSpeed(v: number) { defaultSpeed.value = v; }
  function setShowPlayerStatus(v: boolean) { showPlayerStatus.value = v; }
  function setAutoplayNext(v: boolean) { autoplayNext.value = v; }
  function setThemeColor(v: string) { themeColor.value = v; }
  function setTmdbApiKey(v: string) { tmdbApiKey.value = v; }
  function setAutoCheckUpdate(v: boolean) { autoCheckUpdate.value = v; }
  function setGlobalUserAgent(v: string) { globalUserAgent.value = v; }

  return {
    language, defaultSpeed, showPlayerStatus, autoplayNext, themeColor, tmdbApiKey, autoCheckUpdate, globalUserAgent,
    setLanguage, setDefaultSpeed, setShowPlayerStatus, setAutoplayNext, setThemeColor, setTmdbApiKey, setAutoCheckUpdate, setGlobalUserAgent,
  };
});
