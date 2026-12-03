import { useEffect, useState } from "react";

// Edge and Chrome fire `beforeinstallprompt` when SysWatch can be installed as a desktop app.
// It can fire before React renders, so it is captured here, as soon as this module loads.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault(); // Show our own "Install SysWatch app" button instead of waiting for the user to find the browser's.
  deferredPrompt = event as InstallPromptEvent;
  notify();
});

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  notify();
});

function runningAsInstalledApp() {
  return window.matchMedia("(display-mode: standalone)").matches;
}

/** `canInstall` is true when the browser allows installing; `install()` opens its install window. */
export function useInstallPrompt() {
  const [canInstall, setCanInstall] = useState(() => deferredPrompt !== null && !runningAsInstalledApp());

  useEffect(() => {
    const update = () => setCanInstall(deferredPrompt !== null && !runningAsInstalledApp());
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);

  async function install() {
    const prompt = deferredPrompt;
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    // A prompt can only be used once; the browser fires a new event if installing is still possible.
    deferredPrompt = null;
    notify();
  }

  return { canInstall, install };
}
