/** The server's own parser, run in the browser, so the two can't disagree about what is valid. */
import { parsePatch } from '../domain/parse.js'
import { type ActionError, toActionError } from './result.js'

/** What is wrong with a form, or null. The server still parses everything it is sent. */
export const checkPatch = (form: FormData): ActionError | null =>
  parsePatch(Object.fromEntries(form)).fold<ActionError | null>(
    toActionError,
    () => null
  )
