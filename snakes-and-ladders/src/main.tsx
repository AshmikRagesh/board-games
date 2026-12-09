import { inject } from "@vercel/analytics";
import { createRoot } from "react-dom/client";
import "@fontsource/rubik/400.css";
import "@fontsource/rubik/500.css";
import "@fontsource/rubik/600.css";
import "@fontsource/rubik/700.css";
import "@fontsource/rubik/800.css";
import "@fontsource/bungee/400.css";
import { App } from "./App.tsx";
import "./styles.css";

// Visitor counts (no cookies, nothing personal). Only on Vercel, where the counting service lives:
// anywhere else the script would just fail to load.
if (__ON_VERCEL__) inject();

createRoot(document.getElementById("root")!).render(<App />);
