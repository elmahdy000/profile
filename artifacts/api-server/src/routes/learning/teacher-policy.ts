export function readPhoto(value: unknown) {
  if (typeof value !== "string" || value.length > 900000) return null;
  const match =
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const [, type, data] = match;
  const bytes = Buffer.from(data, "base64");
  if (bytes.length < 12 || bytes.toString("base64") !== data) return null;
  const signature = bytes.subarray(0, 8).toString("hex");
  const valid =
    type === "png"
      ? signature === "89504e470d0a1a0a"
      : type === "jpeg"
        ? signature.startsWith("ffd8ff")
        : bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP";
  return valid ? { mimeType: "image/" + type, data } : null;
}

export function parseGrade(value: unknown, max: number) {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.score !== "number" ||
    !Number.isFinite(v.score) ||
    v.score < 0 ||
    v.score > max ||
    !(max > 0) ||
    typeof v.feedback !== "string" ||
    !v.feedback.trim() ||
    !Array.isArray(v.matchedPoints) ||
    !Array.isArray(v.missingPoints)
  )
    return null;
  const list = (items: unknown[]) =>
    items
      .filter((x): x is string => typeof x === "string" && !!x.trim())
      .slice(0, 10)
      .map((x) => x.slice(0, 400));
  const score = Math.round(v.score);
  return {
    score,
    scorePct: Math.round((score * 100) / max),
    feedback: v.feedback.trim().slice(0, 1500),
    matchedPoints: list(v.matchedPoints),
    missingPoints: list(v.missingPoints),
  };
}

export function validPolicy(p: any) {
  return (
    typeof p?.enabled === "boolean" &&
    Number.isInteger(p.daily) &&
    p.daily >= 1 &&
    p.daily <= 100 &&
    ["balanced", "strict", "supportive"].includes(p.style)
  );
}
