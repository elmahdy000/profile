import zlib from "node:zlib";
import type { BrandTokens, DesignDirection, PresentationSlide } from "./schema";

/**
 * Agency-Grade Pure-Node Office Open XML (.pptx) Builder — zero external npm dependencies.
 * Generates genuine Microsoft PowerPoint / Keynote / Google Slides / LibreOffice compatible .pptx files with:
 * - All 16 Design Direction visual palettes & Brand Kit overrides
 * - Layout-specific visual geometry (gradients, cards with soft shadows, numbered step circles,
 *   directional arrows, comparison header bars, dark IDE code terminals, visual bar charts,
 *   hub-and-spoke mind maps, layered architectures, and crisp RTL/LTR question cards)
 * - Embedded PNG/JPEG images (AI illustrations & Brand Logo)
 * - Native PowerPoint Slide Transitions (<p:transition>)
 * - Native PowerPoint Entrance & Click-to-Reveal Animations (<p:timing> + <p:bldLst>)
 * - Speaker notes & optional annotated vector ink strokes
 */

export type PptxTransitionStyle = "slide" | "morph" | "fade" | "wipe" | "split" | "flip" | "none";
export type PptxAnimationLevel = "none" | "subtle" | "dynamic";

interface VectorStrokeInput {
  tool: string;
  color: string;
  width: number;
  opacity: number;
  points: Array<{ x: number; y: number }>;
  text?: string;
}

interface EmbeddedImage {
  rId: string;
  fileName: string;
  ext: "png" | "jpeg";
  data: Buffer;
}

interface AnimEntry {
  spId: number;
  trigger: "auto" | "click";
  delayMs: number;
  filter: "fade" | "wipe(up)" | "wipe(down)" | "wipe(left)" | "wipe(right)";
  durMs?: number;
}

// Mirror of all 16 Design Direction palettes so PPTX exports match the chosen design style 100%
const DESIGN_DIRECTION_PALETTES: Record<DesignDirection, Partial<BrandTokens>> = {
  modern_educational: {
    primaryColor: "#1D4ED8",
    secondaryColor: "#0284C7",
    accentColor: "#F59E0B",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#F1F6FC",
    cardColor: "#FFFFFF",
    textColor: "#0F294A",
    mutedTextColor: "#475569",
    footerBgColor: "#0E2A47",
    borderRadius: "rounded",
    shadowStyle: "subtle",
  },
  modern_minimalist: {
    primaryColor: "#111827",
    secondaryColor: "#4F46E5",
    accentColor: "#6366F1",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#FAFAFB",
    cardColor: "#FFFFFF",
    textColor: "#111827",
    mutedTextColor: "#6B7280",
    footerBgColor: "#111827",
    borderRadius: "soft",
    shadowStyle: "none",
  },
  editorial: {
    primaryColor: "#9A3412",
    secondaryColor: "#1E3A8A",
    accentColor: "#B45309",
    successColor: "#15803D",
    warningColor: "#B45309",
    dangerColor: "#B91C1C",
    surfaceColor: "#F7F3EB",
    cardColor: "#FFFDF9",
    textColor: "#1C1917",
    mutedTextColor: "#57534E",
    footerBgColor: "#292524",
    borderRadius: "soft",
    shadowStyle: "subtle",
  },
  academic: {
    primaryColor: "#1E3A5F",
    secondaryColor: "#2563EB",
    accentColor: "#CA8A04",
    successColor: "#166534",
    warningColor: "#B45309",
    dangerColor: "#991B1B",
    surfaceColor: "#F8FAFC",
    cardColor: "#FFFFFF",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    footerBgColor: "#1E293B",
    borderRadius: "soft",
    shadowStyle: "subtle",
  },
  professional_corporate: {
    primaryColor: "#0F4C81",
    secondaryColor: "#0D9488",
    accentColor: "#0284C7",
    successColor: "#047857",
    warningColor: "#B45309",
    dangerColor: "#BE123C",
    surfaceColor: "#F4F6F9",
    cardColor: "#FFFFFF",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    footerBgColor: "#0F172A",
    borderRadius: "soft",
    shadowStyle: "elevated",
  },
  scientific: {
    primaryColor: "#0F766E",
    secondaryColor: "#0369A1",
    accentColor: "#0891B2",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#F2F8F7",
    cardColor: "#FFFFFF",
    textColor: "#0F2625",
    mutedTextColor: "#475569",
    footerBgColor: "#134E4A",
    borderRadius: "soft",
    shadowStyle: "subtle",
  },
  educational_infographic: {
    primaryColor: "#4338CA",
    secondaryColor: "#0EA5E9",
    accentColor: "#F59E0B",
    successColor: "#10B981",
    warningColor: "#F59E0B",
    dangerColor: "#EF4444",
    surfaceColor: "#F5F7FF",
    cardColor: "#FFFFFF",
    textColor: "#1E1B4B",
    mutedTextColor: "#4B5563",
    footerBgColor: "#1E1B4B",
    borderRadius: "pill",
    shadowStyle: "elevated",
  },
  swiss_typography: {
    primaryColor: "#DC2626",
    secondaryColor: "#111827",
    accentColor: "#111827",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#FFFFFF",
    cardColor: "#F8F8F8",
    textColor: "#0A0A0A",
    mutedTextColor: "#525252",
    footerBgColor: "#0A0A0A",
    borderRadius: "sharp",
    shadowStyle: "none",
  },
  technical_documentation: {
    primaryColor: "#0284C7",
    secondaryColor: "#6366F1",
    accentColor: "#14B8A6",
    successColor: "#10B981",
    warningColor: "#F59E0B",
    dangerColor: "#F43F5E",
    surfaceColor: "#F8FAFC",
    cardColor: "#FFFFFF",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    footerBgColor: "#0B1220",
    borderRadius: "soft",
    shadowStyle: "subtle",
  },
  premium_consulting: {
    primaryColor: "#1E293B",
    secondaryColor: "#0F766E",
    accentColor: "#B45309",
    successColor: "#047857",
    warningColor: "#B45309",
    dangerColor: "#BE123C",
    surfaceColor: "#F8F9FA",
    cardColor: "#FFFFFF",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    footerBgColor: "#0F172A",
    borderRadius: "sharp",
    shadowStyle: "subtle",
  },
  modern_technology: {
    primaryColor: "#38BDF8",
    secondaryColor: "#818CF8",
    accentColor: "#FBBF24",
    successColor: "#34D399",
    warningColor: "#FBBF24",
    dangerColor: "#FB7185",
    surfaceColor: "#0F172A",
    cardColor: "#17233B",
    textColor: "#F1F5F9",
    mutedTextColor: "#94A3B8",
    footerBgColor: "#080E1C",
    borderRadius: "rounded",
    shadowStyle: "elevated",
  },
  notebook_educational: {
    primaryColor: "#2563EB",
    secondaryColor: "#7C3AED",
    accentColor: "#EAB308",
    successColor: "#16A34A",
    warningColor: "#EA580C",
    dangerColor: "#DC2626",
    surfaceColor: "#FEFCE8",
    cardColor: "#FFFFFF",
    textColor: "#1E293B",
    mutedTextColor: "#475569",
    footerBgColor: "#1E293B",
    borderRadius: "rounded",
    shadowStyle: "subtle",
  },
  cinematic: {
    primaryColor: "#60A5FA",
    secondaryColor: "#C084FC",
    accentColor: "#F59E0B",
    successColor: "#34D399",
    warningColor: "#FBBF24",
    dangerColor: "#F87171",
    surfaceColor: "#090D16",
    cardColor: "#131B2E",
    textColor: "#F8FAFC",
    mutedTextColor: "#94A3B8",
    footerBgColor: "#04070D",
    borderRadius: "rounded",
    shadowStyle: "elevated",
  },
  creative_storytelling: {
    primaryColor: "#7C3AED",
    secondaryColor: "#EC4899",
    accentColor: "#F59E0B",
    successColor: "#10B981",
    warningColor: "#F59E0B",
    dangerColor: "#EF4444",
    surfaceColor: "#FAF5FF",
    cardColor: "#FFFFFF",
    textColor: "#1E1B4B",
    mutedTextColor: "#4B5563",
    footerBgColor: "#2E1065",
    borderRadius: "pill",
    shadowStyle: "elevated",
  },
  data_driven: {
    primaryColor: "#0369A1",
    secondaryColor: "#0D9488",
    accentColor: "#EA580C",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#F0F4F8",
    cardColor: "#FFFFFF",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    footerBgColor: "#0C4A6E",
    borderRadius: "soft",
    shadowStyle: "subtle",
  },
  interactive_whiteboard: {
    primaryColor: "#1D4ED8",
    secondaryColor: "#059669",
    accentColor: "#D97706",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#FFFFFF",
    cardColor: "#F8FAFC",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    footerBgColor: "#1E293B",
    borderRadius: "soft",
    shadowStyle: "none",
  },
};

export function resolveBackendDesignTokens(
  designStyle?: string | null,
  brandOverride?: Partial<BrandTokens> | null,
): BrandTokens {
  const key = (designStyle || "modern_educational") as DesignDirection;
  const preset = DESIGN_DIRECTION_PALETTES[key] || DESIGN_DIRECTION_PALETTES.modern_educational;
  return {
    primaryColor: "#1D4ED8",
    secondaryColor: "#0284C7",
    accentColor: "#F59E0B",
    successColor: "#059669",
    warningColor: "#D97706",
    dangerColor: "#DC2626",
    surfaceColor: "#F1F6FC",
    cardColor: "#FFFFFF",
    textColor: "#0F294A",
    mutedTextColor: "#475569",
    footerBgColor: "#0E2A47",
    headingWeight: "900",
    borderRadius: "rounded",
    shadowStyle: "subtle",
    backgroundPattern: "gradient",
    headerStyle: "ribbon",
    logoPlacement: "top-right",
    showPageNumbers: true,
    alignment: "right",
    ...preset,
    ...(brandOverride || {}),
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = entry.data;
    const compressed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function xmlEsc(str: string | undefined | null): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function hex6(color: string | undefined, fallback: string): string {
  const clean = (color || "").replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  return fallback;
}

function isDarkHex(hex: string): boolean {
  const clean = hex6(hex, "FFFFFF");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 130;
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hex6(hexA, "FFFFFF");
  const b = hex6(hexB, "1D4ED8");
  const t = Math.max(0, Math.min(1, ratioB));
  const lerp = (i: number) =>
    Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
      .toString(16)
      .padStart(2, "0");
  return (lerp(0) + lerp(2) + lerp(4)).toUpperCase();
}

function parseDataUrlImage(dataUrl?: string | null): { ext: "png" | "jpeg"; data: Buffer } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const m = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const ext = m[1].toLowerCase() === "png" ? "png" : "jpeg";
  try {
    const data = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    if (data.length < 64) return null;
    return { ext, data };
  } catch {
    return null;
  }
}

function adaptiveFontPt(text: string, maxPt: number, minPt: number, softLen: number, hardLen: number): number {
  const len = (text || "").length;
  if (len <= softLen) return maxPt;
  if (len >= hardLen) return minPt;
  const ratio = (len - softLen) / Math.max(1, hardLen - softLen);
  return Math.round((maxPt - ratio * (maxPt - minPt)) * 2) / 2;
}

const SHADOW_SUBTLE = `<a:effectLst><a:outerShdw blurRad="114300" dist="38100" dir="5400000" algn="ctr" rotWithShape="0"><a:srgbClr val="0F172A"><a:alpha val="13000"/></a:srgbClr></a:outerShdw></a:effectLst>`;
const SHADOW_ELEVATED = `<a:effectLst><a:outerShdw blurRad="177800" dist="63500" dir="5400000" algn="ctr" rotWithShape="0"><a:srgbClr val="0F172A"><a:alpha val="20000"/></a:srgbClr></a:outerShdw></a:effectLst>`;

function makeShape(opts: {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  prst?: "rect" | "roundRect" | "ellipse" | "rightArrow" | "leftArrow" | "downArrow" | "chevron";
  roundAdj?: number;
  fillHex?: string;
  fillAlpha?: number;
  gradFrom?: string;
  gradTo?: string;
  gradAngleDeg?: number;
  borderHex?: string;
  borderWidthPt?: number;
  borderAlpha?: number;
  shadow?: "none" | "subtle" | "elevated";
}): string {
  const prst = opts.prst || "rect";
  const avLst =
    prst === "roundRect" && opts.roundAdj !== undefined
      ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(opts.roundAdj)}"/></a:avLst>`
      : `<a:avLst/>`;

  let fillXml = `<a:noFill/>`;
  if (opts.gradFrom && opts.gradTo) {
    const ang = Math.round(((opts.gradAngleDeg ?? 135) % 360) * 60000);
    fillXml = `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${opts.gradFrom}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${opts.gradTo}"/></a:gs></a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill>`;
  } else if (opts.fillHex) {
    const alphaXml = opts.fillAlpha !== undefined ? `<a:alpha val="${Math.round(opts.fillAlpha * 100000)}"/>` : "";
    fillXml = `<a:solidFill><a:srgbClr val="${opts.fillHex}">${alphaXml}</a:srgbClr></a:solidFill>`;
  }

  const lnW = Math.round((opts.borderWidthPt ?? 1) * 12700);
  const borderAlphaXml = opts.borderAlpha !== undefined ? `<a:alpha val="${Math.round(opts.borderAlpha * 100000)}"/>` : "";
  const lnXml = opts.borderHex
    ? `<a:ln w="${lnW}"><a:solidFill><a:srgbClr val="${opts.borderHex}">${borderAlphaXml}</a:srgbClr></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;

  const shadowXml =
    opts.shadow === "elevated" ? SHADOW_ELEVATED : opts.shadow === "subtle" ? SHADOW_SUBTLE : "";

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${Math.round(opts.x)}" y="${Math.round(opts.y)}"/><a:ext cx="${Math.round(opts.w)}" cy="${Math.round(opts.h)}"/></a:xfrm>
      <a:prstGeom prst="${prst}">${avLst}</a:prstGeom>
      ${fillXml}
      ${lnXml}
      ${shadowXml}
    </p:spPr>
  </p:sp>`;
}

