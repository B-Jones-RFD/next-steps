/**
 * Each write is parse → execute → fold to plain data, given this request's `execute`.
 * actions.ts runs these for the browser; tests run them with a fake repo.
 *
 * Next's redirect(), notFound() and the like work by throwing, and execute's attempt() would
 * catch that as a db error. So never call them in a use case or inside the chain: fold first.
 */
import { AsyncIO, type Either } from '@b-jones-rfd/func-help'
import type { Execute } from '../app/execute.js'
import { redoChange, type Travel, undoChange } from '../app/history.js'
import type { Command } from '../app/ports.js'
import {
  addTodo,
  clearCompleted as clearCompletedTodos,
  completeAll as completeAllTodos,
  editTodo,
  removeTodo,
  toggleTodo,
} from '../app/todos.js'
import type { AppError } from '../domain/errors.js'
import { parseId, parsePatch } from '../domain/parse.js'
import { EitherT } from '../fp/either-t.js'
import {
  type ActionResult,
  type FormResult,
  formValuesFrom,
  toActionError,
} from './result.js'

type Body = Record<string, unknown>

/** A call to `execute` as an EitherT. It takes a function, so nothing starts until `run()`. */
const fromExecute = <A>(
  call: () => Promise<Either<AppError, A>>
): EitherT<AppError, A> => EitherT.from(AsyncIO.from(call))

/** The id, with its Left widened to AppError so `bind` can follow with `execute`. */
const idFrom = (raw: string) =>
  EitherT.fromEither<AppError, number>(parseId(raw))

const toResult = (chain: EitherT<AppError, unknown>): Promise<ActionResult> =>
  chain
    .fold<ActionResult>(
      (error) => ({ ok: false, error: toActionError(error) }),
      () => ({ ok: true })
    )
    .run()

const toFormResult = (
  chain: EitherT<AppError, unknown>,
  body: Body
): Promise<FormResult> =>
  chain
    .fold<FormResult>(
      (error) => ({
        ok: false,
        error: toActionError(error),
        values: formValuesFrom(body),
      }),
      () => ({ ok: true })
    )
    .run()

export const add = (execute: Execute, body: Body): Promise<FormResult> =>
  toFormResult(
    EitherT.fromEither(parsePatch(body)).bind((patch) =>
      fromExecute(() => execute.recorded(addTodo(patch)))
    ),
    body
  )

export const edit = (
  execute: Execute,
  rawId: string,
  body: Body
): Promise<FormResult> =>
  toFormResult(
    idFrom(rawId).bind((id) =>
      EitherT.fromEither(parsePatch(body)).bind((patch) =>
        fromExecute(() => execute.recorded(editTodo(id, patch)))
      )
    ),
    body
  )

const onTodo =
  (command: (id: number) => Command<unknown>) =>
  (execute: Execute, rawId: string): Promise<ActionResult> =>
    toResult(
      idFrom(rawId).bind((id) =>
        fromExecute(() => execute.recorded(command(id)))
      )
    )

export const toggle = onTodo(toggleTodo)
export const remove = onTodo(removeTodo)

const bulk = (command: Command<unknown>) => (execute: Execute) =>
  toResult(fromExecute(() => execute.recorded(command)))

export const completeAll = bulk(completeAllTodos)
export const clearCompleted = bulk(clearCompletedTodos)

const travel = (step: Travel) => (execute: Execute) =>
  toResult(fromExecute(() => execute.travel(step)))

export const undo = travel(undoChange)
export const redo = travel(redoChange)
