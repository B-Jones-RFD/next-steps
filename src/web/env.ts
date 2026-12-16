/**
 * Composition root: the only module that builds a dependency. Pages and actions import
 * `executeFor` from here.
 *
 * The environment is built on first use, so `next build`, which evaluates this module, never
 * opens a store. It is kept on globalThis, not in a module variable, because Next can evaluate
 * this module more than once in one process (a page and a route handler each get a copy, and the
 * dev server makes a new one on reload). Each copy would have its own database connection, undo
 * history and write queue.
 *
 * In dev this means a change to execute.ts, data/ or this file needs a server restart.
 */
import "server-only";
import { DatabaseSync } from "node:sqlite";
import { type ExecuteFor, makeExecute } from "../app/execute.js";
import type { Logger, Repo } from "../app/ports.js";
import { makeJsonRepo } from "../data/json-repo.js";
import { migrate } from "../data/schema.js";
import { makeSqliteRepo } from "../data/sqlite-repo.js";

/**
 * TODO_STORE picks the adapter: sqlite (the default; file from TODO_DB) or json (file from
 * TODO_JSON). Any other value fails every request.
 */
const makeStore = (store = "sqlite"): Repo => {
  switch (store) {
    case "sqlite": {
      const db = new DatabaseSync(process.env.TODO_DB ?? "todos.db");
      migrate(db);
      return makeSqliteRepo(db);
    }
    case "json":
      return makeJsonRepo(process.env.TODO_JSON ?? "todos.json");
    default:
      throw new Error(
        `TODO_STORE must be sqlite or json, not ${JSON.stringify(store)}`,
      );
  }
};

const consoleLogger: Logger = {
  info: (msg, fields = {}) => console.log(msg, fields),
  error: (msg, fields = {}) => console.error(msg, fields),
};

const shared = globalThis as typeof globalThis & {
  __nextStepsExecuteFor?: ExecuteFor;
};

/** Gives the Execute for one request. */
export const executeFor: ExecuteFor = (requestId) =>
  (shared.__nextStepsExecuteFor ??= makeExecute({
    repo: makeStore(process.env.TODO_STORE),
    log: consoleLogger,
  }))(requestId);
