"use server";
/**
 * The Server Actions: one per write in writes.ts. Each runs it with this request's `execute`
 * and, if it worked, refreshes the page, so the list and stats are read again together.
 * The arguments come from the browser, so the types here are a hope; writes.ts parses them.
 */
import { refresh } from "next/cache";
import type { Execute } from "../app/execute.js";
import { executeFor } from "./env.js";
import { getRequestId } from "./request.js";
import type { ActionResult, FormResult } from "./result.js";
import * as writes from "./writes.js";

const run = async <R extends { ok: boolean }>(
  write: (execute: Execute) => Promise<R>,
): Promise<R> => {
  const result = await write(executeFor(await getRequestId()));
  if (result.ok) refresh();
  return result;
};

/** Takes useActionState's previous state first, so the form also works before its script loads. */
export async function addAction(_: FormResult | null, form: FormData): Promise<FormResult> {
  return run((execute) => writes.add(execute, Object.fromEntries(form)));
}

export async function editAction(id: string, form: FormData): Promise<FormResult> {
  return run((execute) => writes.edit(execute, id, Object.fromEntries(form)));
}

export async function toggleAction(id: string): Promise<ActionResult> {
  return run((execute) => writes.toggle(execute, id));
}

export async function removeAction(id: string): Promise<ActionResult> {
  return run((execute) => writes.remove(execute, id));
}

export async function completeAllAction(): Promise<ActionResult> {
  return run(writes.completeAll);
}

export async function clearCompletedAction(): Promise<ActionResult> {
  return run(writes.clearCompleted);
}

export async function undoAction(): Promise<ActionResult> {
  return run(writes.undo);
}

export async function redoAction(): Promise<ActionResult> {
  return run(writes.redo);
}
