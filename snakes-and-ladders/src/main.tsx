import { Analytics } from "@vercel/analytics/react";
import { createRoot } from "react-dom/client";
import "@fontsource/rubik/400.css";
import "@fontsource/rubik/500.css";
import "@fontsource/rubik/600.css";
import "@fontsource/rubik/700.css";
import "@fontsource/rubik/800.css";
import "@fontsource/bungee/400.css";
import { App } from "./App.tsx";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    {/* Vercel Web Analytics: visitor counts, no cookies, nothing personal. Only in builds made on
        Vercel, where the counting service lives; anywhere else the script would fail to load. */}
    {__ON_VERCEL__ && <Analytics />}
  </>,
);
