"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useOptimistic, useRef } from "react";
import type { Stats } from "../../domain/stats.js";
import {
  MAX_QUERY,
  SHOWS,
  type Show,
  type Sort,
  SORTS,
  type ViewOptions,
} from "../../domain/view.js";
import { clearCompletedAction, completeAllAction } from "../actions.js";
import { viewFromSearchParams, viewHref } from "../search-params.js";
import { ErrorView } from "./errors.js";
import { useWrite } from "./use-write.js";

const SHOW_LABELS: Record<Show, string> = { all: "All", active: "Active", done: "Done" };
const SORT_LABELS: Record<Sort, string> = {
  created: "Newest",
  due: "Due date",
  priority: "Priority",
  title: "Title",
};

const SEARCH_DELAY_MS = 300;

/** The show links. Each keeps the current search and sort. */
const Filters = ({ view }: { view: ViewOptions }) => (
  <nav id="filters" className="filters" aria-label="Show">
    {SHOWS.map((show) => (
      <Link
        key={show}
        href={viewHref({ ...view, show })}
        scroll={false}
        aria-current={show === view.show ? "page" : undefined}
      >
        {SHOW_LABELS[show]}
      </Link>
    ))}
  </nav>
);

/** Enabled by what exists across every todo, not just the ones in view: the stats' counts. */
const BulkButtons = ({ stats }: { stats: Stats }) => {
  const { error, write } = useWrite();
  return (
    <div id="bulk" className="bulk">
      {error && <ErrorView error={error} />}
      <button disabled={stats.active === 0} onClick={() => write(completeAllAction)}>
        Complete all
      </button>
      <button
        className="danger"
        disabled={stats.done === 0}
        onClick={() => write(clearCompletedAction)}
      >
        Clear completed
      </button>
    </div>
  );
};

/** The view in the address bar now, which may be newer than the one this was rendered with. */
const urlView = () =>
  viewFromSearchParams(Object.fromEntries(new URLSearchParams(window.location.search)));

/** `stats` decides the bulk buttons; `view` decides the filter, search and sort controls. */
export const Toolbar = ({ stats, view }: { stats: Stats; view: ViewOptions }) => {
  const router = useRouter();
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Shows the new choice at once, then follows the URL.
  const [sort, setSort] = useOptimistic(view.sort);

  /** Goes to the URL's view with the search box's text and any `change`. */
  const go = (change: Partial<ViewOptions> = {}) => {
    clearTimeout(timer.current);
    const now = urlView();
    const q = (search.current?.value ?? now.q).trim();
    const href = viewHref({ ...now, q, ...change });
    if (href !== viewHref(now)) router.push(href, { scroll: false });
  };

  const goSoon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => go(), SEARCH_DELAY_MS);
  };

  // The box keeps its own text while typing, so Back and Forward have to set it.
  useEffect(() => {
    const onPopState = () => {
      clearTimeout(timer.current);
      if (search.current) search.current.value = urlView().q;
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  return (
    <div className="toolbar">
      <Filters view={view} />
      <input
        ref={search}
        id="search"
        className="search"
        type="search"
        name="q"
        defaultValue={view.q}
        maxLength={MAX_QUERY}
        placeholder="Search…"
        aria-label="Search"
        onChange={goSoon}
        onKeyDown={(e) => {
          if (e.key === "Enter") go();
        }}
      />
      <select
        id="sort"
        name="sort"
        aria-label="Sort"
        value={sort}
        onChange={(e) => {
          const next = e.target.value as Sort;
          startTransition(() => {
            setSort(next);
            go({ sort: next });
          });
        }}
      >
        {SORTS.map((s) => (
          <option key={s} value={s}>
            {SORT_LABELS[s]}
          </option>
        ))}
      </select>
      <BulkButtons stats={stats} />
    </div>
  );
};
