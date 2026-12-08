"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { signInWithPopup } from "firebase/auth";
import { ArrowRight, CheckCircle2, Clock, Lock, ShieldAlert, UploadCloud, XCircle } from "lucide-react";
import { AppShell, type AppUser } from "@/components/AppShell";
import { formatLanguageList } from "@/lib/languages";
import { getFirebaseAuth, googleProvider, isFirebaseClientConfigured } from "@/lib/firebase-client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";

interface ThemeRow {
  id: string;
  ai_name: string;
  post_count: number;
  subtopic_count: number;
  languages: string;
  final_name: string | null;
  my_decision: "accept" | "reject" | null;
  my_own_name: string | null;
  coder_review_count: number;
}

interface ThemeStats {
  totalThemes: number;
  reviewedCount: number;
  acceptedCount: number;
  rejectedCount: number;
  coderCount: number;
}

export default function HomePage() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [themes, setThemes] = useState<ThemeRow[]>([]);
  const [stats, setStats] = useState<ThemeStats | null>(null);
  const [loadingThemes, setLoadingThemes] = useState(false);

  const firebaseReady = isFirebaseClientConfigured();

  const loadThemes = useCallback(async () => {
    setLoadingThemes(true);
    try {
      const res = await fetch("/api/themes");
      if (res.ok) {
        const data = (await res.json()) as { themes: ThemeRow[]; stats: ThemeStats };
        setThemes(data.themes);
        setStats(data.stats);
      }
    } finally {
      setLoadingThemes(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AppUser | null }) => {
        setUser(data.user);
        setAuthChecked(true);
        if (data.user && data.user.role !== "pending") {
          loadThemes();
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadThemes]);

  async function handleGoogleLogin() {
    if (!firebaseReady) {
      toast.error("Add your Firebase config to .env.local first");
      return;
    }
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(getFirebaseAuth(), googleProvider);
      const idToken = await cred.user.getIdToken();

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as { user?: AppUser; error?: string };
      if (!res.ok || !data.user) {
        toast.error(data.error || "Sign in failed");
        return;
      }
      setUser(data.user);
      toast.success(`Signed in as ${data.user.name}`);
      if (data.user.role !== "pending") {
        loadThemes();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google Sign-In failed";
      toast.error(msg);
    } finally {
      setSigningIn(false);
    }
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Skeleton className="h-64 w-full max-w-md rounded-xl" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md shadow-sm">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2 text-primary mb-1">
              <Lock className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">HCI Lab • Firebase</span>
            </div>
            <CardTitle className="text-2xl">Theme Review</CardTitle>
            <CardDescription>
              Sign in with your Google account to review AI-suggested themes, translate multilingual posts, and cluster topics into human codes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!firebaseReady && (
              <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>Firebase Config Missing</AlertTitle>
                <AlertDescription className="text-xs">
                  Copy <code>.env.example</code> to <code>.env.local</code> and add your Firebase Web App and Admin SDK credentials, then restart the dev server.
                </AlertDescription>
              </Alert>
            )}

            <Button
              type="button"
              onClick={handleGoogleLogin}
              disabled={signingIn || !firebaseReady}
              className="w-full gap-2 h-11 text-base"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              {signingIn ? "Signing in with Google..." : "Continue with Google"}
            </Button>

            <p className="text-xs text-center text-muted-foreground">
              The first Google account to sign in becomes Admin. All other users must have their Gmail and role pre-approved by the Admin.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (user.role === "pending") {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg py-12">
          <Card>
            <CardHeader>
              <CardTitle>Waiting for Coder Slot Assignment</CardTitle>
              <CardDescription>
                You are signed in with Google as <strong>{user.email}</strong>.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>
                Ask your project Admin to assign your account to <strong>Coder 1</strong>, <strong>Coder 2</strong>, <strong>Coder 3</strong>, or <strong>Admin</strong> in the Admin Console.
              </p>
              <p>Once assigned, refresh this page to start reviewing themes.</p>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    );
  }

  const pct = stats && stats.totalThemes > 0 ? Math.round((stats.reviewedCount / stats.totalThemes) * 100) : 0;

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Theme Validation</h1>
            <p className="text-sm text-muted-foreground">
              Inspect each AI-generated theme, translate representative posts, and accept or propose your own theme name.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/dataset">Explore Full Dataset</Link>
            </Button>
            {user.role === "coder" ? (
              <Button asChild size="sm">
                <Link href="/codes">Group into Human Codes</Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href="/admin">
                  {user.role === "pi" ? "PI Overview & Export" : "Admin Console"}
                </Link>
              </Button>
            )}
          </div>
        </div>

        {!loadingThemes && themes.length === 0 && (
          <Alert>
            <UploadCloud className="h-4 w-4" />
            <AlertTitle>No themes uploaded yet</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Upload your themes JSON file and <code>consolidated_themes_corpus.parquet</code> in the Admin Console to begin.
              </span>
              {user.role === "admin" && (
                <Button asChild size="sm">
                  <Link href="/admin">Go to Admin Console</Link>
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {stats && stats.totalThemes > 0 && user.role === "coder" && (
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Your Progress</CardDescription>
                <CardTitle className="text-2xl">
                  {stats.reviewedCount} / {stats.totalThemes}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Progress value={pct} className="h-2" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Accepted AI Themes</CardDescription>
                <CardTitle className="text-2xl text-emerald-600">{stats.acceptedCount}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">AI name confirmed</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Proposed Own Name</CardDescription>
                <CardTitle className="text-2xl text-amber-600">{stats.rejectedCount}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Rejected &amp; renamed</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Pending Review</CardDescription>
                <CardTitle className="text-2xl">{stats.totalThemes - stats.reviewedCount}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Remaining themes</CardContent>
            </Card>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Themes ({themes.length})</CardTitle>
            <CardDescription>
              Select a theme to read its sub-topics, multilingual keywords, and representative Telegram posts.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loadingThemes ? (
              <div className="p-6 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">ID</TableHead>
                    <TableHead>AI-Suggested Theme</TableHead>
                    <TableHead className="text-right">Posts</TableHead>
                    <TableHead className="text-right">Sub-topics</TableHead>
                    <TableHead className="hidden md:table-cell">Top Languages</TableHead>
                    {user.role === "coder" && <TableHead>Your Decision</TableHead>}
                    <TableHead className="hidden sm:table-cell text-center">Team</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {themes.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <Badge variant={t.id === "NOISE" ? "outline" : "secondary"}>
                          {t.id === "NOISE" ? "NOISE" : `Theme ${t.id}`}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-md">
                        <div className="font-medium">{t.ai_name}</div>
                        {t.final_name && (
                          <div className="text-xs text-emerald-700 mt-0.5">
                            Final: {t.final_name}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {t.post_count.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{t.subtopic_count}</TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground max-w-[240px] truncate">
                        {formatLanguageList(t.languages) || "—"}
                      </TableCell>
                      {user.role === "coder" && (
                        <TableCell>
                          {t.my_decision === "accept" ? (
                            <div className="flex items-center gap-1.5 text-emerald-700 text-xs font-medium">
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              <span>Accepted</span>
                            </div>
                          ) : t.my_decision === "reject" ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5 text-amber-700 text-xs font-medium">
                                <XCircle className="h-4 w-4 shrink-0" />
                                <span>Own Name</span>
                              </div>
                              {t.my_own_name && (
                                <div className="text-xs text-muted-foreground truncate max-w-[180px]">
                                  {t.my_own_name}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                              <Clock className="h-3.5 w-3.5" />
                              <span>Pending</span>
                            </div>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="hidden sm:table-cell text-center text-xs text-muted-foreground">
                        {t.coder_review_count} / {stats?.coderCount ?? 3}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          asChild
                          size="sm"
                          variant={user.role !== "coder" || t.my_decision ? "outline" : "default"}
                        >
                          <Link href={`/themes/${encodeURIComponent(t.id)}`} className="gap-1">
                            {user.role !== "coder" ? "View" : t.my_decision ? "Edit" : "Review"}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
