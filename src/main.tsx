import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { OperatorApp } from "./windows/OperatorApp";
import { ProjectorView } from "./windows/ProjectorView";
import { StageView } from "./windows/StageView";

const params = new URLSearchParams(window.location.search);
const windowKind = params.get("window") ?? "operator";

const Root =
  windowKind === "projector"
    ? ProjectorView
    : windowKind === "stage"
      ? StageView
      : OperatorApp;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
