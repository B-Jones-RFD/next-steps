/**
 * Gives every request an id, as pure-intentions' middleware does: on the request, for pages and
 * actions to read (src/web/request.ts), and on the response as X-Request-Id. An id sent by the
 * client is replaced, so nobody else picks what goes in the logs.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const requestId = randomUUID();
  const headers = new Headers(request.headers);
  headers.set("x-request-id", requestId);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("X-Request-Id", requestId);
  return response;
}

/** Everything except Next's own assets. */
export const config = { matcher: "/((?!_next/).*)" };
