import type { Todo } from "../../domain/todo.js";
import type { ViewOptions } from "../../domain/view.js";
import { TodoItem } from "./todo.js";

/** What an empty list says, so it fits the filter and search that emptied it. */
export const emptyMessage = ({ show, q }: ViewOptions): string => {
  if (q !== "") {
    const which = show === "all" ? "todos" : `${show} todos`;
    return `No ${which} match “${q}”.`;
  }
  switch (show) {
    case "all":
      return "Nothing to do yet. Add a todo above.";
    case "active":
      return "Nothing left to do.";
    case "done":
      return "Nothing done yet.";
  }
};

export const TodoList = ({
  todos,
  view,
  today,
}: {
  todos: Todo[];
  view: ViewOptions;
  today: string;
}) => (
  <ul id="todo-list" className="todo-list">
    {todos.length === 0 ? (
      <li className="empty">{emptyMessage(view)}</li>
    ) : (
      todos.map((todo) => <TodoItem key={todo.id} todo={todo} today={today} />)
    )}
  </ul>
);
