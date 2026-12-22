# next-steps

A small todo app built to try out [@b-jones-rfd/func-help](https://www.npmjs.com/package/@b-jones-rfd/func-help) and a functional style inside [Next.js](https://nextjs.org). It uses the App Router, Server Components, Server Actions and the built-in `node:sqlite` module, or a JSON file. Apart from Next and React, func-help is its only runtime dependency.

> **Experimental example only.** This repository exists for experimentation and reference. It is not maintained as a product, and **contributions and issues are not accepted**.

## Running it

Requires **Node.js 22.13 or later** (for `node:sqlite`) and pnpm.

```sh
pnpm install
pnpm dev          # http://localhost:3000
```

Or build and run it:

```sh
pnpm build
pnpm start
```

`TODO_STORE` picks where todos are stored:

| `TODO_STORE`       | Store                        | File setting                                                         |
| ------------------ | ---------------------------- | -------------------------------------------------------------------- |
| `sqlite` (default) | SQLite through `node:sqlite` | `TODO_DB`, default `./todos.db`; `:memory:` for a throwaway database |
| `json`             | One JSON file                | `TODO_JSON`, default `./todos.json`                                  |

`pnpm test`, `pnpm lint` and `pnpm build` check it; the build also type-checks the tests.

## Layout

Imports point inward only: `domain ← app ← data / web ← app/ (the router)`.

```
app/                                          Next's router: layout, the one page, styles
proxy.ts                                      gives each request its id
src/
  domain/   todo.ts, errors.ts, parse.ts,     pure types and parsing, no I/O
            view.ts, stats.ts,
            history.ts                        undo/redo history as pure State
  app/      ports.ts, todos.ts, execute.ts    use cases and the one place effects run
            history.ts                        applying a change; undo/redo as StateT
  data/     sqlite-repo.ts, schema.ts         SQLite adapter implementing Repo
            json-repo.ts                      JSON-file adapter implementing Repo
            gate.ts                           keeps one store's changes from interleaving
  fp/       either-t.ts, state-t.ts           EitherT and StateT, for any layer to import
  web/      env.ts                            composition root: store → repo → execute
            writes.ts, actions.ts             each write, and the Server Action that runs it
            result.ts                         AppError → what may cross to the browser
            request.ts, search-params.ts      the request id, the clock, the view in the URL
            validate.ts, views/               the browser's form check; React components
```

The router is in the root `app/` folder because Next would otherwise take `src/app/`, the use cases, for its own.

Only `env.ts` builds a dependency. Everything in `domain/`, `app/`, `data/` and `fp/`, and `writes.ts`, can be imported and tested without Next, for example with `new DatabaseSync(":memory:")` or a fake repo.

## How func-help is used

The app follows _functional core, imperative shell_. Each func-help type does one job:

| Type                  | Job in this app                                                | Where                                             |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------------- |
| `Either<AppError, A>` | Carries a success or a typed failure as a value, never a throw | `domain/parse.ts`, `app/todos.ts`, `app/page.tsx` |
| `IO<A>`               | Describes a SQLite query without running it                    | `data/sqlite-repo.ts`                             |
| `AsyncIO<A>`          | Describes any store query, sync or async, without running it   | `app/ports.ts`, `data/`, `app/todos.ts`           |
| `Reader<Env, A>`      | Injects the repo, logger and request id into use cases         | `app/todos.ts`, `app/execute.ts`                  |
| `Except<A>`           | Catches a rejected or thrown storage error at the edge         | `app/execute.ts`                                  |
| `State<S, A>`         | Moves changes between the undo and redo stacks, with no I/O    | `domain/history.ts`                               |
| `EitherT<L, A>`       | Chains async steps that can each fail with a Left              | `fp/either-t.ts`, `web/writes.ts`                 |
| `StateT<N, S, A, E>`  | Pops the history and applies the change as one computation     | `fp/state-t.ts`, `app/history.ts`                 |

Paths are under `src/`, except `app/page.tsx`, the router's page. func-help 1.0 has no `EitherT` or `StateT`, so those two are the app's own, built on its types.

### `Either`: errors as data

All failures share one union, `AppError` (`invalid`, `notFound`, `db`), in `domain/errors.ts`. `invalid` carries a list of `{ field, message }` issues, so one error can report several bad fields. Every operation that can fail returns `Either<AppError, A>`, so pages and actions never need `try`/`catch`.

- **Parsing with `Either.do`.** `parseTitle` is a generator. Each `yield*` runs a check, and the first `Left` stops the block and becomes the result:

  ```ts
  Either.do(function* () {
    yield* check(
      typeof raw === 'string',
      validation('title', 'Title is required')
    )
    const title = (raw as string).trim()
    yield* check(title.length > 0, validation('title', 'Title is required'))
    yield* check(
      title.length <= 120,
      validation('title', 'Keep it under 120 characters')
    )
    return title
  })
  ```

- **Every bad field at once with `Either.sequenceAll`.** `Either.do` stops at the first `Left`: right for dependent checks inside one field, wrong for a form of independent fields. `Either.sequenceAll` collects every `Left`, and `bimap` turns the result into one `invalid` error or a `TodoPatch`:

  ```ts
  Either.sequenceAll([
    parseTitle(body.title),
    parseDue(body.due),
    parsePriority(body.priority),
  ]).bimap(
    (errors): AppError => mergeInvalid(errors),
    ([title, due, priority]) => ({ title, due, priority })
  )
  ```

- **Missing rows with `Either.fromNullable`.** The repo's toggle and remove give `Todo | undefined`. The use cases turn `undefined` into `notFound(id)`.

- **A default with `getOrElse`.** A bad filter in the URL shouldn't be an error page, so `parseView` falls back: `parseShow(query.show).getOrElse(() => defaultView.show)`.

- **One result with `fold`.** The page ends by folding both cases into JSX, and each write ends by folding both into plain data:

  ```tsx
  return (await execute(pageData(view, today))).fold(
    (error) => (
      <Shell>
        <ErrorView error={toActionError(error)} />
      </Shell>
    ),
    ({ todos, stats }) => <TodosPage todos={todos} stats={stats} /* … */ />
  )
  ```

### `EitherT`: async steps that can fail

`Either#bind` can't wait for a promise, and `AsyncIO#bind` doesn't see the `Either` inside. `EitherT<L, A>` (`fp/either-t.ts`) wraps an `AsyncIO<Either<L, A>>` and sees through both, so a write is one chain in which the first `Left` skips the rest. Adding a todo, with the helpers in `web/writes.ts` written out:

```ts
EitherT.fromEither(parsePatch(body))
  .bind((patch) => fromExecute(() => execute.recorded(addTodo(patch))))
  .fold<FormResult>(
    (error) => ({
      ok: false,
      error: toActionError(error),
      values: formValuesFrom(body),
    }),
    () => ({ ok: true })
  )
  .run()
```

`fromExecute` takes a function, not a promise, so nothing starts until `run()`. The write takes `execute` as an argument, so tests run it with a fake repo and no Next. The Server Action around it supplies this request's `execute` and, if the write worked, calls `refresh()` to render the page again.

### `IO` and `AsyncIO`: queries as values

The `Repo` port speaks `AsyncIO`, so one port fits a synchronous store and an asynchronous one. `node:sqlite` is synchronous, so its queries are written with `IO.from` and lifted with `AsyncIO.fromIO`. The JSON store uses `fs/promises`, with `AsyncIO.from`. Nothing touches storage until `run()` is called:

```ts
list: () => IO.from(() => stmts.list.all().map((r) => toTodo(r as Row))) // the SQLite query
list: () => lift(q.list()) // the port: AsyncIO.fromIO, waiting its turn at the gate
```

Use cases add to that description with `map` and `bind`. `pageData` starts the list and stats queries together with `AsyncIO.concurrently`, so the page waits for the slower one, not for both in turn. Bulk writes go one after another with `AsyncIO.traverse`, in one transaction.

### `Reader`: dependency injection

Use cases need a repo but must not build one. Each is a `Reader`, built with `Reader.asks`, which reads what it needs from an environment supplied later:

```ts
type UseCase<A> = Reader<Env, AsyncIO<Either<AppError, A>>>

const getTodo = (id: number): UseCase<Todo> =>
  Reader.asks(({ repo }: Env) =>
    repo.get(id).map((t) => Either.fromNullable(t, () => notFound(id)))
  )
```

The repo and logger are shared by every request, but the request id isn't. `execute` adds it with `Reader.local`, so a use case can log it without being passed it:

```ts
const withId = (b: BaseEnv): Env => ({ ...b, requestId })
useCase.local(withId).run(base)
```

There is no dependency-injection library. `web/env.ts` builds the shared part once, and a test passes a fake repo instead.

### `Except` and `execute`: where effects run

`makeExecute(env)` in `src/app/execute.ts` returns the one function that runs anything. It supplies the environment, runs the AsyncIO, and turns a storage error into an `AppError`:

```ts
Either.join(
  (
    await useCase
      .local(withId)
      .run(base) // AsyncIO<Either<AppError, A>>
      .attempt() // AsyncIO<Except<Either<AppError, A>>>
      .run()
  ) // Promise<Except<Either<AppError, A>>>, never rejects
    .toEither() // Either<Error, Either<AppError, A>>
    .mapLeft(dbError) // Either<AppError, Either<AppError, A>>
) // Either<AppError, A>
```

`attempt()` catches anything the query throws or rejects with, such as a constraint violation or an unreadable file, as a failed `Except`. Pages and actions only ever see `Either<AppError, A>`.

### `State` and `StateT`: undo and redo

Every write is a `Command<A>`: a use case whose Right carries a `Change` (`added`, `removed`, `toggled`, `edited`, or a `batch` for the bulk actions) along with its result. The undo history is two stacks of changes, and every move between them is a pure `State<History, …>` in `domain/history.ts`, tested without any storage:

```ts
export const undo: State<History, Change | undefined> = State.do(function* () {
  const h = yield* State.get<History>()
  const last = h.past.at(-1)
  if (!last) return undefined
  yield* State.put<History>({
    past: h.past.slice(0, -1),
    future: [...h.future, last],
  })
  return invert(last)
})
```

Undo has to pop the history _and_ write to storage, and the pop must not stick if the write fails. `src/app/history.ts` combines the two as a `StateT` over `EitherT`:

```ts
const H = over<History, AppError>(EitherT)

H.do(function* () {
  const change = yield* H.fromState(move) // the pure State
  if (!change) return undefined
  yield* H.lift(EitherT.from(apply(change).run(env))) // a Left ends it here: no new history
  return change
})
```

The history lives in one mutable cell that only `execute` holds. `execute.recorded(command)` runs a write and records its change, `execute.travel(step)` runs an undo or redo, and `execute.history(available)` reads what the buttons need. Writes and undo/redo take turns, so two quick Ctrl+Z presses undo two changes, not one twice. The history is in memory: it is lost on restart, and keeps the latest 50 changes.

## func-help inside Next.js

- **Only plain data crosses to the browser.** No `Either` and no `Error` can be a prop or an action's result. `fold` is where one becomes the other, and `toActionError` drops the thrown `Error`, which stays in the server's log.
- **`redirect()` and `notFound()` work by throwing**, so `attempt()` catches them like any storage error. Fold first, then call them; never inside a use case. A test in `test/writes.test.ts` shows what happens otherwise.
- **A module isn't evaluated once.** Next can load the composition root several times in one process, and each copy would get its own database connection, undo history and write queue. `env.ts` keeps the one environment on `globalThis` and builds it on first use, so `next build` doesn't open a database. Several server processes would still each have their own history, so run one.
- **A page can render with no visitor.** Next prerenders in the background on a running server. An `AsyncIO` is lazy, but the page is what runs it, so `await connection()` comes before the first effect in `app/page.tsx`.
- **The parsers also run in the browser.** The add form calls `parsePatch` before sending, and the server calls it again on what it receives. The toolbar reads the URL with `parseView`. func-help and these parsers add about 2 kB gzipped to the page's JavaScript.
- **`.js` imports need `nodenext`.** The code imports `./todo.js` for `todo.ts`. Next resolves that only with `"moduleResolution": "nodenext"` in `tsconfig.json`, and `package.json` must not set `"type": "module"`.

## Related

[pure-intentions](https://github.com/B-Jones-RFD/pure-intentions) is the same app on Hono and htmx. `domain/`, `app/`, `data/` and `fp/` are identical in both, so comparing the two shows what the framework changes.

## License

MIT
