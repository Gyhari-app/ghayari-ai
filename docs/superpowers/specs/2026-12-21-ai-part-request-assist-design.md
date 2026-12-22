# AI-assisted part request (phase 1 of the AI roadmap) — design

Status: approved by owner in chat (2026-12-21: "start executing, you are project manager"). Supersedes, for this phase only, the request-first design's non-goal on image/voice recognition by AI. Fitment non-goal is unchanged.

## Intent
A customer describes the part with a photo, a short voice clip, or casual dialect text; the app suggests the part name and details; the customer reviews, edits and sends. Less typing, clearer requests, faster supplier answers.

## Roadmap (each later phase gets its own design and approval)
1. Easier request (this document). 2. Supplier help (sort by specialty, typed/spoken reply to draft offer). 3. Operations and growth (notifications, status assistant, suspicious-offer flags, marketing drafts). Payments/commissions are out of the roadmap.

## Goals
- One "اقترح الوصف" action in the request form, fed by any of: chosen photo, a recording (max 30 s), the typed text.
- Output only: part name, notes (details the customer said or that are visible), and an optional short clarifying question. Arabic.
- Suggestions fill the form and stay editable; labelled "اقتراح من الذكاء الاصطناعي، راجعه قبل الإرسال". Nothing is sent automatically.
- The form works exactly as today when AI is off, fails, or the daily limit is reached.

## Non-goals / anti-goals
- No fitment or compatibility claim, no price, no stock, no part number presented as verified.
- No storage of audio; no extra copy of the photo (the request's own photo upload is unchanged).
- Never send phone number, name, email or user id to the model provider.
- No AI for suppliers, no chat assistant, no auto-send in this phase.

## Constraints and decisions
- Server route only (`/api/ai/part-draft`); keys never reach the client. Model access through Vercel AI Gateway with the AI SDK; model id from `AI_PART_MODEL`.
- Off unless `AI_ASSIST_ENABLED=1` and gateway credentials exist. Turning it on costs money per use and needs the owner.
- Signed-in, non-anonymous users only. Per-user daily limit (20) enforced in the database, in the same not-yet-applied migration.
- A short notice says the photo/recording is sent to an external AI service.
- Client shrinks photos (max 1280 px JPEG) and converts audio to 16 kHz mono WAV; server rejects bodies over 4 MB and any other type.
- Model output is untrusted: schema-validated, length-capped, shown as plain text.

## Approaches considered
1. One multimodal model call (chosen): photo + audio + text together, one route, one cost.
2. Separate transcription and vision services: more providers, more secrets, more failure modes.
3. In-browser speech recognition: no key for voice, but uneven browser support and weak dialect handling; no photo help.

## Testing
Unit tests with a fake model for the route logic and validation; RLS/SQL test for the daily limit. No real provider calls until the owner supplies a key; dialect accuracy is unverified until then.
