// jsdom has no matchMedia; the theme and install code need it. Tests flip `prefersDark` to simulate Windows settings.
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

type Listener = (event: { matches: boolean }) => void;
const listeners = new Set<Listener>();
let prefersDark = false;

export function setSystemDarkMode(dark: boolean) {
  prefersDark = dark;
  listeners.forEach((listener) => listener({ matches: dark }));
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    get matches() { return query.includes("dark") ? prefersDark : false; },
    media: query,
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
  }),
});

afterEach(() => cleanup());
