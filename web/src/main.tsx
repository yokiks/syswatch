import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./theme"; // Apply light or dark mode before anything renders.
import "./installPrompt"; // Listen for the browser's install offer before the app renders.
import App from "./App";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element was not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);


// Lets SysWatch be installed as a desktop app (Edge/Chrome: Install button in the address bar). Only in the built app,
// so the Vite dev server never serves stale files.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
