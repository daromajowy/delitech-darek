import React from "react";
import { createRoot } from "react-dom/client";
import { Access } from "./Access";
import { isDemo } from "./api";
import "./style.css";
import "./control.css";
import "./flow.css";
import "./full-plan.css";
import "./assistant.css";
import "./installation.css";
import "./architecture-flow.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isDemo && <div className="demo-banner" role="status">Demo · Dane pozostają w tej karcie. Odświeżenie usuwa zmiany. <a href="https://knx.delitech.pl/">Otwórz Pracownię KNX</a></div>}
    <Access />
  </React.StrictMode>,
);
