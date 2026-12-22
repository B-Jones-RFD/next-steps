import type { Issue } from '../../domain/errors.js'
import type { ActionError } from '../result.js'

/** Every issue as one list, in the order they were found. */
export const IssueList = ({ issues }: { issues: readonly Issue[] }) => (
  <ul>
    {issues.map((issue, i) => (
      <li key={i} className="error">
        {issue.message}
      </li>
    ))}
  </ul>
)

/** Takes the plain form, which can cross to the client. An AppError goes through toActionError. */
export const ErrorView = ({ error }: { error: ActionError }) => {
  switch (error.kind) {
    case 'invalid':
      return <IssueList issues={error.issues} />
    case 'notFound':
      return <p className="error">Todo {error.id} not found</p>
    case 'db':
      return (
        <p className="error">Something went wrong saving that. Try again.</p>
      )
  }
}
