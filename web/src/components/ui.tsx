// Small shared UI pieces: icons, theme switch, password field, logo.
import { useId, useState } from "react";
import { type ThemeChoice, useTheme } from "../theme";

export type IconName =
  | "overview" | "performance" | "alerts" | "reports" | "services" | "setup" | "refresh"
  | "start" | "health" | "baseline" | "reliability" | "troubleshoot" | "device" | "privacy" | "account" | "admin" | "install" | "theme-auto" | "theme-light" | "theme-dark";

export const iconPaths: Record<IconName, string> = {
  "theme-auto": "M3 5h18v11H3zM8 20h8M12 16v4",
  "theme-light": "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  "theme-dark": "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  start: "M5 21V4M5 4h11l-2 4 2 4H5",
  health: "M3 12h4l3-8 4 16 3-8h4",
  baseline: "M3 3v18h18M7 15l4-4 3 3 6-7",
  reliability: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9.5 9.5l5 5M14.5 9.5l-5 5",
  troubleshoot: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z",
  device: "M3 4h18v12H3zM8 20h8M12 16v4",
  privacy: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  admin: "M4 21V9l8-5 8 5v12M9 21v-6h6v6",
  overview: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  performance: "M4 18V9m5 9V5m5 13v-7m5 7V3",
  alerts: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  reports: "M6 2h9l4 4v16H6zM14 2v5h5M9 12h7M9 16h7",
  services: "M5 5h14v5H5zM5 14h14v5H5zM8 7.5h.01M8 16.5h.01",
  setup: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2 3.46-.09-.03a1.7 1.7 0 0 0-1.81.22l-.15.09a1.7 1.7 0 0 0-.82 1.68V22h-4v-.1a1.7 1.7 0 0 0-.82-1.68l-.15-.09a1.7 1.7 0 0 0-1.81-.22l-.09.03-2-3.46.06-.06A1.7 1.7 0 0 0 6.6 15v-.18a1.7 1.7 0 0 0-.99-1.55l-.08-.03v-4l.08-.03a1.7 1.7 0 0 0 .99-1.55v-.18a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2-3.46.09.03a1.7 1.7 0 0 0 1.81-.22l.15-.09A1.7 1.7 0 0 0 11.07.1V0h4v.1a1.7 1.7 0 0 0 .82 1.68l.15.09a1.7 1.7 0 0 0 1.81.22l.09-.03 2 3.46-.06.06a1.7 1.7 0 0 0-.34 1.88v.18a1.7 1.7 0 0 0 .99 1.55l.08.03v4l-.08.03a1.7 1.7 0 0 0-.99 1.55z",
  refresh: "M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7",
  install: "M12 3v11M7 9.5l5 5 5-5M4 20h16",
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d={iconPaths[name]} />
    </svg>
  );
}

/** Auto / Light / Dark appearance switch, shown in the dashboard top bar and on the home page. */
export function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  const options: [ThemeChoice, string][] = [["auto", "Match Windows setting"], ["light", "Light mode"], ["dark", "Dark mode"]];
  return <div className="theme-switch" role="group" aria-label="Appearance">
    {options.map(([value, label]) => <button type="button" key={value} className={theme === value ? "active" : ""} aria-pressed={theme === value} aria-label={label} title={label} onClick={() => setTheme(value)}>
      <Icon name={`theme-${value}`} />
    </button>)}
  </div>;
}

export function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  minLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  const inputId = useId();

  return (
    <div className="password-control">
      <label htmlFor={inputId}>{label}</label>
      <div className="password-input-wrap">
        <input
          id={inputId}
          required
          minLength={minLength}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`landing-brand ${compact ? "compact" : ""}`}>
      <span className="landing-brand-mark">
        <svg aria-hidden="true" viewBox="0 0 32 32">
          <path d="M4 17h5l3-8 5 15 4-11 3 4h4" />
        </svg>
      </span>
      <span>SysWatch</span>
    </span>
  );
}
