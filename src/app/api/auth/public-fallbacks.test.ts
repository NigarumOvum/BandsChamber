import { afterEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  registerUser: vi.fn(),
  requestPasswordReset: vi.fn(),
  resendEmailConfirmation: vi.fn(),
}));

vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(() => null),
}));

import { POST as register } from "./register/route";
import { POST as forgotPassword } from "./forgot-password/route";
import { POST as resendConfirmation } from "./resend-confirmation/route";

function post(body: Record<string, string>) {
  return new Request("http://localhost/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("public auth fallback links", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("does not return confirmation or reset tokens in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    authMocks.registerUser.mockResolvedValue({
      user: { id: "user-1", email: "member@example.com" },
      verificationUrl: "https://example.com/verify?token=secret",
    });
    authMocks.requestPasswordReset.mockResolvedValue(
      "https://example.com/reset?token=secret",
    );
    authMocks.resendEmailConfirmation.mockResolvedValue(
      "https://example.com/verify?token=secret",
    );

    const registerResponse = await register(
      post({ email: "member@example.com", password: "password123" }),
    );
    const resetResponse = await forgotPassword(post({ email: "member@example.com" }));
    const resendResponse = await resendConfirmation(
      post({ email: "member@example.com" }),
    );

    expect(await registerResponse.json()).not.toHaveProperty("verificationUrl");
    expect(await resetResponse.json()).not.toHaveProperty("resetUrl");
    expect(await resendResponse.json()).not.toHaveProperty("verificationUrl");
  });

  it("keeps fallback links available outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    authMocks.registerUser.mockResolvedValue({
      user: { id: "user-1", email: "member@example.com" },
      verificationUrl: "http://localhost/verify?token=secret",
    });

    const response = await register(
      post({ email: "member@example.com", password: "password123" }),
    );

    expect(await response.json()).toHaveProperty(
      "verificationUrl",
      "http://localhost/verify?token=secret",
    );
  });
});
