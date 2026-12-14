"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Database, Download, FileJson, FileUp, Layers, Loader2, Trash2, UserPlus, Users } from "lucide-react";
import type { DimensionStats } from "@/lib/stats";
import { Progress } from "@/components/ui/progress";
import { AppShell, type AppUser } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

interface AdminUserRow {
  uid: string;
  email: string;
  name: string;
  role: "admin" | "pi" | "coder" | "pending";
  coderSlot: "coder1" | "coder2" | "coder3" | null;
}

interface AdminInviteRow {
  email: string;
  name?: string;
  role: "admin" | "pi" | "coder" | "pending";
  coderSlot: "coder1" | "coder2" | "coder3" | null;
  createdAt?: string;
  acceptedAt?: string;
}

interface AdminCoderSlot {
  slot: "coder1" | "coder2" | "coder3";
  label: string;
}

interface AdminTheme {
  id: string;
  ai_name: string;
  post_count: number;
  subtopic_count: number;
  final_name: string | null;
  definition: string | null;
}

interface AdminReview {
  theme_id: string;
  coder_slot: string;
  user_name: string;
  decision: "accept" | "reject";
  own_name: string;
  remarks: string;
}

interface AdminHumanCode {
  id: string;
  coder_slot: string;
  name: string;
  description: string;
}

interface AdminAssignment {
  coder_slot: string;
  item_type: string;
  item_id: string;
  code_id: string;
}