interface TextPara {
  text: string;
  sizePt?: number;
  bold?: boolean;
  color?: string;
  align?: "r" | "l" | "ctr";
  rtl?: boolean;
  font?: string;
  spaceAfterPt?: number;
  lineSpacingPct?: number;
}

function makeTextBox(opts: {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  paragraphs: TextPara[];
  fillHex?: string;
  fillAlpha?: number;
  gradFrom?: string;
  gradTo?: string;
  gradAngleDeg?: number;
  borderHex?: string;
  borderWidthPt?: number;
  rounded?: boolean;
  roundAdj?: number;
  prst?: "rect" | "roundRect" | "ellipse";
  shadow?: "none" | "subtle" | "elevated";
  anchor?: "t" | "ctr" | "b";
  padX?: number;
  padY?: number;
}): string {
  const prst = opts.prst || (opts.rounded ? "roundRect" : "rect");
  const avLst =
    prst === "roundRect" && opts.roundAdj !== undefined
      ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(opts.roundAdj)}"/></a:avLst>`
      : `<a:avLst/>`;

  let fillXml = `<a:noFill/>`;
  if (opts.gradFrom && opts.gradTo) {
    const ang = Math.round(((opts.gradAngleDeg ?? 135) % 360) * 60000);
    fillXml = `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${opts.gradFrom}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${opts.gradTo}"/></a:gs></a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill>`;
  } else if (opts.fillHex) {
    const alphaXml = opts.fillAlpha !== undefined ? `<a:alpha val="${Math.round(opts.fillAlpha * 100000)}"/>` : "";
    fillXml = `<a:solidFill><a:srgbClr val="${opts.fillHex}">${alphaXml}</a:srgbClr></a:solidFill>`;
  }

  const lnW = Math.round((opts.borderWidthPt ?? 1) * 12700);
  const lnXml = opts.borderHex
    ? `<a:ln w="${lnW}"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;

  const shadowXml =
    opts.shadow === "elevated" ? SHADOW_ELEVATED : opts.shadow === "subtle" ? SHADOW_SUBTLE : "";

  const lIns = Math.round(opts.padX ?? 145000);
  const rIns = Math.round(opts.padX ?? 145000);
  const tIns = Math.round(opts.padY ?? 95000);
  const bIns = Math.round(opts.padY ?? 95000);
  const anchor = opts.anchor || "t";

  const pXml = opts.paragraphs
    .map((p) => {
      const sz = Math.round((p.sizePt || 15) * 100);
      const algn = p.align || (p.rtl ? "r" : "l");
      const rtlAttr = p.rtl ? ` rtl="1"` : ` rtl="0"`;
      const bAttr = p.bold ? ` b="1"` : "";
      const clr = p.color || "0F172A";
      const font = p.font || "Cairo";
      const spcAft = Math.round((p.spaceAfterPt ?? 5) * 100);
      const lnSpc = p.lineSpacingPct ? `<a:lnSpc><a:spcPct val="${Math.round(p.lineSpacingPct * 1000)}"/></a:lnSpc>` : "";
      const lang = p.rtl ? "ar-EG" : "en-US";
      return `<a:p><a:pPr algn="${algn}"${rtlAttr}>${lnSpc}<a:spcAft><a:spcPts val="${spcAft}"/></a:spcAft></a:pPr><a:r><a:rPr lang="${lang}" sz="${sz}"${bAttr} dirty="0"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill><a:latin typeface="${font}"/><a:cs typeface="${font}"/></a:rPr><a:t>${xmlEsc(p.text)}</a:t></a:r></a:p>`;
    })
    .join("");

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${Math.round(opts.x)}" y="${Math.round(opts.y)}"/><a:ext cx="${Math.round(opts.w)}" cy="${Math.round(opts.h)}"/></a:xfrm>
      <a:prstGeom prst="${prst}">${avLst}</a:prstGeom>
      ${fillXml}
      ${lnXml}
      ${shadowXml}
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" lIns="${lIns}" tIns="${tIns}" rIns="${rIns}" bIns="${bIns}" anchor="${anchor}"><a:normAutofit/></a:bodyPr>
      <a:lstStyle/>
      ${pXml || "<a:p/>"}
    </p:txBody>
  </p:sp>`;
}

function makePictureShape(opts: {
  id: number;
  name: string;
  rId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rounded?: boolean;
  shadow?: "none" | "subtle" | "elevated";
}): string {
  const prst = opts.rounded ? "roundRect" : "rect";
  const avLst = opts.rounded ? `<a:avLst><a:gd name="adj" fmla="val 6500"/></a:avLst>` : `<a:avLst/>`;
  const shadowXml =
    opts.shadow === "elevated" ? SHADOW_ELEVATED : opts.shadow === "subtle" ? SHADOW_SUBTLE : "";
  return `<p:pic>
    <p:nvPicPr>
      <p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/>
      <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
      <p:nvPr/>
    </p:nvPicPr>
    <p:blipFill>
      <a:blip r:embed="${opts.rId}"/>
      <a:stretch><a:fillRect/></a:stretch>
    </p:blipFill>
    <p:spPr>
      <a:xfrm><a:off x="${Math.round(opts.x)}" y="${Math.round(opts.y)}"/><a:ext cx="${Math.round(opts.w)}" cy="${Math.round(opts.h)}"/></a:xfrm>
      <a:prstGeom prst="${prst}">${avLst}</a:prstGeom>
      ${shadowXml}
    </p:spPr>
  </p:pic>`;
}

function buildTransitionXml(style: PptxTransitionStyle, rtl: boolean): string {
  if (style === "none") return "";
  const dir = rtl ? "r" : "l";
  let inner = `<p:fade thruBlk="0"/>`;
  if (style === "slide") inner = `<p:push dir="${dir}"/>`;
  else if (style === "wipe") inner = `<p:wipe dir="${dir}"/>`;
  else if (style === "morph") inner = `<p:zoom dir="in"/>`;
  else if (style === "split") inner = `<p:split orient="horz" dir="out"/>`;
  else if (style === "flip") inner = `<p:cover dir="${dir}"/>`;
  return `<p:transition spd="med" advClick="1">${inner}</p:transition>`;
}

/**
 * Generates strict ECMA-376 OOXML <p:timing> for smooth entrance animations
 * (staggered auto-entrances on slide load + click-to-reveal for Teacher Answers & Explanations).
 */
function buildTimingXml(entries: AnimEntry[], animLevel: PptxAnimationLevel): string {
  if (animLevel === "none" || entries.length === 0) return "";

  let ctnId = 3;
  const nextCtn = () => ctnId++;

  const autoEntries = entries.filter((e) => e.trigger === "auto");
  const clickEntries = entries.filter((e) => e.trigger === "click");
  const mainSeqChildren: string[] = [];

  const renderEffectPar = (entry: AnimEntry, nodeType: "withEffect" | "afterEffect" | "clickEffect", delayMs: number): string => {
    const dur = entry.durMs ?? (animLevel === "dynamic" ? 420 : 320);
    const presetId = entry.filter === "fade" ? 10 : 22; // 10 = Fade, 22 = Wipe
    const parId = nextCtn();
    const setId = nextCtn();
    const effId = nextCtn();
    return `<p:par>
      <p:cTn id="${parId}" presetID="${presetId}" presetClass="entr" presetSubtype="0" fill="hold" nodeType="${nodeType}">
        <p:stCondLst><p:cond delay="${Math.max(0, Math.round(delayMs))}"/></p:stCondLst>
        <p:childTnLst>
          <p:set>
            <p:cBhvr>
              <p:cTn id="${setId}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>
              <p:tgtEl><p:spTgt spid="${entry.spId}"/></p:tgtEl>
              <p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>
            </p:cBhvr>
            <p:to><p:strVal val="visible"/></p:to>
          </p:set>
          <p:animEffect transition="in" filter="${entry.filter}">
            <p:cBhvr>
              <p:cTn id="${effId}" dur="${dur}"/>
              <p:tgtEl><p:spTgt spid="${entry.spId}"/></p:tgtEl>
            </p:cBhvr>
          </p:animEffect>
        </p:childTnLst>
      </p:cTn>
    </p:par>`;
  };

  // Auto-entrance group (fires immediately when slide opens with crisp stagger!)
  if (autoEntries.length > 0) {
    const outerId = nextCtn();
    const innerId = nextCtn();
    const innerEffects = autoEntries
      .map((entry, idx) => renderEffectPar(entry, idx === 0 ? "withEffect" : "withEffect", entry.delayMs))
      .join("");
    mainSeqChildren.push(`<p:par>
      <p:cTn id="${outerId}" fill="hold">
        <p:stCondLst><p:cond delay="0"/></p:stCondLst>
        <p:childTnLst>
          <p:par>
            <p:cTn id="${innerId}" fill="hold">
              <p:stCondLst><p:cond delay="0"/></p:stCondLst>
              <p:childTnLst>${innerEffects}</p:childTnLst>
            </p:cTn>
          </p:par>
        </p:childTnLst>
      </p:cTn>
    </p:par>`);
  }

  // Click-to-reveal groups (each click reveals the next answer/explanation group!)
  if (clickEntries.length > 0) {
    const outerId = nextCtn();
    const innerId = nextCtn();
    const clickEffects = clickEntries
      .map((entry, idx) => renderEffectPar(entry, idx === 0 ? "clickEffect" : "withEffect", idx === 0 ? 0 : 120))
      .join("");
    mainSeqChildren.push(`<p:par>
      <p:cTn id="${outerId}" fill="hold">
        <p:stCondLst><p:cond delay="indefinite"/></p:stCondLst>
        <p:childTnLst>
          <p:par>
            <p:cTn id="${innerId}" fill="hold">
              <p:stCondLst><p:cond delay="0"/></p:stCondLst>
              <p:childTnLst>${clickEffects}</p:childTnLst>
            </p:cTn>
          </p:par>
        </p:childTnLst>
      </p:cTn>
    </p:par>`);
  }

  const uniqueSpIds = Array.from(new Set(entries.map((e) => e.spId)));
  const bldItems = uniqueSpIds.map((id) => `<p:bldP spid="${id}" grpId="0"/>`).join("");

  return `<p:timing>
    <p:tnLst>
      <p:par>
        <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">
          <p:childTnLst>
            <p:seq concurrent="1" nextAc="seek">
              <p:cTn id="2" dur="indefinite" nodeType="mainSeq">
                <p:childTnLst>${mainSeqChildren.join("")}</p:childTnLst>
              </p:cTn>
              <p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>
              <p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>
            </p:seq>
          </p:childTnLst>
        </p:cTn>
      </p:par>
    </p:tnLst>
    <p:bldLst>${bldItems}</p:bldLst>
  </p:timing>`;
}

