import zlib from "zlib";
import net from "net";
import dns from "dns/promises";
import mammoth from "mammoth";

export interface ExtractedSourceDoc {
  sourceName: string;
  sourceType:
    | "text"
    | "pdf"
    | "docx"
    | "pptx"
    | "xlsx"
    | "csv"
    | "json"
    | "markdown"
    | "image"
    | "url"
    | "curriculum";
  text: string;
  pages?: Array<{ page: number; content: string }>;
  imageBase64?: string;
  mimeType?: string;
}

/**
 * Lightweight pure-Node ZIP entry extractor for PPTX & XLSX XML files without external native deps.
 */
function extractZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const compressionMethod = buffer.readUInt16LE(pos + 10);
    const compressedSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localHeaderOffset = buffer.readUInt32LE(pos + 42);
    const fileName = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;

    if (fileName.endsWith("/") || localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const lNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = buffer.subarray(dataStart, dataStart + compressedSize);

    try {
      if (compressionMethod === 0) {
        entries.set(fileName, rawSlice);
      } else if (compressionMethod === 8) {
        entries.set(fileName, zlib.inflateRawSync(rawSlice));
      }
    } catch {
      // Ignore corrupt or unsupported entries
    }
  }
  return entries;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function extractPptxBuffer(buffer: Buffer, fileName: string): ExtractedSourceDoc {
  const entries = extractZipEntries(buffer);
  const slideKeys = Array.from(entries.keys())
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      return na - nb;
    });

  const pages: Array<{ page: number; content: string }> = [];
  for (let i = 0; i < slideKeys.length; i++) {
    const xml = entries.get(slideKeys[i])?.toString("utf8") || "";
    const paragraphs: string[] = [];
    const pMatches = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
    for (const pXml of pMatches) {
      const texts = (pXml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [])
        .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, "")))
        .join("")
        .trim();
      if (texts) paragraphs.push(texts);
    }
    if (paragraphs.length) {
      pages.push({ page: i + 1, content: paragraphs.join("\n") });
    }
  }

  const combined = pages.map((p) => `[شريحة ${p.page}]\n${p.content}`).join("\n\n");
  return {
    sourceName: fileName,
    sourceType: "pptx",
    text: combined,
    pages,
  };
}

function extractXlsxBuffer(buffer: Buffer, fileName: string): ExtractedSourceDoc {
  const entries = extractZipEntries(buffer);
  const sharedStringsXml = entries.get("xl/sharedStrings.xml")?.toString("utf8") || "";
  const sharedStrings: string[] = [];
  const siMatches = sharedStringsXml.match(/<si\b[\s\S]*?<\/si>/g) || [];
  for (const si of siMatches) {
    const t = (si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [])
      .map((m) => decodeXmlEntities(m.replace(/<[^>]+>/g, "")))
      .join("");
    sharedStrings.push(t);
  }

  const sheetKeys = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort();

  const pages: Array<{ page: number; content: string }> = [];
  for (let i = 0; i < sheetKeys.length; i++) {
    const xml = entries.get(sheetKeys[i])?.toString("utf8") || "";
    const rowBlocks = xml.match(/<row\b[\s\S]*?<\/row>/g) || [];
    const lines: string[] = [];
    for (const row of rowBlocks.slice(0, 300)) {
      const cells = row.match(/<c\b[\s\S]*?<\/c>/g) || [];
      const vals: string[] = [];
      for (const cell of cells) {
        const isShared = /t="s"/.test(cell);
        const vMatch = cell.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const isInline = cell.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        if (isShared && vMatch) {
          vals.push(sharedStrings[parseInt(vMatch[1], 10)] || "");
        } else if (isInline) {
          vals.push(decodeXmlEntities(isInline[1]));
        } else if (vMatch) {
          vals.push(decodeXmlEntities(vMatch[1]));
        }
      }
      const line = vals.map((v) => v.trim()).filter(Boolean).join(" | ");
      if (line) lines.push(line);
    }
    if (lines.length) {
      pages.push({ page: i + 1, content: lines.join("\n") });
    }
  }

  return {
    sourceName: fileName,
    sourceType: "xlsx",
    text: pages.map((p) => `[ورقة ${p.page}]\n${p.content}`).join("\n\n"),
    pages,
  };
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
}

