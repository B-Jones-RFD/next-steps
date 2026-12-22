/** What each Server Action does, without Next: the write, its plain result, and its log lines. */
import { AsyncIO, Either, Reader } from '@b-jones-rfd/func-help'
import { notFound as nextNotFound, redirect } from 'next/navigation'
import { describe, expect, it } from 'vitest'
import { makeExecute } from '../src/app/execute.js'
import type { UseCase } from '../src/app/ports.js'
import { listTodos } from '../src/app/todos.js'
import { available } from '../src/domain/history.js'
import { defaultView } from '../src/domain/view.js'
import {
  add,
  clearCompleted,
  completeAll,
  edit,
  redo,
  remove,
  toggle,
  undo,
} from '../src/web/writes.js'
import { expectLeft, expectRight } from './either.js'
import { makeFakeRepo, makeTodo } from './fake-repo.js'
import { makeCollectingLogger } from './logger.js'

const setup = () => {
  const fake = makeFakeRepo([makeTodo({ id: 1, title: 'Seed', done: false })])
  const { log, lines } = makeCollectingLogger()
  const execute = makeExecute({ repo: fake.repo, log })('req-1')
  const todos = async () => expectRight(await execute(listTodos(defaultView)))
  return { fake, lines, execute, todos }
}

const good = { title: ' Pay rent ', due: '2026-12-20', priority: 'high' }
const bad = { title: ' ', due: '2026-02-30', priority: 'urgent' }
const badIssues = [
  { field: 'title', message: 'Title is required' },
  { field: 'due', message: "Due date isn't a real date" },
  { field: 'priority', message: 'Priority must be low, normal or high' },
]

describe('add', () => {
  it('adds the parsed todo, and can be undone', async () => {
    const { execute, todos } = setup()
    expect(await add(execute, good)).toEqual({ ok: true })
    expect((await todos())[0]).toEqual({
      id: 2,
      title: 'Pay rent',
      done: false,
      due: '2026-12-20',
      priority: 'high',
    })
    expect(execute.history(available).undo).toBe(true)
  })

  it('reports every bad field with the values as typed, and touches nothing', async () => {
    const { fake, lines, execute } = setup()
    expect(await add(execute, bad)).toEqual({
      ok: false,
      error: { kind: 'invalid', issues: badIssues },
      values: bad,
    })
    expect(fake.effects).toBe(0)
    expect(lines).toEqual([])
  })
})

describe('edit', () => {
  it('saves the parsed values', async () => {
    const { execute, todos } = setup()
    expect(await edit(execute, '1', good)).toEqual({ ok: true })
    expect((await todos())[0]).toMatchObject({
      id: 1,
      title: 'Pay rent',
      priority: 'high',
    })
  })

  it('reports every bad field, and leaves the todo as it was', async () => {
    const { execute, todos } = setup()
    expect(await edit(execute, '1', bad)).toMatchObject({
      error: { issues: badIssues },
      values: bad,
    })
    expect((await todos())[0]?.title).toBe('Seed')
  })

  it('reports a missing todo', async () => {
    const { execute } = setup()
    expect(await edit(execute, '99', good)).toMatchObject({
      ok: false,
      error: { kind: 'notFound', id: 99 },
    })
  })
})

describe('toggle and remove', () => {
  it('change the todo', async () => {
    const { execute, todos } = setup()
    expect(await toggle(execute, '1')).toEqual({ ok: true })
    expect((await todos())[0]?.done).toBe(true)
    expect(await remove(execute, '1')).toEqual({ ok: true })
    expect(await todos()).toEqual([])
  })

  it.each([
    ['toggle', toggle],
    ['remove', remove],
  ])('%s reports a bad id and a missing todo', async (_, write) => {
    const { execute } = setup()
    expect(await write(execute, 'abc')).toMatchObject({
      ok: false,
      error: { kind: 'invalid' },
    })
    expect(await write(execute, '99')).toEqual({
      ok: false,
      error: { kind: 'notFound', id: 99 },
    })
  })
})

describe('bulk actions, undo and redo', () => {
  it('one undo reverses a whole bulk action, and redo repeats it', async () => {
    const { execute, todos } = setup()
    await add(execute, good)
    const done = async () => (await todos()).map((t) => t.done)

    expect(await completeAll(execute)).toEqual({ ok: true })
    expect(await done()).toEqual([true, true])
    expect(await undo(execute)).toEqual({ ok: true })
    expect(await done()).toEqual([false, false])
    expect(await redo(execute)).toEqual({ ok: true })
    expect(await done()).toEqual([true, true])

    expect(await clearCompleted(execute)).toEqual({ ok: true })
    expect(await todos()).toEqual([])
    expect(await undo(execute)).toEqual({ ok: true })
    expect(await todos()).toHaveLength(2)
  })

  it('undo with nothing to undo is fine', async () => {
    const { fake, execute } = setup()
    expect(await undo(execute)).toEqual({ ok: true })
    expect(fake.effects).toBe(0)
  })

  it('two undos at once undo two changes', async () => {
    const { execute, todos } = setup()
    await add(execute, good)
    await add(execute, good)
    await Promise.all([undo(execute), undo(execute)])
    expect((await todos()).map((t) => t.title)).toEqual(['Seed'])
  })
})

describe('a db error', () => {
  it('is logged with the request id, and the browser gets only its kind', async () => {
    const { fake, lines, execute } = setup()
    const boom = new Error('no such table')
    fake.failNext(boom)
    const result = await toggle(execute, '1')
    expect(result).toEqual({ ok: false, error: { kind: 'db' } })
    expect(lines).toEqual([
      {
        level: 'error',
        msg: 'db.error',
        fields: { requestId: 'req-1', error: boom },
      },
    ])
  })
})

/** Kickoff question 1. This is why redirect() must come after the fold, never in a use case. */
describe("Next's throwing helpers inside a use case", () => {
  it.each([
    ['redirect', () => redirect('/elsewhere')],
    ['notFound', () => nextNotFound()],
  ])('%s() is caught by execute and becomes a db error', async (_, throws) => {
    const { lines, execute } = setup()
    const useCase: UseCase<never> = Reader.asks(() =>
      AsyncIO.from(async () => Either.right<never, never>(throws()))
    )
    expect(expectLeft(await execute(useCase)).kind).toBe('db')
    expect(lines).toHaveLength(1)
  })
})
