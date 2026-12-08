"use client";

import { useState } from "react";
import { Languages, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface TranslateButtonProps {
  text: string;
  lang?: string;
}

export function TranslateButton({ text, lang }: TranslateButtonProps) {
  const [loading, setLoading] = useState(false);
  const [translated, setTranslated] = useState<string | null>(null);
  const [showOriginalOnly, setShowOriginalOnly] = useState(false);

  if (lang?.toLowerCase() === "en") {
    return null;
  }

  async function handleTranslate() {
    if (translated) {
      setShowOriginalOnly((prev) => !prev);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, target: "en" }),
      });
      const data = (await res.json()) as { translatedText?: string; error?: string };
      if (!res.ok || !data.translatedText) {
        toast.error(data.error || "Translation failed");
        return;
      }
      setTranslated(data.translatedText);
      setShowOriginalOnly(false);
    } catch {
      toast.error("Network error while translating");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleTranslate}
        disabled={loading}
        className="h-7 gap-1.5 text-xs"
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
        {translated ? (showOriginalOnly ? "Show English" : "Hide English") : "Translate to English"}
      </Button>

      {translated && !showOriginalOnly && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm leading-relaxed text-foreground">
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            English Translation
          </div>
          <p className="whitespace-pre-wrap">{translated}</p>
        </div>
      )}
    </div>
  );
}