export default function AdminPage() {
  const router = useRouter();
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [invites, setInvites] = useState<AdminInviteRow[]>([]);
  const [coders, setCoders] = useState<AdminCoderSlot[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteSlot, setInviteSlot] = useState("coder1");
  const [inviting, setInviting] = useState(false);
  const [themes, setThemes] = useState<AdminTheme[]>([]);
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [humanCodes, setHumanCodes] = useState<AdminHumanCode[]>([]);
  const [codeAssignments, setCodeAssignments] = useState<AdminAssignment[]>([]);
  const [reliability, setReliability] = useState<DimensionStats | null>(null);
  const [stats, setStats] = useState<{
    totalThemes: number;
    totalPosts: number;
    totalRawPosts: number;
    totalTranslations: number;
    finalizedCount: number;
  } | null>(null);
  const [meta, setMeta] = useState<{
    jsonImportedAt: string | null;
    parquetImportedAt: string | null;
    rawImportedAt: string | null;
  } | null>(null);

  const [uploadingJson, setUploadingJson] = useState(false);
  const [uploadingPq, setUploadingPq] = useState(false);
  const [uploadingRaw, setUploadingRaw] = useState(false);

  const [editingTheme, setEditingTheme] = useState<AdminTheme | null>(null);
  const [finalName, setFinalName] = useState("");
  const [definition, setDefinition] = useState("");
  const [savingFinal, setSavingFinal] = useState(false);
  const [deletingScope, setDeletingScope] = useState<string | null>(null);
  const [opProgress, setOpProgress] = useState<{
    phase: string;
    done: number;
    total: number;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin");
      if (res.status === 401 || res.status === 403) {
        router.push("/");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          users: AdminUserRow[];
          invites: AdminInviteRow[];
          coders: AdminCoderSlot[];
          themes: AdminTheme[];
          reviews: AdminReview[];
          humanCodes: AdminHumanCode[];
          codeAssignments: AdminAssignment[];
          reliability: DimensionStats;
          stats: {
            totalThemes: number;
            totalPosts: number;
            totalRawPosts: number;
            totalTranslations: number;
            finalizedCount: number;
          };
          meta: {
            jsonImportedAt: string | null;
            parquetImportedAt: string | null;
            rawImportedAt: string | null;
          };
        };
        setUsers(data.users);
        setInvites(data.invites ?? []);
        setCoders(data.coders);
        setThemes(data.themes);
        setReviews(data.reviews);
        setHumanCodes(data.humanCodes);
        setCodeAssignments(data.codeAssignments);
        setReliability(data.reliability);
        setStats(data.stats);
        setMeta(data.meta);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AppUser | null }) => {
        if (!data.user || (data.user.role !== "admin" && data.user.role !== "pi")) {
          router.push("/");
          return;
        }
        setUser(data.user);
        loadData();
      });
  }, [router, loadData]);

  function parseRoleChoice(value: string): {
    role: "admin" | "pi" | "coder" | "pending";
    coderSlot: "coder1" | "coder2" | "coder3" | null;
  } {
    if (value === "admin") return { role: "admin", coderSlot: null };
    if (value === "pi") return { role: "pi", coderSlot: null };
    if (value === "pending") return { role: "pending", coderSlot: null };
    return { role: "coder", coderSlot: value as "coder1" | "coder2" | "coder3" };
  }

  async function handleAddInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const { role, coderSlot } = parseRoleChoice(inviteSlot);
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_invite",
          email: inviteEmail,
          name: inviteName,
          role,
          coderSlot,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(data.error || "Failed to add user");
        return;
      }
      toast.success(`Approved ${inviteEmail.trim().toLowerCase()}`);
      setInviteEmail("");
      setInviteName("");
      loadData();
    } finally {
      setInviting(false);
    }
  }

  async function handleRemoveInvite(email: string) {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove_invite", email }),
    });
    if (res.ok) {
      toast.success(`Removed invite for ${email}`);
      loadData();
    }
  }

  async function handleRemoveUser(uid: string, email: string) {
    if (!window.confirm(`Revoke access for ${email}? They will no longer be able to sign in.`)) {
      return;
    }
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove_user", uid }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok) {
      toast.error(data.error || "Failed to remove user");
      return;
    }
    toast.success(`Revoked access for ${email}`);
    loadData();
  }

  async function handleAssignSlot(uid: string, value: string) {
    const { role, coderSlot } = parseRoleChoice(value);

    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "assign_user", uid, role, coderSlot }),
    });
    if (!res.ok) {
      toast.error("Failed to update user assignment");
      return;
    }
    toast.success("User role updated");
    loadData();
  }

  async function readProgressStream(res: Response) {
    if (!res.body) return null;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalPayload: Record<string, unknown> | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const evt = JSON.parse(line) as Record<string, unknown>;
        if (evt.type === "progress") {
          setOpProgress({
            phase: String(evt.phase ?? "Working..."),
            done: Number(evt.done ?? 0),
            total: Math.max(1, Number(evt.total ?? 1)),
          });
        } else if (evt.type === "error") {
          throw new Error(String(evt.error ?? "Operation failed"));
        } else if (evt.type === "done") {
          finalPayload = evt;
        }
      }
    }
    return finalPayload;
  }

  async function handleUpload(type: "json" | "parquet" | "raw", file: File | undefined) {
    if (!file) return;
    const setBusy =
      type === "json" ? setUploadingJson : type === "parquet" ? setUploadingPq : setUploadingRaw;
    setBusy(true);
    setOpProgress({
      phase: `Uploading ${file.name} to server...`,
      done: 0,
      total: 1,
    });
    try {
      const fd = new FormData();
      fd.append("type", type);
      fd.append("file", file);
      const res = await fetch("/api/admin?stream=1", { method: "POST", body: fd });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        toast.error(errData.error || "Upload failed");
        return;
      }
      const data = await readProgressStream(res);
      if (type === "json") {
        toast.success(`Imported ${data?.themes ?? 0} themes into Firestore`);
      } else if (type === "raw") {
        toast.success(`Imported ${Number(data?.posts ?? 0).toLocaleString()} raw dataset rows into Firestore`);
      } else {
        toast.success(`Imported ${Number(data?.posts ?? 0).toLocaleString()} posts into Firestore`);
      }
      loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      setOpProgress(null);
    }
  }

  async function handleDeleteData(
    scope: "themes" | "posts" | "raw" | "reviews" | "translations" | "all",
    label: string
  ) {
    if (!window.confirm(`Are you sure you want to permanently delete ${label} from Firestore?`)) {
      return;
    }
    setDeletingScope(scope);
    setOpProgress({
      phase: `Preparing to delete ${label}...`,
      done: 0,
      total: 1,
    });
    try {
      const res = await fetch("/api/admin?stream=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_data", scope }),
      });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        toast.error(errData.error || "Delete failed");
        return;
      }
      const data = await readProgressStream(res);
      toast.success(`Deleted ${Number(data?.deleted ?? 0).toLocaleString()} records (${label})`);
      loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingScope(null);
      setOpProgress(null);
    }
  }

  async function handleSaveFinal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTheme || !finalName.trim()) return;
    setSavingFinal(true);
    try {
      const res = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          themeId: editingTheme.id,
          action: "final",
          finalName,
          definition,
        }),
      });
      if (!res.ok) {
        toast.error("Failed to save final consensus");
        return;
      }
      toast.success("Final agreed theme updated");
      setEditingTheme(null);
      loadData();
    } finally {
      setSavingFinal(false);
    }
  }

  if (!user || loading) {
    return (
      <div className="mx-auto max-w-7xl p-6">
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Admin Console</h1>
            <p className="text-sm text-muted-foreground">
              Assign Google-signed-in users to the 3 coder runs, upload themes JSON and parquet corpus, and export results.
            </p>
          </div>
          <Button asChild className="gap-1.5">
            <a href="/api/admin?export=xlsx">
              <Download className="h-4 w-4" />
              Export Review Workbook (.xlsx)
            </a>
          </Button>
        </div>

        {opProgress && (
          <Card className="border-primary/40 bg-primary/5">
            <CardContent className="py-4 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2 font-medium">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>{opProgress.phase}</span>
                </div>
                <span className="tabular-nums text-xs text-muted-foreground">
                  {opProgress.done.toLocaleString()} / {opProgress.total.toLocaleString()} (
                  {Math.round((opProgress.done / Math.max(1, opProgress.total)) * 100)}%)
                </span>
              </div>
              <Progress
                value={Math.round((opProgress.done / Math.max(1, opProgress.total)) * 100)}
                className="h-2.5"
              />
            </CardContent>
          </Card>
        )}

        {stats && (
          <div className="grid gap-4 sm:grid-cols-5">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Themes in Firestore</CardDescription>
                <CardTitle className="text-2xl">{stats.totalThemes}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {stats.finalizedCount} finalized
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Consolidated Posts</CardDescription>
                <CardTitle className="text-2xl">{stats.totalPosts.toLocaleString()}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">From corpus parquet</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Raw Dataset Posts</CardDescription>
                <CardTitle className="text-2xl">{stats.totalRawPosts.toLocaleString()}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Unfiltered raw dataset</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Human Codes Created</CardDescription>
                <CardTitle className="text-2xl">{humanCodes.length}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Across all coder runs</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Firestore Translations</CardDescription>
                <CardTitle className="text-2xl">{stats.totalTranslations}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Cached permanently</CardContent>
            </Card>
          </div>
        )}

        {user.role === "admin" && (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileJson className="h-4 w-4" />
                    Upload Themes JSON (.json)
                  </CardTitle>
                  <CardDescription>
                    Last imported: {meta?.jsonImportedAt ? new Date(meta.jsonImportedAt).toLocaleString() : "—"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted/50">
                    <FileUp className="h-4 w-4" />
                    <span>{uploadingJson ? "Importing JSON..." : "Choose .json file"}</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      disabled={uploadingJson}
                      onChange={(e) => handleUpload("json", e.target.files?.[0])}
                    />
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive gap-1.5"
                    disabled={deletingScope !== null}
                    onClick={() => handleDeleteData("themes", "all themes")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deletingScope === "themes" ? "Deleting..." : "Delete Themes"}
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Layers className="h-4 w-4" />
                    Upload Consolidated Corpus (.parquet)
                  </CardTitle>
                  <CardDescription>
                    Last imported: {meta?.parquetImportedAt ? new Date(meta.parquetImportedAt).toLocaleString() : "—"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted/50">
                    <FileUp className="h-4 w-4" />
                    <span>{uploadingPq ? "Importing parquet..." : "Choose .parquet file"}</span>
                    <input
                      type="file"
                      accept=".parquet"
                      className="hidden"
                      disabled={uploadingPq}
                      onChange={(e) => handleUpload("parquet", e.target.files?.[0])}
                    />
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive gap-1.5"
                    disabled={deletingScope !== null}
                    onClick={() => handleDeleteData("posts", "all corpus posts")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deletingScope === "posts" ? "Deleting..." : "Delete Corpus Posts"}
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Database className="h-4 w-4" />
                    Upload Raw Dataset (.parquet / .csv / .json)
                  </CardTitle>
                  <CardDescription>
                    Last imported: {meta?.rawImportedAt ? new Date(meta.rawImportedAt).toLocaleString() : "—"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted/50">
                    <FileUp className="h-4 w-4" />
                    <span>{uploadingRaw ? "Importing raw..." : "Choose raw file"}</span>
                    <input
                      type="file"
                      accept=".parquet,.csv,.json,.xlsx,.xls"
                      className="hidden"
                      disabled={uploadingRaw}
                      onChange={(e) => handleUpload("raw", e.target.files?.[0])}
                    />
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive gap-1.5"
                    disabled={deletingScope !== null}
                    onClick={() => handleDeleteData("raw", "all raw dataset posts")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deletingScope === "raw" ? "Deleting..." : "Delete Raw Dataset"}
                  </Button>
                </CardContent>
              </Card>
            </div>

            <Card className="border-destructive/40">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2 text-destructive">
                  <Trash2 className="h-4 w-4" />
                  Reset / Delete Firestore Data
                </CardTitle>
                <CardDescription>
                  Clear coder reviews, translation cache, or reset the entire dataset before a fresh run.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deletingScope !== null}
                  onClick={() => handleDeleteData("reviews", "all coder reviews & human codes")}
                >
                  {deletingScope === "reviews" ? "Deleting..." : "Delete Reviews & Human Codes"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deletingScope !== null}
                  onClick={() => handleDeleteData("translations", "cached translations")}
                >
                  {deletingScope === "translations" ? "Deleting..." : "Delete Translation Cache"}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deletingScope !== null}
                  onClick={() => handleDeleteData("all", "ALL themes, posts, reviews, codes, and translations")}
                >
                  {deletingScope === "all" ? "Deleting All..." : "Delete All Data"}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <UserPlus className="h-4 w-4" />
                  User Management &amp; Gmail Allowlist
                </CardTitle>
                <CardDescription>
                  Add a team member&apos;s Gmail and role before they sign in. Unlisted emails cannot access the app.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <form onSubmit={handleAddInvite} className="grid gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="space-y-1.5 sm:col-span-5">
                    <Label htmlFor="inviteEmail">Google Email</Label>
                    <Input
                      id="inviteEmail"
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="colleague@gmail.com"
                      required
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-3">
                    <Label htmlFor="inviteName">Name (optional)</Label>
                    <Input
                      id="inviteName"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="Dr. Smith"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Role / Slot</Label>
                    <Select value={inviteSlot} onValueChange={setInviteSlot}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="coder1">Coder 1</SelectItem>
                        <SelectItem value="coder2">Coder 2</SelectItem>
                        <SelectItem value="coder3">Coder 3</SelectItem>
                        <SelectItem value="pi">Principal Investigator</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" className="w-full" disabled={inviting}>
                      {inviting ? "Adding..." : "Approve Email"}
                    </Button>
                  </div>
                </form>

                {invites.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Pre-approved Emails ({invites.length})
                    </div>
                    <div className="rounded-md border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Email</TableHead>
                            <TableHead>Name</TableHead>
                            <TableHead>Role / Slot</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Remove</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {invites.map((inv) => {
                            const roleLabel =
                              inv.role === "admin"
                                ? "Admin"
                                : inv.role === "pi"
                                ? "Principal Investigator"
                                : inv.coderSlot
                                ? inv.coderSlot.replace("coder", "Coder ")
                                : "Coder";
                            return (
                              <TableRow key={inv.email}>
                                <TableCell className="font-medium text-sm">{inv.email}</TableCell>
                                <TableCell className="text-sm text-muted-foreground">
                                  {inv.name || "—"}
                                </TableCell>
                                <TableCell>
                                  <Badge variant="secondary">{roleLabel}</Badge>
                                </TableCell>
                                <TableCell>
                                  <Badge variant={inv.acceptedAt ? "default" : "outline"}>
                                    {inv.acceptedAt ? "Signed in" : "Invited"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                    onClick={() => handleRemoveInvite(inv.email)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    Active Signed-in Accounts ({users.length})
                  </div>
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Google Email</TableHead>
                          <TableHead>Current Role</TableHead>
                          <TableHead className="w-56 text-right">Change Role</TableHead>
                          <TableHead className="w-20 text-right">Revoke</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {users.map((u) => {
                          const val =
                            u.role === "admin"
                              ? "admin"
                              : u.role === "pi"
                              ? "pi"
                              : u.role === "coder" && u.coderSlot
                              ? u.coderSlot
                              : "pending";
                          const badgeText =
                            val === "admin"
                              ? "Admin"
                              : val === "pi"
                              ? "Principal Investigator"
                              : val === "pending"
                              ? "Pending"
                              : val.replace("coder", "Coder ");
                          return (
                            <TableRow key={u.uid}>
                              <TableCell className="font-medium">{u.name}</TableCell>
                              <TableCell className="text-sm text-muted-foreground">{u.email}</TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    u.role === "admin"
                                      ? "default"
                                      : u.role === "pi" || u.role === "coder"
                                      ? "secondary"
                                      : "outline"
                                  }
                                >
                                  {badgeText}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <Select value={val} onValueChange={(v) => handleAssignSlot(u.uid, v)}>
                                  <SelectTrigger className="w-48 ml-auto">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="coder1">Coder 1</SelectItem>
                                    <SelectItem value="coder2">Coder 2</SelectItem>
                                    <SelectItem value="coder3">Coder 3</SelectItem>
                                    <SelectItem value="pi">Principal Investigator</SelectItem>
                                    <SelectItem value="admin">Admin</SelectItem>
                                    <SelectItem value="pending">Pending</SelectItem>
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                  disabled={u.uid === user.uid}
                                  onClick={() => handleRemoveUser(u.uid, u.email)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {reliability && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <BarChart3 className="h-4 w-4" />
                    Inter-Rater Reliability (Accept vs. Reject)
                  </CardTitle>
                  <CardDescription>
                    Pairwise Cohen&apos;s κ and multi-coder agreement across Coder 1, Coder 2, and Coder 3.
                  </CardDescription>
                </div>
                {reliability.prevalenceWarning && (
                  <Badge variant="outline" className="text-amber-700 border-amber-400">
                    High prevalence ({Math.round((reliability.dominantCodeProportion ?? 0) * 100)}%) — Gwet&apos;s AC1 recommended
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground">Light&apos;s Mean Cohen&apos;s κ</div>
                  <div className="text-xl font-semibold tabular-nums mt-0.5">
                    {reliability.lightsMeanKappa !== null ? reliability.lightsMeanKappa.toFixed(3) : "—"}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground">Fleiss&apos; κ</div>
                  <div className="text-xl font-semibold tabular-nums mt-0.5">
                    {reliability.fleissKappa !== null ? reliability.fleissKappa.toFixed(3) : "—"}
                  </div>
                  {reliability.fleissCI.low !== null && reliability.fleissCI.high !== null && (
                    <div className="text-[11px] text-muted-foreground">
                      95% CI [{reliability.fleissCI.low.toFixed(2)}, {reliability.fleissCI.high.toFixed(2)}]
                    </div>
                  )}
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground">Krippendorff&apos;s α</div>
                  <div className="text-xl font-semibold tabular-nums mt-0.5">
                    {reliability.krippendorffAlpha !== null ? reliability.krippendorffAlpha.toFixed(3) : "—"}
                  </div>
                  {reliability.alphaCI.low !== null && reliability.alphaCI.high !== null && (
                    <div className="text-[11px] text-muted-foreground">
                      95% CI [{reliability.alphaCI.low.toFixed(2)}, {reliability.alphaCI.high.toFixed(2)}]
                    </div>
                  )}
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground">Gwet&apos;s AC1</div>
                  <div className="text-xl font-semibold tabular-nums mt-0.5">
                    {reliability.gwetAC1 !== null ? reliability.gwetAC1.toFixed(3) : "—"}
                  </div>
                  {reliability.ac1CI.low !== null && reliability.ac1CI.high !== null && (
                    <div className="text-[11px] text-muted-foreground">
                      95% CI [{reliability.ac1CI.low.toFixed(2)}, {reliability.ac1CI.high.toFixed(2)}]
                    </div>
                  )}
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground">Exact Agreement</div>
                  <div className="text-xl font-semibold tabular-nums mt-0.5">
                    {reliability.percentAgreement !== null
                      ? `${(reliability.percentAgreement * 100).toFixed(1)}%`
                      : "—"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Across {reliability.nPosts} themes
                  </div>
                </div>
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Coder Pair</TableHead>
                      <TableHead className="text-right">Themes Compared</TableHead>
                      <TableHead className="text-right">Cohen&apos;s κ</TableHead>
                      <TableHead className="text-right">% Agreement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reliability.pairwise.map((pair) => (
                      <TableRow key={`${pair.coderAId}-${pair.coderBId}`}>
                        <TableCell className="font-medium">
                          {pair.coderAName} vs {pair.coderBName}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{pair.nPosts}</TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {pair.cohensKappa !== null ? pair.cohensKappa.toFixed(3) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {pair.percentAgreement !== null
                            ? `${(pair.percentAgreement * 100).toFixed(1)}%`
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Coder Comparison &amp; Final Consensus</CardTitle>
            <CardDescription>
              Compare each coder run&apos;s Accept/Reject decision and set the final agreed theme name.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24">Theme</TableHead>
                  <TableHead>AI Name</TableHead>
                  {coders.map((c) => (
                    <TableHead key={c.slot}>{c.label}</TableHead>
                  ))}
                  <TableHead>Final Agreed Name</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {themes.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <Link href={`/themes/${encodeURIComponent(t.id)}`}>
                        <Badge variant={t.id === "NOISE" ? "outline" : "secondary"}>
                          {t.id === "NOISE" ? "NOISE" : `Theme ${t.id}`}
                        </Badge>
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[220px] text-xs font-medium">{t.ai_name}</TableCell>
                    {coders.map((c) => {
                      const r = reviews.find((rev) => rev.theme_id === t.id && rev.coder_slot === c.slot);
                      if (!r) {
                        return (
                          <TableCell key={c.slot} className="text-xs text-muted-foreground">
                            —
                          </TableCell>
                        );
                      }
                      return (
                        <TableCell key={c.slot} className="max-w-[200px] text-xs space-y-1">
                          <Badge variant={r.decision === "accept" ? "secondary" : "outline"}>
                            {r.decision === "accept" ? "Accept" : "Reject"}
                          </Badge>
                          {r.own_name && <div className="font-medium">{r.own_name}</div>}
                          {r.remarks && <div className="text-muted-foreground line-clamp-2">{r.remarks}</div>}
                        </TableCell>
                      );
                    })}
                    <TableCell className="max-w-[220px] text-xs">
                      {t.final_name ? (
                        <div className="space-y-0.5">
                          <div className="font-medium text-emerald-700">{t.final_name}</div>
                          {t.definition && <div className="text-muted-foreground">{t.definition}</div>}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Not set</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingTheme(t);
                          setFinalName(t.final_name ?? t.ai_name);
                          setDefinition(t.definition ?? "");
                        }}
                      >
                        Set Final
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Coder Human Codes (Main Topics)</CardTitle>
            <CardDescription>How each coder run clustered themes and sub-topics into main topics.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {humanCodes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No human codes created yet.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {humanCodes.map((hc) => {
                  const items = codeAssignments.filter((a) => a.code_id === hc.id);
                  return (
                    <div key={hc.id} className="rounded-lg border p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-sm">{hc.name}</span>
                        <Badge variant="outline">{hc.coder_slot}</Badge>
                      </div>
                      {hc.description && <p className="text-xs text-muted-foreground">{hc.description}</p>}
                      <div className="flex flex-wrap gap-1">
                        {items.length === 0 ? (
                          <span className="text-xs text-muted-foreground">No items assigned</span>
                        ) : (
                          items.map((it) => (
                            <Badge key={`${it.item_type}:${it.item_id}`} variant="secondary" className="text-[11px]">
                              {it.item_type}:{it.item_id}
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(editingTheme)} onOpenChange={(open) => !open && setEditingTheme(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Final Agreed Theme ({editingTheme?.id === "NOISE" ? "NOISE" : `Theme ${editingTheme?.id}`})
            </DialogTitle>
            <DialogDescription>AI suggestion: {editingTheme?.ai_name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveFinal} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="modalFinalName">Final Theme Name</Label>
              <Input
                id="modalFinalName"
                value={finalName}
                onChange={(e) => setFinalName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="modalDef">Final Definition / Remarks</Label>
              <Textarea
                id="modalDef"
                rows={3}
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingTheme(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingFinal}>
                {savingFinal ? "Saving..." : "Save Final"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
