/**
 * async-adapter: the two stores behind one port.
 * Adapted from pure-intentions: AC-1 and AC-3 drive execute, not an HTTP app.
 * AC-1 same app on both, AC-3 list and stats together, AC-5 no lost writes, AC-6 rejections.
 */
import { AsyncIO, type Either } from '@b-jones-rfd/func-help'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeExecute } from '../src/app/execute.js'
import { redoChange, undoChange } from '../src/app/history.js'
import type { Repo } from '../src/app/ports.js'
import {
  addTodo,
  clearCompleted,
  completeAll,
  editTodo,
  listTodos,
  pageData,
  removeTodo,
  toggleTodo,
} from '../src/app/todos.js'
import { makeJsonRepo } from '../src/data/json-repo.js'
import { makeSqliteRepo } from '../src/data/sqlite-repo.js'
import type { AppError } from '../src/domain/errors.js'
import { defaultView } from '../src/domain/view.js'
import { expectLeft, expectRight } from './either.js'
import { makeFakeRepo, makePatch, makeTodo } from './fake-repo.js'
import { makeCollectingLogger, TEST_REQUEST_ID } from './logger.js'
import { seededJsonFile, seededSqlite } from './stores.js'

const TODAY = '2026-12-02'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const clean of cleanups.splice(0)) clean()
})

const jsonFile = () => {
  const file = seededJsonFile()
  cleanups.push(file.remove)
  return file.path
}

const executeOn = (repo: Repo) =>
  makeExecute({ repo, log: makeCollectingLogger().log })(TEST_REQUEST_ID)

describe('the same use cases on sqlite and json (AC-1)', () => {
  /** Every write, in an order that leaves something for each step to act on. */
  const runScript = async (repo: Repo) => {
    const execute = executeOn(repo)
    const steps: [string, () => Promise<Either<AppError, unknown>>][] = [
      [
        'add 1',
        () =>
          execute.recorded(
            addTodo({ title: 'Pay rent', due: '2026-12-01', priority: 'high' })
          ),
      ],
      ['add 2', () => execute.recorded(addTodo(makePatch('Buy milk')))],
      [
        'add 3',
        () =>
          execute.recorded(
            addTodo({ title: 'Call mum', due: '2026-12-20', priority: 'low' })
          ),
      ],
      ['toggle 2', () => execute.recorded(toggleTodo(2))],
      [
        'edit 1',
        () =>
          execute.recorded(
            editTodo(1, {
              title: 'Pay rent now',
              due: '2026-11-30',
              priority: 'normal',
            })
          ),
      ],
      [
        'search',
        () => execute(listTodos({ show: 'active', sort: 'title', q: 'a' })),
      ],
      ['complete all', () => execute.recorded(completeAll)],
      ['remove 3', () => execute.recorded(removeTodo(3))],
      ['undo', () => execute.travel(undoChange)],
      ['redo', () => execute.travel(redoChange)],
      ['clear completed', () => execute.recorded(clearCompleted)],
      ['undo the clear', () => execute.travel(undoChange)],
      ['toggle a missing row', () => execute.recorded(toggleTodo(99))],
    ]
    const out = []
    for (const [step, run] of steps) {
      const result = (await run()).fold<unknown>(
        (left) => ({ left }),
        (right) => ({ right })
      )
      const page = expectRight(await execute(pageData(defaultView, TODAY)))
      out.push({ step, result, page })
    }
    return out
  }

  it('gives the same result, list and stats after every step', async () => {
    const db = seededSqlite()
    cleanups.push(() => db.close())
    const sqlite = await runScript(makeSqliteRepo(db))
    const json = await runScript(makeJsonRepo(jsonFile()))
    expect(json).toEqual(sqlite)
    // The script did reach every step, rather than failing early on both.
    expect(
      sqlite.filter((r) => 'left' in (r.result as object)).map((r) => r.step)
    ).toEqual(['toggle a missing row'])
  })
})

describe('pageData runs the list and stats queries together (AC-3)', () => {
  const sleep = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms))

  /** The fake, with `list` and `stats` slowed down, recording when each starts and ends. */
  const slowRepo = (events: string[]): Repo => {
    const { repo } = makeFakeRepo([
      makeTodo({ id: 1, title: 'Slow', done: false }),
    ])
    const slow =
      <A>(name: string, ms: number, inner: () => AsyncIO<A>) =>
      () =>
        AsyncIO.from(async () => {
          events.push(`${name}:start`)
          await sleep(ms)
          const value = await inner().run()
          events.push(`${name}:end`)
          return value
        })
    return {
      ...repo,
      list: slow('list', 100, () => repo.list()),
      stats: (today) => slow('stats', 150, () => repo.stats(today))(),
    }
  }

  it('starts both before either ends, so the page takes about as long as the slower one', async () => {
    const events: string[] = []
    const execute = executeOn(slowRepo(events))

    const started = performance.now()
    const result = await execute(pageData(defaultView, TODAY))
    const elapsed = performance.now() - started

    expect(expectRight(result).todos).toHaveLength(1)
    expect(events.slice(0, 2).sort()).toEqual(['list:start', 'stats:start'])
    expect(elapsed).toBeGreaterThanOrEqual(145) // the slower one (150 ms), with timer slack
    expect(elapsed).toBeLessThan(230) // well under the sum (250 ms)
  })
})

