import { NextResponse } from "next/server";
import { effectiveActorKey, getSessionUser } from "@/lib/auth";
import { COL, getFirestoreDb } from "@/lib/firebase-admin";
import type { ThemeDoc } from "@/lib/importer";

interface ReviewDoc {
  theme_id: string;
  coder_slot: string;
  user_uid: string;
  user_name: string;
  user_email: string;
  decision: "accept" | "reject";
  own_name: string;
  remarks: string;
  updated_at: string;
}

interface FinalDoc {
  theme_id: string;
  final_name: string;
  definition: string;
  updated_at: string;
}

const CODER_SLOTS = ["coder1", "coder2", "coder3"] as const;

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "pending") {
    return NextResponse.json({ error: "Account pending admin slot assignment" }, { status: 403 });
  }

  const db = getFirestoreDb();
  const actorKey = effectiveActorKey(user);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (id) {
    const [themeSnap, finalSnap, reviewsSnap] = await Promise.all([
      db.collection(COL.themes).doc(id).get(),
      db.collection(COL.finalNames).doc(id).get(),
      db.collection(COL.reviews).where("theme_id", "==", id).get(),
    ]);

    if (!themeSnap.exists) {
      return NextResponse.json({ error: "Theme not found" }, { status: 404 });
    }
    const themeData = themeSnap.data() as ThemeDoc;
    const finalData = finalSnap.exists ? (finalSnap.data() as FinalDoc) : null;

    const allReviews = reviewsSnap.docs.map((d) => d.data() as ReviewDoc);
    const myReview = allReviews.find((r) => r.coder_slot === actorKey) ?? null;

    const coderReviews = allReviews.filter((r) =>
      (CODER_SLOTS as readonly string[]).includes(r.coder_slot)
    );
    const canSeePeers = user.role === "admin" || user.role === "pi" || coderReviews.length >= 3;

    return NextResponse.json({
      user,
      theme: {
        ...themeData,
        final_name: finalData?.final_name ?? null,
        definition: finalData?.definition ?? null,
      },
      subtopics: themeData.subtopics ?? [],
      examples: themeData.examples ?? [],
      myReview,
      peerReviews: canSeePeers
        ? allReviews.sort((a, b) => a.coder_slot.localeCompare(b.coder_slot))
        : [],
      canSeePeers,
      coderReviewsCount: coderReviews.length,
      coderCount: 3,
    });
  }

  const [themesSnap, reviewsSnap, finalsSnap] = await Promise.all([
    db.collection(COL.themes).orderBy("sort_order", "asc").get(),
    db.collection(COL.reviews).get(),
    db.collection(COL.finalNames).get(),
  ]);

  const reviews = reviewsSnap.docs.map((d) => d.data() as ReviewDoc);
  const finalsMap = new Map(
    finalsSnap.docs.map((d) => [d.id, d.data() as FinalDoc])
  );

  const themes = themesSnap.docs.map((d) => {
    const t = d.data() as ThemeDoc;
    const f = finalsMap.get(t.id);
    const themeReviews = reviews.filter((r) => r.theme_id === t.id);
    const myRev = themeReviews.find((r) => r.coder_slot === actorKey);
    const coderRevs = themeReviews.filter((r) =>
      (CODER_SLOTS as readonly string[]).includes(r.coder_slot)
    );

    return {
      id: t.id,
      ai_name: t.ai_name,
      post_count: t.post_count,
      subtopic_count: t.subtopic_count,
      languages: t.languages,
      final_name: f?.final_name ?? null,
      definition: f?.definition ?? null,
      my_decision: myRev?.decision ?? null,
      my_own_name: myRev?.own_name ?? null,
      my_remarks: myRev?.remarks ?? null,
      coder_review_count: coderRevs.length,
    };
  });

  return NextResponse.json({
    themes,
    stats: {
      totalThemes: themes.length,
      reviewedCount: themes.filter((t) => t.my_decision !== null).length,
      acceptedCount: themes.filter((t) => t.my_decision === "accept").length,
      rejectedCount: themes.filter((t) => t.my_decision === "reject").length,
      coderCount: 3,
    },
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "pending") {
    return NextResponse.json({ error: "Account pending admin slot assignment" }, { status: 403 });
  }

  const body = (await req.json()) as {
    themeId?: string;
    action?: "review" | "final";
    decision?: "accept" | "reject";
    ownName?: string;
    remarks?: string;
    finalName?: string;
    definition?: string;
  };

  if (!body.themeId) {
    return NextResponse.json({ error: "themeId is required" }, { status: 400 });
  }

  const db = getFirestoreDb();

  if (body.action === "final") {
    if (user.role !== "admin" && user.role !== "pi") {
      return NextResponse.json({ error: "Admin or Principal Investigator access required" }, { status: 403 });
    }
    const finalName = (body.finalName ?? "").trim();
    if (!finalName) {
      return NextResponse.json({ error: "Final theme name is required" }, { status: 400 });
    }
    await db
      .collection(COL.finalNames)
      .doc(body.themeId)
      .set({
        theme_id: body.themeId,
        final_name: finalName,
        definition: (body.definition ?? "").trim(),
        updated_at: new Date().toISOString(),
      });

    return NextResponse.json({ ok: true });
  }

  if (user.role !== "coder" || !user.coderSlot) {
    return NextResponse.json(
      { error: "Only assigned coders (Coder 1–3) submit theme approvals." },
      { status: 403 }
    );
  }

  const decision = body.decision;
  if (decision !== "accept" && decision !== "reject") {
    return NextResponse.json({ error: "decision must be 'accept' or 'reject'" }, { status: 400 });
  }

  const ownName = (body.ownName ?? "").trim();
  const remarks = (body.remarks ?? "").trim();

  if (decision === "reject" && !ownName) {
    return NextResponse.json(
      { error: "Please suggest your own theme name when rejecting the AI suggestion." },
      { status: 400 }
    );
  }

  const actorKey = effectiveActorKey(user);
  const docId = `${body.themeId}__${actorKey}`;

  await db.collection(COL.reviews).doc(docId).set({
    theme_id: body.themeId,
    coder_slot: actorKey,
    user_uid: user.uid,
    user_name: user.name,
    user_email: user.email,
    decision,
    own_name: ownName,
    remarks,
    updated_at: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true });
}
