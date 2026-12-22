import { AuthPanel } from "@/components/garage/auth-panel";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ auth?: string | string[] }> }) {
  return <AuthPanel linkFailed={(await searchParams).auth === "error"} />;
}
