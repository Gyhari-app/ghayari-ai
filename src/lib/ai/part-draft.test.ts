import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import {
  aiAssistEnabled,
  handlePartDraftPost,
  hasValidSignature,
  parsePartDraftForm,
  sanitizeDraft,
  type PartDraftDeps,
} from "./part-draft";

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = [...Buffer.from("RIFF\0\0\0\0WEBPVP8 ")];

function wav({ seconds = 1, rate = 16000, channels = 1, bits = 16, format = 1 } = {}) {
  const data = Math.round(seconds * rate * channels * (bits / 8));
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + data, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(format, 20);
  b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE((rate * channels * bits) / 8, 28);
  b.writeUInt16LE((channels * bits) / 8, 32);
  b.writeUInt16LE(bits, 34);
  b.write("data", 36);
  b.writeUInt32LE(data, 40);
  return new Uint8Array(b);
}

const file = (bytes: number[] | Uint8Array<ArrayBuffer>, type: string, name = "x") =>
  new File([new Uint8Array(bytes)], name, { type });

function form(fields: Record<string, string | File>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

describe("aiAssistEnabled", () => {
  it("needs the flag and gateway credentials", () => {
    expect(aiAssistEnabled({})).toBe(false);
    expect(aiAssistEnabled({ AI_GATEWAY_API_KEY: "k" })).toBe(false);
    expect(aiAssistEnabled({ AI_ASSIST_ENABLED: "1" })).toBe(false);
    expect(aiAssistEnabled({ AI_ASSIST_ENABLED: "true", AI_GATEWAY_API_KEY: "k" })).toBe(false);
    expect(aiAssistEnabled({ AI_ASSIST_ENABLED: "1", AI_GATEWAY_API_KEY: "k" })).toBe(true);
    expect(aiAssistEnabled({ AI_ASSIST_ENABLED: "1", VERCEL_OIDC_TOKEN: "t" })).toBe(true);
    expect(aiAssistEnabled({ AI_ASSIST_ENABLED: "1", VERCEL: "1" })).toBe(true);
  });
});

describe("parsePartDraftForm", () => {
  it("accepts trimmed text, a photo and audio", () => {
    const r = parsePartDraftForm(form({ text: " فحمات ", photo: file(JPEG, "image/jpeg"), audio: file(wav(), "audio/wav") }));
    expect(r.ok && r.value.text).toBe("فحمات");
    expect(r.ok && r.value.photo?.type).toBe("image/jpeg");
    expect(r.ok && r.value.audio?.type).toBe("audio/wav");
  });
  it("treats empty files as absent and needs some input", () => {
    expect(parsePartDraftForm(form({ text: "  ", photo: file([], "image/jpeg") })).ok).toBe(false);
    expect(parsePartDraftForm(form({})).ok).toBe(false);
  });
  it("rejects long text, wrong types and non-file media", () => {
    expect(parsePartDraftForm(form({ text: "ا".repeat(1001) })).ok).toBe(false);
    expect(parsePartDraftForm(form({ photo: file(JPEG, "image/gif") })).ok).toBe(false);
    expect(parsePartDraftForm(form({ audio: file(wav(), "audio/webm") })).ok).toBe(false);
    expect(parsePartDraftForm(form({ photo: "https://example.com/a.jpg" })).ok).toBe(false);
    expect(parsePartDraftForm(form({ text: file(JPEG, "image/jpeg") })).ok).toBe(false);
  });
});

describe("hasValidSignature", () => {
  it("matches magic bytes to the declared type", async () => {
    for (const [bytes, type] of [[JPEG, "image/jpeg"], [PNG, "image/png"], [WEBP, "image/webp"]] as const) {
      expect(await hasValidSignature(file([...bytes], type))).toBe(true);
    }
    expect(await hasValidSignature(file(PNG, "image/jpeg"))).toBe(false);
    expect(await hasValidSignature(file([1, 2, 3], "image/png"))).toBe(false);
  });
  it("accepts only 16 kHz mono 16-bit PCM WAV up to 30 seconds", async () => {
    const check = (b: Uint8Array<ArrayBuffer>) => hasValidSignature(file(b, "audio/wav"));
    expect(await check(wav({ seconds: 30 }))).toBe(true);
    expect(await check(wav({ seconds: 40 }))).toBe(false);
    expect(await check(wav({ rate: 44100 }))).toBe(false);
    expect(await check(wav({ channels: 2 }))).toBe(false);
    expect(await check(wav({ bits: 8 }))).toBe(false);
    expect(await check(wav({ format: 85 }))).toBe(false);
    expect(await check(new Uint8Array(wav().slice(0, 36)))).toBe(false);
    expect(await hasValidSignature(file(JPEG, "audio/wav"))).toBe(false);
  });
});

describe("sanitizeDraft", () => {
  it("keeps a good draft", () => {
    expect(sanitizeDraft({ partName: " فحمات  فرامل ", notes: "أمامية", question: "أي سنة الصنع للتأكد من التوافق؟" })).toEqual({
      partName: "فحمات فرامل",
      notes: "أمامية",
      question: "أي سنة الصنع للتأكد من التوافق؟",
    });
  });
  it("rejects junk", () => {
    for (const junk of [null, "x", [], {}, { partName: 3 }, { partName: "ا" }, { partName: "   " }]) {
      expect(sanitizeDraft(junk)).toBeNull();
    }
  });
  it("caps long values and defaults bad optional fields", () => {
    const d = sanitizeDraft({ partName: "ب".repeat(500), notes: "ن".repeat(5000), question: "س".repeat(500) })!;
    expect([d.partName.length, d.notes.length, d.question!.length]).toEqual([200, 2000, 200]);
    expect(sanitizeDraft({ partName: "مرآة", notes: 5, question: {} })).toEqual({ partName: "مرآة", notes: "", question: null });
  });
  it("removes fitment, price and stock claims", () => {
    expect(
      sanitizeDraft({
        partName: "فلتر زيت",
        notes: "لون أسود. يناسب جميع موديلات كامري.\nالسعر 50 درهم.\nمحرك 2.5 لتر",
        question: "This fits your car, ok?",
      }),
    ).toEqual({ partName: "فلتر زيت", notes: "لون أسود.\nمحرك 2.5 لتر", question: null });
  });
});

describe("claim filter", () => {
  const notes = (text: string) => sanitizeDraft({ partName: "فلتر", notes: text })!.notes;
  const name = (text: string) => sanitizeDraft({ partName: text, notes: "" })?.partName ?? null;

  it.each([
    "مناسب لسيارتك", "يركب على كامري 2015", "ملائم لكامري", "fit for Camry", "السعر 50", "السعر 50 دراهم", "متاح الآن",
    "تركب على كل الموديلات", "يلائم كامري", "مطابق للأصلي", "يطابق سيارتك", "مُنَاسِبـــة لسيارتك", "وبيناسب كامري",
    "Compatible with Camry", "بسعر ممتاز", "سعره ٥٠", "AED50", "٥٠ د.إ", "متوفر لدينا", "موجود في المخزن", "In stock now",
  ])("drops %s", (claim) => {
    expect(notes(claim)).toBe("");
    expect(notes(`لون أسود. ${claim}`)).toBe("لون أسود.");
  });

  it.each([
    "القديم غير متوفر عند الوكالة", "ما عاد متوفر في السوق", "مو متاح عند الوكالة", "العميل يقول إنه متوفر في الشارقة",
    "Not available at the dealer", "تركيب القديم مكسور", "الخدش موجود في الزاوية", "المركبة موديل 2015",
  ])("keeps %s", (statement) => {
    expect(notes(statement)).toBe(statement);
  });

  it("strips the claim from partName and keeps the rest", () => {
    expect(name("فلتر مناسب لكامري")).toBe("فلتر");
    expect(name("فلتر متوافق مع سيارتك")).toBe("فلتر");
    expect(name("فلتر زيت - 50 درهم")).toBe("فلتر زيت");
    expect(name("متوفر فلتر زيت")).toBe("فلتر زيت");
    expect(name("مناسب")).toBeNull();
    expect(name("السعر 5")).toBeNull();
  });
});

const HOST = "ghayari.test";

function fakeSupabase({ user = { id: "secret-user-id", is_anonymous: false } as object | null, quota = true as unknown, rpcError = null as unknown } = {}) {
  const rpc = vi.fn(async () => ({ data: quota, error: rpcError }));
  const getUser = vi.fn(async () => ({ data: { user }, error: null }));
  return { client: { auth: { getUser }, rpc }, rpc, getUser };
}

function fakeModel(output: unknown = { partName: "فحمات فرامل", notes: "أمامية", question: null }) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: typeof output === "string" ? output : JSON.stringify(output) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}

