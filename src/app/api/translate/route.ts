import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { COL, getFirestoreDb } from "@/lib/firebase-admin";

async function translateViaGoogle(text: string, target: string): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
    target
  )}&dt=t&q=${encodeURIComponent(text.slice(0, 4500))}`;

  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as unknown[];
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const chunks = (data[0] as unknown[])
    .map((part) => (Array.isArray(part) ? String(part[0] ?? "") : ""))
    .join("");
  return chunks.trim() || null;
}

async function translateViaMyMemory(text: string, target: string): Promise<string | null> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    text.slice(0, 500)
  )}&langpair=autodetect|${encodeURIComponent(target)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const data = (await res.json()) as { responseData?: { translatedText?: string } };
  const out = data?.responseData?.translatedText?.trim();
  return out || null;
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "pending") {
    return NextResponse.json({ error: "Account pending admin slot assignment" }, { status: 403 });
  }

  const body = (await req.json()) as { text?: string; target?: string };
  const text = (body.text ?? "").trim();
  const target = (body.target ?? "en").trim().toLowerCase() || "en";

  if (!text) {
    return NextResponse.json({ error: "Text is required" }, { status: 400 });
  }

  const db = getFirestoreDb();
  const hash = crypto.createHash("sha256").update(text).digest("hex");
  const cacheDocId = `${hash}_${target}`;
  const cacheRef = db.collection(COL.translations).doc(cacheDocId);

  const cachedSnap = await cacheRef.get();
  if (cachedSnap.exists) {
    const cached = cachedSnap.data() as { text: string; provider: string };
    return NextResponse.json({
      translatedText: cached.text,
      provider: cached.provider,
      cached: true,
    });
  }

  let translatedText: string | null = null;
  let provider = "google";

  try {
    translatedText = await translateViaGoogle(text, target);
  } catch {
    translatedText = null;
  }

  if (!translatedText) {
    provider = "mymemory";
    try {
      translatedText = await translateViaMyMemory(text, target);
    } catch {
      translatedText = null;
    }
  }

  if (!translatedText) {
    return NextResponse.json(
      { error: "Translation service is currently unavailable. Please try again." },
      { status: 502 }
    );
  }

  // Persist in Firestore so this message is never translated again
  await cacheRef.set({
    hash,
    target,
    text: translatedText,
    provider,
    created_at: new Date().toISOString(),
  });

  return NextResponse.json({
    translatedText,
    provider,
    cached: false,
  });
}
