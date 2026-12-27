import { useEffect, useState } from "react";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { KHOLASA_TRICKS_AR, type LessonTrickSheet } from "../kholasa/kholasaTricks";

interface RemoteLocalGameItem {
  unit: string;
  lesson: string;
  term: string;
  meaning: string;
}

let cachedEnSheets: LessonTrickSheet[] | null = null;
let inflightEnFetch: Promise<LessonTrickSheet[]> | null = null;

function buildSheetsFromRemoteItems(items: RemoteLocalGameItem[]): LessonTrickSheet[] {
  const byLesson = new Map<string, LessonTrickSheet>();
  let nextId = 1001;
  for (const it of items) {
    const key = `${it.unit}|||${it.lesson}`;
    let sheet = byLesson.get(key);
    if (!sheet) {
      sheet = {
        materialId: nextId++,
        unit: it.unit,
        lesson: it.lesson,
        goldenRule: "",
        triggers: [],
        traps: [],
      };
      byLesson.set(key, sheet);
    }
    sheet.triggers.push({
      ifSee: it.meaning,
      pick: it.term,
    });
  }
  return Array.from(byLesson.values());
}

export function useTrackTrickSheets(track: "ar" | "en"): {
  sheets: LessonTrickSheet[];
  loading: boolean;
} {
  const [enSheets, setEnSheets] = useState<LessonTrickSheet[]>(() => cachedEnSheets ?? []);
  const [loading, setLoading] = useState(() => track === "en" && !cachedEnSheets);

  useEffect(() => {
    if (track !== "en") {
      setLoading(false);
      return;
    }
    if (cachedEnSheets) {
      setEnSheets(cachedEnSheets);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    if (!inflightEnFetch) {
      inflightEnFetch = studentApi<{ items: RemoteLocalGameItem[] }>(
        "/api/learning/duels/local-game-items",
      )
        .then((res) => {
          const built = buildSheetsFromRemoteItems(res.items || []);
          cachedEnSheets = built;
          return built;
        })
        .catch(() => [])
        .finally(() => {
          inflightEnFetch = null;
        });
    }
    void inflightEnFetch.then((built) => {
      if (!cancelled) {
        setEnSheets(built);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [track]);

  return {
    sheets: track === "en" ? enSheets : KHOLASA_TRICKS_AR,
    loading,
  };
}
