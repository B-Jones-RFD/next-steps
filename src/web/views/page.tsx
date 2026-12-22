import type { ReactNode } from 'react'
import type { Available } from '../../domain/history.js'
import type { Stats } from '../../domain/stats.js'
import type { Todo } from '../../domain/todo.js'
import type { ViewOptions } from '../../domain/view.js'
import { AddForm } from './add-form.js'
import { HistoryButtons } from './history.js'
import { TodoList } from './list.js'
import { StatsPanel } from './stats.js'
import { Toolbar } from './toolbar.js'

/** The frame around the page. On its own, it is what shows while the todos load. */
export const Shell = ({
  tools,
  children,
}: {
  tools?: ReactNode
  children?: ReactNode
}) => (
  <main className="app">
    <header className="app-header">
      <h1>Todos</h1>
      {tools}
    </header>
    {children}
  </main>
)

/** What the full page shows, what can be undone or redone, plus the id of the request that rendered it, for the footer. */
export type PageData = {
  stats: Stats
  todos: Todo[]
  view: ViewOptions
  today: string
  history: Available
  requestId: string
}

export const TodosPage = ({
  stats,
  todos,
  view,
  today,
  history,
  requestId,
}: PageData) => (
  <Shell tools={<HistoryButtons available={history} />}>
    <StatsPanel stats={stats} />
    <AddForm />
    <Toolbar stats={stats} view={view} />
    <TodoList todos={todos} view={view} today={today} />
    <footer className="app-footer">{`request ${requestId.slice(0, 8)}`}</footer>
  </Shell>
)
