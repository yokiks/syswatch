import { useEffect, useState } from "react";

// Light or dark appearance. "auto" follows the Windows/browser setting.
// The choice is remembered per browser and applied before the app renders, so there is no flash.
export type ThemeChoice = "auto" | "light" | "dark";

const STORAGE_KEY = "syswatch-theme";
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function readChoice(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch {
    return "auto";
  }
}

let choice: ThemeChoice = readChoice();
const listeners = new Set<() => void>();

function apply() {
  const resolved = choice === "auto" ? (darkQuery.matches ? "dark" : "light") : choice;
  document.documentElement.dataset.theme = resolved;
}

apply();
darkQuery.addEventListener("change", () => {
  if (choice === "auto") apply();
});

export function setTheme(next: ThemeChoice) {
  choice = next;
  try {
    if (next === "auto") window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Private browsing: the choice still applies until the page is closed.
  }
  apply();
  listeners.forEach((listener) => listener());
}

export function useTheme(): [ThemeChoice, (next: ThemeChoice) => void] {
  const [current, setCurrent] = useState(choice);
  useEffect(() => {
    const update = () => setCurrent(choice);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return [current, setTheme];
}
