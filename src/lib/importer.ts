import * as XLSX from "xlsx";
import { parquetReadObjects } from "hyparquet";
import { COL, getFirestoreDb } from "./firebase-admin";

export interface KeywordGroup {
  lang: string;
  terms: string[];
}

export interface SubtopicDoc {
  id: number;
  post_count: number;
  languages: string;
  keywords: KeywordGroup[];
}

export interface ExampleDoc {
  seq: number;
  selection: "top" | "random";
  subtopic_id: number | null;
  channel: string;
  date: string;
  lang: string;
  views: number;
  forwards: number;
  text: string;
}

export interface ThemeDoc {
  id: string;
  ai_name: string;
  post_count: number;
  subtopic_count: number;
  languages: string;
  top_channels: string;
  period: string;
  sort_order: number;
  subtopics: SubtopicDoc[];
  examples: ExampleDoc[];
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toDateIso(ts: unknown): string {
  if (ts === null || ts === undefined) return "";
  if (ts instanceof Date) return ts.toISOString().slice(0, 10);
  const n = toNum(ts, NaN);
  if (!Number.isFinite(n)) return String(ts).slice(0, 10);
  let ms = n;
  if (ms > 1e16) ms = ms / 1e6;
  else if (ms > 1e13) ms = ms / 1e3;
  else if (ms < 1e11) ms = ms * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function formatSummaryField(val: unknown): string {
  if (!val) return "";
  if (typeof val === "string") return val;
  if (Array.isArray(val)) return val.map(String).join(", ");
  if (typeof val === "object") {
    return Object.entries(val as Record<string, unknown>)
      .map(([k, v]) => `${k} (${v})`)
      .join(", ");
  }
  return String(val);
}

function normalizeKeywords(raw: unknown): KeywordGroup[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const obj = item as Record<string, unknown>;
        const lang = String(obj.lang ?? obj.language ?? "unknown").toLowerCase();
        const terms = Array.isArray(obj.terms)
          ? obj.terms.map(String)
          : Array.isArray(obj.keywords)
          ? obj.keywords.map(String)
          : typeof obj.terms === "string"
          ? obj.terms.split(",").map((s) => s.trim()).filter(Boolean)
          : [];
        return terms.length > 0 ? { lang, terms } : null;
      })
      .filter((x): x is KeywordGroup => x !== null);
  }
  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>)
      .map(([lang, terms]) => ({
        lang: lang.toLowerCase(),
        terms: Array.isArray(terms)
          ? terms.map(String)
          : String(terms ?? "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
      }))
      .filter((g) => g.terms.length > 0);
  }
  return [];
}

function getField(obj: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    lowerMap.set(k.toLowerCase(), v);
  }
  for (const k of keys) {
    const val = lowerMap.get(k.toLowerCase());
    if (val !== undefined && val !== null) return val;
  }
  return undefined;
}

function extractThemeEntries(raw: unknown): Array<[string, Record<string, unknown>]> {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item, idx) => {
        const rawId = getField(item, "Theme_ID", "theme_id", "id", "candidate_theme_id") ?? idx + 1;
        const id = String(rawId) === "-1" ? "NOISE" : String(rawId).trim();
        return [id, item];
      });
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.themes)) {
      return extractThemeEntries(obj.themes);
    }
    return Object.entries(obj)
      .filter(([, v]) => Boolean(v && typeof v === "object"))
      .map(([k, v]) => {
        const item = v as Record<string, unknown>;
        const rawId = getField(item, "Theme_ID", "theme_id", "id", "candidate_theme_id") ?? k;
        const id = String(rawId) === "-1" ? "NOISE" : String(rawId).trim();
        return [id, item];
      });
  }
  throw new Error("Invalid themes JSON structure");
}

