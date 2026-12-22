/** request-logging, the core part: request ids, use-case log lines and db error lines, checked with a collecting logger. */
import { describe, expect, it } from 'vitest'
import { AsyncIO } from '@b-jones-rfd/func-help'
import { makeExecute } from '../src/app/execute.js'
import { addTodo, getTodo, removeTodo, toggleTodo } from '../src/app/todos.js'
import { parsePatch } from '../src/domain/parse.js'
import { EitherT } from '../src/fp/either-t.js'
import { expectLeft, expectRight } from './either.js'
import { makeFakeRepo, makePatch, makeTodo } from './fake-repo.js'
import { makeCollectingLogger, testEnv } from './logger.js'

const fakeSetup = (requestId = 'req-1') => {
  const fake = makeFakeRepo([makeTodo({ id: 1, title: 'Seed', done: false })])
  const logger = makeCollectingLogger()
  const executeFor = makeExecute({ repo: fake.repo, log: logger.log })
  return {
    fake,
    lines: logger.lines,
    executeFor,
    execute: executeFor(requestId),
  }
}

describe('use-case log lines (AC-2)', () => {
  it.each([
    ['addTodo', 'todo.added', addTodo(makePatch('New')), 2],
    ['toggleTodo', 'todo.toggled', toggleTodo(1), 1],
    ['removeTodo', 'todo.removed', removeTodo(1), 1],
  ] as const)(
    '%s logs one info line with the request id and todo id',
    async (_, msg, useCase, id) => {
      const { execute, lines } = fakeSetup()
      expectRight(await execute.recorded(useCase))
      expect(lines).toEqual([
        { level: 'info', msg, fields: { requestId: 'req-1', id } },
      ])
    }
  )

  it("logs nothing when the todo isn't found", async () => {
    const { execute, lines } = fakeSetup()
    expectLeft(await execute.recorded(toggleTodo(99)))
    expectLeft(await execute.recorded(removeTodo(99)))
    expect(lines).toEqual([])
  })

  it('logs nothing for a read', async () => {
    const { execute, lines } = fakeSetup()
    expectRight(await execute(getTodo(1)))
    expect(lines).toEqual([])
  })

  it("each request's execute adds its own id (Reader.local)", async () => {
    const { executeFor, lines } = fakeSetup()
    await executeFor('req-a').recorded(addTodo(makePatch('a')))
    await executeFor('req-b').recorded(addTodo(makePatch('b')))
    expect(lines.map((l) => l.fields.requestId)).toEqual(['req-a', 'req-b'])
  })
})

describe('db error log lines (AC-3, execute)', () => {
  it('logs one error line with the request id and the thrown Error', async () => {
    const { fake, execute, lines } = fakeSetup()
    const boom = new Error('boom')
    fake.failNext(boom)
    expect(expectLeft(await execute.recorded(addTodo(makePatch('x'))))).toEqual(
      { kind: 'db', error: boom }
    )
    expect(lines).toEqual([
      {
        level: 'error',
        msg: 'db.error',
        fields: { requestId: 'req-1', error: boom },
      },
    ])
  })
})

describe('nothing logs unless the AsyncIO runs (AC-5)', () => {
  it('a use case that fails validation logs nothing, because the AsyncIO never ran', async () => {
    const { fake, execute, lines } = fakeSetup()
    const result = await EitherT.fromEither(parsePatch({ title: '   ' }))
      .bind((patch) =>
        EitherT.from(AsyncIO.from(() => execute.recorded(addTodo(patch))))
      )
      .run()
      .run()
    expect(expectLeft(result).kind).toBe('invalid')
    expect(fake.effects).toBe(0)
    expect(lines).toEqual([])
  })

  it('supplying the env builds the AsyncIO but logs nothing until it is run', async () => {
    const fake = makeFakeRepo()
    const { log, lines } = makeCollectingLogger()
    const io = addTodo(makePatch('Lazy')).run(testEnv(fake.repo, log))
    expect(lines).toEqual([])
    await io.run()
    expect(lines).toHaveLength(1)
  })
})
