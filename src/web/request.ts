/** What a page or action reads from the world around it: the request id and the clock. */
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";

/** The id proxy.ts gave this request. */
export const getRequestId = async (): Promise<string> =>
  (await headers()).get("x-request-id") ?? randomUUID();

/** Today's date as YYYY-MM-DD in the server's local time zone. */
export const localToday = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