export async function importThemesJson(raw: unknown) {
  const db = getFirestoreDb();
  const entries = extractThemeEntries(raw);

  const themes: ThemeDoc[] = entries.map(([id, item], idx) => {
    const rawSubs = Array.isArray(item.subtopics)
      ? item.subtopics
      : Array.isArray(item.sub_topics)
      ? item.sub_topics
      : Array.isArray(item.clusters)
      ? item.clusters
      : [];

    const subtopics: SubtopicDoc[] = rawSubs
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
      .map((s, sIdx) => ({
        id: toNum(s.id ?? s.subtopic_id ?? s.cluster ?? sIdx, sIdx),
        post_count: toNum(s.post_count ?? s.posts ?? s.count ?? s.size ?? 0, 0),
        languages: formatSummaryField(s.languages),
        keywords: normalizeKeywords(s.keywords ?? s.terms),
      }));

    const rawExamples = Array.isArray(item.examples)
      ? item.examples
      : Array.isArray(item.representative_messages)
      ? item.representative_messages
      : Array.isArray(item.messages)
      ? item.messages
      : [];

    const examples: ExampleDoc[] = rawExamples
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
      .map((e, eIdx) => ({
        seq: toNum(e.seq ?? eIdx + 1, eIdx + 1),
        selection: (
          String(e.selection ?? e.selection_type ?? "")
            .toLowerCase()
            .includes("random")
            ? "random"
            : "top"
        ) as "top" | "random",
        subtopic_id:
          e.subtopic_id !== undefined && e.subtopic_id !== null
            ? toNum(e.subtopic_id, -1)
            : e.cluster !== undefined && e.cluster !== null
            ? toNum(e.cluster, -1)
            : null,
        channel: String(e.channel ?? e.feedName ?? "").trim(),
        date: String(e.date ?? toDateIso(e.timestamp) ?? "").trim(),
        lang: String(e.lang ?? e.detected_lang ?? "").trim().toLowerCase(),
        views: toNum(e.views, 0),
        forwards: toNum(e.forwards, 0),
        text: String(e.text ?? e.message ?? "").trim(),
      }))
      .filter((e) => e.text.length > 0);

    const rawAiName = getField(
      item,
      "AI_Name",
      "ai_name",
      "theme_name",
      "ai_suggested_theme_name",
      "name",
      "title",
      "label"
    );
    const rawPostCount = getField(item, "post_count", "posts", "count", "size");
    const rawSubCount = getField(item, "subtopic_count", "subtopics_count");

    return {
      id,
      ai_name: String(rawAiName ?? `Theme ${id}`).trim(),
      post_count: toNum(rawPostCount ?? 0, 0),
      subtopic_count: toNum(rawSubCount ?? subtopics.length, subtopics.length),
      languages: formatSummaryField(getField(item, "languages")),
      top_channels: formatSummaryField(getField(item, "top_channels", "channels")),
      period: String(getField(item, "period") ?? "").trim(),
      sort_order: toNum(getField(item, "sort_order") ?? (id === "NOISE" ? 9999 : idx), idx),
      subtopics,
      examples,
    };
  });

  // Delete removed themes & upsert new ones
  const existing = await db.collection(COL.themes).listDocuments();
  const newIds = new Set(themes.map((t) => t.id));
  const batch = db.batch();

  for (const docRef of existing) {
    if (!newIds.has(docRef.id)) {
      batch.delete(docRef);
    }
  }
  for (const theme of themes) {
    batch.set(db.collection(COL.themes).doc(theme.id), theme);
  }
  batch.set(
    db.collection(COL.meta).doc("status"),
    {
      jsonImportedAt: new Date().toISOString(),
      totalThemes: themes.length,
    },
    { merge: true }
  );
  await batch.commit();

  return {
    themes: themes.length,
    subtopics: themes.reduce((sum, t) => sum + t.subtopics.length, 0),
    examples: themes.reduce((sum, t) => sum + t.examples.length, 0),
  };
}

