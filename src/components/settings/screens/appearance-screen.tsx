"use client";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useThemeControls } from "@/components/theme-controls";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { ModePreference } from "@/lib/theme";
import { BRAND_THEMES, themeRegistry } from "@/lib/theme-registry";

const modes: { value: ModePreference; icon: LucideIcon; label: "system" | "day" | "night" }[] = [
  { value: "system", icon: Monitor, label: "system" }, { value: "light", icon: Sun, label: "day" }, { value: "dark", icon: Moon, label: "night" },
];

/**
 * Appearance, as in the Settings reference: Mode (System, Day, Night as three cards with the icon above the label) and Theme (the 13 themes as three-across cards,
 * each with a 57px preview in that theme's own colours and its name below). The choice applies at once and is kept on this browser.
 */
export function AppearanceScreen() {
  const t = useTranslations("SettingsScreens.appearance"), picker = useTranslations("ComponentsAppearancePicker"), names = useTranslations("ThemeNames");
  const { hydrated, mode, modePreference, activeBrand, save } = useThemeControls();
  return <div className="max-w-xl" data-appearance-panel data-settings-screen="appearance">
    <h2 className="st-group-title" id="appearance-mode-title">{t("mode")}</h2>
    <RadioGroup aria-label={picker("colorMode")} value={modePreference} onValueChange={(value) => save("harvest-color-mode", value)} disabled={!hydrated} className="st-modegrid">
      {modes.map(({ value, icon: Icon, label }) => <label key={value} className="st-mode" data-testid={`appearance-mode-${value}`}>
        <RadioGroupItem value={value} className="st-radio" />
        <Icon aria-hidden="true" className="size-6" />{picker(label)}
      </label>)}
    </RadioGroup>
    {modePreference === "system" && <p className="st-note">{picker("followingDevice", { mode: picker(mode === "dark" ? "night" : "day") })}</p>}
    <h2 className="st-group-title" id="appearance-theme-title">{t("theme")}</h2>
    <RadioGroup aria-label={picker("themes")} value={activeBrand} onValueChange={(value) => save("harvest-brand-theme", value)} disabled={!hydrated} className="st-themegrid">
      {BRAND_THEMES.map((id) => <label key={id} className="st-theme" data-testid={`appearance-theme-${id}`}>
        <RadioGroupItem value={id} className="st-radio" />
        <div aria-hidden="true" className="st-preview theme-preview" data-preview-brand={id} data-preview-mode={mode}><i /><i /><i /></div>
        {names(themeRegistry[id].labelKey)}
      </label>)}
    </RadioGroup>
    <p className="st-note">{t("note")}</p>
  </div>;
}
