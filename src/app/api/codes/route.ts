import { NextResponse } from "next/server";
import { effectiveActorKey, getSessionUser } from "@/lib/auth";
import { COL, getFirestoreDb } from "@/lib/firebase-admin";
import type { ThemeDoc } from "@/lib/importer";

interface HumanCodeDoc {
  id: string;
  coder_slot: string;
  user_uid: string;
  name: string;
  description: string;
  created_at: string;
}

interface AssignmentDoc {
  coder_slot: string;
  item_type: "theme" | "subtopic";
  item_id: string;
  code_id: string;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "pending") {
    return NextResponse.json({ error: "Account pending admin slot assignment" }, { status: 403 });
  }

  const db = getFirestoreDb();
  const actorKey = effectiveActorKey(user);

  const [codesSnap, assignSnap, themesSnap, reviewsSnap] = await Promise.all([
    db.collection(COL.humanCodes).where("coder_slot", "==", actorKey).get(),
    db.collection(COL.codeAssignments).where("coder_slot", "==", actorKey).get(),
    db.collection(COL.themes).orderBy("sort_order", "asc").get(),
    db.collection(COL.reviews).where("coder_slot", "==", actorKey).get(),
  ]);

  const codes = codesSnap.docs
    .map((d) => d.data() as HumanCodeDoc)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const assignments = assignSnap.docs.map((d) => d.data() as AssignmentDoc);

  const reviewMap = new Map(
    reviewsSnap.docs.map((d) => {
      const r = d.data() as { theme_id: string; decision: "accept" | "reject"; own_name: string };
      return [r.theme_id, r];
    })
  );

  const subtopics: Array<{
    id: number;
    theme_id: string;
    post_count: number;
    languages: string;
    keywords: Array<{ lang: string; terms: string[] }>;
  }> = [];

  const themes = themesSnap.docs.map((d) => {
    const t = d.data() as ThemeDoc;
    const rev = reviewMap.get(t.id);
    for (const s of t.subtopics ?? []) {
      subtopics.push({
        id: s.id,
        theme_id: t.id,
        post_count: s.post_count,
        languages: s.languages,
        keywords: s.keywords ?? [],
      });
    }
    return {
      id: t.id,
      ai_name: t.ai_name,
      post_count: t.post_count,
      subtopic_count: t.subtopic_count,
      decision: rev?.decision ?? null,
      own_name: rev?.own_name ?? null,
    };
  });

  return NextResponse.json({
    codes,
    assignments,
    themes,
    subtopics,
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
    action: "create_code" | "update_code" | "delete_code" | "assign" | "unassign";
    id?: string;
    name?: string;
    description?: string;
    codeId?: string;
    itemType?: "theme" | "subtopic";
    itemId?: string;
  };

  const db = getFirestoreDb();
  const actorKey = effectiveActorKey(user);

  if (body.action === "create_code") {
    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "Code name is required" }, { status: 400 });
    }
    const ref = db.collection(COL.humanCodes).doc();
    await ref.set({
      id: ref.id,
      coder_slot: actorKey,
      user_uid: user.uid,
      name,
      description: (body.description ?? "").trim(),
      created_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, id: ref.id });
  }

  if (body.action === "update_code") {
    const name = (body.name ?? "").trim();
    if (!body.id || !name) {
      return NextResponse.json({ error: "id and name are required" }, { status: 400 });
    }
    const ref = db.collection(COL.humanCodes).doc(body.id);
    const snap = await ref.get();
    if (!snap.exists || (snap.data() as HumanCodeDoc).coder_slot !== actorKey) {
      return NextResponse.json({ error: "Human code not found" }, { status: 404 });
    }
    await ref.update({ name, description: (body.description ?? "").trim() });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "delete_code") {
    if (!body.id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const ref = db.collection(COL.humanCodes).doc(body.id);
    const snap = await ref.get();
    if (!snap.exists || (snap.data() as HumanCodeDoc).coder_slot !== actorKey) {
      return NextResponse.json({ error: "Human code not found" }, { status: 404 });
    }
    const assignSnap = await db
      .collection(COL.codeAssignments)
      .where("coder_slot", "==", actorKey)
      .where("code_id", "==", body.id)
      .get();
    const batch = db.batch();
    batch.delete(ref);
    for (const d of assignSnap.docs) batch.delete(d.ref);
    await batch.commit();
    return NextResponse.json({ ok: true });
  }

  if (body.action === "assign") {
    if (!body.codeId || !body.itemType || !body.itemId) {
      return NextResponse.json({ error: "codeId, itemType, and itemId are required" }, { status: 400 });
    }
    const codeSnap = await db.collection(COL.humanCodes).doc(body.codeId).get();
    if (!codeSnap.exists || (codeSnap.data() as HumanCodeDoc).coder_slot !== actorKey) {
      return NextResponse.json({ error: "Human code not found" }, { status: 404 });
    }
    const docId = `${actorKey}__${body.itemType}__${body.itemId}`;
    await db.collection(COL.codeAssignments).doc(docId).set({
      coder_slot: actorKey,
      item_type: body.itemType,
      item_id: String(body.itemId),
      code_id: body.codeId,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "unassign") {
    if (!body.itemType || !body.itemId) {
      return NextResponse.json({ error: "itemType and itemId are required" }, { status: 400 });
    }
    const docId = `${actorKey}__${body.itemType}__${body.itemId}`;
    await db.collection(COL.codeAssignments).doc(docId).delete();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