function setup(options: Parameters<typeof fakeSupabase>[0] & { model?: MockLanguageModelV4; env?: Record<string, string> } = {}) {
  const supabase = fakeSupabase(options);
  const model = options.model ?? fakeModel();
  const createClient = vi.fn(async () => supabase.client);
  const deps: PartDraftDeps = {
    env: options.env ?? { AI_ASSIST_ENABLED: "1", AI_GATEWAY_API_KEY: "k" },
    createClient,
    model,
  };
  return { deps, model, createClient, ...supabase };
}

function post(body: FormData | string = form({ text: "أبغي فحمات" }), headers: Record<string, string> = {}) {
  return new Request(`http://0.0.0.0:3000/api/ai/part-draft`, {
    method: "POST",
    body,
    headers: { host: HOST, origin: `https://${HOST}`, ...headers },
  });
}

describe("handlePartDraftPost", () => {
  it("returns a sanitized draft and sends no identity to the model", async () => {
    const s = setup();
    const res = await handlePartDraftPost(post(form({ text: "أبغي فحمات", photo: file(JPEG, "image/jpeg", "private-name.jpg"), audio: file(wav(), "audio/wav") })), s.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ draft: { partName: "فحمات فرامل", notes: "أمامية", question: null } });
    expect(s.rpc).toHaveBeenCalledExactlyOnceWith("consume_ai_quota");
    expect(s.model.doGenerateCalls).toHaveLength(1);
    const call = s.model.doGenerateCalls[0];
    const user = call.prompt.find((m) => m.role === "user")!;
    expect((user.content as { type: string; mediaType?: string }[]).map((p) => p.mediaType ?? p.type)).toEqual(["text", "image/jpeg", "audio/wav"]);
    const sent = JSON.stringify(call.prompt);
    expect(sent).not.toContain("secret-user-id");
    expect(sent).not.toContain("private-name");
    expect(call.maxOutputTokens).toBeGreaterThan(0);
    expect(call.abortSignal).toBeDefined();
    expect(call.providerOptions).toEqual({ gateway: { disallowPromptTraining: true } });
  });

  it("removes JPEG APP1 (EXIF) segments before the model sees the photo", async () => {
    const app0 = [0xff, 0xe0, 0, 4, 1, 2];
    const app1 = [0xff, 0xe1, 0, 6, ...Buffer.from("GPS!")];
    const scan = [0xff, 0xda, 0, 2, 9, 0xff, 0xe1, 9, 0xff, 0xd9];
    const s = setup();
    await handlePartDraftPost(post(form({ photo: file([0xff, 0xd8, ...app0, ...app1, ...scan], "image/jpeg") })), s.deps);
    const user = s.model.doGenerateCalls[0].prompt.find((m) => m.role === "user")!;
    const part = (user.content as { type: string; data?: { data: Uint8Array } }[]).find((p) => p.type === "file")!;
    expect([...part.data!.data]).toEqual([0xff, 0xd8, ...app0, ...scan]);
  });

  it("is 404 when disabled, before touching Supabase", async () => {
    const s = setup({ env: {} });
    expect((await handlePartDraftPost(post(), s.deps)).status).toBe(404);
    expect(s.createClient).not.toHaveBeenCalled();
  });

  it.each([["no user", null], ["anonymous user", { id: "a", is_anonymous: true }]])("is 401 for %s", async (_n, user) => {
    const s = setup({ user });
    expect((await handlePartDraftPost(post(), s.deps)).status).toBe(401);
    expect(s.rpc).not.toHaveBeenCalled();
    expect(s.model.doGenerateCalls).toHaveLength(0);
  });

  it("refuses cross-origin and origin-less requests", async () => {
    const cases: Record<string, string>[] = [{ origin: "https://evil.test" }, { origin: "" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }];
    for (const headers of cases) {
      const s = setup();
      expect((await handlePartDraftPost(post(undefined, headers), s.deps)).status).toBe(400);
      expect(s.rpc).not.toHaveBeenCalled();
    }
  });

  it("uses the forwarded host behind a proxy", async () => {
    const s = setup();
    const res = await handlePartDraftPost(post(undefined, { host: "internal:3000", "x-forwarded-host": HOST }), s.deps);
    expect(res.status).toBe(200);
  });

  it("is 413 over 4 MB, declared or streamed, without consuming quota", async () => {
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    for (const request of [post(form({ photo: file(big, "image/jpeg") })), post(undefined, { "content-length": "9999999" })]) {
      const s = setup();
      expect((await handlePartDraftPost(request, s.deps)).status).toBe(413);
      expect(s.rpc).not.toHaveBeenCalled();
    }
  });

  it("is 400 for invalid input, without consuming quota", async () => {
    const bad = [
      post("{}", { "content-type": "application/json" }),
      post("garbage", { "content-type": "multipart/form-data; boundary=zz" }),
      post(form({})),
      post(form({ photo: file(PNG, "image/jpeg") })),
      post(form({ audio: file(wav({ seconds: 40 }), "audio/wav") })),
    ];
    for (const request of bad) {
      const s = setup();
      const res = await handlePartDraftPost(request, s.deps);
      expect(res.status).toBe(400);
      expect(typeof (await res.json()).error).toBe("string");
      expect(s.rpc).not.toHaveBeenCalled();
      expect(s.model.doGenerateCalls).toHaveLength(0);
    }
  });

  it("is 429 when the quota is used up, and 502 when the quota check fails", async () => {
    for (const [options, status] of [[{ quota: false }, 429], [{ quota: null, rpcError: { message: "x" } }, 502]] as const) {
      const s = setup(options);
      expect((await handlePartDraftPost(post(), s.deps)).status).toBe(status);
      expect(s.model.doGenerateCalls).toHaveLength(0);
    }
  });

  it("is 502 on provider failure without retrying or logging content", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw Object.assign(new Error("أبغي فحمات"), { isRetryable: true });
      },
    });
    const s = setup({ model });
    expect((await handlePartDraftPost(post(), s.deps)).status).toBe(502);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("فحمات");
    log.mockRestore();
  });

  it.each([["not JSON", "sorry, no"], ["junk object", { hello: 1 }]])("is 502 when the model returns %s", async (_n, output) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const s = setup({ model: fakeModel(output) });
    expect((await handlePartDraftPost(post(), s.deps)).status).toBe(502);
    log.mockRestore();
  });

  it("gives up on a slow provider after 20 seconds", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const clock = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    const model = new MockLanguageModelV4({
      doGenerate: ({ abortSignal }) =>
        new Promise((_, reject) => abortSignal!.addEventListener("abort", () => reject(abortSignal!.reason))),
    });
    const s = setup({ model });
    const pending = handlePartDraftPost(post(), s.deps);
    await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
    expect(timeout).toHaveBeenCalledWith(20_000);
    clock.abort(new DOMException("timed out", "TimeoutError"));
    expect((await pending).status).toBe(502);
    timeout.mockRestore();
    log.mockRestore();
  });
});
