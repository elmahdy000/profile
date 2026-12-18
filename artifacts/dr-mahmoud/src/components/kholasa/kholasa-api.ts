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

export class StudentApiError extends Error {
  status: number;
  code?: string;
  expectedIndex?: number;

  constructor(message: string, status: number, code?: string, expectedIndex?: number) {
    super(message);
    this.name = "StudentApiError";
    this.status = status;
    this.code = code;
    this.expectedIndex = expectedIndex;
  }
}

export async function studentApi<T>(
  url: string,
  options?: RequestInit & { timeoutMs?: number },
): Promise<T> {
  const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
  const token = localStorage.getItem("dr_mahmoud_student_token") || "";
  const studentCode = localStorage.getItem("dr_mahmoud_student_code") || "";

  const { timeoutMs = 15_000, signal: externalSignal, ...fetchOptions } = options || {};
  const controller = new AbortController();
  const timeoutHandle =
    timeoutMs > 0
      ? window.setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), timeoutMs)
      : null;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      credentials: "include",
      ...fetchOptions,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(deviceId ? { "X-Device-Id": deviceId } : {}),
        ...(token ? { Authorization: `Bearer ${token}`, "X-Student-Token": token } : {}),
        ...(studentCode ? { "X-Student-Code": studentCode } : {}),
        ...(fetchOptions?.headers || {}),
      },
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new StudentApiError(
        data.error || "تعذر إتمام الطلب",
        response.status,
        typeof data.code === "string" ? data.code : undefined,
        typeof data.expectedIndex === "number" ? data.expectedIndex : undefined,
      );
    }
    return data as T;
  } catch (err) {
    if (err instanceof StudentApiError) throw err;
    if ((err as { name?: string })?.name === "TimeoutError" || (controller.signal.aborted && !externalSignal?.aborted)) {
      throw new StudentApiError(
        "انتهت مهلة الاتصال بالخادم، تأكد من الإنترنت وحاول مرة أخرى",
        408,
        "TIMEOUT",
      );
    }
    throw err;
  } finally {
    if (timeoutHandle !== null) window.clearTimeout(timeoutHandle);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}
