"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Database, ExternalLink, Eye, Forward, Users, XCircle } from "lucide-react";
import { AppShell, type AppUser } from "@/components/AppShell";
import { TranslateButton } from "@/components/TranslateButton";
import { formatLanguage, formatLanguageList } from "@/lib/languages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

interface ThemeDetail {
  id: string;
  ai_name: string;
  post_count: number;
  subtopic_count: number;
  languages: string;
  top_channels: string;
  period: string;
  final_name: string | null;
  definition: string | null;
}

interface Subtopic {
  id: number;
  theme_id: string;
  post_count: number;
  languages: string;
  keywords: Array<{ lang: string; terms: string[] }>;
}

interface ExamplePost {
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

interface PeerReview {
  coder_slot: string;
  user_name: string;
  user_email: string;
  decision: "accept" | "reject";
  own_name: string;
  remarks: string;
  updated_at: string;
}

function ThemeReviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const themeId = decodeURIComponent(params.id);

  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<ThemeDetail | null>(null);
  const [subtopics, setSubtopics] = useState<Subtopic[]>([]);
  const [examples, setExamples] = useState<ExamplePost[]>([]);
  const [peerReviews, setPeerReviews] = useState<PeerReview[]>([]);
  const [canSeePeers, setCanSeePeers] = useState(false);
  const [coderReviewsCount, setCoderReviewsCount] = useState(0);
  const [coderCount, setCoderCount] = useState(3);

