import { NextResponse } from "next/server";
import type { Query } from "firebase-admin/firestore";
import { getSessionUser } from "@/lib/auth";
import { COL, getFirestoreDb } from "@/lib/firebase-admin";
import type { ThemeDoc } from "@/lib/importer";

interface PostDoc {
  id: string;
  theme_id: string;
  subtopic_id: number;
  channel: string;
  date: string;
  lang: string;
  views: number;
  forwards: number;
  followers: number;
  text: string;
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "pending") {
    return NextResponse.json({ error: "Account pending admin slot assignment" }, { status: 403 });
  }

  const db = getFirestoreDb();
  const { searchParams } = new URL(req.url);

  const themeId = searchParams.get("themeId")?.trim() || "";
  const subtopicId = searchParams.get("subtopicId")?.trim() || "";
  const lang = searchParams.get("lang")?.trim().toLowerCase() || "";
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  const sort = searchParams.get("sort") || "views";
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(searchParams.get("pageSize") || 25) || 25));

  const [themesSnap, metaSnap] = await Promise.all([
    db.collection(COL.themes).orderBy("sort_order", "asc").get(),
    db.collection(COL.meta).doc("status").get(),
  ]);

  const themes = themesSnap.docs.map((d) => {
    const t = d.data() as ThemeDoc;
    return { id: t.id, ai_name: t.ai_name, post_count: t.post_count };
  });
  const themeNameMap = new Map(themes.map((t) => [t.id, t.ai_name]));
  const meta = (metaSnap.data() ?? {}) as {
    languages?: Array<{ lang: string; count: number }>;
  };

  let query: Query = db.collection(COL.posts);

  if (themeId && themeId !== "all") {
    query = query.where("theme_id", "==", themeId);
  }
  if (subtopicId && subtopicId !== "all" && Number.isFinite(Number(subtopicId))) {
    query = query.where("subtopic_id", "==", Number(subtopicId));
  }
  if (lang && lang !== "all") {
    query = query.where("lang", "==", lang);
  }

  const orderField = sort === "forwards" ? "forwards" : sort === "date" ? "date" : "views";
  query = query.orderBy(orderField, "desc");

  let posts: PostDoc[] = [];
  let total = 0;

  if (q) {
    // Substring keyword search across matching filter slice
    const snap = await query.limit(1500).get();
    const filtered = snap.docs
      .map((d) => d.data() as PostDoc)
      .filter(
        (p) =>
          p.text.toLowerCase().includes(q) || p.channel.toLowerCase().includes(q)
      );
    total = filtered.length;
    const offset = (page - 1) * pageSize;
    posts = filtered.slice(offset, offset + pageSize);
  } else {
    const countSnap = await query.count().get();
    total = countSnap.data().count;
    const offset = (page - 1) * pageSize;
    const snap = await query.offset(offset).limit(pageSize).get();
    posts = snap.docs.map((d) => d.data() as PostDoc);
  }

  return NextResponse.json({
    posts: posts.map((p) => ({
      ...p,
      theme_name: themeNameMap.get(p.theme_id) ?? null,
    })),
    total,
    page,
    pageSize,
    languages: meta.languages ?? [],
    themes,
  });
}
