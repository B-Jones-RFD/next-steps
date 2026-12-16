"use client";
import { startTransition, useState } from "react";
import type { ActionError, ActionResult } from "../result.js";

/**
 * Runs an action that isn't a form's, and keeps its error until the next one works. `action` is
 * called inside the transition, so it can set optimistic state before it calls the server.
 */
export const useWrite = () => {
  const [error, setError] = useState<ActionError | null>(null);
  const write = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const result = await action();
      startTransition(() => setError(result.ok ? null : result.error));
    });
  return { error, write };
};
