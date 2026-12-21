# ghayari-ai

## AI-assisted part request (optional)

Server route `/api/ai/part-draft` suggests a part name and notes from a photo, a voice clip or text. It is off by default, and each suggestion costs money, so only the owner should turn it on. Needs the `consume_ai_quota()` function from the request-first migration (20 suggestions per user per day).

| Variable (server only) | Meaning |
| --- | --- |
| `AI_ASSIST_ENABLED` | `1` turns the feature on. Anything else is off. |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway key. Not needed on Vercel when the project uses OIDC. |
| `AI_PART_MODEL` | Optional gateway model id that accepts image and audio input. Default `google/gemini-3-flash`. |
