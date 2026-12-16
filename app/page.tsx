import { connection } from "next/server";
import { Suspense } from "react";
import { pageData } from "../src/app/todos.js";
import { available } from "../src/domain/history.js";
import { executeFor } from "../src/web/env.js";
import { getRequestId, localToday } from "../src/web/request.js";
import { toActionError } from "../src/web/result.js";
import { viewFromSearchParams } from "../src/web/search-params.js";
import { ErrorView } from "../src/web/views/errors.js";
import { Shell, TodosPage } from "../src/web/views/page.js";

/**
 * Parse the view, run the use case, fold. `connection()` comes first because Next also prerenders
 * this page in the background, with headers() already resolved. Without it, that render reads the
 * clock and the store with no visitor waiting.
 */
const Todos = async ({ searchParams }: Pick<PageProps<"/">, "searchParams">) => {
  await connection();
  const requestId = await getRequestId();
  const view = viewFromSearchParams(await searchParams);
  const today = localToday();
  const execute = executeFor(requestId);
  return (await execute(pageData(view, today))).fold(
    (error) => (
      <Shell>
        <ErrorView error={toActionError(error)} />
      </Shell>
    ),
    ({ todos, stats }) => (
      <TodosPage
        stats={stats}
        todos={todos}
        view={view}
        today={today}
        history={execute.history(available)}
        requestId={requestId}
      />
    ),
  );
};

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<Shell />}>
      <Todos searchParams={searchParams} />
    </Suspense>
  );
}
