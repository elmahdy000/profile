export type DuelSelectableType = "mcq" | "true_false" | "matching";

export interface QuestionHistoryEntry {
  seenCount: number;
  everCorrect: boolean;
  lastAnsweredAtMs: number;
}

export interface SmartSelectCandidate<T> {
  item: T;
  id: number | null;
  type: DuelSelectableType;
  prompt: string;
}

export function normalizeDuelPrompt(prompt: string): string {
  return String(prompt || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function shuffleSlice<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Deduplicates candidates by normalized prompt and picks up to `limit` items
 * prioritizing:
 *   1) Never-seen questions
 *   2) Previously missed questions (oldest seen first)
 *   3) Mastered questions NOT in the most recent rounds (oldest seen first)
 *   4) Remaining recent questions only if the bank is smaller than `limit`
 */
export function selectSmartDuelItems<T>(
  candidates: SmartSelectCandidate<T>[],
  historyByBankId: Map<number, QuestionHistoryEntry>,
  recentPrompts: Set<string>,
  limit: number,
  options?: {
    unseenOnly?: boolean;
    balanceTypes?: boolean;
  },
): T[] {
  if (limit <= 0 || candidates.length === 0) return [];

  const uniqueCandidates: SmartSelectCandidate<T>[] = [];
  const seenPromptInPool = new Set<string>();
  for (const c of candidates) {
    const key = normalizeDuelPrompt(c.prompt);
    if (!key || seenPromptInPool.has(key)) continue;
    seenPromptInPool.add(key);
    uniqueCandidates.push(c);
  }

  const unseenPool: SmartSelectCandidate<T>[] = [];
  const missedPool: Array<{ c: SmartSelectCandidate<T>; lastAt: number }> = [];
  const cooledMasteredPool: Array<{ c: SmartSelectCandidate<T>; lastAt: number }> = [];
  const recentMasteredPool: Array<{ c: SmartSelectCandidate<T>; lastAt: number }> = [];

  for (const c of uniqueCandidates) {
    const normPrompt = normalizeDuelPrompt(c.prompt);
    const hist = c.id !== null ? historyByBankId.get(c.id) : undefined;
    const isRecent = recentPrompts.has(normPrompt);

    if (!hist && !isRecent) {
      unseenPool.push(c);
    } else if (hist && !hist.everCorrect) {
      missedPool.push({ c, lastAt: hist.lastAnsweredAtMs });
    } else if (!isRecent) {
      cooledMasteredPool.push({ c, lastAt: hist?.lastAnsweredAtMs ?? 0 });
    } else {
      recentMasteredPool.push({ c, lastAt: hist?.lastAnsweredAtMs ?? Date.now() });
    }
  }

  // Sort seen pools from oldest answered to most recently answered, with mild jitter among ties
  const sortOldestFirst = (arr: Array<{ c: SmartSelectCandidate<T>; lastAt: number }>) => {
    const jittered = shuffleSlice(arr);
    jittered.sort((a, b) => a.lastAt - b.lastAt);
    return jittered.map((x) => x.c);
  };

  const pickBalanced = (pool: SmartSelectCandidate<T>[], need: number): SmartSelectCandidate<T>[] => {
    if (need <= 0 || pool.length === 0) return [];
    if (!options?.balanceTypes) {
      return pool.slice(0, need);
    }

    const byType: Record<DuelSelectableType, SmartSelectCandidate<T>[]> = {
      mcq: [],
      true_false: [],
      matching: [],
    };
    for (const entry of pool) {
      byType[entry.type].push(entry);
    }

    const out: SmartSelectCandidate<T>[] = [];
    const matchPool = shuffleSlice(byType.matching);
    const tfPool = shuffleSlice(byType.true_false);
    const mcqPool = shuffleSlice(byType.mcq);

    let matchAdded = 0;
    while (out.length < need && matchPool.length > 0 && matchAdded < 2) {
      out.push(matchPool.pop()!);
      matchAdded += 1;
    }
    let tfAdded = 0;
    const tfTarget = Math.min(4, Math.ceil(need * 0.35));
    while (out.length < need && tfPool.length > 0 && tfAdded < tfTarget) {
      out.push(tfPool.pop()!);
      tfAdded += 1;
    }
    const remainder = shuffleSlice([...mcqPool, ...tfPool, ...matchPool]);
    while (out.length < need && remainder.length > 0) {
      out.push(remainder.pop()!);
    }
    return out;
  };

  const picked: SmartSelectCandidate<T>[] = [];
  const pickedKeys = new Set<string>();
  const addFrom = (pool: SmartSelectCandidate<T>[], balance: boolean) => {
    if (picked.length >= limit || pool.length === 0) return;
    const filtered = pool.filter((c) => !pickedKeys.has(normalizeDuelPrompt(c.prompt)));
    const chosen = balance ? pickBalanced(filtered, limit - picked.length) : filtered.slice(0, limit - picked.length);
    for (const c of chosen) {
      const k = normalizeDuelPrompt(c.prompt);
      if (pickedKeys.has(k)) continue;
      pickedKeys.add(k);
      picked.push(c);
      if (picked.length >= limit) break;
    }
  };

  addFrom(shuffleSlice(unseenPool), Boolean(options?.balanceTypes));
  if (!options?.unseenOnly) {
    addFrom(sortOldestFirst(missedPool), false);
    addFrom(sortOldestFirst(cooledMasteredPool), false);
    addFrom(sortOldestFirst(recentMasteredPool), false);
  }

  return picked.map((p) => p.item);
}
