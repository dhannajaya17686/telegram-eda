import { NextResponse } from "next/server";
import {
  createSessionCookieValue,
  invalidateUserCache,
  SESSION_COOKIE_NAME,
  type CoderSlot,
  type SessionUser,
  type UserRole,
} from "@/lib/auth";
import { COL, getAdminAuth, getFirestoreDb, isFirebaseAdminConfigured } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured on the server yet." },
      { status: 503 }
    );
  }

  const body = (await req.json()) as { idToken?: string };
  if (!body.idToken) {
    return NextResponse.json({ error: "Missing Firebase idToken" }, { status: 400 });
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(body.idToken);
    const email = (decoded.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Google account has no email address" }, { status: 400 });
    }

    const db = getFirestoreDb();
    const userRef = db.collection(COL.users).doc(decoded.uid);
    const snap = await userRef.get();

    let userData: SessionUser;

    if (!snap.exists) {
      // Check if this is the very first user (bootstrap Admin) or an invited email
      const [existingUsers, inviteSnap] = await Promise.all([
        db.collection(COL.users).limit(1).get(),
        db.collection(COL.userInvites).doc(email).get(),
      ]);

      const isFirstUser = existingUsers.empty;

      if (!isFirstUser && !inviteSnap.exists) {
        return NextResponse.json(
          {
            error: `Access denied for ${email}. Ask the Admin to add your email and role before signing in.`,
          },
          { status: 403 }
        );
      }

      const invite = inviteSnap.exists
        ? (inviteSnap.data() as { name?: string; role: UserRole; coderSlot: CoderSlot | null })
        : null;

      userData = {
        uid: decoded.uid,
        email,
        name: invite?.name || decoded.name || email,
        photoURL: decoded.picture || undefined,
        role: isFirstUser ? "admin" : invite?.role ?? "coder",
        coderSlot: isFirstUser ? null : invite?.coderSlot ?? null,
      };

      await userRef.set({
        ...userData,
        photoURL: userData.photoURL ?? null,
        createdAt: new Date().toISOString(),
      });

      if (inviteSnap.exists) {
        await inviteSnap.ref.set(
          { acceptedAt: new Date().toISOString(), uid: decoded.uid },
          { merge: true }
        );
      }
    } else {
      const existing = snap.data() as Omit<SessionUser, "uid">;
      userData = {
        uid: snap.id,
        email: email || existing.email || "",
        name: decoded.name || existing.name || email,
        photoURL: decoded.picture || existing.photoURL || undefined,
        role: existing.role || "pending",
        coderSlot: existing.coderSlot ?? null,
      };
      await userRef.set(
        {
          email: userData.email,
          name: userData.name,
          photoURL: userData.photoURL ?? null,
          lastLoginAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    invalidateUserCache(decoded.uid);

    const res = NextResponse.json({ user: userData });
    res.cookies.set(SESSION_COOKIE_NAME, createSessionCookieValue(decoded.uid), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid Google authentication token" }, { status: 401 });
  }
}
