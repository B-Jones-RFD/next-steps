/** The views as first rendered, to HTML with react-dom/server. */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { dbError, notFound, validation } from '../src/domain/errors.js'
import { statsOf } from '../src/domain/stats.js'
import { defaultView } from '../src/domain/view.js'
import { viewFromSearchParams, viewHref } from '../src/web/search-params.js'
import { toActionError } from '../src/web/result.js'
import { EditItem } from '../src/web/views/edit-form.js'
import { ErrorView } from '../src/web/views/errors.js'
import { emptyMessage } from '../src/web/views/list.js'
import { TodosPage } from '../src/web/views/page.js'
import { TodoItem } from '../src/web/views/todo.js'
import { HistoryButtons } from '../src/web/views/history.js'
import { Toolbar } from '../src/web/views/toolbar.js'
import { makeTodo } from './fake-repo.js'

// The real ones build the environment and need Next's server.
vi.mock('../src/web/actions.js', () => ({
  addAction: vi.fn(),
  editAction: vi.fn(),
  toggleAction: vi.fn(),
  removeAction: vi.fn(),
  completeAllAction: vi.fn(),
  clearCompletedAction: vi.fn(),
  undoAction: vi.fn(),
  redoAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const TODAY = '2026-12-02'
const item = (over: Parameters<typeof makeTodo>[0]) =>
  renderToStaticMarkup(<TodoItem todo={makeTodo(over)} today={TODAY} />)

describe('TodosPage', () => {
  const render = (todos: ReturnType<typeof makeTodo>[]) =>
    renderToStaticMarkup(
      <TodosPage
        stats={statsOf(todos, TODAY)}
        todos={todos}
        view={defaultView}
        today={TODAY}
        history={{ undo: false, redo: false }}
        requestId="0123abcd-req-1"
      />
    )

  it('shows the stats, the todos and the first 8 characters of the request id', () => {
    const html = render([
      makeTodo({ id: 1, title: 'Pay rent', done: true }),
      makeTodo({ id: 2, title: 'Buy milk', done: false }),
    ])
    expect(html).toContain(
      '<span class="stat-value">50%</span><span class="stat-label">complete</span>'
    )
    expect(html).toContain('Pay rent')
    expect(html).toContain('Buy milk')
    expect(html).not.toContain('class="empty"')
    expect(html).toContain(
      '<footer class="app-footer">request 0123abcd</footer>'
    )
  })

  it('shows the empty message when there are no todos', () => {
    expect(render([])).toContain(
      '<li class="empty">Nothing to do yet. Add a todo above.</li>'
    )
  })
})

describe('TodoItem', () => {
  it('marks an overdue todo and leaves the current year out of the date', () => {
    const html = item({ id: 1, title: 'a', done: false, due: '2026-11-28' })
    expect(html).toContain('class="todo overdue"')
    expect(html).toContain('Due Nov 28 · overdue')
  })

  it('is not overdue once done, or on the day itself', () => {
    expect(
      item({ id: 1, title: 'a', done: true, due: '2026-11-28' })
    ).toContain('class="todo done"')
    expect(item({ id: 1, title: 'a', done: false, due: TODAY })).toContain(
      'class="todo"'
    )
  })

  it("shows the year when it isn't this one", () => {
    expect(
      item({ id: 1, title: 'a', done: false, due: '2027-11-28' })
    ).toContain('Due Nov 28, 2027')
  })

  it('escapes the title', () => {
    const html = item({ id: 1, title: '<script>x</script>', done: false })
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
})

describe('ErrorView', () => {
  it("names the missing todo, and never shows a db error's message", () => {
    expect(
      renderToStaticMarkup(<ErrorView error={toActionError(notFound(9))} />)
    ).toContain('Todo 9 not found')
    const html = renderToStaticMarkup(
      <ErrorView error={toActionError(dbError(new Error('no such table')))} />
    )
    expect(html).toContain('Something went wrong saving that. Try again.')
    expect(html).not.toContain('no such table')
  })
})

describe('ErrorView for an invalid form', () => {
  it('lists every issue', () => {
    const { issues } = validation('title', 'Title is required')
    const error = {
      kind: 'invalid' as const,
      issues: [...issues, { field: 'due', message: 'Bad date' }],
    }
    expect(renderToStaticMarkup(<ErrorView error={error} />)).toBe(
      '<ul><li class="error">Title is required</li><li class="error">Bad date</li></ul>'
    )
  })
})

describe('EditItem', () => {
  it("starts with the todo's values", () => {
    const todo = makeTodo({
      id: 3,
      title: 'Pay rent',
      done: false,
      due: '2026-12-20',
      priority: 'high',
    })
    const html = renderToStaticMarkup(
      <EditItem todo={todo} onClose={() => undefined} />
    )
    expect(html).toContain('value="Pay rent"')
    expect(html).toContain('value="2026-12-20"')
    expect(html).toContain('<option value="high" selected="">high</option>')
    expect(html).not.toContain('aria-invalid')
  })
})

describe('emptyMessage', () => {
  it('fits the filter and the search', () => {
    expect(emptyMessage({ ...defaultView, show: 'active' })).toBe(
      'Nothing left to do.'
    )
    expect(emptyMessage({ ...defaultView, show: 'done' })).toBe(
      'Nothing done yet.'
    )
    expect(emptyMessage({ ...defaultView, q: 'x' })).toBe('No todos match “x”.')
    expect(emptyMessage({ ...defaultView, show: 'done', q: 'x' })).toBe(
      'No done todos match “x”.'
    )
  })
})

describe('viewFromSearchParams', () => {
  it('takes the first of a repeated key, and falls back for unknown values', () => {
    expect(
      viewFromSearchParams({ show: ['done', 'all'], sort: 'nope', q: ' milk ' })
    ).toEqual({
      show: 'done',
      sort: 'created',
      q: 'milk',
    })
  })
})

describe('viewHref', () => {
  it('leaves out defaults, and reads back as the same view', () => {
    expect(viewHref(defaultView)).toBe('/')
    const view = { show: 'done', sort: 'title', q: 'milk & eggs' } as const
    const href = viewHref(view)
    expect(href).toBe('/?show=done&sort=title&q=milk+%26+eggs')
    const params = new URL(href, 'http://localhost').searchParams
    expect(viewFromSearchParams(Object.fromEntries(params))).toEqual(view)
  })
})

/** The opening tag of the button with this text or label. */
const buttonTag = (html: string, name: string) =>
  html.match(/<button[^>]*>[^<]*/g)?.find((tag) => tag.includes(name)) ?? ''

describe('Toolbar', () => {
  const render = (todos: ReturnType<typeof makeTodo>[], view = defaultView) =>
    renderToStaticMarkup(<Toolbar stats={statsOf(todos, TODAY)} view={view} />)

  it('marks the current filter, and its links keep the search and sort', () => {
    const html = render([], { show: 'active', sort: 'due', q: 'rent' })
    expect(html.match(/<a[^>]*aria-current="page"[^>]*>([^<]*)/)?.[1]).toBe(
      'Active'
    )
    expect(html).toContain('href="/?show=done&amp;sort=due&amp;q=rent"')
    expect(html).toContain('<option value="due" selected="">Due date</option>')
    expect(html).toMatch(/<input[^>]*id="search"[^>]*value="rent"/)
  })

  it('enables each bulk button only when it has something to change', () => {
    const active = render([makeTodo({ id: 1, title: 'a', done: false })])
    expect(buttonTag(active, 'Complete all')).not.toContain('disabled')
    expect(buttonTag(active, 'Clear completed')).toContain('disabled')
    const done = render([makeTodo({ id: 1, title: 'a', done: true })])
    expect(buttonTag(done, 'Complete all')).toContain('disabled')
    expect(buttonTag(done, 'Clear completed')).not.toContain('disabled')
  })
})

describe('HistoryButtons', () => {
  it('enables what the history allows', () => {
    const html = renderToStaticMarkup(
      <HistoryButtons available={{ undo: true, redo: false }} />
    )
    expect(buttonTag(html, 'Undo')).not.toContain('disabled')
    expect(buttonTag(html, 'Redo')).toContain('disabled')
  })
})