  // Review form state
  const [decision, setDecision] = useState<"accept" | "reject">("accept");
  const [ownName, setOwnName] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  // Admin final form state
  const [finalName, setFinalName] = useState("");
  const [definition, setDefinition] = useState("");
  const [savingFinal, setSavingFinal] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/themes?id=${encodeURIComponent(themeId)}`);
      if (res.status === 401 || res.status === 403) {
        router.push("/");
        return;
      }
      if (!res.ok) {
        toast.error("Theme not found");
        router.push("/");
        return;
      }
      const data = (await res.json()) as {
        user: AppUser;
        theme: ThemeDetail;
        subtopics: Subtopic[];
        examples: ExamplePost[];
        myReview: { decision: "accept" | "reject"; own_name: string; remarks: string } | null;
        peerReviews: PeerReview[];
        canSeePeers: boolean;
        coderReviewsCount: number;
        coderCount: number;
      };

      setUser(data.user);
      setTheme(data.theme);
      setSubtopics(data.subtopics);
      setExamples(data.examples);
      setPeerReviews(data.peerReviews);
      setCanSeePeers(data.canSeePeers);
      setCoderReviewsCount(data.coderReviewsCount);
      setCoderCount(data.coderCount);

      if (data.myReview) {
        setDecision(data.myReview.decision);
        setOwnName(data.myReview.own_name);
        setRemarks(data.myReview.remarks);
      } else {
        setDecision("accept");
        setOwnName("");
        setRemarks("");
      }

      setFinalName(data.theme.final_name ?? "");
      setDefinition(data.theme.definition ?? "");
    } finally {
      setLoading(false);
    }
  }, [themeId, router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (decision === "reject" && !ownName.trim()) {
      toast.error("Please enter your own theme name when rejecting the AI suggestion.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          themeId,
          action: "review",
          decision,
          ownName: decision === "reject" ? ownName : "",
          remarks,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(data.error || "Failed to save review");
        return;
      }
      toast.success("Review saved");
      loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveFinal(e: React.FormEvent) {
    e.preventDefault();
    if (!finalName.trim()) {
      toast.error("Final theme name is required");
      return;
    }
    setSavingFinal(true);
    try {
      const res = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          themeId,
          action: "final",
          finalName,
          definition,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(data.error || "Failed to save final name");
        return;
      }
      toast.success("Final agreed theme saved");
      loadData();
    } finally {
      setSavingFinal(false);
    }
  }

  if (loading || !user || !theme) {
    return (
      <div className="mx-auto max-w-7xl p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const topExamples = examples.filter((e) => e.selection === "top");
  const randomExamples = examples.filter((e) => e.selection === "random");

  function renderExampleList(list: ExamplePost[]) {
    if (list.length === 0) {
      return <p className="text-sm text-muted-foreground py-4">No representative posts in this category.</p>;
    }
    return (
      <div className="space-y-3">
        {list.map((ex, idx) => (
          <div key={`${ex.selection}-${ex.seq}-${idx}`} className="rounded-lg border bg-card p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={ex.selection === "top" ? "default" : "secondary"} className="text-[11px]">
                  {ex.selection === "top" ? "Top View" : "Random Sample"}
                </Badge>
                {ex.subtopic_id !== null && (
                  <Badge variant="outline" className="text-[11px]">
                    Sub-topic {ex.subtopic_id}
                  </Badge>
                )}
                {ex.lang && (
                  <Badge variant="outline" className="text-[11px]">
                    {formatLanguage(ex.lang).label}
                  </Badge>
                )}
                <span className="font-medium text-foreground">{ex.channel || "Unknown channel"}</span>
                <span>{ex.date}</span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3.5 w-3.5" />
                  {ex.views.toLocaleString()}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Forward className="h-3.5 w-3.5" />
                  {ex.forwards.toLocaleString()}
                </span>
              </div>
            </div>

            <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap break-words">
              {ex.text}
            </p>

            <TranslateButton text={ex.text} lang={ex.lang} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href="/">
                <ArrowLeft className="h-4 w-4" />
                Back to Themes
              </Link>
            </Button>
            <Badge variant={theme.id === "NOISE" ? "outline" : "secondary"}>
              {theme.id === "NOISE" ? "NOISE" : `Theme ${theme.id}`}
            </Badge>
          </div>

          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href={`/dataset?themeId=${encodeURIComponent(theme.id)}`}>
              <Database className="h-4 w-4" />
              Browse all {theme.post_count.toLocaleString()} posts
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-6 md:grid-cols-12 md:items-start">
          {/* Left columns: Theme Evidence */}
          <div className="space-y-6 md:col-span-7 lg:col-span-8">
            <Card>
              <CardHeader>
                <CardDescription>AI-Suggested Theme Name</CardDescription>
                <CardTitle className="text-xl">{theme.ai_name}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Posts:</span>{" "}
                  <span className="font-medium">{theme.post_count.toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Sub-topics:</span>{" "}
                  <span className="font-medium">{theme.subtopic_count}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground">Languages:</span>{" "}
                  <span>{formatLanguageList(theme.languages) || "—"}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground">Top Channels:</span>{" "}
                  <span>{theme.top_channels || "—"}</span>
                </div>
                {theme.period && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground">Period:</span> <span>{theme.period}</span>
                  </div>
                )}
              </CardContent>
            </Card>

            {subtopics.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Sub-topics &amp; Multilingual Keywords ({subtopics.length})
                  </CardTitle>
                  <CardDescription>
                    Top TF-IDF terms per language within each event sub-cluster.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {subtopics.map((sub) => (
                    <div key={sub.id} className="rounded-lg border p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">Sub-topic {sub.id}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {sub.post_count} posts • {formatLanguageList(sub.languages)}
                          </span>
                        </div>
                        <Link
                          href={`/dataset?themeId=${encodeURIComponent(theme.id)}&subtopicId=${sub.id}`}
                          className="text-xs text-primary hover:underline"
                        >
                          View posts →
                        </Link>
                      </div>
                      <div className="space-y-1.5">
                        {sub.keywords.map((kw) => (
                          <div key={kw.lang} className="text-xs leading-relaxed">
                            <Badge variant="outline" className="mr-2 text-[10px]">
                              {formatLanguage(kw.lang).label}
                            </Badge>
                            <span dir="auto" className="text-muted-foreground">
                              {kw.terms.join(", ")}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Representative Messages ({examples.length})</CardTitle>
                <CardDescription>
                  Read original posts or translate non-English messages inline.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="all">
                  <TabsList className="mb-4">
                    <TabsTrigger value="all">All ({examples.length})</TabsTrigger>
                    <TabsTrigger value="top">Top Views ({topExamples.length})</TabsTrigger>
                    <TabsTrigger value="random">Random Sample ({randomExamples.length})</TabsTrigger>
                  </TabsList>
                  <TabsContent value="all">{renderExampleList(examples)}</TabsContent>
                  <TabsContent value="top">{renderExampleList(topExamples)}</TabsContent>
                  <TabsContent value="random">{renderExampleList(randomExamples)}</TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>

          {/* Right column: Coder Decision & Peer Comparison */}
          <div className="space-y-6 md:col-span-5 lg:col-span-4 md:sticky md:top-20 md:max-h-[calc(100vh-6rem)] md:overflow-y-auto md:p-1 md:-m-1">
            {user.role === "coder" && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Your Decision</CardTitle>
                  <CardDescription>
                    Accept the AI-suggested theme or reject it and propose your own theme name.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveReview} className="space-y-4">
                    <RadioGroup
                      value={decision}
                      onValueChange={(v) => setDecision(v as "accept" | "reject")}
                      className="grid grid-cols-1 gap-2.5"
                    >
                      <label
                        htmlFor="dec-accept"
                        className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                          decision === "accept" ? "border-emerald-600 bg-emerald-50/60" : "hover:bg-muted/40"
                        }`}
                      >
                        <RadioGroupItem value="accept" id="dec-accept" className="mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-sm font-medium">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            Accept AI Theme
                          </div>
                          <p className="text-xs text-muted-foreground">
                            The AI name accurately captures these posts.
                          </p>
                        </div>
                      </label>

                      <label
                        htmlFor="dec-reject"
                        className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                          decision === "reject" ? "border-amber-600 bg-amber-50/60" : "hover:bg-muted/40"
                        }`}
                      >
                        <RadioGroupItem value="reject" id="dec-reject" className="mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-sm font-medium">
                            <XCircle className="h-4 w-4 text-amber-600" />
                            Reject &amp; Propose Own Name
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Provide a better theme name based on the posts.
                          </p>
                        </div>
                      </label>
                    </RadioGroup>

                    {decision === "reject" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="ownName">Your Proposed Theme Name (required)</Label>
                        <Input
                          id="ownName"
                          value={ownName}
                          onChange={(e) => setOwnName(e.target.value)}
                          placeholder="Enter your proposed theme name..."
                          required
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="remarks">
                        {decision === "accept" ? "Remarks (optional)" : "Remarks / Reason (optional)"}
                      </Label>
                      <Textarea
                        id="remarks"
                        rows={3}
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder={
                          decision === "accept"
                            ? "Any notes on scope, edge cases, or definition..."
                            : "Why does the AI name not fit, and what should this theme cover?"
                        }
                      />
                    </div>

                    <Button type="submit" className="w-full" disabled={saving}>
                      {saving ? "Saving..." : "Save Review"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-1.5">
                    <Users className="h-4 w-4" />
                    Peer Reviews
                  </CardTitle>
                  <Badge variant="outline">
                    {coderReviewsCount} / {coderCount} coders
                  </Badge>
                </div>
                <CardDescription>
                  {canSeePeers
                    ? "All coders' decisions for this theme."
                    : "Unlocks automatically once all coders submit their review."}
                </CardDescription>
              </CardHeader>
              {canSeePeers && (
                <CardContent className="space-y-3">
                  {peerReviews.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No reviews submitted yet.</p>
                  ) : (
                    peerReviews.map((pr) => (
                      <div key={pr.coder_slot} className="rounded-md border p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">
                            {pr.coder_slot} ({pr.user_name})
                          </span>
                          <Badge variant={pr.decision === "accept" ? "secondary" : "outline"}>
                            {pr.decision === "accept" ? "Accepted" : "Rejected"}
                          </Badge>
                        </div>
                        {pr.own_name && <div className="font-medium text-foreground">{pr.own_name}</div>}
                        {pr.remarks && <p className="text-muted-foreground">{pr.remarks}</p>}
                      </div>
                    ))
                  )}
                </CardContent>
              )}
            </Card>

            {(user.role === "admin" || user.role === "pi") && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Final Agreed Theme</CardTitle>
                  <CardDescription>Set the adjudicated theme name and definition.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveFinal} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="finalName">Final Theme Name</Label>
                      <Input
                        id="finalName"
                        value={finalName}
                        onChange={(e) => setFinalName(e.target.value)}
                        placeholder={theme.ai_name}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="definition">Final Definition / Remarks</Label>
                      <Textarea
                        id="definition"
                        rows={2}
                        value={definition}
                        onChange={(e) => setDefinition(e.target.value)}
                        placeholder="Short definition for the codebook..."
                      />
                    </div>
                    <Separator />
                    <Button type="submit" variant="secondary" className="w-full" disabled={savingFinal}>
                      {savingFinal ? "Saving..." : "Save Final Consensus"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function ThemeDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl p-6">
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <ThemeReviewContent />
    </Suspense>
  );
}