export async function extractFromUrl(rawUrl: string): Promise<ExtractedSourceDoc> {
  const parsed = new URL(rawUrl.trim());
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("يُسمح فقط بروابط HTTP أو HTTPS");
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("لا يمكن الوصول إلى عناوين محلية");
  }
  const addresses = await dns.lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error("العنوان المطلوب غير مسموح به لأسباب أمنية");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "DrMahmoudPresentationStudio/1.0" },
    });
    if (!res.ok) throw new Error(`تعذر تحميل الرابط (HTTP ${res.status})`);
    const html = await res.text();
    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<(h1|h2|h3|h4|p|li|tr|div|br)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 40_000);
    return {
      sourceName: parsed.hostname + parsed.pathname,
      sourceType: "url",
      text: decodeXmlEntities(cleaned),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function extractUploadedFile(
  file: Express.Multer.File,
): Promise<ExtractedSourceDoc> {
  const originalName = Buffer.from(file.originalname || "file", "latin1").toString("utf8");
  const ext = (originalName.split(".").pop() || "").toLowerCase();
  const mime = (file.mimetype || "").toLowerCase();

  // Images -> preserve base64 for multimodal Gemini extraction / Brand Kit analysis
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    return {
      sourceName: originalName,
      sourceType: "image",
      text: `[صورة مرفوعة: ${originalName}]`,
      imageBase64: file.buffer.toString("base64"),
      mimeType: mime || (ext === "png" ? "image/png" : "image/jpeg"),
    };
  }

  if (ext === "pdf" || mime === "application/pdf") {
    const pdfParseMod: any = await import("pdf-parse");
    const pdfParse = pdfParseMod.default || pdfParseMod;
    const data = await pdfParse(file.buffer);
    const rawText = String(data?.text || "").trim();
    const pageChunks = rawText
      .split(/\f+/)
      .map((chunk, idx) => ({ page: idx + 1, content: chunk.trim() }))
      .filter((p) => p.content.length > 0);
    return {
      sourceName: originalName,
      sourceType: "pdf",
      text: pageChunks.length > 1
        ? pageChunks.map((p) => `[صفحة ${p.page}]\n${p.content}`).join("\n\n")
        : rawText,
      pages: pageChunks,
    };
  }

  if (ext === "docx" || mime.includes("wordprocessingml")) {
    const res = await mammoth.extractRawText({ buffer: file.buffer });
    return {
      sourceName: originalName,
      sourceType: "docx",
      text: String(res.value || "").trim(),
    };
  }

  if (ext === "pptx" || mime.includes("presentationml")) {
    return extractPptxBuffer(file.buffer, originalName);
  }

  if (ext === "xlsx" || mime.includes("spreadsheetml")) {
    return extractXlsxBuffer(file.buffer, originalName);
  }

  if (ext === "json" || mime === "application/json") {
    const raw = file.buffer.toString("utf8");
    try {
      const parsed = JSON.parse(raw);
      return {
        sourceName: originalName,
        sourceType: "json",
        text: JSON.stringify(parsed, null, 2).slice(0, 60_000),
      };
    } catch {
      return { sourceName: originalName, sourceType: "json", text: raw.slice(0, 60_000) };
    }
  }

  if (ext === "csv") {
    return {
      sourceName: originalName,
      sourceType: "csv",
      text: file.buffer.toString("utf8").slice(0, 60_000),
    };
  }

  if (ext === "md" || ext === "markdown") {
    return {
      sourceName: originalName,
      sourceType: "markdown",
      text: file.buffer.toString("utf8").slice(0, 60_000),
    };
  }

  // Fallback plain text
  return {
    sourceName: originalName,
    sourceType: "text",
    text: file.buffer.toString("utf8").slice(0, 60_000),
  };
}
