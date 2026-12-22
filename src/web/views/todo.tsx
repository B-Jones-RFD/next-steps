'use client'
import { useOptimistic, useState } from 'react'
import { isOverdue, type Todo } from '../../domain/todo.js'
import { removeAction, toggleAction } from '../actions.js'
import { EditItem } from './edit-form.js'
import { ErrorView } from './errors.js'
import { useWrite } from './use-write.js'

/** "Nov 28", or "Nov 28, 2027" outside the current year. Formats in UTC so the day never shifts. */
const formatDue = (due: string, today: string) => {
  const [y, m, d] = due.split('-').map(Number)
  const date = new Date(0)
  date.setUTCFullYear(y, m - 1, d)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: due.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  })
}

/** The read-only item. `today` (YYYY-MM-DD) decides `.overdue`. */
const ReadItem = ({
  todo,
  today,
  onEdit,
}: {
  todo: Todo
  today: string
  onEdit: () => void
}) => {
  const { error, write } = useWrite()
  const id = String(todo.id)
  // Shows the new state at once; goes back to todo.done if the toggle fails.
  const [done, setDone] = useOptimistic(todo.done)

  const toggle = () =>
    write(() => {
      setDone(!done)
      return toggleAction(id)
    })

  const overdue = isOverdue(todo, today)
  const classes = ['todo', todo.done && 'done', overdue && 'overdue']
    .filter(Boolean)
    .join(' ')
  return (
    <li
      id={`todo-${todo.id}`}
      className={classes}
      data-priority={todo.priority}
    >
      <input
        type="checkbox"
        aria-label="Done"
        checked={done}
        onChange={toggle}
      />
      <div className="todo-body">
        <span className="todo-title">{todo.title}</span>
        <span className="todo-meta">
          <span className="badge priority">{todo.priority}</span>
          {todo.due !== null && (
            <time className="due" dateTime={todo.due}>
              {`Due ${formatDue(todo.due, today)}${overdue ? ' · overdue' : ''}`}
            </time>
          )}
        </span>
        {error && <ErrorView error={error} />}
      </div>
      <div className="todo-actions">
        <button className="icon edit" aria-label="Edit" onClick={onEdit}>
          ✎
        </button>
        <button
          className="icon delete"
          aria-label="Delete"
          onClick={() => write(() => removeAction(id))}
        >
          ✕
        </button>
      </div>
    </li>
  )
}

/** One todo: the item, or its edit form. Which one is this browser's business only. */
export const TodoItem = ({ todo, today }: { todo: Todo; today: string }) => {
  const [editing, setEditing] = useState(false)
  return editing ? (
    <EditItem todo={todo} onClose={() => setEditing(false)} />
  ) : (
    <ReadItem todo={todo} today={today} onEdit={() => setEditing(true)} />
  )
}
