"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderPlus, Trash2, X } from "lucide-react";
import { AppShell, type AppUser } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

interface HumanCode {
  id: string;
  name: string;
  description: string;
}

interface Assignment {
  item_type: "theme" | "subtopic";
  item_id: string;
  code_id: string;
}

interface ThemeItem {
  id: string;
  ai_name: string;
  post_count: number;
  subtopic_count: number;
  decision: "accept" | "reject" | null;
  own_name: string | null;
}

interface SubtopicItem {
  id: number;
  theme_id: string;
  post_count: number;
  languages: string;
  keywords: Array<{ lang: string; terms: string[] }>;
}

export default function HumanCodesPage() {
  const router = useRouter();
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  const [codes, setCodes] = useState<HumanCode[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [themes, setThemes] = useState<ThemeItem[]>([]);
  const [subtopics, setSubtopics] = useState<SubtopicItem[]>([]);

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/codes");
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          codes: HumanCode[];
          assignments: Assignment[];
          themes: ThemeItem[];
          subtopics: SubtopicItem[];
        };
        setCodes(data.codes);
        setAssignments(data.assignments);
        setThemes(data.themes);
        setSubtopics(data.subtopics);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AppUser | null }) => {
        if (!data.user) {
          router.push("/");
          return;
        }
        setUser(data.user);
        loadData();
      });
  }, [router, loadData]);

  async function handleCreateCode(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_code",
          name: newName,
          description: newDesc,
        }),
      });
      if (!res.ok) {
        toast.error("Failed to create human code");
        return;
      }
      setNewName("");
      setNewDesc("");
      toast.success("Main topic created");
      loadData();
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteCode(id: string) {
    const res = await fetch("/api/codes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_code", id }),
    });
    if (res.ok) {
      toast.success("Main topic deleted");
      loadData();
    }
  }

  async function handleAssign(itemType: "theme" | "subtopic", itemId: string, codeValue: string) {
    if (codeValue === "unassigned") {
      await fetch("/api/codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unassign", itemType, itemId }),
      });
      loadData();
      return;
    }
    const res = await fetch("/api/codes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign",
        itemType,
        itemId,
        codeId: codeValue,
      }),
    });
    if (res.ok) {
      loadData();
    }
  }

  if (!user || loading) {
    return (
      <div className="mx-auto max-w-7xl p-6">
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  function getAssignedCodeId(itemType: "theme" | "subtopic", itemId: string): string {
    const found = assignments.find((a) => a.item_type === itemType && a.item_id === itemId);
    return found ? String(found.code_id) : "unassigned";
  }

  function labelForItem(itemType: "theme" | "subtopic", itemId: string): string {
    if (itemType === "theme") {
      const t = themes.find((x) => x.id === itemId);
      const display = t?.decision === "reject" && t.own_name ? t.own_name : t?.ai_name;
      return `${itemId === "NOISE" ? "NOISE" : `Theme ${itemId}`}: ${display ?? ""}`;
    }
    const s = subtopics.find((x) => String(x.id) === itemId);
    return `Sub-topic ${itemId} (Theme ${s?.theme_id ?? "?"})`;
  }

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Human Codes (Main Topics)</h1>
          <p className="text-sm text-muted-foreground">
            Create your own high-level main topics and manually cluster validated themes or sub-topics under them.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left 5 cols: Create & Manage Main Topics */}
          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <FolderPlus className="h-4 w-4" />
                  Create Main Topic
                </CardTitle>
                <CardDescription>
                  Define a broader human code to group related themes or sub-topics.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateCode} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="codeName">Topic Name</Label>
                    <Input
                      id="codeName"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Financial & Crypto Scams"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="codeDesc">Description (optional)</Label>
                    <Textarea
                      id="codeDesc"
                      rows={2}
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                      placeholder="What belongs in this main topic..."
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={creating}>
                    {creating ? "Creating..." : "Add Main Topic"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Your Main Topics ({codes.length})
              </h2>
              {codes.length === 0 ? (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    No main topics yet. Create one above to start clustering.
                  </CardContent>
                </Card>
              ) : (
                codes.map((code) => {
                  const members = assignments.filter((a) => a.code_id === code.id);
                  return (
                    <Card key={code.id}>
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">{code.name}</CardTitle>
                            {code.description && (
                              <CardDescription className="mt-1">{code.description}</CardDescription>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDeleteCode(code.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent>
                        {members.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No themes or sub-topics assigned yet.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {members.map((m) => (
                              <Badge
                                key={`${m.item_type}:${m.item_id}`}
                                variant="secondary"
                                className="gap-1.5 py-1 pr-1.5 font-normal"
                              >
                                <span className="max-w-[230px] truncate">
                                  {labelForItem(m.item_type, m.item_id)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAssign(m.item_type, m.item_id, "unassigned")}
                                  className="rounded-full p-0.5 hover:bg-background"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </Badge>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          </div>

          {/* Right 7 cols: Assign Themes & Sub-topics */}
          <div className="lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Assign Themes &amp; Sub-topics</CardTitle>
                <CardDescription>
                  Choose a Main Topic for each theme (or granularly by sub-topic).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="themes">
                  <TabsList className="mb-4">
                    <TabsTrigger value="themes">Themes ({themes.length})</TabsTrigger>
                    <TabsTrigger value="subtopics">Sub-topics ({subtopics.length})</TabsTrigger>
                  </TabsList>

                  <TabsContent value="themes" className="space-y-3">
                    {themes.map((t) => {
                      const assigned = getAssignedCodeId("theme", t.id);
                      const displayName =
                        t.decision === "reject" && t.own_name ? t.own_name : t.ai_name;
                      return (
                        <div
                          key={t.id}
                          className="flex flex-col gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <Badge variant={t.id === "NOISE" ? "outline" : "secondary"}>
                                {t.id === "NOISE" ? "NOISE" : `Theme ${t.id}`}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {t.post_count.toLocaleString()} posts
                              </span>
                              {t.decision && (
                                <Badge variant="outline" className="text-[10px] capitalize">
                                  {t.decision === "reject" ? "Renamed" : "Accepted"}
                                </Badge>
                              )}
                            </div>
                            <div className="text-sm font-medium">{displayName}</div>
                            {t.decision === "reject" && t.own_name && (
                              <div className="text-xs text-muted-foreground">AI: {t.ai_name}</div>
                            )}
                          </div>

                          <div className="w-full sm:w-56 shrink-0">
                            <Select
                              value={assigned}
                              onValueChange={(v) => handleAssign("theme", t.id, v)}
                              disabled={codes.length === 0}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Unassigned" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="unassigned">Unassigned</SelectItem>
                                {codes.map((c) => (
                                  <SelectItem key={c.id} value={String(c.id)}>
                                    {c.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      );
                    })}
                  </TabsContent>

                  <TabsContent value="subtopics" className="space-y-3">
                    {subtopics.map((s) => {
                      const assigned = getAssignedCodeId("subtopic", String(s.id));
                      const enKw = s.keywords.find((k) => k.lang === "en") ?? s.keywords[0];
                      return (
                        <div
                          key={s.id}
                          className="flex flex-col gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary">Sub-topic {s.id}</Badge>
                              <Badge variant="outline">Theme {s.theme_id}</Badge>
                              <span className="text-xs text-muted-foreground">
                                {s.post_count} posts
                              </span>
                            </div>
                            {enKw && (
                              <p className="text-xs text-muted-foreground truncate">
                                [{enKw.lang}] {enKw.terms.join(", ")}
                              </p>
                            )}
                          </div>

                          <div className="w-full sm:w-56 shrink-0">
                            <Select
                              value={assigned}
                              onValueChange={(v) => handleAssign("subtopic", String(s.id), v)}
                              disabled={codes.length === 0}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Unassigned" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="unassigned">Unassigned</SelectItem>
                                {codes.map((c) => (
                                  <SelectItem key={c.id} value={String(c.id)}>
                                    {c.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      );
                    })}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

