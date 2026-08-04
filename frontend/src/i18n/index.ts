import { createI18n } from "vue-i18n";
import zhCN from "./zh-CN";
import enUS from "./en-US";

export type Locale = "zh-CN" | "en-US" | "system";

export const i18n = createI18n({
  legacy: false,
  locale: "zh-CN",
  fallbackLocale: "zh-CN",
  messages: { "zh-CN": zhCN, "en-US": enUS },
});

export function resolveLocale(pref: Locale): string {
  if (pref === "system") return navigator.language.startsWith("en") ? "en-US" : "zh-CN";
  return pref;
}
