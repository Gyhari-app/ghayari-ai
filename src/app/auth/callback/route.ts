import { safeNextPath } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = new URL(nextPath, request.nextUrl.origin);
      // منع التحويل إلى موقع خارجي عبر next=//example.com
      return NextResponse.redirect(target.origin === request.nextUrl.origin ? target : new URL("/", request.nextUrl.origin));
    }
  }

  return NextResponse.redirect(new URL("/login?auth=error", request.nextUrl.origin));
}
