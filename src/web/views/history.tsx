'use client'
import { useEffect } from 'react'
import type { Available } from '../../domain/history.js'
import { redoAction, undoAction } from '../actions.js'
import { ErrorView } from './errors.js'
import { useWrite } from './use-write.js'

/** While typing in a field, the field's own undo should still work. */
const inField = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input,textarea,select') !== null

/**
 * The undo and redo buttons, and Ctrl+Z (or Cmd+Z) for undo, with Shift for redo. The shortcut
 * doesn't check `available`: a second quick press may come before the first one's refresh, and
 * the server does nothing when there is nothing to undo.
 */
export const HistoryButtons = ({ available }: { available: Available }) => {
  const { error, write } = useWrite()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 'z' ||
        inField(e.target)
      )
        return
      e.preventDefault()
      write(e.shiftKey ? redoAction : undoAction)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  return (
    <nav id="history" className="history" aria-label="History">
      {error && <ErrorView error={error} />}
      <button
        className="icon"
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        disabled={!available.undo}
        onClick={() => write(undoAction)}
      >
        ↶ Undo
      </button>
      <button
        className="icon"
        title="Redo (Ctrl+Shift+Z)"
        aria-label="Redo"
        disabled={!available.redo}
        onClick={() => write(redoAction)}
      >
        ↷ Redo
      </button>
    </nav>
  )
}