describe('the JSON store', () => {
  it("is empty when the file doesn't exist, and the first write creates it", async () => {
    const path = jsonFile()
    const execute = executeOn(makeJsonRepo(path))
    expect(expectRight(await execute(listTodos(defaultView)))).toEqual([])
    await execute.recorded(addTodo(makePatch('First')))
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      nextId: 2,
      todos: [
        { id: 1, title: 'First', done: false, due: null, priority: 'normal' },
      ],
    })
  })

  it('leaves no temp file behind', async () => {
    const path = jsonFile()
    await executeOn(makeJsonRepo(path)).recorded(addTodo(makePatch('x')))
    expect(readdirSync(join(path, '..'))).toEqual(['todos.json'])
  })

  it("doesn't reuse a removed todo's id", async () => {
    const execute = executeOn(makeJsonRepo(jsonFile()))
    await execute.recorded(addTodo(makePatch('a')))
    await execute.recorded(addTodo(makePatch('b')))
    await execute.recorded(toggleTodo(2))
    await execute.recorded(clearCompleted)
    expect(
      expectRight(await execute.recorded(addTodo(makePatch('c')))).id
    ).toBe(3)
  })

  describe('keeps both of two quick writes (AC-5)', () => {
    it('two adds at once', async () => {
      const execute = executeOn(makeJsonRepo(jsonFile()))
      await Promise.all([
        execute.recorded(addTodo(makePatch('a'))),
        execute.recorded(addTodo(makePatch('b'))),
      ])
      const titles = expectRight(await execute(listTodos(defaultView))).map(
        (t) => t.title
      )
      expect(titles.sort()).toEqual(['a', 'b'])
    })

    it('twenty adds at once, each with its own id', async () => {
      const execute = executeOn(makeJsonRepo(jsonFile()))
      const added = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          execute.recorded(addTodo(makePatch(`t${i}`)))
        )
      )
      const ids = added.map((r) => expectRight(r).id)
      expect(new Set(ids).size).toBe(20)
      expect(expectRight(await execute(listTodos(defaultView)))).toHaveLength(
        20
      )
    })

    it('a bulk action and an add at once', async () => {
      const execute = executeOn(makeJsonRepo(jsonFile()))
      await execute.recorded(addTodo(makePatch('a')))
      await execute.recorded(addTodo(makePatch('b')))
      const [completed, added] = await Promise.all([
        execute.recorded(completeAll),
        execute.recorded(addTodo(makePatch('c'))),
      ])
      expect(expectRight(completed).map((t) => t.title)).toEqual(['a', 'b'])
      expect(expectRight(added).title).toBe('c')
      const all = expectRight(await execute(listTodos(defaultView)))
      expect(all.map((t) => [t.title, t.done])).toEqual([
        ['c', false],
        ['b', true],
        ['a', true],
      ])
    })
  })

  describe('turns a rejection into a db AppError, not a crash (AC-6)', () => {
    it("for a file that isn't JSON", async () => {
      const path = jsonFile()
      writeFileSync(path, 'not json')
      const err = expectLeft(
        await executeOn(makeJsonRepo(path))(listTodos(defaultView))
      )
      expect(err.kind).toBe('db')
      if (err.kind === 'db') expect(err.error).toBeInstanceOf(SyntaxError)
    })

    it("for JSON that isn't a todo store", async () => {
      const path = jsonFile()
      writeFileSync(path, '[]')
      const err = expectLeft(
        await executeOn(makeJsonRepo(path)).recorded(addTodo(makePatch('x')))
      )
      expect(err.kind).toBe('db')
      if (err.kind === 'db')
        expect(err.error.message).toBe(`${path} is not a todo store`)
    })

    it('for a write that fails, and the next write still runs', async () => {
      const execute = executeOn(
        makeJsonRepo(join(jsonFile(), '..', 'missing', 'todos.json'))
      )
      expect(
        expectLeft(await execute.recorded(addTodo(makePatch('x')))).kind
      ).toBe('db')
      expect(
        expectLeft(await execute.recorded(addTodo(makePatch('y')))).kind
      ).toBe('db') // not stuck
    })
  })

  it("writes nothing when a transaction's work fails, and a later one still runs", async () => {
    const path = jsonFile()
    const repo = makeJsonRepo(path)
    const execute = executeOn(repo)
    await execute.recorded(addTodo(makePatch('kept')))
    const before = readFileSync(path, 'utf8')

    const failing = repo.transaction(
      repo
        .insert(makePatch('lost'))
        .bind(() =>
          AsyncIO.from((): Promise<never> => Promise.reject(new Error('boom')))
        )
    )
    await expect(failing.run()).rejects.toThrow('boom')
    expect(readFileSync(path, 'utf8')).toBe(before)

    expect(
      expectRight(await execute.recorded(completeAll)).map((t) => t.title)
    ).toEqual(['kept'])
  })
})

describe('the SQLite store', () => {
  it('runs a transaction and other writes at once without mixing them', async () => {
    const db = seededSqlite([makeTodo({ id: 1, title: 'a', done: false })])
    cleanups.push(() => db.close())
    const execute = executeOn(makeSqliteRepo(db))

    const results = await Promise.all([
      execute.recorded(completeAll),
      execute.recorded(addTodo(makePatch('b'))),
      execute.recorded(clearCompleted),
      execute.recorded(addTodo(makePatch('c'))),
    ])
    expect(results.map((r) => r.isRight())).toEqual([true, true, true, true])
    // Run in the order they were started: a done and cleared, then b and c added.
    const titles = expectRight(await execute(listTodos(defaultView))).map(
      (t) => t.title
    )
    expect(titles).toEqual(['c', 'b'])
  })
})
