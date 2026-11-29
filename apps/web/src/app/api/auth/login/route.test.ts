import { hash } from "argon2";
import { describe, expect, it, vi } from "vitest";
import { handleLogin } from "./route.js";
import type { AuthStore } from "../../../../lib/auth.js";

describe("POST /api/auth/login", () => {
  it.each([
    { url: "https://app.example/api/auth/login", environment: "production", secure: true },
    { url: "http://192.168.12.195:3001/api/auth/login", environment: "development", secure: false },
    { url: "http://192.168.12.195:3001/api/auth/login", environment: "production", secure: true },
  ])("keeps the browser host and applies the cookie policy for $environment at $url", async ({ url, environment, secure }) => {
    const store: AuthStore = {
      findUserByEmail: vi.fn(async () => ({
        id: "user-1",
        organizationId: "org-1",
        email: "owner@example.com",
        passwordHash: await hash("correct-horse-battery-staple"),
      })),
      createSession: vi.fn(async () => undefined),
      findSessionByDigest: vi.fn(async () => null),
      deleteSessionByDigest: vi.fn(async () => undefined),
      recordAuditEvent: vi.fn(async () => undefined),
    };
    const body = new URLSearchParams({
      email: "owner@example.com",
      password: "correct-horse-battery-staple",
    });
    vi.stubEnv("NODE_ENV", environment);
    try {
      const response = await handleLogin(new Request(url, { method: "POST", body }), store);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/sites");
      const cookie = response.headers.get("set-cookie")!;
      expect(cookie).toContain("HttpOnly");
      expect(cookie.includes("; Secure")).toBe(secure);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
