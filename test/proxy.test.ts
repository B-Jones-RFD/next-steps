import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../proxy.js";

const idOf = (headers?: HeadersInit) =>
  proxy(new NextRequest("http://localhost/", { headers })).headers.get("X-Request-Id");

describe("proxy", () => {
  it("gives each request its own UUID", () => {
    expect(idOf()).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(idOf()).not.toBe(idOf());
  });

  it("replaces an id the client sent", () => {
    expect(idOf({ "x-request-id": "mine" })).not.toBe("mine");
  });
});