export async function importParquetBuffer(
  buf: ArrayBuffer,
  onProgress?: (p: { phase: string; done: number; total: number }) => void
) {
  onProgress?.({ phase: "Parsing parquet file...", done: 0, total: 1 });
  const db = getFirestoreDb();
  const rows = await parquetReadObjects({ file: buf });

  const langCounts = new Map<string, number>();
  const monthCounts = new Map<string, number>();
  const postsByTheme = new Map<
    string,
    Array<{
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
    }>
  >();

  const parsedPosts = rows.map((raw, i) => {
    const r = raw as Record<string, unknown>;
    const rawTheme = toNum(r.candidate_theme_id, -1);
    const themeId = rawTheme === -1 ? "NOISE" : String(rawTheme);
    const subId = toNum(r.cluster, -1);
    const id = String(r.id ?? `${r.channel_id ?? "ch"}_${r.message_id ?? i}`).replace(/\//g, "_");
    const text = String(r.text ?? r.cleaned_text ?? "").trim();
    const lang = String(r.detected_lang ?? r.lang_lingua ?? "").trim().toLowerCase();

    const date = toDateIso(r.timestamp);
    const month = date ? date.slice(0, 7) : "";
    if (lang) {
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
    }
    if (month) {
      monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
    }

    const doc = {
      id,
      theme_id: themeId,
      subtopic_id: subId,
      channel: String(r.feedName ?? "").trim(),
      date,
      month,
      lang,
      views: toNum(r.views, 0),
      forwards: toNum(r.forwards, 0),
      followers: toNum(r.feedFollowers, 0),
      text,
    };

    const list = postsByTheme.get(themeId) ?? [];
    list.push(doc);
    postsByTheme.set(themeId, list);
    return doc;
  });

  // Batch write posts in chunks of 400
  const CHUNK = 400;
  onProgress?.({
    phase: "Uploading posts to Firestore",
    done: 0,
    total: parsedPosts.length,
  });
  for (let i = 0; i < parsedPosts.length; i += CHUNK) {
    const batch = db.batch();
    const slice = parsedPosts.slice(i, i + CHUNK);
    for (const p of slice) {
      batch.set(db.collection(COL.posts).doc(p.id), p);
    }
    await batch.commit();
    onProgress?.({
      phase: "Uploading posts to Firestore",
      done: Math.min(i + slice.length, parsedPosts.length),
      total: parsedPosts.length,
    });
  }

  onProgress?.({
    phase: "Enriching themes & representative examples...",
    done: parsedPosts.length,
    total: parsedPosts.length,
  });

  // Enrich themes (post_count, languages, top_channels, period, subtopics, examples) from parquet rows
  const themeSnaps = await db.collection(COL.themes).get();
  const existingThemeMap = new Map(themeSnaps.docs.map((d) => [d.id, d.data() as ThemeDoc]));

  const enrichBatch = db.batch();
  let hasEnrichments = false;

  for (const [themeId, candidates] of postsByTheme.entries()) {
    const existing = existingThemeMap.get(themeId);
    const byViews = [...candidates].sort((a, b) => b.views - a.views);

    // Compute language distribution
    const tLangs = new Map<string, number>();
    const tChannels = new Map<string, number>();
    const tSubs = new Map<number, { count: number; langs: Map<string, number> }>();
    let minDate = "";
    let maxDate = "";

    for (const p of candidates) {
      if (p.lang) tLangs.set(p.lang, (tLangs.get(p.lang) ?? 0) + 1);
      if (p.channel) tChannels.set(p.channel, (tChannels.get(p.channel) ?? 0) + 1);
      if (p.date) {
        if (!minDate || p.date < minDate) minDate = p.date;
        if (!maxDate || p.date > maxDate) maxDate = p.date;
      }
      if (p.subtopic_id !== -1) {
        const entry = tSubs.get(p.subtopic_id) ?? { count: 0, langs: new Map() };
        entry.count++;
        if (p.lang) entry.langs.set(p.lang, (entry.langs.get(p.lang) ?? 0) + 1);
        tSubs.set(p.subtopic_id, entry);
      }
    }

    const fmtTop = (m: Map<string, number>) =>
      Array.from(m.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k, v]) => `${k} (${Math.round((v / candidates.length) * 100)}%)`)
        .join(", ");

    const computedSubs: SubtopicDoc[] = Array.from(tSubs.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .map(([subId, info]) => ({
        id: subId,
        post_count: info.count,
        languages: Array.from(info.langs.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([k, v]) => `${k} (${Math.round((v / info.count) * 100)}%)`)
          .join(", "),
        keywords: [],
      }));

    const top15 = byViews.slice(0, 15).map((p, idx) => ({
      seq: idx + 1,
      selection: "top" as const,
      subtopic_id: p.subtopic_id === -1 ? null : p.subtopic_id,
      channel: p.channel,
      date: p.date,
      lang: p.lang,
      views: p.views,
      forwards: p.forwards,
      text: p.text,
    }));
    const topIds = new Set(byViews.slice(0, 15).map((p) => p.id));
    const random15 = candidates
      .filter((p) => !topIds.has(p.id))
      .slice(0, 15)
      .map((p, idx) => ({
        seq: top15.length + idx + 1,
        selection: "random" as const,
        subtopic_id: p.subtopic_id === -1 ? null : p.subtopic_id,
        channel: p.channel,
        date: p.date,
        lang: p.lang,
        views: p.views,
        forwards: p.forwards,
        text: p.text,
      }));

    if (!existing) {
      enrichBatch.set(db.collection(COL.themes).doc(themeId), {
        id: themeId,
        ai_name: themeId === "NOISE" ? "Unassigned / Noise" : `Theme ${themeId}`,
        post_count: candidates.length,
        subtopic_count: computedSubs.length,
        languages: fmtTop(tLangs),
        top_channels: fmtTop(tChannels),
        period: minDate && maxDate ? `${minDate} to ${maxDate}` : "",
        sort_order: themeId === "NOISE" ? 9999 : toNum(themeId, 999),
        subtopics: computedSubs,
        examples: [...top15, ...random15],
      });
      hasEnrichments = true;
    } else {
      const updates: Partial<ThemeDoc> = {};
      if (!existing.post_count) updates.post_count = candidates.length;
      if (!existing.subtopic_count) updates.subtopic_count = computedSubs.length;
      if (!existing.languages) updates.languages = fmtTop(tLangs);
      if (!existing.top_channels) updates.top_channels = fmtTop(tChannels);
      if (!existing.period && minDate && maxDate) updates.period = `${minDate} to ${maxDate}`;
      if (!existing.subtopics || existing.subtopics.length === 0) updates.subtopics = computedSubs;
      if (!existing.examples || existing.examples.length === 0) {
        updates.examples = [...top15, ...random15];
      }
      if (Object.keys(updates).length > 0) {
        enrichBatch.update(db.collection(COL.themes).doc(themeId), updates);
        hasEnrichments = true;
      }
    }
  }

  if (hasEnrichments) {
    await enrichBatch.commit();
  }

  const languages = Array.from(langCounts.entries())
    .map(([lang, count]) => ({ lang, count }))
    .sort((a, b) => b.count - a.count);

  const months = Array.from(monthCounts.entries())
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => b.month.localeCompare(a.month));

  await db
    .collection(COL.meta)
    .doc("status")
    .set(
      {
        parquetImportedAt: new Date().toISOString(),
        totalPosts: parsedPosts.length,
        languages,
        months,
      },
      { merge: true }
    );

  return { posts: parsedPosts.length, languages: languages.length };
}

