import { useEffect, useState } from "react";
import { ProjectionCanvas } from "../components/ProjectionCanvas";
import { DEFAULT_PROJECTION, fetchProjectionState, onProjectionUpdate } from "../lib/ipc";
import type { ProjectionState } from "../types";

export function ProjectorView() {
  const [state, setState] = useState<ProjectionState>(DEFAULT_PROJECTION);
  const [hideCursor, setHideCursor] = useState(false);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    void fetchProjectionState().then((s) => {
      if (active) setState(s);
    });
    void onProjectionUpdate((s) => {
      if (active) setState(s);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const onMove = () => {
      setHideCursor(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHideCursor(true), 2000);
    };
    onMove();
    window.addEventListener("mousemove", onMove);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <main className={`w-screen h-screen overflow-hidden bg-black ${hideCursor ? "cursor-none" : ""}`}>
      <ProjectionCanvas state={state} />
    </main>
  );
}
