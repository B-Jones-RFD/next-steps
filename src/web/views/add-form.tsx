"use client";
import { useActionState, useState } from "react";
import { PRIORITIES } from "../../domain/todo.js";
import { addAction } from "../actions.js";
import type { ActionError, FormValues } from "../result.js";
import { checkPatch } from "../validate.js";
import { ErrorView } from "./errors.js";

const EMPTY: FormValues = { title: "", due: "", priority: "normal" };
const LABELS = { low: "Low", normal: "Normal", high: "High" } as const;

/**
 * Checks the form in the browser on submit, and again on each change while something is wrong, so
 * a bad form is never sent. Without its script the form still posts, and the server's answer
 * shows in the same place.
 *
 * React resets the form to its default values after every action: empty, or what was typed.
 */
export const AddForm = () => {
  const [result, action] = useActionState(addAction, null);
  const [invalid, setInvalid] = useState<ActionError | null>(null);
  const failed = result !== null && !result.ok ? result : null;
  const values = failed?.values ?? EMPTY;
  const error = invalid ?? failed?.error;
  return (
    <div className="add-form-wrap">
      <form
        className="add-form"
        action={action}
        onSubmit={(e) => {
          const found = checkPatch(new FormData(e.currentTarget));
          setInvalid(found);
          if (found) e.preventDefault(); // which also stops the action
        }}
        onChange={(e) => {
          if (invalid) setInvalid(checkPatch(new FormData(e.currentTarget)));
        }}
      >
        <label className="visually-hidden" htmlFor="new-title">
          Title
        </label>
        <input
          id="new-title"
          name="title"
          placeholder="What needs doing?"
          defaultValue={values.title}
          autoFocus
        />
        <label className="visually-hidden" htmlFor="new-due">
          Due
        </label>
        <input id="new-due" type="date" name="due" defaultValue={values.due} />
        <label className="visually-hidden" htmlFor="new-priority">
          Priority
        </label>
        {/* A select keeps its first default through a reset, so the key remounts it. */}
        <select
          key={values.priority}
          id="new-priority"
          name="priority"
          defaultValue={values.priority}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {LABELS[p]}
            </option>
          ))}
        </select>
        <button className="primary">Add</button>
      </form>
      <div id="form-error" className="form-errors">
        {error && <ErrorView error={error} />}
      </div>
    </div>
  );
};
