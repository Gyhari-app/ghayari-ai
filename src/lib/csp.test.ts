import { describe, expect, it } from "vitest";
import nextConfig, { contentSecurityPolicy } from "../../next.config";

const directive = (policy: string, name: string) =>
  policy.split("; ").find((d) => d.startsWith(`${name} `));

describe("contentSecurityPolicy", () => {
  it("lets pages send data only to the site and its own Supabase project", () => {
    const policy = contentSecurityPolicy("https://abc.supabase.co/");
    expect(directive(policy, "connect-src")).toBe("connect-src 'self' https://abc.supabase.co");
  });

  it("allows eval and websockets in development only", () => {
    expect(contentSecurityPolicy("https://abc.supabase.co")).not.toMatch(/unsafe-eval|ws:/);
    expect(contentSecurityPolicy("https://abc.supabase.co", true)).toMatch(/'unsafe-eval'.*ws:/);
  });

  it("blocks plugins, frames, foreign form targets and base tags", () => {
    const policy = contentSecurityPolicy(undefined);
    for (const d of ["object-src 'none'", "frame-src 'none'", "form-action 'self'", "base-uri 'self'", "connect-src 'self'"]) {
      expect(policy.split("; ")).toContain(d);
    }
  });

  it("is enforced on every page, not only reported", async () => {
    const rules = await nextConfig.headers!();
    const keys = rules.find((r) => r.source === "/:path*")!.headers.map((h) => h.key);
    expect(keys).toContain("Content-Security-Policy");
    expect(keys).not.toContain("Content-Security-Policy-Report-Only");
  });
});
