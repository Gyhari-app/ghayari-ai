import type { NextConfig } from "next";

/**
 * What a page may load and where it may send data. 'unsafe-inline' stays for scripts because
 * the prerendered pages carry Next's inline scripts; removing it needs per-request nonces.
 */
export function contentSecurityPolicy(supabaseUrl: string | undefined, dev = false): string {
  // Only this project's own Supabase address: a wildcard would let injected code send data to any project.
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : "";
  return [
    ["default-src", "'self'"],
    ["script-src", "'self'", "'unsafe-inline'", dev && "'unsafe-eval'"],
    ["style-src", "'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    ["font-src", "'self'", "https://fonts.gstatic.com"],
    // Part photos come from supplier sites that are not known in advance.
    ["img-src", "'self'", "data:", "blob:", "https:"],
    ["connect-src", "'self'", supabase, dev && "ws:"],
    ["object-src", "'none'"],
    ["frame-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'self'"],
  ].map((parts) => parts.filter(Boolean).join(" ")).join("; ");
}

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NODE_ENV === "development"),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