function makeInkStrokeShapes(
  strokes: VectorStrokeInput[],
  startId: number,
  slideW: number,
  slideH: number,
  viewH: number,
): string {
  const shapes: string[] = [];
  let nextId = startId;
  for (const st of strokes) {
    if (!st.points || st.points.length === 0) continue;
    const clr = hex6(st.color, "2563EB");

    if (st.tool === "text" && st.text) {
      const p = st.points[0];
      const cx = (p.x / 1000) * slideW;
      const cy = (p.y / viewH) * slideH;
      shapes.push(
        makeTextBox({
          id: nextId++,
          name: `InkText${nextId}`,
          x: Math.max(0, cx - 1800000),
          y: Math.max(0, cy - 250000),
          w: 3600000,
          h: 550000,
          paragraphs: [{ text: st.text, sizePt: 18, bold: true, color: clr, align: "ctr", rtl: true }],
        }),
      );
      continue;
    }

    if (st.points.length < 2) continue;
    const xs = st.points.map((p) => (p.x / 1000) * slideW);
    const ys = st.points.map((p) => (p.y / viewH) * slideH);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const w = Math.max(12700, maxX - minX);
    const h = Math.max(12700, maxY - minY);
    const lineW = Math.round(Math.max(1, st.tool === "highlighter" ? st.width * 3.5 : st.width) * 12700);
    const alpha = Math.round((st.tool === "highlighter" ? 0.35 : st.opacity || 1) * 100000);

    if (st.tool === "rectangle" || st.tool === "circle") {
      const prst = st.tool === "circle" ? "ellipse" : "roundRect";
      shapes.push(`<p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId++}" name="InkShape${nextId}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${Math.round(minX)}" y="${Math.round(minY)}"/><a:ext cx="${Math.round(w)}" cy="${Math.round(h)}"/></a:xfrm>
          <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
          <a:noFill/>
          <a:ln w="${lineW}"><a:solidFill><a:srgbClr val="${clr}"><a:alpha val="${alpha}"/></a:srgbClr></a:solidFill></a:ln>
        </p:spPr>
      </p:sp>`);
      continue;
    }

    const step = st.points.length > 80 ? Math.ceil(st.points.length / 80) : 1;
    const sampled = st.points.filter((_, idx) => idx === 0 || idx === st.points.length - 1 || idx % step === 0);
    const pathCmds = sampled
      .map((p, idx) => {
        const lx = Math.round((p.x / 1000) * slideW - minX);
        const ly = Math.round((p.y / viewH) * slideH - minY);
        return idx === 0 ? `<a:moveTo><a:pt x="${lx}" y="${ly}"/></a:moveTo>` : `<a:lnTo><a:pt x="${lx}" y="${ly}"/></a:lnTo>`;
      })
      .join("");
    const tailArrow = st.tool === "arrow" ? `<a:tailEnd type="triangle" w="med" len="med"/>` : "";

    shapes.push(`<p:sp>
      <p:nvSpPr><p:cNvPr id="${nextId++}" name="InkPath${nextId}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="${Math.round(minX)}" y="${Math.round(minY)}"/><a:ext cx="${Math.round(w)}" cy="${Math.round(h)}"/></a:xfrm>
        <a:custGeom>
          <a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/>
          <a:rect l="0" t="0" r="0" b="0"/>
          <a:pathLst><a:path w="${Math.round(w)}" h="${Math.round(h)}" fill="none">${pathCmds}</a:path></a:pathLst>
        </a:custGeom>
        <a:noFill/>
        <a:ln w="${lineW}" cap="rnd"><a:solidFill><a:srgbClr val="${clr}"><a:alpha val="${alpha}"/></a:srgbClr></a:solidFill><a:round/>${tailArrow}</a:ln>
      </p:spPr>
    </p:sp>`);
  }
  return shapes.join("");
}

