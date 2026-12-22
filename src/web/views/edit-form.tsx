'use client'
import { startTransition, useActionState } from 'react'
import { PRIORITIES, type Todo } from '../../domain/todo.js'
import { editAction } from '../actions.js'
import type { FormResult } from '../result.js'
import { ErrorView } from './errors.js'

/** The item in edit mode. Fields with an issue get aria-invalid and point at the error list. */
export const EditItem = ({
  todo,
  onClose,
}: {
  todo: Todo
  onClose: () => void
}) => {
  const [result, action] = useActionState(
    async (_: FormResult | null, form: FormData): Promise<FormResult> => {
      const next = await editAction(String(todo.id), form)
      // In a transition, so the form closes together with the refreshed list arriving.
      if (next.ok) startTransition(onClose)
      return next
    },
    null
  )
  const failed = result !== null && !result.ok ? result : null
  const values = failed?.values ?? { ...todo, due: todo.due ?? '' }
  const issues = failed?.error.kind === 'invalid' ? failed.error.issues : []
  const errorsId = `todo-${todo.id}-errors`
  const invalid = (field: string) =>
    issues.some((i) => i.field === field)
      ? { 'aria-invalid': true, 'aria-describedby': errorsId }
      : {}
  return (
    <li
      id={`todo-${todo.id}`}
      className="todo editing"
      data-priority={values.priority}
    >
      <form className="edit-form" action={action}>
        <input
          name="title"
          defaultValue={values.title}
          aria-label="Title"
          {...invalid('title')}
        />
        <input
          type="date"
          name="due"
          defaultValue={values.due}
          aria-label="Due"
          {...invalid('due')}
        />
        {/* A select keeps its first default through a reset, so the key remounts it. */}
        <select
          key={values.priority}
          name="priority"
          defaultValue={values.priority}
          aria-label="Priority"
          {...invalid('priority')}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <div id={errorsId} className="form-errors">
          {failed && <ErrorView error={failed.error} />}
        </div>
        <div className="edit-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary">Save</button>
        </div>
      </form>
    </li>
  )
}
