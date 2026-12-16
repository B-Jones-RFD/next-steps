# next-steps

A small todo app that tries out [@b-jones-rfd/func-help](https://www.npmjs.com/package/@b-jones-rfd/func-help) and a functional style inside [Next.js](https://nextjs.org). It is the twin of [pure-intentions](https://github.com/B-Jones-RFD/pure-intentions), the same app on Hono and htmx: the domain, use cases and storage are copied from there unchanged, and only the web layer is new.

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
app/                 Next's router: the layout, the one page, the styles
proxy.ts             gives each request its id
src/
  domain/            pure types and parsing, no I/O              ┐
  app/               use cases, and execute, where effects run   │ copied from
  data/              the SQLite and JSON stores                  │ pure-intentions
  fp/                EitherT and StateT                          ┘
  web/
    env.ts           composition root: builds the store and logger once
    writes.ts        each write: parse → execute → fold to plain data
    actions.ts       the Server Actions, one per write
    result.ts        AppError → what may cross to the browser
    views/           React components
```

The router is in the root `app/` folder because Next would otherwise take `src/app/`, the use cases, for its own.

pure-intentions' README explains how each func-help type is used in the shared code. What follows is what Next changes.

## Where effects run

A page and an action do the same three things: parse the input, run a use case with this request's `execute`, and `fold` the result once.

```tsx
return (await execute(pageData(view, today))).fold(
  (error) => <ErrorView error={toActionError(error)} />,
  ({ todos, stats }) => <TodosPage todos={todos} stats={stats} /* … */ />,
);
```

A write is one `EitherT` chain, in which the first `Left` skips the rest:

```ts
EitherT.fromEither(parsePatch(body))
  .bind((patch) => fromExecute(() => execute.recorded(addTodo(patch))))
  .fold(
    (error) => ({ ok: false, error: toActionError(error), values: formValuesFrom(body) }),
    () => ({ ok: true }),
  )
  .run();
```

After a write that worked, the action calls `refresh()` and Next renders the page again.

## What Next makes you watch for

- **Only plain data crosses to the browser.** No `Either` and no `Error` can be a prop or an action's result. `fold` is where one becomes the other, and `toActionError` drops the thrown `Error`, which stays in the server's log.
- **`redirect()` and `notFound()` work by throwing**, so `attempt()` catches them like any storage error. Fold first, then call them; never inside a use case. A test in `test/writes.test.ts` shows what happens otherwise.
- **A module isn't evaluated once.** Next can load the composition root several times in one process, and each copy would get its own database connection, undo history and write queue. `env.ts` keeps the one environment on `globalThis` and builds it on first use, so `next build` doesn't open a database. Several server processes would still each have their own history, so run one.
- **A page can render with no visitor.** Next prerenders in the background on a running server. `await connection()` comes before the first effect in `app/page.tsx`.
- **`.js` imports need `nodenext`.** The shared code imports `./todo.js` for `todo.ts`. Next resolves that only with `"moduleResolution": "nodenext"` in `tsconfig.json`, and `package.json` must not set `"type": "module"`.

The same parser runs in both places: the add form calls `parsePatch` in the browser before sending, and the server calls it again on what it receives. func-help and the shared parsers add about 2 kB gzipped to the page's JavaScript.

## Differences from pure-intentions

- Actions report a bad form or a missing todo as data, with status 200, not 422 or 404. A page that can't read the store also answers 200.
- A failed bulk action, undo or redo shows its error beside its own buttons.
- The add form checks itself in the browser before sending.
- An unknown `TODO_STORE` fails each request. pure-intentions doesn't start.

## License

MIT
