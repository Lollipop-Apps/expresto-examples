import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./app/App";
import { initTheme } from "./lib/theme";
import "./styles/global.css";

// Apply the stored theme before the first paint so dark mode never flashes.
initTheme();

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Missing #root element for the React application.");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
