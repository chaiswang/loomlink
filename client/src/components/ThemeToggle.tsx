import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import type { Language } from "@shared/i18n";

export const themeText: Record<
  Language,
  { dark: string; light: string; label: string; enable: string; disable: string }
> = {
  lo: {
    dark: "ໂໝດມືດ",
    light: "ໂໝດສະຫວ່າງ",
    label: "ໂໝດມືດ",
    enable: "ເປີດໂໝດມືດ",
    disable: "ປິດໂໝດມືດ",
  },
  th: {
    dark: "โหมดมืด",
    light: "โหมดสว่าง",
    label: "โหมดมืด",
    enable: "เปิดโหมดมืด",
    disable: "ปิดโหมดมืด",
  },
  en: {
    dark: "Dark",
    light: "Light",
    label: "Dark mode",
    enable: "Turn on dark mode",
    disable: "Turn off dark mode",
  },
  vi: {
    dark: "Tối",
    light: "Sáng",
    label: "Chế độ tối",
    enable: "Bật chế độ tối",
    disable: "Tắt chế độ tối",
  },
};

export default function ThemeToggle() {
  const { theme, toggleTheme, switchable } = useTheme();
  const { language } = useLanguage();
  if (!switchable) return null;
  const dark = theme === "dark";
  const text = themeText[language];

  return (
    <button
      type="button"
      className="theme-toggle"
      role="switch"
      aria-checked={dark}
      aria-label={text.label}
      title={dark ? text.disable : text.enable}
      onClick={toggleTheme}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      <span className="theme-toggle-label">{dark ? text.dark : text.light}</span>
    </button>
  );
}
