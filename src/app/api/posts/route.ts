import { NextResponse } from "next/server";
import type { Query } from "firebase-admin/firestore";
import { getSessionUser } from "@/lib/auth";
import { COL, getFirestoreDb } from "@/lib/firebase-admin";
import type { ThemeDoc } from "@/lib/importer";

interface PostDoc {
  id: string;
  theme_id?: string | null;
  subtopic_id?: number;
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

  const source = searchParams.get("source") === "raw" ? "raw" : "consolidated";
  const themeId = searchParams.get("themeId")?.trim() || "";
  const subtopicId = searchParams.get("subtopicId")?.trim() || "";
  const lang = searchParams.get("lang")?.trim().toLowerCase() || "";
  const month = searchParams.get("month")?.trim() || "";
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
    rawLanguages?: Array<{ lang: string; count: number }>;
    months?: Array<{ month: string; count: number }>;
    rawMonths?: Array<{ month: string; count: number }>;
    totalPosts?: number;
    totalRawPosts?: number;
  };

  let query: Query = db.collection(source === "raw" ? COL.rawPosts : COL.posts);

  if (source !== "raw") {
    if (themeId && themeId !== "all") {
      query = query.where("theme_id", "==", themeId);
    }
    if (subtopicId && subtopicId !== "all" && Number.isFinite(Number(subtopicId))) {
      query = query.where("subtopic_id", "==", Number(subtopicId));
    }
  }
  if (lang && lang !== "all") {
    query = query.where("lang", "==", lang);
  }

  const hasMonthFilter = Boolean(month && month !== "all");
  const orderField = sort === "forwards" ? "forwards" : sort === "date" ? "date" : "views";
  query = query.orderBy(orderField, "desc");

  let posts: PostDoc[] = [];
  let total = 0;

  if (q || hasMonthFilter) {
    const snap = await query.limit(3000).get();
    const filtered = snap.docs
      .map((d) => d.data() as PostDoc)
      .filter((p) => {
        if (hasMonthFilter && !(p.date || "").startsWith(month)) return false;
        if (q && !p.text.toLowerCase().includes(q) && !p.channel.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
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

  let monthList = source === "raw" ? meta.rawMonths ?? [] : meta.months ?? [];
  if (
    monthList.length === 0 &&
    (source === "raw" ? (meta.totalRawPosts ?? 0) > 0 : (meta.totalPosts ?? 0) > 0 || posts.length > 0)
  ) {
    const colRef = db.collection(source === "raw" ? COL.rawPosts : COL.posts);
    const dateSnap = await colRef.select("date").get();
    const mMap = new Map<string, number>();
    for (const doc of dateSnap.docs) {
      const d = String(doc.get("date") ?? "").trim();
      const m = d.length >= 7 ? d.slice(0, 7) : "";
      if (m) mMap.set(m, (mMap.get(m) ?? 0) + 1);
    }
    monthList = Array.from(mMap.entries())
      .map(([m, count]) => ({ month: m, count }))
      .sort((a, b) => b.month.localeCompare(a.month));
    if (monthList.length > 0) {
      await db
        .collection(COL.meta)
        .doc("status")
        .set(source === "raw" ? { rawMonths: monthList } : { months: monthList }, {
          merge: true,
        });
    }
  }

  return NextResponse.json({
    source,
    posts: posts.map((p) => ({
      ...p,
      theme_id: p.theme_id ?? null,
      subtopic_id: p.subtopic_id ?? -1,
      theme_name: p.theme_id ? themeNameMap.get(p.theme_id) ?? null : null,
    })),
    total,
    page,
    pageSize,
    languages: source === "raw" ? meta.rawLanguages ?? [] : meta.languages ?? [],
    months: monthList,
    themes,
    counts: {
      consolidated: meta.totalPosts ?? 0,
      raw: meta.totalRawPosts ?? 0,
    },
  });
}
