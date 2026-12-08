import crypto from "crypto";
import { cookies } from "next/headers";
import { COL, getFirestoreDb, isFirebaseAdminConfigured } from "./firebase-admin";

export const SESSION_COOKIE_NAME = "hcilab_session";
const SECRET = process.env.SESSION_SECRET || "hcilab-theme-review-secret-key";

export type CoderSlot = "coder1" | "coder2" | "coder3";
export type UserRole = "admin" | "pi" | "coder" | "pending";

export interface SessionUser {
  uid: string;
  email: string;
  name: string;
  photoURL?: string;
  role: UserRole;
  coderSlot: CoderSlot | null;
}

function signToken(payload: string): string {
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  const idx = token.lastIndexOf(".");
  if (idx === -1) return null;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return payload;
}

export function createSessionCookieValue(uid: string): string {
  const payload = Buffer.from(JSON.stringify({ uid, iat: Date.now() })).toString("base64url");
  return signToken(payload);
}

export function effectiveActorKey(user: SessionUser): string {
  if (user.coderSlot) return user.coderSlot;
  if (user.role === "admin") return "admin";
  if (user.role === "pi") return "pi";
  return user.uid;
}

const USER_CACHE_TTL_MS = 15_000;
const userCache = new Map<string, { user: SessionUser; expiresAt: number }>();

export function invalidateUserCache(uid: string) {
  userCache.delete(uid);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  if (!isFirebaseAdminConfigured()) return null;

  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const payload = verifyToken(raw);
  if (!payload) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid: string };
    const cached = userCache.get(parsed.uid);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.user;
    }

    const snap = await getFirestoreDb().collection(COL.users).doc(parsed.uid).get();
    if (!snap.exists) return null;
    const data = snap.data() as Omit<SessionUser, "uid">;
    const sessionUser: SessionUser = {
      uid: snap.id,
      email: data.email || "",
      name: data.name || data.email || "User",
      photoURL: data.photoURL,
      role: data.role || "pending",
      coderSlot: data.coderSlot ?? null,
    };
    userCache.set(parsed.uid, {
      user: sessionUser,
      expiresAt: Date.now() + USER_CACHE_TTL_MS,
    });
    return sessionUser;
  } catch {
    return null;
  }
}
