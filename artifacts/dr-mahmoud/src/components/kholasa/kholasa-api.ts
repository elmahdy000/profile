export function buildKholasaMediaUrl(url: string): string {
  if (!url) return url;
  if (typeof window === "undefined") return url;
  if (!url.includes("/api/learning/kholasa/media/")) return url;

  const deviceId =
    localStorage.getItem("dr_mahmoud_device_id") || localStorage.getItem("drelmahdy_device_id") || "";
  const token = localStorage.getItem("dr_mahmoud_student_token") || "";
  const accessCode = localStorage.getItem("dr_mahmoud_student_code") || "";

  const params = new URLSearchParams();
  if (deviceId && !url.includes("deviceId=")) params.set("deviceId", deviceId);
  if (token && !url.includes("token=")) params.set("token", token);
  if (accessCode && !url.includes("accessCode=")) params.set("accessCode", accessCode);
  const qs = params.toString();
  if (!qs) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${qs}`;
}

const preloadedMediaSet = new Set<string>();

/**
 * Prefetches protected mindmap images into the browser cache/decoder in the background
 * so opening the Mindmap tab or switching slides renders in 0ms.
 */
export function preloadKholasaImages(urls: string[] | null | undefined): void {
  if (typeof window === "undefined" || !Array.isArray(urls) || urls.length === 0) return;
  for (const raw of urls) {
    if (!raw) continue;
    const resolved = buildKholasaMediaUrl(raw);
    if (!resolved || preloadedMediaSet.has(resolved)) continue;
    preloadedMediaSet.add(resolved);
    const img = new Image();
    img.decoding = "async";
    img.src = resolved;
  }
}

export async function studentApi<T>(url: string, options?: RequestInit): Promise<T> {
  const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
  const token = localStorage.getItem("dr_mahmoud_student_token") || "";
  const studentCode = localStorage.getItem("dr_mahmoud_student_code") || "";

  const response = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(deviceId ? { "X-Device-Id": deviceId } : {}),
      ...(token ? { Authorization: `Bearer ${token}`, "X-Student-Token": token } : {}),
      ...(studentCode ? { "X-Student-Code": studentCode } : {}),
      ...(options?.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "تعذر إتمام الطلب");
  }
  return data as T;
}
