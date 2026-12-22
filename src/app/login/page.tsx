import { safeNextPath } from "@/lib/auth";
import { AuthPanel } from "@/components/garage/auth-panel";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ auth?: string | string[]; next?: string | string[] }> }) {
  const { auth, next } = await searchParams;
  return <AuthPanel linkFailed={auth === "error"} nextPath={safeNextPath(typeof next === "string" ? next : null)} />;
}
