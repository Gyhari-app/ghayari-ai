"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { MAX_RECORD_SECONDS, recordingToWav, shrinkImage } from "@/lib/ai/media";
import type { PartDraft } from "@/lib/ai/part-draft";

type Props = {
  text: string;
  photo: File | null;
  hasTypedContent: boolean;
  disabled: boolean;
  onDraft: (draft: PartDraft) => void;
};

const ENDPOINT = "/api/ai/part-draft";
const MAX_TEXT = 1000;
// The server gives the model 20 s; this also covers the upload.
const REQUEST_TIMEOUT_MS = 30_000;
const FAILED = "تعذر اقتراح الوصف الآن. يمكنك كتابته يدويًا.";
const NO_RECORDING = "التسجيل غير مدعوم في هذا المتصفح. يمكنك كتابة الوصف أو إرفاق صورة.";
const MIC_DENIED = "لم يُسمح باستخدام الميكروفون. فعّله من إعدادات المتصفح، أو اكتب الوصف يدويًا.";
const MIC_FAILED = "تعذر تشغيل الميكروفون. يمكنك كتابة الوصف أو إرفاق صورة.";
const buttonStyle = { minHeight: 44, minWidth: 44 } as const;

const fetchEnabled = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("unavailable");
  return ((await response.json()) as { enabled?: unknown }).enabled === true;
};

export function AiAssist(props: Props) {
  const { data: enabled } = useSWR(ENDPOINT, fetchEnabled, { revalidateOnFocus: false });
  return enabled ? <Assist {...props} /> : null;
}

type Result = { draft: PartDraft; photo: File | null; audio: Blob | null; pending: boolean };