export function generatePptxBuffer(params: {
  title: string;
  slides: PresentationSlide[];
  tokens: BrandTokens;
  aspectRatio: "16:9" | "4:3";
  annotationsBySlide?: Record<string, VectorStrokeInput[]>;
  includeAnnotations?: boolean;
  includeTeacherAnswers?: boolean;
  transitionStyle?: PptxTransitionStyle;
  animationLevel?: PptxAnimationLevel;
  clickToRevealAnswers?: boolean;
}): Buffer {
  const {
    slides,
    tokens,
    aspectRatio,
    annotationsBySlide,
    includeAnnotations = false,
    includeTeacherAnswers = true,
    transitionStyle = "slide",
    animationLevel = "dynamic",
    clickToRevealAnswers = true,
  } = params;

  const slideW = aspectRatio === "4:3" ? 9144000 : 12192000;
  const slideH = 6858000;
  const viewH = aspectRatio === "4:3" ? 750 : 562.5;

  const primary = hex6(tokens.primaryColor, "1D4ED8");
  const secondary = hex6(tokens.secondaryColor, "0284C7");
  const accent = hex6(tokens.accentColor, "F59E0B");
  const surface = hex6(tokens.surfaceColor, "F1F6FC");
  const card = hex6(tokens.cardColor, "FFFFFF");
  const textClr = hex6(tokens.textColor, "0F294A");
  const mutedClr = hex6(tokens.mutedTextColor, "475569");
  const footerBg = hex6(tokens.footerBgColor, "0E2A47");
  const successClr = hex6(tokens.successColor, "059669");
  const warningClr = hex6(tokens.warningColor, "D97706");
  const dangerClr = hex6(tokens.dangerColor, "DC2626");

  const darkSurface = isDarkHex(surface);
  const softBorder = darkSurface ? mixHex(card, "FFFFFF", 0.16) : mixHex(surface, textClr, 0.14);
  const tintPrimary = darkSurface ? mixHex(card, primary, 0.2) : mixHex("FFFFFF", primary, 0.08);
  const tintSuccess = darkSurface ? "064E3B" : "ECFDF5";
  const tintWarning = darkSurface ? "451A03" : "FFFBEB";
  const surfaceGradEnd = darkSurface ? mixHex(surface, "000000", 0.25) : mixHex(surface, primary, 0.06);
  const cardShadow: "none" | "subtle" | "elevated" =
    tokens.shadowStyle === "none" ? "none" : tokens.shadowStyle === "elevated" ? "elevated" : "subtle";
  const roundAdj = tokens.borderRadius === "sharp" ? 2500 : tokens.borderRadius === "pill" ? 14000 : 8000;

  const entries: Array<{ name: string; data: Buffer }> = [];
  const addXml = (name: string, xml: string) => entries.push({ name, data: Buffer.from(xml, "utf8") });

  const safeSlides: PresentationSlide[] = slides.length
    ? slides
    : [{ id: "empty", layout: "cover", layoutVariant: 0, direction: "rtl", title: params.title || "عرض تفاعلي" }];
  const slideCount = safeSlides.length;

  let mediaCounter = 1;
  const globalMediaEntries: Array<{ name: string; data: Buffer }> = [];
  const logoParsed = parseDataUrlImage(tokens.logoDataUrl);
  let logoMediaFile: string | null = null;
  if (logoParsed && tokens.logoPlacement !== "none") {
    logoMediaFile = `image${mediaCounter++}.${logoParsed.ext}`;
    globalMediaEntries.push({ name: `ppt/media/${logoMediaFile}`, data: logoParsed.data });
  }

  // [Content_Types].xml
  const slideOverrides = safeSlides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
         <Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`,
    )
    .join("");

  addXml(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Default Extension="png" ContentType="image/png"/>
      <Default Extension="jpeg" ContentType="image/jpeg"/>
      <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
      <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
      <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
      <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
      ${slideOverrides}
    </Types>`,
  );

  // _rels/.rels
  addXml(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
    </Relationships>`,
  );

  // ppt/presentation.xml & rels
  const sldIdList = safeSlides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("");
  const presRels = safeSlides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join("");

  addXml(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
      <p:sldIdLst>${sldIdList}</p:sldIdLst>
      <p:sldSz cx="${slideW}" cy="${slideH}"/>
      <p:notesSz cx="6858000" cy="9144000"/>
    </p:presentation>`,
  );

  addXml(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
      ${presRels}
    </Relationships>`,
  );

  addXml(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
      <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
      <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
    </p:sldMaster>`,
  );

  addXml(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
      <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
    </Relationships>`,
  );

  addXml(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
      <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
    </p:sldLayout>`,
  );

  addXml(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
    </Relationships>`,
  );

  addXml(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="StudioTheme">
      <a:themeElements>
        <a:clrScheme name="Studio">
          <a:dk1><a:srgbClr val="${textClr}"/></a:dk1><a:lt1><a:srgbClr val="${surface}"/></a:lt1>
          <a:dk2><a:srgbClr val="${footerBg}"/></a:dk2><a:lt2><a:srgbClr val="${card}"/></a:lt2>
          <a:accent1><a:srgbClr val="${primary}"/></a:accent1><a:accent2><a:srgbClr val="${secondary}"/></a:accent2>
          <a:accent3><a:srgbClr val="${successClr}"/></a:accent3><a:accent4><a:srgbClr val="${accent}"/></a:accent4>
          <a:accent5><a:srgbClr val="7C3AED"/></a:accent5><a:accent6><a:srgbClr val="${dangerClr}"/></a:accent6>
          <a:hlink><a:srgbClr val="${primary}"/></a:hlink><a:folHlink><a:srgbClr val="${secondary}"/></a:folHlink>
        </a:clrScheme>
        <a:fontScheme name="Cairo"><a:majorFont><a:latin typeface="Cairo"/><a:ea typeface=""/><a:cs typeface="Cairo"/></a:majorFont><a:minorFont><a:latin typeface="Cairo"/><a:ea typeface=""/><a:cs typeface="Cairo"/></a:minorFont></a:fontScheme>
        <a:fmtScheme name="Studio"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
      </a:themeElements>
    </a:theme>`,
  );

  const margin = 520000;
  const contentW = slideW - margin * 2;
  const AR_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
  const EN_LETTERS = ["A", "B", "C", "D", "E", "F"];

  safeSlides.forEach((slide, idx) => {
    const rtl = slide.direction !== "ltr";
    const align: "r" | "l" = rtl ? "r" : "l";
    const isCover = slide.layout === "cover";
    const isDivider = slide.layout === "section_divider";
    const isHeroDark = isCover || isDivider;
    const isQuestion = Boolean(slide.questionData) || slide.layout === "mcq_question" || slide.layout === "tf_question" || slide.layout === "essay_question";

    let spId = 2;
    const shapes: string[] = [];
    const anims: AnimEntry[] = [];
    const slideImages: EmbeddedImage[] = [];
    let relCounter = 3; // rId1 = slideLayout, rId2 = notesSlide

    const pushAnim = (
      id: number,
      trigger: "auto" | "click",
      delayMs: number,
      filter: AnimEntry["filter"] = "fade",
      durMs?: number,
    ) => {
      if (animationLevel === "none") return;
      anims.push({ spId: id, trigger, delayMs, filter, durMs });
    };

    const addEmbeddedSlideImage = (dataUrl?: string | null): string | null => {
      const parsed = parseDataUrlImage(dataUrl);
      if (!parsed) return null;
      const rId = `rId${relCounter++}`;
      const fileName = `image${mediaCounter++}.${parsed.ext}`;
      slideImages.push({ rId, fileName, ext: parsed.ext, data: parsed.data });
      globalMediaEntries.push({ name: `ppt/media/${fileName}`, data: parsed.data });
      return rId;
    };

    // ── Background XML (Rich Gradients + Decorative Geometric Accents) ──
    const bgXml = isCover
      ? `<p:bg><p:bgPr><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${footerBg}"/></a:gs><a:gs pos="55000"><a:srgbClr val="${mixHex(footerBg, primary, 0.35)}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${primary}"/></a:gs></a:gsLst><a:lin ang="2100000" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`
      : isDivider
        ? `<p:bg><p:bgPr><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${primary}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${footerBg}"/></a:gs></a:gsLst><a:lin ang="2700000" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`
        : `<p:bg><p:bgPr><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${surface}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${surfaceGradEnd}"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`;

    // Decorative top accent bar on all content slides
    if (!isHeroDark) {
      shapes.push(
        makeShape({
          id: spId++,
          name: "TopAccentRibbon",
          x: 0,
          y: 0,
          w: slideW,
          h: 92000,
          gradFrom: primary,
          gradTo: secondary,
          gradAngleDeg: 0,
        }),
      );
      // Subtle ambient geometric accent circle in far background corner
      shapes.push(
        makeShape({
          id: spId++,
          name: "AmbientOrb",
          x: rtl ? -800000 : slideW - 2200000,
          y: slideH - 2200000,
          w: 3000000,
          h: 3000000,
          prst: "ellipse",
          fillHex: primary,
          fillAlpha: darkSurface ? 0.08 : 0.045,
        }),
      );
    } else {
      // Dramatic Keynote geometric rings on Cover & Section Dividers
      shapes.push(
        makeShape({
          id: spId++,
          name: "HeroGlow1",
          x: rtl ? -1100000 : slideW - 3400000,
          y: -1100000,
          w: 4500000,
          h: 4500000,
          prst: "ellipse",
          fillHex: secondary,
          fillAlpha: 0.16,
        }),
      );
      shapes.push(
        makeShape({
          id: spId++,
          name: "HeroRing",
          x: rtl ? -700000 : slideW - 3000000,
          y: -700000,
          w: 3700000,
          h: 3700000,
          prst: "ellipse",
          borderHex: "FFFFFF",
          borderWidthPt: 1.5,
          borderAlpha: 0.18,
        }),
      );
      shapes.push(
        makeShape({
          id: spId++,
          name: "HeroAccentBar",
          x: 0,
          y: slideH - 110000,
          w: slideW,
          h: 110000,
          gradFrom: accent,
          gradTo: secondary,
          gradAngleDeg: 0,
        }),
      );
    }

    // Optional Brand Logo
    if (logoMediaFile && tokens.logoPlacement !== "none") {
      const logoRId = `rId${relCounter++}`;
      slideImages.push({ rId: logoRId, fileName: logoMediaFile, ext: logoParsed!.ext, data: logoParsed!.data });
      const lx = tokens.logoPlacement === "top-left" || tokens.logoPlacement === "bottom-left" ? margin : slideW - margin - 1100000;
      const ly = tokens.logoPlacement === "bottom-left" ? slideH - 760000 : 210000;
      shapes.push(makePictureShape({ id: spId++, name: "BrandLogo", rId: logoRId, x: lx, y: ly, w: 1100000, h: 420000 }));
    }

    // ── LAYOUT 1: COVER SLIDE ──
    if (isCover) {
      if (slide.eyebrow) {
        const eid = spId++;
        shapes.push(
          makeTextBox({
            id: eid,
            name: "CoverEyebrow",
            x: rtl ? slideW - margin - 4600000 : margin,
            y: 920000,
            w: 4600000,
            h: 450000,
            fillHex: accent,
            rounded: true,
            roundAdj: 50000,
            anchor: "ctr",
            paragraphs: [{ text: slide.eyebrow, sizePt: 13, bold: true, color: "0F172A", align: "ctr", rtl }],
          }),
        );
        pushAnim(eid, "auto", 60, "fade");
      }

      const titleId = spId++;
      const titlePt = adaptiveFontPt(slide.title, 38, 26, 42, 95);
      shapes.push(
        makeTextBox({
          id: titleId,
          name: "CoverTitle",
          x: margin,
          y: 1520000,
          w: contentW,
          h: 1700000,
          anchor: "t",
          paragraphs: [
            { text: slide.title, sizePt: titlePt, bold: true, color: "FFFFFF", align, rtl, spaceAfterPt: 10 },
            ...(slide.subtitle
              ? [{ text: slide.subtitle, sizePt: 17, color: "CBD5E1", align, rtl, spaceAfterPt: 4 }]
              : []),
          ],
        }),
      );
      pushAnim(titleId, "auto", 160, rtl ? "wipe(left)" : "wipe(right)");

      const barId = spId++;
      shapes.push(
        makeShape({
          id: barId,
          name: "CoverUnderline",
          x: rtl ? slideW - margin - 2200000 : margin,
          y: 3320000,
          w: 2200000,
          h: 95000,
          prst: "roundRect",
          roundAdj: 50000,
          gradFrom: accent,
          gradTo: secondary,
          gradAngleDeg: 0,
        }),
      );
      pushAnim(barId, "auto", 260, "fade");

      if (slide.items && slide.items.length > 0) {
        const kpis = slide.items.slice(0, 4);
        const gap = 200000;
        const kw = (contentW - gap * (kpis.length - 1)) / kpis.length;
        kpis.forEach((it, i) => {
          const kx = rtl ? slideW - margin - (i + 1) * kw - i * gap : margin + i * (kw + gap);
          const kid = spId++;
          shapes.push(
            makeTextBox({
              id: kid,
              name: `CoverKPI${i + 1}`,
              x: kx,
              y: 3920000,
              w: kw,
              h: 1650000,
              fillHex: "FFFFFF",
              fillAlpha: 0.11,
              borderHex: "FFFFFF",
              borderWidthPt: 0.75,
              rounded: true,
              roundAdj: 10000,
              anchor: "ctr",
              paragraphs: [
                { text: it.metric || it.body || "★", sizePt: 26, bold: true, color: accent, align: "ctr", rtl: false, spaceAfterPt: 4 },
                { text: it.title, sizePt: 13, bold: true, color: "FFFFFF", align: "ctr", rtl },
              ],
            }),
          );
          pushAnim(kid, "auto", 340 + i * 110, "wipe(up)");
        });
      }

      if (slide.sourceRef) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "CoverFooter",
            x: margin,
            y: slideH - 640000,
            w: contentW,
            h: 360000,
            paragraphs: [{ text: slide.sourceRef, sizePt: 11, color: "CBD5E1", align, rtl }],
          }),
        );
      }
    }
    // ── LAYOUT 2: SECTION DIVIDER ──
    else if (isDivider) {
      if (slide.eyebrow) {
        const eid = spId++;
        shapes.push(
          makeTextBox({
            id: eid,
            name: "DividerBadge",
            x: (slideW - 4400000) / 2,
            y: 1680000,
            w: 4400000,
            h: 460000,
            fillHex: "FFFFFF",
            fillAlpha: 0.16,
            borderHex: "FFFFFF",
            borderWidthPt: 0.75,
            rounded: true,
            roundAdj: 50000,
            anchor: "ctr",
            paragraphs: [{ text: slide.eyebrow, sizePt: 13, bold: true, color: "FFFFFF", align: "ctr", rtl }],
          }),
        );
        pushAnim(eid, "auto", 80, "fade");
      }

      const tid = spId++;
      shapes.push(
        makeTextBox({
          id: tid,
          name: "DividerTitle",
          x: margin + 400000,
          y: 2320000,
          w: contentW - 800000,
          h: 1900000,
          anchor: "ctr",
          paragraphs: [
            { text: slide.title, sizePt: adaptiveFontPt(slide.title, 36, 25, 38, 90), bold: true, color: "FFFFFF", align: "ctr", rtl, spaceAfterPt: 12 },
            ...(slide.subtitle ? [{ text: slide.subtitle, sizePt: 17, color: "E2E8F0", align: "ctr" as const, rtl }] : []),
          ],
        }),
      );
      pushAnim(tid, "auto", 180, "wipe(up)");

      shapes.push(
        makeShape({
          id: spId++,
          name: "DividerRule",
          x: (slideW - 1800000) / 2,
          y: 4400000,
          w: 1800000,
          h: 80000,
          prst: "roundRect",
          roundAdj: 50000,
          fillHex: accent,
        }),
      );

      if (slide.bullets?.length) {
        const pills = slide.bullets.slice(0, 4);
        const pw = Math.min(2500000, (contentW - 150000 * (pills.length - 1)) / pills.length);
        const totalW = pw * pills.length + 150000 * (pills.length - 1);
        const startX = (slideW - totalW) / 2;
        pills.forEach((b, bi) => {
          const pid = spId++;
          shapes.push(
            makeTextBox({
              id: pid,
              name: `DividerPill${bi + 1}`,
              x: startX + bi * (pw + 150000),
              y: 4720000,
              w: pw,
              h: 520000,
              fillHex: "FFFFFF",
              fillAlpha: 0.14,
              rounded: true,
              roundAdj: 25000,
              anchor: "ctr",
              paragraphs: [{ text: b, sizePt: 12, bold: true, color: "FFFFFF", align: "ctr", rtl }],
            }),
          );
          pushAnim(pid, "auto", 300 + bi * 90, "fade");
        });
      }
    }
    // ── CONTENT & QUESTION SLIDES ──
    else {
      // Standard Pro Header: Eyebrow Pill + Slide Counter + Title/Subtitle
      const eyebrowText =
        slide.eyebrow ||
        (slide.layout === "mcq_question"
          ? rtl ? "اختيار من متعدد" : "Multiple Choice"
          : slide.layout === "tf_question"
            ? rtl ? "صواب أم خطأ" : "True or False"
            : slide.layout === "essay_question"
              ? rtl ? "سؤال مقالي" : "Essay Question"
              : undefined);

      if (eyebrowText) {
        const eid = spId++;
        const ew = Math.min(5400000, Math.max(2400000, eyebrowText.length * 115000 + 500000));
        shapes.push(
          makeTextBox({
            id: eid,
            name: "EyebrowPill",
            x: rtl ? slideW - margin - ew : margin,
            y: 230000,
            w: ew,
            h: 390000,
            gradFrom: primary,
            gradTo: secondary,
            gradAngleDeg: 0,
            rounded: true,
            roundAdj: 50000,
            anchor: "ctr",
            padX: 110000,
            padY: 40000,
            paragraphs: [{ text: eyebrowText, sizePt: 12, bold: true, color: "FFFFFF", align: "ctr", rtl }],
          }),
        );
        pushAnim(eid, "auto", 40, "fade");
      }

      if (tokens.showPageNumbers !== false) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "PageNumBadge",
            x: rtl ? margin : slideW - margin - 1150000,
            y: 230000,
            w: 1150000,
            h: 380000,
            fillHex: tintPrimary,
            borderHex: softBorder,
            borderWidthPt: 0.75,
            rounded: true,
            roundAdj: 20000,
            anchor: "ctr",
            padX: 60000,
            padY: 30000,
            paragraphs: [
              { text: `${idx + 1} / ${slideCount}`, sizePt: 11, bold: true, color: primary, align: "ctr", rtl: false },
            ],
          }),
        );
      }

      // On Question Slides, avoid duplicating the prompt in both Title AND Question Box!
      let bodyY = 1650000;
      if (isQuestion && slide.questionData) {
        if (slide.subtitle) {
          const subId = spId++;
          shapes.push(
            makeTextBox({
              id: subId,
              name: "QuestionLessonSubtitle",
              x: margin,
              y: 670000,
              w: contentW,
              h: 340000,
              padX: 20000,
              padY: 20000,
              paragraphs: [{ text: slide.subtitle, sizePt: 13, bold: true, color: mutedClr, align, rtl }],
            }),
          );
          pushAnim(subId, "auto", 80, "fade");
        }
        bodyY = slide.subtitle ? 1050000 : 760000;
      } else {
        const titleId = spId++;
        const titlePt = adaptiveFontPt(slide.title, 26, 19, 44, 105);
        shapes.push(
          makeTextBox({
            id: titleId,
            name: "SlideTitle",
            x: margin,
            y: 690000,
            w: contentW,
            h: slide.subtitle ? 880000 : 620000,
            padX: 30000,
            padY: 20000,
            paragraphs: [
              { text: slide.title, sizePt: titlePt, bold: true, color: textClr, align, rtl, spaceAfterPt: 4 },
              ...(slide.subtitle ? [{ text: slide.subtitle, sizePt: 13.5, color: mutedClr, align, rtl, spaceAfterPt: 0 }] : []),
            ],
          }),
        );
        pushAnim(titleId, "auto", 80, rtl ? "wipe(left)" : "wipe(right)");
        bodyY = slide.subtitle ? 1620000 : 1380000;
      }

      const hasFooterBar = Boolean(slide.takeaway || slide.sourceRef);
      const footerTop = slide.takeaway ? slideH - 820000 : slideH - 520000;
      const bodyH = (hasFooterBar ? footerTop - 160000 : slideH - 360000) - bodyY;

      // ── A. QUESTION SLIDES (MCQ / True-False / Essay) ──
      if (slide.questionData) {
        const q = slide.questionData;
        const promptH = q.options?.length ? Math.min(1480000, Math.max(1080000, Math.ceil(q.prompt.length / 80) * 340000 + 480000)) : 1480000;
        const promptPt = adaptiveFontPt(q.prompt, 19, 14, 90, 240);

        const qCardId = spId++;
        shapes.push(
          makeTextBox({
            id: qCardId,
            name: "QuestionPromptCard",
            x: margin,
            y: bodyY,
            w: contentW,
            h: promptH,
            fillHex: card,
            borderHex: primary,
            borderWidthPt: 1.5,
            rounded: true,
            roundAdj,
            shadow: cardShadow,
            anchor: "ctr",
            padX: 240000,
            padY: 120000,
            paragraphs: [{ text: q.prompt, sizePt: promptPt, bold: true, color: textClr, align, rtl, lineSpacingPct: 120 }],
          }),
        );
        // Side accent bar inside question card
        const qStripId = spId++;
        shapes.push(
          makeShape({
            id: qStripId,
            name: "QuestionAccentStrip",
            x: rtl ? margin + contentW - 110000 : margin,
            y: bodyY + 110000,
            w: 110000,
            h: promptH - 220000,
            prst: "roundRect",
            roundAdj: 50000,
            gradFrom: primary,
            gradTo: secondary,
          }),
        );
        pushAnim(qCardId, "auto", 140, "fade");
        pushAnim(qStripId, "auto", 140, "fade");

        if (q.options && q.options.length > 0) {
          const optCount = Math.min(6, q.options.length);
          const cols = 2;
          const rows = Math.ceil(optCount / cols);
          const gapX = 200000;
          const gapY = 150000;
          const optStartY = bodyY + promptH + 200000;
          const reserveExplain = includeTeacherAnswers && q.explanation ? 920000 : 0;
          const availOptH = Math.max(1200000, bodyY + bodyH - optStartY - reserveExplain);
          const optH = Math.min(1020000, (availOptH - gapY * (rows - 1)) / rows);
          const optW = (contentW - gapX) / cols;
          const letters = rtl ? AR_LETTERS : EN_LETTERS;

          q.options.slice(0, optCount).forEach((opt, oi) => {
            const col = oi % cols;
            const row = Math.floor(oi / cols);
            const ox = rtl ? slideW - margin - (col + 1) * optW - col * gapX : margin + col * (optW + gapX);
            const oy = optStartY + row * (optH + gapY);
            const isCorrect = includeTeacherAnswers && oi === q.correctIndex;
            const badgeSize = Math.min(460000, optH - 220000);
            const badgeX = rtl ? ox + optW - badgeSize - 130000 : ox + 130000;
            const badgeY = oy + (optH - badgeSize) / 2;
            const textX = rtl ? ox + 120000 : ox + badgeSize + 240000;
            const textW = optW - badgeSize - 360000;
            const optPt = adaptiveFontPt(opt, 15, 11.5, 45, 130);

            // Base option card (appears automatically with stagger)
            const cardId = spId++;
            shapes.push(
              makeShape({
                id: cardId,
                name: `OptionCard${oi + 1}`,
                x: ox,
                y: oy,
                w: optW,
                h: optH,
                prst: "roundRect",
                roundAdj,
                fillHex: isCorrect && !clickToRevealAnswers ? tintSuccess : card,
                borderHex: isCorrect && !clickToRevealAnswers ? successClr : softBorder,
                borderWidthPt: isCorrect && !clickToRevealAnswers ? 2 : 1,
                shadow: cardShadow,
              }),
            );
            const badgeId = spId++;
            shapes.push(
              makeTextBox({
                id: badgeId,
                name: `OptionBadge${oi + 1}`,
                x: badgeX,
                y: badgeY,
                w: badgeSize,
                h: badgeSize,
                prst: "ellipse",
                fillHex: isCorrect && !clickToRevealAnswers ? successClr : tintPrimary,
                anchor: "ctr",
                padX: 10000,
                padY: 10000,
                paragraphs: [
                  {
                    text: letters[oi] || String(oi + 1),
                    sizePt: 14,
                    bold: true,
                    color: isCorrect && !clickToRevealAnswers ? "FFFFFF" : primary,
                    align: "ctr",
                    rtl,
                    spaceAfterPt: 0,
                  },
                ],
              }),
            );
            const textId = spId++;
            shapes.push(
              makeTextBox({
                id: textId,
                name: `OptionText${oi + 1}`,
                x: textX,
                y: oy + 50000,
                w: textW,
                h: optH - 100000,
                anchor: "ctr",
                padX: 40000,
                padY: 30000,
                paragraphs: [
                  {
                    text: opt,
                    sizePt: optPt,
                    bold: isCorrect && !clickToRevealAnswers,
                    color: isCorrect && !clickToRevealAnswers ? (darkSurface ? "FFFFFF" : "065F46") : textClr,
                    align,
                    rtl,
                    spaceAfterPt: 0,
                  },
                ],
              }),
            );

            const autoDelay = 240 + oi * 100;
            pushAnim(cardId, "auto", autoDelay, "fade");
            pushAnim(badgeId, "auto", autoDelay, "fade");
            pushAnim(textId, "auto", autoDelay, "fade");

            // Click-to-reveal emerald highlight overlay for the correct answer in PowerPoint!
            if (isCorrect && clickToRevealAnswers && animationLevel !== "none") {
              const revCardId = spId++;
              shapes.push(
                makeShape({
                  id: revCardId,
                  name: `CorrectOverlayCard${oi + 1}`,
                  x: ox,
                  y: oy,
                  w: optW,
                  h: optH,
                  prst: "roundRect",
                  roundAdj,
                  fillHex: tintSuccess,
                  borderHex: successClr,
                  borderWidthPt: 2.25,
                  shadow: cardShadow,
                }),
              );
              const revBadgeId = spId++;
              shapes.push(
                makeTextBox({
                  id: revBadgeId,
                  name: `CorrectOverlayBadge${oi + 1}`,
                  x: badgeX,
                  y: badgeY,
                  w: badgeSize,
                  h: badgeSize,
                  prst: "ellipse",
                  fillHex: successClr,
                  anchor: "ctr",
                  padX: 10000,
                  padY: 10000,
                  paragraphs: [{ text: "✓", sizePt: 16, bold: true, color: "FFFFFF", align: "ctr", rtl: false, spaceAfterPt: 0 }],
                }),
              );
              const revTextId = spId++;
              shapes.push(
                makeTextBox({
                  id: revTextId,
                  name: `CorrectOverlayText${oi + 1}`,
                  x: textX,
                  y: oy + 50000,
                  w: textW,
                  h: optH - 100000,
                  anchor: "ctr",
                  padX: 40000,
                  padY: 30000,
                  paragraphs: [
                    {
                      text: opt,
                      sizePt: optPt,
                      bold: true,
                      color: darkSurface ? "FFFFFF" : "065F46",
                      align,
                      rtl,
                      spaceAfterPt: 0,
                    },
                  ],
                }),
              );
              pushAnim(revCardId, "click", 0, "fade", 380);
              pushAnim(revBadgeId, "click", 0, "fade", 380);
              pushAnim(revTextId, "click", 0, "fade", 380);
            }
          });

          // Explanation / Correct Answer Banner (animates in on click with answer!)
          if (includeTeacherAnswers && (q.explanation || (q.correctIndex === undefined && q.correctAnswer))) {
            const expText = q.explanation || `${rtl ? "الإجابة الصحيحة" : "Correct Answer"}: ${q.correctAnswer}`;
            const expY = optStartY + rows * (optH + gapY) + 40000;
            const expH = Math.max(580000, bodyY + bodyH - expY);
            const expId = spId++;
            shapes.push(
              makeTextBox({
                id: expId,
                name: "AnswerExplanationBanner",
                x: margin,
                y: expY,
                w: contentW,
                h: Math.min(820000, expH),
                fillHex: tintSuccess,
                borderHex: successClr,
                borderWidthPt: 1.25,
                rounded: true,
                roundAdj,
                anchor: "ctr",
                padX: 180000,
                padY: 60000,
                paragraphs: [
                  {
                    text: `${rtl ? "✓ الإجابة والشرح:" : "✓ Answer & Explanation:"} ${expText}`,
                    sizePt: adaptiveFontPt(expText, 13.5, 11, 90, 220),
                    bold: true,
                    color: darkSurface ? "D1FAE5" : "065F46",
                    align,
                    rtl,
                    spaceAfterPt: 0,
                  },
                ],
              }),
            );
            pushAnim(expId, clickToRevealAnswers ? "click" : "auto", clickToRevealAnswers ? 0 : 650, "wipe(up)");
          }
        } else if (includeTeacherAnswers && q.modelAnswer) {
          // Essay Model Answer Card with Emerald Header Bar (animates in on click!)
          const ansY = bodyY + promptH + 220000;
          const ansH = Math.max(1800000, bodyY + bodyH - ansY);
          const hdrH = 440000;
          const ansCardId = spId++;
          shapes.push(
            makeShape({
              id: ansCardId,
              name: "EssayAnswerCardBg",
              x: margin,
              y: ansY,
              w: contentW,
              h: ansH,
              prst: "roundRect",
              roundAdj,
              fillHex: tintSuccess,
              borderHex: successClr,
              borderWidthPt: 1.5,
              shadow: cardShadow,
            }),
          );
          const ansHdrId = spId++;
          shapes.push(
            makeTextBox({
              id: ansHdrId,
              name: "EssayAnswerHeader",
              x: margin,
              y: ansY,
              w: contentW,
              h: hdrH,
              fillHex: successClr,
              rounded: true,
              roundAdj: 4000,
              anchor: "ctr",
              padX: 180000,
              padY: 40000,
              paragraphs: [
                {
                  text: rtl ? "✓ الإجابة النموذجية المعتمدة" : "✓ Model Answer",
                  sizePt: 13.5,
                  bold: true,
                  color: "FFFFFF",
                  align,
                  rtl,
                  spaceAfterPt: 0,
                },
              ],
            }),
          );
          const ansBodyId = spId++;
          const ansPt = adaptiveFontPt(q.modelAnswer, 16, 12, 160, 420);
          shapes.push(
            makeTextBox({
              id: ansBodyId,
              name: "EssayAnswerBody",
              x: margin + 80000,
              y: ansY + hdrH + 70000,
              w: contentW - 160000,
              h: ansH - hdrH - 140000,
              anchor: "t",
              padX: 140000,
              padY: 60000,
              paragraphs: [
                {
                  text: q.modelAnswer,
                  sizePt: ansPt,
                  bold: false,
                  color: darkSurface ? "ECFDF5" : "064E3B",
                  align,
                  rtl,
                  lineSpacingPct: 128,
                },
              ],
            }),
          );
          const trig = clickToRevealAnswers ? "click" : "auto";
          const delay = clickToRevealAnswers ? 0 : 380;
          pushAnim(ansCardId, trig, delay, "wipe(up)");
          pushAnim(ansHdrId, trig, delay, "fade");
          pushAnim(ansBodyId, trig, delay, "fade");
        }
      }
      // ── B. COMPARISON / PROS-CONS / BEFORE-AFTER ──
      else if (slide.leftColumn && slide.rightColumn) {
        const gap = 240000;
        const colW = (contentW - gap) / 2;
        const isProsCons = slide.layout === "pros_cons";
        const cols = [
          { data: slide.leftColumn, x: rtl ? slideW - margin - colW : margin, accent: isProsCons ? successClr : primary },
          { data: slide.rightColumn, x: rtl ? margin : margin + colW + gap, accent: isProsCons ? dangerClr : secondary },
        ];
        cols.forEach((col, ci) => {
          const hdrH = 520000;
          const bgId = spId++;
          shapes.push(
            makeShape({
              id: bgId,
              name: `ComparisonColBg${ci + 1}`,
              x: col.x,
              y: bodyY,
              w: colW,
              h: bodyH,
              prst: "roundRect",
              roundAdj,
              fillHex: card,
              borderHex: softBorder,
              borderWidthPt: 1,
              shadow: cardShadow,
            }),
          );
          const hdrId = spId++;
          shapes.push(
            makeTextBox({
              id: hdrId,
              name: `ComparisonColHdr${ci + 1}`,
              x: col.x,
              y: bodyY,
              w: colW,
              h: hdrH,
              fillHex: col.accent,
              rounded: true,
              roundAdj: 4000,
              anchor: "ctr",
              padX: 160000,
              padY: 40000,
              paragraphs: [{ text: col.data.title, sizePt: 16, bold: true, color: "FFFFFF", align, rtl, spaceAfterPt: 0 }],
            }),
          );
          const ptsId = spId++;
          const ptSize = adaptiveFontPt(col.data.points.join(" "), 14.5, 11.5, 180, 480);
          shapes.push(
            makeTextBox({
              id: ptsId,
              name: `ComparisonColPts${ci + 1}`,
              x: col.x + 60000,
              y: bodyY + hdrH + 80000,
              w: colW - 120000,
              h: bodyH - hdrH - 140000,
              padX: 120000,
              padY: 60000,
              paragraphs: col.data.points.slice(0, 7).map((pt) => ({
                text: `●  ${pt}`,
                sizePt: ptSize,
                color: textClr,
                align,
                rtl,
                spaceAfterPt: 8,
                lineSpacingPct: 118,
              })),
            }),
          );
          const d = 180 + ci * 180;
          pushAnim(bgId, "auto", d, "wipe(up)");
          pushAnim(hdrId, "auto", d, "fade");
          pushAnim(ptsId, "auto", d + 80, "fade");
        });
      }
      // ── C. PROCESS / TIMELINE / WORKFLOW / CAUSE-EFFECT ──
      else if (
        (slide.layout === "process" ||
          slide.layout === "timeline" ||
          slide.layout === "workflow" ||
          slide.layout === "cause_effect") &&
        ((slide.items && slide.items.length > 0) || (slide.bullets && slide.bullets.length > 0))
      ) {
        const steps =
          slide.items && slide.items.length > 0
            ? slide.items.slice(0, 4)
            : (slide.bullets || []).slice(0, 4).map((b, i) => ({ title: rtl ? `الخطوة ${i + 1}` : `Step ${i + 1}`, body: b, metric: String(i + 1) }));
        const arrowGap = 240000;
        const stepW = (contentW - arrowGap * (steps.length - 1)) / steps.length;
        const stepH = Math.min(3500000, bodyH - 120000);
        const stepY = bodyY + (bodyH - stepH) / 2;

        steps.forEach((st, i) => {
          const sx = rtl ? slideW - margin - (i + 1) * stepW - i * arrowGap : margin + i * (stepW + arrowGap);
          const colAccent = i % 2 === 0 ? primary : secondary;
          const cardId = spId++;
          shapes.push(
            makeShape({
              id: cardId,
              name: `StepCard${i + 1}`,
              x: sx,
              y: stepY,
              w: stepW,
              h: stepH,
              prst: "roundRect",
              roundAdj,
              fillHex: card,
              borderHex: softBorder,
              borderWidthPt: 1,
              shadow: cardShadow,
            }),
          );
          // Top colored accent cap
          const capId = spId++;
          shapes.push(
            makeShape({
              id: capId,
              name: `StepCap${i + 1}`,
              x: sx + 140000,
              y: stepY,
              w: stepW - 280000,
              h: 75000,
              prst: "roundRect",
              roundAdj: 50000,
              fillHex: colAccent,
            }),
          );
          // Circular step badge
          const badgeId = spId++;
          const bSize = 540000;
          shapes.push(
            makeTextBox({
              id: badgeId,
              name: `StepNum${i + 1}`,
              x: sx + (stepW - bSize) / 2,
              y: stepY + 220000,
              w: bSize,
              h: bSize,
              prst: "ellipse",
              fillHex: colAccent,
              anchor: "ctr",
              padX: 10000,
              padY: 10000,
              paragraphs: [{ text: st.metric || String(i + 1), sizePt: 17, bold: true, color: "FFFFFF", align: "ctr", rtl: false, spaceAfterPt: 0 }],
            }),
          );
          const bodyId = spId++;
          shapes.push(
            makeTextBox({
              id: bodyId,
              name: `StepText${i + 1}`,
              x: sx + 60000,
              y: stepY + 860000,
              w: stepW - 120000,
              h: stepH - 960000,
              padX: 90000,
              padY: 40000,
              paragraphs: [
                { text: st.title, sizePt: 15, bold: true, color: textClr, align: "ctr", rtl, spaceAfterPt: 8 },
                ...(st.body ? [{ text: st.body, sizePt: adaptiveFontPt(st.body, 13, 10.5, 65, 160), color: mutedClr, align: "ctr" as const, rtl, lineSpacingPct: 118 }] : []),
              ],
            }),
          );
          const d = 160 + i * 160;
          pushAnim(cardId, "auto", d, "wipe(up)");
          pushAnim(capId, "auto", d, "fade");
          pushAnim(badgeId, "auto", d + 50, "fade");
          pushAnim(bodyId, "auto", d + 80, "fade");

          // Directional connecting arrow between steps
          if (i < steps.length - 1) {
            const arrId = spId++;
            const ax = rtl ? sx - arrowGap + 35000 : sx + stepW + 35000;
            shapes.push(
              makeShape({
                id: arrId,
                name: `StepArrow${i + 1}`,
                x: ax,
                y: stepY + stepH / 2 - 120000,
                w: arrowGap - 70000,
                h: 240000,
                prst: rtl ? "leftArrow" : "rightArrow",
                fillHex: primary,
                fillAlpha: 0.45,
              }),
            );
            pushAnim(arrId, "auto", d + 120, "fade");
          }
        });
      }
      // ── D. ARCHITECTURE / LAYERED / NETWORK / MIND MAP ──
      else if (
        (slide.layout === "architecture" ||
          slide.layout === "network_diagram" ||
          slide.layout === "layered_architecture" ||
          slide.layout === "hierarchy" ||
          slide.layout === "mind_map" ||
          slide.layout === "concept_diagram") &&
        ((slide.diagramNodes && slide.diagramNodes.length > 0) || (slide.items && slide.items.length > 0))
      ) {
        const nodes =
          slide.diagramNodes && slide.diagramNodes.length > 0
            ? slide.diagramNodes.slice(0, 6)
            : (slide.items || []).slice(0, 6).map((it, i) => ({ id: `n-${i}`, label: it.title, sublabel: it.body }));
        const isLayered = slide.layout === "layered_architecture" || slide.layout === "hierarchy";

        if (isLayered) {
          const gapY = 140000;
          const layerH = Math.min(920000, (bodyH - gapY * (nodes.length - 1)) / nodes.length);
          nodes.forEach((n, ni) => {
            const inset = ni * 220000;
            const lw = Math.max(contentW * 0.55, contentW - inset * 2);
            const lx = (slideW - lw) / 2;
            const ly = bodyY + ni * (layerH + gapY);
            const clr = ni % 3 === 0 ? primary : ni % 3 === 1 ? secondary : footerBg;
            const lid = spId++;
            shapes.push(
              makeTextBox({
                id: lid,
                name: `Layer${ni + 1}`,
                x: lx,
                y: ly,
                w: lw,
                h: layerH,
                fillHex: clr,
                rounded: true,
                roundAdj: 12000,
                shadow: cardShadow,
                anchor: "ctr",
                paragraphs: [
                  { text: n.label, sizePt: 16, bold: true, color: "FFFFFF", align: "ctr", rtl, spaceAfterPt: 2 },
                  ...(n.sublabel ? [{ text: n.sublabel, sizePt: 12, color: "E2E8F0", align: "ctr" as const, rtl, spaceAfterPt: 0 }] : []),
                ],
              }),
            );
            pushAnim(lid, "auto", 160 + ni * 140, "wipe(up)");
          });
        } else {
          // Node Grid with colored header badges
          const cols = nodes.length <= 3 ? nodes.length : 3;
          const rows = Math.ceil(nodes.length / cols);
          const gap = 220000;
          const nw = (contentW - gap * (cols - 1)) / cols;
          const nh = Math.min(1850000, (bodyH - gap * (rows - 1)) / rows);
          nodes.forEach((n, ni) => {
            const col = ni % cols;
            const row = Math.floor(ni / cols);
            const nx = rtl ? slideW - margin - (col + 1) * nw - col * gap : margin + col * (nw + gap);
            const ny = bodyY + row * (nh + gap);
            const clr = ni % 2 === 0 ? primary : secondary;
            const nid = spId++;
            shapes.push(
              makeTextBox({
                id: nid,
                name: `Node${ni + 1}`,
                x: nx,
                y: ny,
                w: nw,
                h: nh,
                fillHex: card,
                borderHex: clr,
                borderWidthPt: 1.5,
                rounded: true,
                roundAdj,
                shadow: cardShadow,
                anchor: "ctr",
                paragraphs: [
                  { text: n.label, sizePt: 15.5, bold: true, color: clr, align: "ctr", rtl, spaceAfterPt: 6 },
                  ...(n.sublabel ? [{ text: n.sublabel, sizePt: 12.5, color: mutedClr, align: "ctr" as const, rtl }] : []),
                ],
              }),
            );
            pushAnim(nid, "auto", 160 + ni * 110, "fade");
          });
        }
      }
      // ── E. CODE EXPLANATION / ALGORITHM VISUALIZATION ──
      else if (slide.codeBlock) {
        const hasSteps = Boolean(slide.codeBlock.steps?.length || slide.algorithmSteps?.length);
        const codeW = hasSteps ? Math.round(contentW * 0.56) : contentW;
        const codeX = rtl ? margin : margin; // Code is always LTR on left or full width
        const winHdrH = 360000;

        const winBgId = spId++;
        shapes.push(
          makeShape({
            id: winBgId,
            name: "CodeWindowBg",
            x: codeX,
            y: bodyY,
            w: codeW,
            h: bodyH,
            prst: "roundRect",
            roundAdj: 6000,
            fillHex: "0F172A",
            borderHex: secondary,
            borderWidthPt: 1.25,
            shadow: "elevated",
          }),
        );
        // Terminal chrome dots (red, amber, green)
        ["EF4444", "F59E0B", "10B981"].forEach((dotClr, di) => {
          shapes.push(
            makeShape({
              id: spId++,
              name: `TermDot${di + 1}`,
              x: codeX + 160000 + di * 190000,
              y: bodyY + 120000,
              w: 115000,
              h: 115000,
              prst: "ellipse",
              fillHex: dotClr,
            }),
          );
        });
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "CodeLangTag",
            x: codeX + codeW - 1800000,
            y: bodyY + 60000,
            w: 1650000,
            h: 240000,
            anchor: "ctr",
            padX: 30000,
            padY: 10000,
            paragraphs: [{ text: (slide.codeBlock.language || "CODE").toUpperCase(), sizePt: 10, bold: true, color: "94A3B8", align: "r", rtl: false, spaceAfterPt: 0 }],
          }),
        );
        const codeTextId = spId++;
        shapes.push(
          makeTextBox({
            id: codeTextId,
            name: "CodeSource",
            x: codeX + 80000,
            y: bodyY + winHdrH + 30000,
            w: codeW - 160000,
            h: bodyH - winHdrH - 90000,
            padX: 110000,
            padY: 50000,
            paragraphs: slide.codeBlock.code.split("\n").slice(0, 16).map((line) => ({
              text: line || " ",
              sizePt: 12.5,
              color: "E2E8F0",
              align: "l" as const,
              rtl: false,
              font: "Consolas",
              spaceAfterPt: 2,
            })),
          }),
        );
        pushAnim(winBgId, "auto", 140, "fade");
        pushAnim(codeTextId, "auto", 220, "fade");

        if (hasSteps) {
          const stepsList =
            slide.algorithmSteps?.length
              ? slide.algorithmSteps.map((s) => `${s.note}${s.state ? ` [${s.state}]` : ""}`)
              : slide.codeBlock.steps || [];
          const stepsX = codeX + codeW + 220000;
          const stepsW = contentW - codeW - 220000;
          const gapY = 120000;
          const sCount = Math.min(5, stepsList.length);
          const sh = Math.min(800000, (bodyH - gapY * (sCount - 1)) / sCount);
          stepsList.slice(0, sCount).forEach((s, si) => {
            const sid = spId++;
            shapes.push(
              makeTextBox({
                id: sid,
                name: `CodeStep${si + 1}`,
                x: stepsX,
                y: bodyY + si * (sh + gapY),
                w: stepsW,
                h: sh,
                fillHex: card,
                borderHex: softBorder,
                borderWidthPt: 1,
                rounded: true,
                roundAdj,
                shadow: cardShadow,
                anchor: "ctr",
                padX: 130000,
                padY: 50000,
                paragraphs: [
                  { text: `${si + 1}. ${s}`, sizePt: adaptiveFontPt(s, 13.5, 11, 55, 130), bold: true, color: textClr, align, rtl, spaceAfterPt: 0 },
                ],
              }),
            );
            pushAnim(sid, "auto", 260 + si * 130, "wipe(up)");
          });
        }
      }
      // ── F. DATA DASHBOARD / STATISTICS (Native Visual Bar Chart!) ──
      else if (slide.chartData?.series?.length) {
        const series = slide.chartData.series.slice(0, 6);
        const maxVal = Math.max(1, ...series.map((s) => Number(s.value) || 0));
        const unit = slide.chartData.unit ? ` ${slide.chartData.unit}` : "";
        const chartCardId = spId++;
        shapes.push(
          makeShape({
            id: chartCardId,
            name: "ChartContainer",
            x: margin,
            y: bodyY,
            w: contentW,
            h: bodyH,
            prst: "roundRect",
            roundAdj,
            fillHex: card,
            borderHex: softBorder,
            borderWidthPt: 1,
            shadow: cardShadow,
          }),
        );
        pushAnim(chartCardId, "auto", 140, "fade");

        const padTop = 260000;
        const rowGap = 150000;
        const rowH = Math.min(540000, (bodyH - padTop * 2 - rowGap * (series.length - 1)) / series.length);
        const labelW = 2800000;
        const valW = 1100000;
        const trackW = contentW - labelW - valW - 760000;
        const palette = [primary, secondary, successClr, accent, "7C3AED", dangerClr];

        series.forEach((pt, si) => {
          const ry = bodyY + padTop + si * (rowH + rowGap);
          const barW = Math.max(200000, (Math.max(0, Number(pt.value) || 0) / maxVal) * trackW);
          const lblX = rtl ? margin + contentW - labelW - 200000 : margin + 200000;
          const trackX = rtl ? margin + valW + 280000 : margin + labelW + 280000;
          const barX = rtl ? trackX + (trackW - barW) : trackX;
          const valX = rtl ? margin + 160000 : margin + contentW - valW - 160000;

          shapes.push(
            makeTextBox({
              id: spId++,
              name: `ChartLabel${si + 1}`,
              x: lblX,
              y: ry,
              w: labelW,
              h: rowH,
              anchor: "ctr",
              padX: 40000,
              padY: 10000,
              paragraphs: [{ text: pt.label, sizePt: 13.5, bold: true, color: textClr, align, rtl, spaceAfterPt: 0 }],
            }),
          );
          // Background track
          shapes.push(
            makeShape({
              id: spId++,
              name: `ChartTrack${si + 1}`,
              x: trackX,
              y: ry + rowH * 0.2,
              w: trackW,
              h: rowH * 0.6,
              prst: "roundRect",
              roundAdj: 50000,
              fillHex: tintPrimary,
            }),
          );
          // Animated value bar
          const barId = spId++;
          shapes.push(
            makeShape({
              id: barId,
              name: `ChartBar${si + 1}`,
              x: barX,
              y: ry + rowH * 0.2,
              w: barW,
              h: rowH * 0.6,
              prst: "roundRect",
              roundAdj: 50000,
              fillHex: palette[si % palette.length],
            }),
          );
          const valId = spId++;
          shapes.push(
            makeTextBox({
              id: valId,
              name: `ChartVal${si + 1}`,
              x: valX,
              y: ry,
              w: valW,
              h: rowH,
              anchor: "ctr",
              padX: 30000,
              padY: 10000,
              paragraphs: [{ text: `${pt.value}${unit}`, sizePt: 14, bold: true, color: palette[si % palette.length], align: "ctr", rtl: false, spaceAfterPt: 0 }],
            }),
          );
          pushAnim(barId, "auto", 220 + si * 110, rtl ? "wipe(left)" : "wipe(right)");
          pushAnim(valId, "auto", 280 + si * 110, "fade");
        });
      }
      // ── G. DEFINITION / CONCEPT EXPLANATION WITH HERO CARD + OPTIONAL IMAGE / EXAMPLES ──
      else if (slide.layout === "definition" || slide.layout === "concept_explanation" || slide.layout === "case_study") {
        const imgRId = addEmbeddedSlideImage(slide.imageUrl);
        const hasItems = Boolean(slide.items && slide.items.length > 0);
        const mainH = hasItems ? Math.round(bodyH * 0.52) : bodyH;
        const hasSidePanel = Boolean(imgRId || slide.layout === "definition");
        const mainW = hasSidePanel ? Math.round(contentW * 0.68) : contentW;
        const mainX = rtl ? margin + (contentW - mainW) : margin;
        const sideW = contentW - mainW - 220000;
        const sideX = rtl ? margin : margin + mainW + 220000;

        const paras: TextPara[] = [];
        if (slide.body) {
          paras.push({
            text: slide.body,
            sizePt: adaptiveFontPt(slide.body, 17.5, 13, 120, 340),
            bold: slide.layout === "definition",
            color: textClr,
            align,
            rtl,
            spaceAfterPt: 8,
            lineSpacingPct: 126,
          });
        }
        if (slide.bullets?.length) {
          slide.bullets.slice(0, 6).forEach((b) =>
            paras.push({
              text: `▸  ${b}`,
              sizePt: adaptiveFontPt(b, 15, 12, 80, 200),
              color: textClr,
              align,
              rtl,
              spaceAfterPt: 6,
              lineSpacingPct: 120,
            }),
          );
        }

        if (paras.length > 0) {
          const cardId = spId++;
          shapes.push(
            makeTextBox({
              id: cardId,
              name: "MainConceptCard",
              x: mainX,
              y: bodyY,
              w: mainW,
              h: mainH,
              fillHex: card,
              borderHex: softBorder,
              borderWidthPt: 1,
              rounded: true,
              roundAdj,
              shadow: cardShadow,
              anchor: "ctr",
              padX: 240000,
              padY: 130000,
              paragraphs: paras,
            }),
          );
          const accentStripId = spId++;
          shapes.push(
            makeShape({
              id: accentStripId,
              name: "ConceptAccentStrip",
              x: rtl ? mainX + mainW - 95000 : mainX,
              y: bodyY + 120000,
              w: 95000,
              h: mainH - 240000,
              prst: "roundRect",
              roundAdj: 50000,
              gradFrom: primary,
              gradTo: secondary,
            }),
          );
          pushAnim(cardId, "auto", 150, "fade");
          pushAnim(accentStripId, "auto", 150, "fade");
        }

        if (imgRId) {
          const picId = spId++;
          shapes.push(
            makePictureShape({
              id: picId,
              name: "SlideIllustration",
              rId: imgRId,
              x: sideX,
              y: bodyY,
              w: sideW,
              h: mainH,
              rounded: true,
              shadow: cardShadow,
            }),
          );
          pushAnim(picId, "auto", 240, "fade");
        } else if (slide.layout === "definition") {
          const sideId = spId++;
          shapes.push(
            makeTextBox({
              id: sideId,
              name: "DefinitionSpotlight",
              x: sideX,
              y: bodyY,
              w: sideW,
              h: mainH,
              gradFrom: primary,
              gradTo: secondary,
              gradAngleDeg: 135,
              rounded: true,
              roundAdj,
              shadow: cardShadow,
              anchor: "ctr",
              paragraphs: [
                { text: "★", sizePt: 34, bold: true, color: accent, align: "ctr", rtl: false, spaceAfterPt: 6 },
                { text: slide.eyebrow || slide.title.slice(0, 38), sizePt: 14, bold: true, color: "FFFFFF", align: "ctr", rtl, spaceAfterPt: 0 },
              ],
            }),
          );
          pushAnim(sideId, "auto", 240, "fade");
        }

        if (hasItems && slide.items) {
          const exItems = slide.items.slice(0, 4);
          const gap = 180000;
          const iw = (contentW - gap * (exItems.length - 1)) / exItems.length;
          const iy = bodyY + mainH + 200000;
          const ih = Math.max(1050000, bodyY + bodyH - iy);
          exItems.forEach((it, i) => {
            const ix = rtl ? slideW - margin - (i + 1) * iw - i * gap : margin + i * (iw + gap);
            const cid = spId++;
            shapes.push(
              makeTextBox({
                id: cid,
                name: `ExampleCard${i + 1}`,
                x: ix,
                y: iy,
                w: iw,
                h: ih,
                fillHex: card,
                borderHex: softBorder,
                borderWidthPt: 1,
                rounded: true,
                roundAdj,
                shadow: cardShadow,
                anchor: "ctr",
                padX: 110000,
                padY: 70000,
                paragraphs: [
                  ...(it.metric ? [{ text: it.metric, sizePt: 20, bold: true, color: secondary, align: "ctr" as const, rtl: false, spaceAfterPt: 2 }] : []),
                  { text: it.title, sizePt: 14, bold: true, color: primary, align: "ctr", rtl, spaceAfterPt: 4 },
                  ...(it.body ? [{ text: it.body, sizePt: adaptiveFontPt(it.body, 12, 10, 50, 120), color: mutedClr, align: "ctr" as const, rtl, spaceAfterPt: 0 }] : []),
                ],
              }),
            );
            pushAnim(cid, "auto", 300 + i * 100, "wipe(up)");
          });
        }
      }
      // ── H. CARDS GRID (Common Mistakes / Multi-Item Concepts) ──
      else if (slide.items && slide.items.length > 0) {
        const items = slide.items.slice(0, 6);
        const isMistakes = slide.layout === "common_mistakes";
        const cols = items.length <= 2 ? items.length : items.length === 3 ? 3 : 2;
        const rows = Math.ceil(items.length / cols);
        const gap = 200000;
        const itemW = (contentW - gap * (cols - 1)) / cols;
        const itemH = Math.min(2050000, (bodyH - gap * (rows - 1)) / rows);

        items.forEach((it, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const ix = rtl ? slideW - margin - (col + 1) * itemW - col * gap : margin + col * (itemW + gap);
          const iy = bodyY + row * (itemH + gap);
          const cardBorder = isMistakes ? warningClr : softBorder;
          const cardFill = isMistakes ? tintWarning : card;
          const titleClr = isMistakes ? dangerClr : primary;
          const cid = spId++;
          shapes.push(
            makeTextBox({
              id: cid,
              name: `GridCard${i + 1}`,
              x: ix,
              y: iy,
              w: itemW,
              h: itemH,
              fillHex: cardFill,
              borderHex: cardBorder,
              borderWidthPt: isMistakes ? 1.5 : 1,
              rounded: true,
              roundAdj,
              shadow: cardShadow,
              anchor: "t",
              padX: 160000,
              padY: 110000,
              paragraphs: [
                ...(it.metric ? [{ text: it.metric, sizePt: 22, bold: true, color: primary, align, rtl: false, spaceAfterPt: 4 }] : []),
                { text: `${isMistakes ? "⚠ " : ""}${it.title}`, sizePt: 15.5, bold: true, color: titleClr, align, rtl, spaceAfterPt: 6 },
                ...(it.body ? [{ text: it.body, sizePt: adaptiveFontPt(it.body, 13.5, 11, 75, 180), color: textClr, align, rtl, lineSpacingPct: 120 }] : []),
              ],
            }),
          );
          pushAnim(cid, "auto", 180 + i * 100, "wipe(up)");
        });
      }
      // ── I. SUMMARY / REFERENCES / BULLET LIST ──
      else {
        const bullets = slide.bullets?.length ? slide.bullets.slice(0, 6) : slide.body ? [slide.body] : [];
        if (bullets.length >= 2 && bullets.length <= 6) {
          const gapY = 130000;
          const rowH = Math.min(720000, (bodyH - gapY * (bullets.length - 1)) / bullets.length);
          bullets.forEach((b, bi) => {
            const ry = bodyY + bi * (rowH + gapY);
            const badgeSize = Math.min(400000, rowH - 160000);
            const cid = spId++;
            shapes.push(
              makeShape({
                id: cid,
                name: `BulletCard${bi + 1}`,
                x: margin,
                y: ry,
                w: contentW,
                h: rowH,
                prst: "roundRect",
                roundAdj,
                fillHex: card,
                borderHex: softBorder,
                borderWidthPt: 1,
                shadow: cardShadow,
              }),
            );
            const bid = spId++;
            shapes.push(
              makeTextBox({
                id: bid,
                name: `BulletNum${bi + 1}`,
                x: rtl ? margin + contentW - badgeSize - 140000 : margin + 140000,
                y: ry + (rowH - badgeSize) / 2,
                w: badgeSize,
                h: badgeSize,
                prst: "roundRect",
                roundAdj: 22000,
                fillHex: bi % 2 === 0 ? primary : secondary,
                anchor: "ctr",
                padX: 10000,
                padY: 10000,
                paragraphs: [{ text: String(bi + 1), sizePt: 13, bold: true, color: "FFFFFF", align: "ctr", rtl: false, spaceAfterPt: 0 }],
              }),
            );
            const tid = spId++;
            shapes.push(
              makeTextBox({
                id: tid,
                name: `BulletText${bi + 1}`,
                x: rtl ? margin + 120000 : margin + badgeSize + 240000,
                y: ry + 40000,
                w: contentW - badgeSize - 360000,
                h: rowH - 80000,
                anchor: "ctr",
                padX: 40000,
                padY: 20000,
                paragraphs: [{ text: b, sizePt: adaptiveFontPt(b, 15, 11.5, 85, 200), bold: true, color: textClr, align, rtl, spaceAfterPt: 0 }],
              }),
            );
            const d = 160 + bi * 110;
            pushAnim(cid, "auto", d, "wipe(up)");
            pushAnim(bid, "auto", d, "fade");
            pushAnim(tid, "auto", d, "fade");
          });
        } else if (bullets.length === 1) {
          const bid = spId++;
          shapes.push(
            makeTextBox({
              id: bid,
              name: "SingleBodyCard",
              x: margin,
              y: bodyY,
              w: contentW,
              h: bodyH,
              fillHex: card,
              borderHex: softBorder,
              borderWidthPt: 1,
              rounded: true,
              roundAdj,
              shadow: cardShadow,
              anchor: "ctr",
              padX: 240000,
              padY: 140000,
              paragraphs: [{ text: bullets[0], sizePt: adaptiveFontPt(bullets[0], 18, 13.5, 150, 420), color: textClr, align, rtl, lineSpacingPct: 128 }],
            }),
          );
          pushAnim(bid, "auto", 180, "fade");
        }
      }

      // ── Takeaway Banner + Source Citation Footer ──
      if (slide.takeaway) {
        const tfId = spId++;
        shapes.push(
          makeTextBox({
            id: tfId,
            name: "TakeawayFooter",
            x: margin,
            y: slideH - 760000,
            w: contentW,
            h: 520000,
            fillHex: footerBg,
            rounded: true,
            roundAdj: 10000,
            anchor: "ctr",
            padX: 180000,
            padY: 40000,
            paragraphs: [
              {
                text: `💡 ${slide.takeaway}${slide.sourceRef ? `   |   ${slide.sourceRef}` : ""}`,
                sizePt: 12.5,
                bold: true,
                color: "FFFFFF",
                align,
                rtl,
                spaceAfterPt: 0,
              },
            ],
          }),
        );
        pushAnim(tfId, "auto", 480, "fade");
      } else if (slide.sourceRef) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "SourceCitationBar",
            x: margin,
            y: slideH - 460000,
            w: contentW,
            h: 320000,
            anchor: "ctr",
            padX: 40000,
            padY: 10000,
            paragraphs: [{ text: slide.sourceRef, sizePt: 10.5, bold: true, color: mutedClr, align, rtl, spaceAfterPt: 0 }],
          }),
        );
      }
    }

    // Optional Vector Ink Annotations
    if (includeAnnotations && annotationsBySlide?.[slide.id]?.length) {
      shapes.push(makeInkStrokeShapes(annotationsBySlide[slide.id], spId + 50, slideW, slideH, viewH));
    }

    const transitionXml = buildTransitionXml(transitionStyle, rtl);
    const timingXml = buildTimingXml(anims, animationLevel);

    addXml(
      `ppt/slides/slide${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
        <p:cSld>
          ${bgXml}
          <p:spTree>
            <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
            <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
            ${shapes.join("\n")}
          </p:spTree>
        </p:cSld>
        <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
        ${transitionXml}
        ${timingXml}
      </p:sld>`,
    );

    const imgRelsXml = slideImages
      .map(
        (img) =>
          `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${img.fileName}"/>`,
      )
      .join("");

    addXml(
      `ppt/slides/_rels/slide${idx + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${idx + 1}.xml"/>
        ${imgRelsXml}
      </Relationships>`,
    );

    // Speaker Notes Slide
    const notesParts: string[] = [];
    if (slide.speakerNotes) notesParts.push(slide.speakerNotes);
    if (slide.questionData?.explanation) notesParts.push(`${rtl ? "شرح السؤال" : "Explanation"}: ${slide.questionData.explanation}`);
    if (slide.questionData?.modelAnswer) notesParts.push(`${rtl ? "الإجابة النموذجية" : "Model Answer"}: ${slide.questionData.modelAnswer}`);
    if (slide.sourceRef) notesParts.push(`${rtl ? "المصدر" : "Source"}: ${slide.sourceRef}`);
    const notesText = notesParts.join("\n\n") || " ";

    addXml(
      `ppt/notesSlides/notesSlide${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
        <p:cSld><p:spTree>
          <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
          <p:grpSpPr/>
          <p:sp>
            <p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
            <p:spPr/>
            <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="${rtl ? "ar-EG" : "en-US"}"/><a:t>${xmlEsc(notesText)}</a:t></a:r></a:p></p:txBody>
          </p:sp>
        </p:spTree></p:cSld>
      </p:notes>`,
    );

    addXml(
      `ppt/notesSlides/_rels/notesSlide${idx + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${idx + 1}.xml"/>
      </Relationships>`,
    );
  });

  // Append all embedded media binaries (deduplicated by filename)
  const seenMedia = new Set<string>();
  for (const m of globalMediaEntries) {
    if (seenMedia.has(m.name)) continue;
    seenMedia.add(m.name);
    entries.push(m);
  }

  return buildZip(entries);
}
