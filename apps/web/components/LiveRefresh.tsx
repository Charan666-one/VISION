"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Subscribes to the project's live event stream and reloads the page's server data when the
 * workflow writes an event (a job started, a real progress step, a stage change).
 */
export function LiveRefresh({ projectId }: { projectId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const es = new EventSource(`/api/projects/${projectId}/events`);
    const onEvent = () => {
      // Several events often arrive together; refresh once for the batch.
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 250);
    };
    es.addEventListener("workflow", onEvent);
    return () => {
      es.removeEventListener("workflow", onEvent);
      es.close();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [projectId, router]);
  return null;
}
