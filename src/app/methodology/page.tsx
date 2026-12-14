"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ExternalLink, Layers, Sparkles, Users } from "lucide-react";
import { AppShell, type AppUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function MethodologyPage() {
  const router = useRouter();
  const [user, setUser] = useState<AppUser | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AppUser | null }) => {
        if (!data.user || data.user.role === "pending") {
          router.push("/");
          return;
        }
        setUser(data.user);
      });
  }, [router]);

  if (!user) {
    return (
      <div className="mx-auto max-w-7xl p-6">
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Methodology</h1>
            <p className="text-sm text-muted-foreground">
              How public Telegram messages are collected, cleaned, clustered, and drafted into the AI-suggested themes you are reviewing.
            </p>
          </div>
          <Button asChild size="sm" className="gap-1.5">
            <Link href="/">
              Start Reviewing Themes
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        {/* Visual Pipeline Diagram */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Mixed-Methods Pipeline Overview</CardTitle>
                <CardDescription>
                  End-to-end workflow from DataForTransparency collection to human consensus.
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <a href="/methodology_pipeline.svg" target="_blank" rel="noreferrer">
                  Open Full-Size Diagram
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/methodology_pipeline.svg"
                alt="Overview of the mixed-methods methodology pipeline"
                className="w-full h-auto block"
              />
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Overview of the pipeline: (1) keyword-based collection of public Telegram posts through DataForTransparency; (2) deduplication, privacy filtering, language audit, and boilerplate/relevance review; (3) multilingual BGE-M3 embeddings reduced with UMAP and clustered with HDBSCAN into event-level clusters; (4) per-language c-TF-IDF topic characterization; (5) Ward hierarchical consolidation into macro themes, LLM-assisted theme drafting, and independent coding by three researchers to reach consensus.
            </p>
          </CardContent>
        </Card>

        {/* Tabbed Easy-to-Read Breakdown */}
        <Tabs defaultValue="coder-guide" className="space-y-4">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="coder-guide">Overview for Coders</TabsTrigger>
            <TabsTrigger value="collection">Data Collection &amp; Cleaning</TabsTrigger>
            <TabsTrigger value="clustering">Embeddings &amp; Clustering</TabsTrigger>
            <TabsTrigger value="coding">Macro Themes &amp; AI Drafting</TabsTrigger>
          </TabsList>

          {/* TAB 1: PLAIN ENGLISH FOR CODERS */}
          <TabsContent value="coder-guide" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Layers className="h-4 w-4 text-primary" />
                    Why are there Sub-topics &amp; Noise?
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <p>
                    The clustering algorithm first groups cleaned posts into specific <strong>event-level sub-clusters</strong> and leaves outlier posts unclustered as <strong>NOISE</strong>.
                  </p>
                  <p>
                    Those granular sub-clusters are then consolidated into broader <strong>macro themes</strong> so human coders can review them tractably.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Why these Sample Posts?
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <p>
                    For each theme, both the LLM and human coders inspect two complementary sets of representative posts:
                  </p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Top posts by views</strong> from each sub-cluster (ensures every sub-topic is represented).</li>
                    <li><strong>Randomly sampled posts</strong> from across the theme (reduces bias toward viral content).</li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    Your Role as a Coder
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <p>
                    Each AI theme name is only an initial draft. For every theme:
                  </p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Inspect the sub-topics, multilingual keywords, and sample posts (using <strong>Translate to English</strong> where needed).</li>
                    <li><strong>Accept</strong> the AI theme or <strong>Reject &amp; Propose Own Name</strong>.</li>
                    <li>Group themes or sub-topics into your own <strong>Human Codes</strong>.</li>
                  </ul>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 2: COLLECTION & CLEANING */}
          <TabsContent value="collection" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Data Collection (DataForTransparency)</CardTitle>
                  <CardDescription>Snowball crawl + curated deepfake keyword corpus</CardDescription>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <p>
                    Public Telegram posts were collected using the DataForTransparency platform via a snowball approach and a curated keyword corpus covering deepfakes, synthetic media, tools, and detectors.
                  </p>
                  <p>
                    Exploratory data analysis (LangDetect + Sweetviz) confirmed a multilingual corpus spanning English, German, Russian, Italian, and other languages, along with channel metadata, views, forwards, and follower counts.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Preprocessing &amp; Noise Reduction</CardTitle>
                  <CardDescription>Preparing clean, on-topic posts for embedding</CardDescription>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <ul className="list-disc pl-4 space-y-1.5">
                    <li><strong>Deduplication:</strong> Removed exact duplicates and near-duplicates using character/word n-gram TF-IDF cosine similarity.</li>
                    <li><strong>Privacy &amp; Noise Filtering:</strong> Stripped URLs, bot <code>/start</code> commands, and individual <code>@usernames</code>.</li>
                    <li><strong>Language Audit:</strong> Cross-checked initial language labels with Lingua and dropped mismatched posts.</li>
                    <li><strong>Boilerplate &amp; Relevance Review:</strong> Removed recurring boilerplate prefixes and off-topic posts so outlier channels do not dominate the embedding space.</li>
                  </ul>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: EMBEDDINGS & CLUSTERING */}
          <TabsContent value="clustering" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Multilingual Embeddings &amp; Clustering</CardTitle>
                  <CardDescription>BGE-M3 + UMAP + HDBSCAN</CardDescription>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <p>
                    <strong>Encoder Selection:</strong> We compared <strong>BGE-M3</strong> and <strong>LaBSE</strong> on the same clustering pipeline and selected <strong>BGE-M3</strong> because it produced more coherent clusters with a lower unclustered noise share.
                  </p>
                  <p>
                    <strong>Two-Stage Clustering:</strong> L2-normalized BGE-M3 vectors were reduced with <strong>UMAP</strong> (cosine metric) and clustered with <strong>HDBSCAN</strong> (Euclidean distance on the manifold), with parameters chosen via sensitivity grids evaluating noise share, stability, ARI, and NMI.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Per-Language Topic Characterization</CardTitle>
                  <CardDescription>Language-sliced c-TF-IDF keyword extraction</CardDescription>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
                  <p>
                    Because clusters contain multiple languages, extracting keywords across the whole cluster at once biases results toward dominant languages.
                  </p>
                  <p>
                    Instead, each cluster is split by language, cleaned with language-specific stopwords (<code>stopwordsiso</code>), and scored with <strong>per-language class-based TF-IDF (c-TF-IDF)</strong> to surface the defining keywords for each language slice.
                  </p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: MACRO THEMES & QUALITATIVE CODING */}
          <TabsContent value="coding" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Macro Theme Consolidation &amp; Qualitative Coding</CardTitle>
                <CardDescription>Hierarchical clustering, LLM drafting, and 3-coder consensus</CardDescription>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground space-y-3 leading-relaxed">
                <p>
                  <strong>1. Hierarchical Consolidation:</strong> Event-level cluster centroids (unit-normalized) were grouped using <strong>Ward linkage agglomerative clustering</strong>, evaluating candidate cuts using post-level cosine Silhouette Score and merge-height gaps to form tractable macro themes.
                </p>
                <p>
                  <strong>2. LLM-Assisted Theme Drafting:</strong> Using <strong>Gemini</strong>, each macro theme was drafted from its constituent sub-clusters, per-language keywords, top-viewed posts per sub-cluster, and a random sample of posts across the theme.
                </p>
                <p>
                  <strong>3. Independent Human Coding &amp; Consensus:</strong> Three coders independently review each AI-suggested theme in this platform (accepting, rejecting with a proposed name, and grouping into Human Codes) while blinded to peers. Once all three submit, peer reviews unlock for team discussion and final adjudication.
                </p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
