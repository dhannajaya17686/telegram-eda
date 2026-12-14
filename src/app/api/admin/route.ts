import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { getSessionUser, invalidateUserCache, type CoderSlot, type UserRole } from "@/lib/auth";
import { COL, getFirestoreDb } from "@/lib/firebase-admin";
import { importParquetBuffer, importRawDatasetBuffer, importThemesJson, type ThemeDoc } from "@/lib/importer";
import { computeDimensionReliability } from "@/lib/stats";

const CODER_SLOTS: Array<{ slot: CoderSlot; label: string }> = [
  { slot: "coder1", label: "Coder 1" },
  { slot: "coder2", label: "Coder 2" },
  { slot: "coder3", label: "Coder 3" },
];

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "admin" && user.role !== "pi") {
    return NextResponse.json({ error: "Admin or Principal Investigator access required" }, { status: 403 });
  }

  const db = getFirestoreDb();
  const { searchParams } = new URL(req.url);

  const [usersSnap, invitesSnap, themesSnap, reviewsSnap, finalsSnap, hcSnap, assignSnap, metaSnap, transCountSnap] =
    await Promise.all([
      db.collection(COL.users).get(),
      db.collection(COL.userInvites).get(),
      db.collection(COL.themes).orderBy("sort_order", "asc").get(),
      db.collection(COL.reviews).get(),
      db.collection(COL.finalNames).get(),
      db.collection(COL.humanCodes).get(),
      db.collection(COL.codeAssignments).get(),
      db.collection(COL.meta).doc("status").get(),
      db.collection(COL.translations).count().get(),
    ]);

  const invites = invitesSnap.docs.map((d) => ({
    email: d.id,
    ...(d.data() as {
      name?: string;
      role: UserRole;
      coderSlot: CoderSlot | null;
      createdAt?: string;
      acceptedAt?: string;
    }),
  }));

  const users = usersSnap.docs.map((d) => ({
    uid: d.id,
    ...(d.data() as {
      email: string;
      name: string;
      photoURL?: string;
      role: UserRole;
      coderSlot: CoderSlot | null;
      createdAt?: string;
    }),
  }));

  const finalsMap = new Map(
    finalsSnap.docs.map((d) => [
      d.id,
      d.data() as { final_name: string; definition: string },
    ])
  );

  const themes = themesSnap.docs.map((d) => {
    const t = d.data() as ThemeDoc;
    const f = finalsMap.get(t.id);
    return {
      id: t.id,
      ai_name: t.ai_name,
      post_count: t.post_count,
      subtopic_count: t.subtopic_count,
      final_name: f?.final_name ?? null,
      definition: f?.definition ?? null,
    };
  });

  const reviews = reviewsSnap.docs.map(
    (d) =>
      d.data() as {
        theme_id: string;
        coder_slot: string;
        user_name: string;
        user_email: string;
        decision: "accept" | "reject";
        own_name: string;
        remarks: string;
        updated_at: string;
      }
  );

  const humanCodes = hcSnap.docs.map(
    (d) =>
      d.data() as {
        id: string;
        coder_slot: string;
        name: string;
        description: string;
      }
  );

  const codeAssignments = assignSnap.docs.map(
    (d) =>
      d.data() as {
        coder_slot: string;
        item_type: string;
        item_id: string;
        code_id: string;
      }
  );

  if (searchParams.get("export") === "xlsx") {
    const reviewHeader = [
      "Theme ID",
      "AI-suggested theme name",
      "Posts",
      "Sub-topics",
      ...CODER_SLOTS.flatMap((c) => [
        `${c.label}: decision`,
        `${c.label}: theme name`,
        `${c.label}: remarks`,
      ]),
      "FINAL agreed theme name",
      "FINAL definition / remarks",
    ];

    const reviewRows = themes.map((t) => {
      const coderCols = CODER_SLOTS.flatMap((c) => {
        const rev = reviews.find((r) => r.theme_id === t.id && r.coder_slot === c.slot);
        if (!rev) return ["", "", ""];
        return [
          rev.decision,
          rev.decision === "accept" ? rev.own_name || t.ai_name : rev.own_name,
          rev.remarks,
        ];
      });
      return [
        t.id,
        t.ai_name,
        t.post_count,
        t.subtopic_count,
        ...coderCols,
        t.final_name ?? "",
        t.definition ?? "",
      ];
    });

    const hcHeader = ["Coder Slot", "Human Code", "Description", "Assigned Items"];
    const hcRows = humanCodes.map((hc) => {
      const items = codeAssignments
        .filter((a) => a.code_id === hc.id)
        .map((a) => `${a.item_type}:${a.item_id}`)
        .join(", ");
      return [hc.coder_slot, hc.name, hc.description, items];
    });

    const ratingsByTheme = themes.map((t) =>
      CODER_SLOTS.map((c) => {
        const rev = reviews.find((r) => r.theme_id === t.id && r.coder_slot === c.slot);
        return rev?.decision ?? null;
      })
    );

    const reliability = computeDimensionReliability({
      coders: CODER_SLOTS.map((c, idx) => ({ id: idx + 1, name: c.label })),
      codes: [
        { codeKey: "accept", label: "Accept AI Theme" },
        { codeKey: "reject", label: "Reject & Rename" },
      ],
      ratingsByPost: ratingsByTheme,
      bootstrapIterations: 1000,
    });

    const relRows: unknown[][] = [
      ["Metric", "Value", "95% CI Low", "95% CI High"],
      ["Themes Evaluated", reliability.nPosts, "", ""],
      ["Percent Agreement", reliability.percentAgreement !== null ? `${(reliability.percentAgreement * 100).toFixed(1)}%` : "N/A", "", ""],
      ["Light's Mean Cohen's Kappa", reliability.lightsMeanKappa?.toFixed(4) ?? "N/A", "", ""],
      ["Fleiss' Kappa", reliability.fleissKappa?.toFixed(4) ?? "N/A", reliability.fleissCI.low?.toFixed(4) ?? "", reliability.fleissCI.high?.toFixed(4) ?? ""],
      ["Krippendorff's Alpha", reliability.krippendorffAlpha?.toFixed(4) ?? "N/A", reliability.alphaCI.low?.toFixed(4) ?? "", reliability.alphaCI.high?.toFixed(4) ?? ""],
      ["Gwet's AC1", reliability.gwetAC1?.toFixed(4) ?? "N/A", reliability.ac1CI.low?.toFixed(4) ?? "", reliability.ac1CI.high?.toFixed(4) ?? ""],
      [],
      ["Pairwise Comparison", "Themes Compared (n)", "Cohen's Kappa", "Percent Agreement"],
      ...reliability.pairwise.map((p) => [
        `${p.coderAName} vs ${p.coderBName}`,
        p.nPosts,
        p.cohensKappa?.toFixed(4) ?? "N/A",
        p.percentAgreement !== null ? `${(p.percentAgreement * 100).toFixed(1)}%` : "N/A",
      ]),
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([reviewHeader, ...reviewRows]), "Review");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([hcHeader, ...hcRows]), "Human_Codes");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(relRows), "Reliability_Stats");
    const outBuf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    return new NextResponse(new Uint8Array(outBuf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="theme_review_export.xlsx"',
      },
    });
  }

  const meta = (metaSnap.data() ?? {}) as {
    jsonImportedAt?: string | null;
    parquetImportedAt?: string | null;
    rawImportedAt?: string | null;
    totalPosts?: number;
    totalRawPosts?: number;
  };

  const ratingsByTheme = themes.map((t) =>
    CODER_SLOTS.map((c) => {
      const rev = reviews.find((r) => r.theme_id === t.id && r.coder_slot === c.slot);
      return rev?.decision ?? null;
    })
  );

  const reliability = computeDimensionReliability({
    coders: CODER_SLOTS.map((c, idx) => ({ id: idx + 1, name: c.label })),
    codes: [
      { codeKey: "accept", label: "Accept AI Theme" },
      { codeKey: "reject", label: "Reject & Rename" },
    ],
    ratingsByPost: ratingsByTheme,
    bootstrapIterations: 1000,
  });

  return NextResponse.json({
    users,
    invites,
    coders: CODER_SLOTS,
    themes,
    reviews,
    humanCodes,
    codeAssignments,
    reliability,
    stats: {
      totalThemes: themes.length,
      totalPosts: meta.totalPosts ?? 0,
      totalRawPosts: meta.totalRawPosts ?? 0,
      totalTranslations: transCountSnap.data().count,
      finalizedCount: themes.filter((t) => Boolean(t.final_name)).length,
    },
    meta: {
      jsonImportedAt: meta.jsonImportedAt ?? null,
      parquetImportedAt: meta.parquetImportedAt ?? null,
      rawImportedAt: meta.rawImportedAt ?? null,
    },
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const db = getFirestoreDb();
  const contentType = req.headers.get("content-type") || "";
  const wantStream = new URL(req.url).searchParams.get("stream") === "1";

  const makeNdjsonStream = (
    runner: (emit: (payload: Record<string, unknown>) => void) => Promise<void>
  ) => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };
        try {
          await runner(emit);
        } catch (err) {
          emit({
            type: "error",
            error: err instanceof Error ? err.message : "Operation failed",
          });
        } finally {
          controller.close();
        }
      },
    });
    return new NextResponse(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
      },
    });
  };

  if (contentType.includes("application/json")) {
    const body = (await req.json()) as {
      action?: string;
      uid?: string;
      email?: string;
      name?: string;
      role?: UserRole;
      coderSlot?: CoderSlot | null;
      scope?: "themes" | "posts" | "raw" | "reviews" | "translations" | "all";
    };

    if (body.action === "add_invite") {
      const email = (body.email ?? "").trim().toLowerCase();
      if (!email || !email.includes("@")) {
        return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
      }
      const role: UserRole = body.role ?? "coder";
      const coderSlot = role === "coder" ? body.coderSlot ?? null : null;
      const name = (body.name ?? "").trim();

      await db.collection(COL.userInvites).doc(email).set({
        email,
        name,
        role,
        coderSlot,
        createdAt: new Date().toISOString(),
      });

      // Also sync if this user has already signed in
      const existingSnap = await db.collection(COL.users).where("email", "==", email).get();
      for (const doc of existingSnap.docs) {
        await doc.ref.set(
          {
            role,
            coderSlot,
            ...(name ? { name } : {}),
          },
          { merge: true }
        );
        invalidateUserCache(doc.id);
      }

      return NextResponse.json({ ok: true });
    }

    if (body.action === "remove_invite" && body.email) {
      const email = body.email.trim().toLowerCase();
      await db.collection(COL.userInvites).doc(email).delete();
      return NextResponse.json({ ok: true });
    }

    if (body.action === "remove_user" && body.uid) {
      if (body.uid === user.uid) {
        return NextResponse.json({ error: "You cannot remove your own active Admin account" }, { status: 400 });
      }
      const targetSnap = await db.collection(COL.users).doc(body.uid).get();
      const targetEmail = (targetSnap.data()?.email as string | undefined)?.toLowerCase();
      await db.collection(COL.users).doc(body.uid).delete();
      if (targetEmail) {
        await db.collection(COL.userInvites).doc(targetEmail).delete();
      }
      invalidateUserCache(body.uid);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "assign_user" && body.uid) {
      const role: UserRole = body.role ?? "coder";
      const coderSlot = role === "coder" ? body.coderSlot ?? null : null;

      await db.collection(COL.users).doc(body.uid).set(
        {
          role,
          coderSlot,
        },
        { merge: true }
      );
      invalidateUserCache(body.uid);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "delete_data" && body.scope) {
      const scope = body.scope;
      const runDelete = async (emit?: (p: Record<string, unknown>) => void) => {
        const targetCols: string[] = [];
        if (scope === "themes" || scope === "all") targetCols.push(COL.themes, COL.finalNames);
        if (scope === "posts" || scope === "all") targetCols.push(COL.posts);
        if (scope === "raw" || scope === "all") targetCols.push(COL.rawPosts);
        if (scope === "reviews" || scope === "all") {
          targetCols.push(COL.reviews, COL.humanCodes, COL.codeAssignments, COL.finalNames);
        }
        if (scope === "translations" || scope === "all") targetCols.push(COL.translations);

        const uniqueCols = Array.from(new Set(targetCols));
        emit?.({ type: "progress", phase: "Scanning Firestore documents...", done: 0, total: 1 });

        const docLists = await Promise.all(
          uniqueCols.map(async (c) => ({
            col: c,
            refs: await db.collection(c).listDocuments(),
          }))
        );
        const total = docLists.reduce((sum, x) => sum + x.refs.length, 0);
        let deleted = 0;

        emit?.({ type: "progress", phase: "Deleting documents from Firestore", done: 0, total: Math.max(total, 1) });

        for (const item of docLists) {
          for (let i = 0; i < item.refs.length; i += 400) {
            const slice = item.refs.slice(i, i + 400);
            const batch = db.batch();
            for (const r of slice) batch.delete(r);
            await batch.commit();
            deleted += slice.length;
            emit?.({
              type: "progress",
              phase: `Deleting ${item.col}`,
              done: deleted,
              total: Math.max(total, 1),
            });
          }
        }

        if (scope === "themes" || scope === "all") {
          await db
            .collection(COL.meta)
            .doc("status")
            .set({ jsonImportedAt: null, totalThemes: 0 }, { merge: true });
        }
        if (scope === "posts" || scope === "all") {
          await db
            .collection(COL.meta)
            .doc("status")
            .set({ parquetImportedAt: null, totalPosts: 0, languages: [], months: [] }, { merge: true });
        }
        if (scope === "raw" || scope === "all") {
          await db
            .collection(COL.meta)
            .doc("status")
            .set({ rawImportedAt: null, totalRawPosts: 0, rawLanguages: [], rawMonths: [] }, { merge: true });
        }

        return deleted;
      };

      if (wantStream) {
        return makeNdjsonStream(async (emit) => {
          const deleted = await runDelete(emit);
          emit({ type: "done", ok: true, deleted });
        });
      }

      const deleted = await runDelete();
      return NextResponse.json({ ok: true, deleted });
    }

    return NextResponse.json({ error: "Unsupported JSON action" }, { status: 400 });
  }

  const formData = await req.formData();
  const type = String(formData.get("type") ?? "");
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach a file" }, { status: 400 });
  }

  if (type === "json") {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    if (wantStream) {
      return makeNdjsonStream(async (emit) => {
        emit({ type: "progress", phase: "Importing themes JSON to Firestore...", done: 1, total: 2 });
        const result = await importThemesJson(parsed);
        emit({ type: "progress", phase: "Done", done: 2, total: 2 });
        emit({ type: "done", ok: true, typeName: "json", ...result });
      });
    }
    const result = await importThemesJson(parsed);
    return NextResponse.json({ ok: true, type: "json", ...result });
  }

  if (type === "parquet") {
    const ab = await file.arrayBuffer();
    if (wantStream) {
      return makeNdjsonStream(async (emit) => {
        const result = await importParquetBuffer(ab, (p) => {
          emit({ type: "progress", ...p });
        });
        emit({ type: "done", ok: true, typeName: "parquet", ...result });
      });
    }
    const result = await importParquetBuffer(ab);
    return NextResponse.json({ ok: true, type: "parquet", ...result });
  }

  if (type === "raw") {
    const ab = await file.arrayBuffer();
    if (wantStream) {
      return makeNdjsonStream(async (emit) => {
        const result = await importRawDatasetBuffer(ab, file.name, (p) => {
          emit({ type: "progress", ...p });
        });
        emit({ type: "done", ok: true, typeName: "raw", ...result });
      });
    }
    const result = await importRawDatasetBuffer(ab, file.name);
    return NextResponse.json({ ok: true, type: "raw", ...result });
  }

  return NextResponse.json({ error: "type must be 'json', 'parquet', or 'raw'" }, { status: 400 });
}
