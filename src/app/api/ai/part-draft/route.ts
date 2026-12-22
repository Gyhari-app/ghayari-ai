import { aiAssistEnabled, DEFAULT_PART_MODEL, handlePartDraftPost } from "@/lib/ai/part-draft";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export function GET() {
  return Response.json({ enabled: aiAssistEnabled(process.env) }, { headers: { "cache-control": "no-store" } });
}

export function POST(request: Request) {
  return handlePartDraftPost(request, {
    env: process.env,
    createClient,
    // A plain "creator/model" id is resolved by the AI SDK through Vercel AI Gateway.
    model: process.env.AI_PART_MODEL || DEFAULT_PART_MODEL,
  });
}