function Assist({ text, photo, hasTypedContent, disabled, onDraft }: Props) {
  const [recording, setRecording] = useState<"off" | "starting" | "on" | "processing">("off");
  const [seconds, setSeconds] = useState(0);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const sending = useRef(false);
  const request = useRef<AbortController | null>(null);
  const starting = useRef(false);
  /** Releases the microphone; set only while it is held. */
  const release = useRef<(() => void) | null>(null);
  // What the form holds now, for a response that arrives later.
  const latest = useRef({ photo, audio, hasTypedContent, disabled, onDraft });
  useEffect(() => {
    latest.current = { photo, audio, hasTypedContent, disabled, onDraft };
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
      release.current?.();
    };
  }, []);

  async function startRecording() {
    if (starting.current || release.current) return;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(NO_RECORDING);
      return;
    }
    starting.current = true;
    setRecording("starting");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tracks = stream.getTracks();
      const stopTracks = () => tracks.forEach((track) => track.stop());
      if (!alive.current) { stopTracks(); return; }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      const stop = () => {
        window.clearInterval(timer);
        release.current = null;
        if (recorder.state !== "inactive") recorder.stop();
        stopTracks();
      };
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        stop();
        if (!alive.current) return;
        setRecording("processing");
        recordingToWav(new Blob(chunks, { type: recorder.mimeType }))
          .then((wav) => { if (alive.current) setAudio(wav); })
          .catch(() => { if (alive.current) setError("تعذرت معالجة التسجيل. حاول مرة أخرى."); })
          .finally(() => { if (alive.current) setRecording("off"); });
      };
      recorder.start();
      release.current = stop;
      setAudio(null);
      setSeconds(0);
      setRecording("on");
      const timer = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        setSeconds(Math.min(MAX_RECORD_SECONDS, Math.floor(elapsed)));
        // The request dialog is only hidden when closed, so stop listening then too.
        if (elapsed >= MAX_RECORD_SECONDS || root.current?.getClientRects().length === 0) stop();
      }, 250);
    } catch (caught) {
      stream?.getTracks().forEach((track) => track.stop());
      if (!alive.current) return;
      const name = caught instanceof Error ? caught.name : "";
      setError(name === "NotAllowedError" || name === "SecurityError" ? MIC_DENIED : MIC_FAILED);
      setRecording("off");
    } finally {
      starting.current = false;
    }
  }

  async function suggest() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    const sent = { photo, audio };
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    // Stale: the form is gone or being sent, or the photo or recording changed.
    const stale = () => !alive.current || latest.current.disabled || latest.current.photo !== sent.photo || latest.current.audio !== sent.audio;
    try {
      const form = new FormData();
      const typed = text.trim().slice(0, MAX_TEXT);
      if (typed) form.set("text", typed);
      if (sent.photo) {
        const small = await shrinkImage(sent.photo).catch(() => null);
        if (!small) { if (!stale()) setError("تعذرت قراءة الصورة. اختر صورة JPEG أو PNG أو WebP."); return; }
        form.set("photo", small);
      }
      if (sent.audio) form.set("audio", sent.audio, "recording.wav");
      if (stale()) return;
      const response = await fetch(ENDPOINT, { method: "POST", body: form, signal: controller.signal });
      const body = (await response.json().catch(() => null)) as { draft?: PartDraft; error?: string } | null;
      if (stale()) return;
      if (!response.ok || !body?.draft) { setError(body?.error || FAILED); return; }
      const pending = latest.current.hasTypedContent;
      if (!pending) latest.current.onDraft(body.draft);
      setResult({ draft: body.draft, ...sent, pending });
    } catch {
      if (!stale()) setError(FAILED);
    } finally {
      window.clearTimeout(timeout);
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  // An unconfirmed suggestion is dropped once its photo or recording changes.
  const shown = result && (!result.pending || (result.photo === photo && result.audio === audio)) ? result : null;
  const recordingBusy = recording === "starting" || recording === "processing";
  const nothingToSend = !text.trim() && !photo && !audio;

  return (
    <div ref={root} className="full" role="group" aria-label="المساعدة بالذكاء الاصطناعي" style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {recording === "on" ? (
          <button type="button" className="gh-outline-button" style={buttonStyle} onClick={() => release.current?.()}>إيقاف التسجيل ({seconds} / {MAX_RECORD_SECONDS} ث)</button>
        ) : (
          <button type="button" className="gh-outline-button" style={buttonStyle} disabled={disabled || busy || recordingBusy} onClick={() => void startRecording()}>
            {recording === "processing" ? "جارٍ تجهيز التسجيل…" : audio ? "إعادة التسجيل" : "تسجيل صوتي"}
          </button>
        )}
        {audio && recording === "off" && (
          <button type="button" className="gh-outline-button" style={buttonStyle} disabled={disabled || busy} onClick={() => setAudio(null)}>حذف التسجيل</button>
        )}
        <button type="button" className="gh-outline-button" style={buttonStyle} disabled={disabled || busy || recording !== "off" || nothingToSend} onClick={() => void suggest()}>
          {busy ? "جارٍ الاقتراح…" : "اقترح الوصف"}
        </button>
      </div>
      <small style={{ fontSize: 11, lineHeight: 1.8 }}>تُرسل الصورة أو التسجيل أو النص إلى خدمة ذكاء اصطناعي خارجية لاقتراح الوصف.</small>
      <div role="status" style={{ fontSize: 11 }}>
        {recording === "on" && "جارٍ التسجيل…"}
        {recording === "off" && audio && "التسجيل جاهز."}
      </div>
      {error && <div className="gh-form-message" role="alert" style={{ margin: 0 }}>{error}</div>}
      {shown && (
        <div className="gh-signed-in" role="status" style={{ margin: 0 }}>
          <b>اقتراح من الذكاء الاصطناعي، راجعه قبل الإرسال</b>
          {shown.pending && (
            <>
              <div>القطعة: {shown.draft.partName}</div>
              {shown.draft.notes && <div style={{ whiteSpace: "pre-wrap" }}>الملاحظات: {shown.draft.notes}</div>}
            </>
          )}
          {shown.draft.question && <div>سؤال للتوضيح: {shown.draft.question}</div>}
          {shown.pending && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              <button type="button" className="gh-outline-button" style={buttonStyle} disabled={disabled} onClick={() => { onDraft(shown.draft); setResult({ ...shown, pending: false }); }}>استبدل</button>
              <button type="button" className="gh-outline-button" style={buttonStyle} onClick={() => setResult(null)}>تجاهل</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
