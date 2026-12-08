"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, Forward, Search, X } from "lucide-react";
import { AppShell, type AppUser } from "@/components/AppShell";
import { TranslateButton } from "@/components/TranslateButton";
import { formatLanguage } from "@/lib/languages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

interface PostRow {
  id: string;
  theme_id: string;
  theme_name: string | null;
  subtopic_id: number;
  channel: string;
  date: string;
  lang: string;
  views: number;
  forwards: number;
  followers: number;
  text: string;
}

interface LangOption {
  lang: string;
  count: number;
}

interface ThemeOption {
  id: string;
  ai_name: string;
  post_count: number;
}

function DatasetExplorerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [user, setUser] = useState<AppUser | null>(null);
  const [themeId, setThemeId] = useState(searchParams.get("themeId") || "all");
  const [subtopicId, setSubtopicId] = useState(searchParams.get("subtopicId") || "");
  const [lang, setLang] = useState("all");
  const [sort, setSort] = useState("views");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);

  const [posts, setPosts] = useState<PostRow[]>([]);
  const [total, setTotal] = useState(0);
  const [languages, setLanguages] = useState<LangOption[]>([]);
  const [themes, setThemes] = useState<ThemeOption[]>([]);
  const [loading, setLoading] = useState(true);

  const pageSize = 25;

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (themeId !== "all") params.set("themeId", themeId);
      if (subtopicId) params.set("subtopicId", subtopicId);
      if (lang !== "all") params.set("lang", lang);
      if (appliedQuery) params.set("q", appliedQuery);
      params.set("sort", sort);
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      const res = await fetch(`/api/posts?${params.toString()}`);
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          posts: PostRow[];
          total: number;
          languages: LangOption[];
          themes: ThemeOption[];
        };
        setPosts(data.posts);
        setTotal(data.total);
        setLanguages(data.languages);
        setThemes(data.themes);
      }
    } finally {
      setLoading(false);
    }
  }, [themeId, subtopicId, lang, appliedQuery, sort, page, router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AppUser | null }) => {
        if (!data.user) {
          router.push("/");
          return;
        }
        setUser(data.user);
      });
  }, [router]);

  useEffect(() => {
    if (user) {
      loadPosts();
    }
  }, [user, loadPosts]);

  if (!user) {
    return (
      <div className="mx-auto max-w-7xl p-6">
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Multilingual Dataset Explorer</h1>
          <p className="text-sm text-muted-foreground">
            Browse, search, and translate all {total.toLocaleString()} matching posts from the consolidated corpus.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">Filters</CardTitle>
            <CardDescription>Filter by AI theme, language, or keyword across channels and messages.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                setAppliedQuery(query.trim());
              }}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search message text or channel name..."
                  className="pl-9"
                />
              </div>
              <Button type="submit">Search</Button>
            </form>

            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                value={themeId}
                onValueChange={(v) => {
                  setThemeId(v);
                  setSubtopicId("");
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All themes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Themes</SelectItem>
                  {themes.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.id === "NOISE" ? "NOISE" : `Theme ${t.id}`} — {t.ai_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={lang}
                onValueChange={(v) => {
                  setLang(v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All languages" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Languages ({languages.length})</SelectItem>
                  {languages.map((l) => (
                    <SelectItem key={l.lang} value={l.lang}>
                      {formatLanguage(l.lang).label} ({l.count.toLocaleString()})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={sort}
                onValueChange={(v) => {
                  setSort(v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="views">Most Viewed</SelectItem>
                  <SelectItem value="forwards">Most Forwarded</SelectItem>
                  <SelectItem value="date">Newest First</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(subtopicId || appliedQuery) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {subtopicId && (
                  <Badge variant="secondary" className="gap-1">
                    Sub-topic {subtopicId}
                    <button
                      type="button"
                      onClick={() => {
                        setSubtopicId("");
                        setPage(1);
                      }}
                      className="ml-1 hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {appliedQuery && (
                  <Badge variant="secondary" className="gap-1">
                    Query: &ldquo;{appliedQuery}&rdquo;
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setAppliedQuery("");
                        setPage(1);
                      }}
                      className="ml-1 hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : posts.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No posts match your current filters.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {posts.map((post) => (
              <Card key={post.id}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {post.theme_id === "NOISE" ? "NOISE" : `Theme ${post.theme_id}`}
                      </Badge>
                      {post.subtopic_id !== -1 && (
                        <Badge variant="outline">Sub-topic {post.subtopic_id}</Badge>
                      )}
                      {post.lang && (
                        <Badge variant="outline">
                          {formatLanguage(post.lang).label}
                        </Badge>
                      )}
                      <span className="font-medium text-foreground">{post.channel || "Unknown channel"}</span>
                      <span>{post.date}</span>
                    </div>

                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" />
                        {post.views.toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Forward className="h-3.5 w-3.5" />
                        {post.forwards.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {post.text}
                  </p>

                  <TranslateButton text={post.text} lang={post.lang} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between border-t pt-4">
          <div className="text-sm text-muted-foreground">
            Page {page} of {totalPages} ({total.toLocaleString()} posts)
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4 mr-1" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function DatasetPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl p-6">
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <DatasetExplorerContent />
    </Suspense>
  );
}