export async function importRawDatasetBuffer(
  buf: ArrayBuffer,
  filename: string,
  onProgress?: (p: { phase: string; done: number; total: number }) => void
) {
  onProgress?.({ phase: `Parsing ${filename}...`, done: 0, total: 1 });
  const lower = filename.toLowerCase();
  let rows: Array<Record<string, unknown>> = [];

  if (lower.endsWith(".parquet")) {
    rows = (await parquetReadObjects({ file: buf })) as Array<Record<string, unknown>>;
  } else if (lower.endsWith(".json")) {
    const text = new TextDecoder().decode(buf);
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) {
      rows = parsed as Array<Record<string, unknown>>;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const arr = obj.rows ?? obj.data ?? obj.posts ?? obj.messages;
      if (Array.isArray(arr)) rows = arr as Array<Record<string, unknown>>;
    }
  } else if (lower.endsWith(".csv") || lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const wb = XLSX.read(Buffer.from(buf), { type: "buffer" });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    if (firstSheet) {
      rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);
    }
  } else {
    throw new Error("Unsupported raw dataset format. Please upload .parquet, .csv, or .json.");
  }

  const db = getFirestoreDb();
  const langCounts = new Map<string, number>();
  const monthCounts = new Map<string, number>();

  const parsedPosts = rows.map((r, i) => {
    const rawId = getField(r, "id", "post_id", "message_id") ?? `raw_${i}`;
    const id = String(rawId).replace(/\//g, "_");
    const text = String(
      getField(r, "text", "message", "cleaned_text", "content", "body") ?? ""
    ).trim();
    const lang = String(
      getField(r, "detected_lang", "lang", "language", "lang_lingua") ?? ""
    )
      .trim()
      .toLowerCase();
    const channel = String(
      getField(r, "feedName", "channel", "channel_name", "source") ?? ""
    ).trim();
    const dateVal = getField(r, "timestamp", "date", "created_at");
    const date =
      typeof dateVal === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateVal)
        ? dateVal.slice(0, 10)
        : toDateIso(dateVal);

    const month = date ? date.slice(0, 7) : "";
    if (lang) {
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
    }
    if (month) {
      monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
    }

    return {
      id,
      channel,
      channel_id: String(getField(r, "channel_id") ?? "").trim(),
      message_id: String(getField(r, "message_id") ?? "").trim(),
      date,
      month,
      lang,
      views: toNum(getField(r, "views", "view_count"), 0),
      forwards: toNum(getField(r, "forwards", "forward_count"), 0),
      followers: toNum(getField(r, "feedFollowers", "followers"), 0),
      text,
    };
  });

  const CHUNK = 400;
  onProgress?.({
    phase: "Uploading raw dataset to Firestore",
    done: 0,
    total: Math.max(1, parsedPosts.length),
  });

  for (let i = 0; i < parsedPosts.length; i += CHUNK) {
    const batch = db.batch();
    const slice = parsedPosts.slice(i, i + CHUNK);
    for (const p of slice) {
      batch.set(db.collection(COL.rawPosts).doc(p.id), p);
    }
    await batch.commit();
    onProgress?.({
      phase: "Uploading raw dataset to Firestore",
      done: Math.min(i + slice.length, parsedPosts.length),
      total: Math.max(1, parsedPosts.length),
    });
  }

  const rawLanguages = Array.from(langCounts.entries())
    .map(([lang, count]) => ({ lang, count }))
    .sort((a, b) => b.count - a.count);

  const rawMonths = Array.from(monthCounts.entries())
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => b.month.localeCompare(a.month));

  await db
    .collection(COL.meta)
    .doc("status")
    .set(
      {
        rawImportedAt: new Date().toISOString(),
        totalRawPosts: parsedPosts.length,
        rawLanguages,
        rawMonths,
      },
      { merge: true }
    );

  return { posts: parsedPosts.length, languages: rawLanguages.length };
}
