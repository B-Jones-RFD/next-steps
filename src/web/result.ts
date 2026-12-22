/**
 * What an action sends back to the browser. Only plain data can cross, so no Either and no
 * Error: `toActionError` is the one place an AppError is turned into something that can.
 */
import type { AppError, Issue } from '../domain/errors.js'

/** An AppError without the thrown Error, which stays in the server's log. */
export type ActionError =
  | { kind: 'invalid'; issues: Issue[] }
  | { kind: 'notFound'; id: number }
  | { kind: 'db' }

export type ActionResult = { ok: true } | { ok: false; error: ActionError }

/** The raw form values, as typed. */
export type FormValues = { title: string; due: string; priority: string }

/** A failed form also sends back what was typed, because React resets a form after its action. */
export type FormResult =
  { ok: true } | { ok: false; error: ActionError; values: FormValues }

export const toActionError = (error: AppError): ActionError =>
  error.kind === 'db' ? { kind: 'db' } : error

export const formValuesFrom = (body: Record<string, unknown>): FormValues => {
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  return {
    title: str(body.title),
    due: str(body.due),
    priority: str(body.priority),
  }
}
