import zlib from "node:zlib";
import type { BrandTokens, PresentationSlide } from "./schema";

/**
 * Pure-Node Office Open XML (.pptx) builder — zero external npm dependencies.
 * Generates genuine Microsoft PowerPoint / Google Slides / LibreOffice compatible .pptx files
 * with RTL Arabic support, Brand Kit styling, structured cards/options, speaker notes,
 * and optional annotated vector ink strokes.
 */

interface VectorStrokeInput {
  tool: string;
  color: string;
  width: number;
  opacity: number;
  points: Array<{ x: number; y: number }>;
  text?: string;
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
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(8, 8); // deflate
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

function makeTextBox(opts: {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  paragraphs: Array<{ text: string; sizePt?: number; bold?: boolean; color?: string; align?: "r" | "l" | "ctr"; rtl?: boolean }>;
  fillHex?: string;
  borderHex?: string;
  rounded?: boolean;
}): string {
  const prst = opts.rounded ? "roundRect" : "rect";
  const fillXml = opts.fillHex ? `<a:solidFill><a:srgbClr val="${opts.fillHex}"/></a:solidFill>` : `<a:noFill/>`;
  const lnXml = opts.borderHex
    ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;

  const pXml = opts.paragraphs
    .map((p) => {
      const sz = Math.round((p.sizePt || 16) * 100);
      const algn = p.align || (p.rtl ? "r" : "l");
      const rtlAttr = p.rtl ? ` rtl="1"` : ` rtl="0"`;
      const bAttr = p.bold ? ` b="1"` : "";
      const clr = p.color || "0F172A";
      return `<a:p><a:pPr algn="${algn}"${rtlAttr}><a:spcAft><a:spcPts val="600"/></a:spcAft></a:pPr><a:r><a:rPr lang="ar-EG" sz="${sz}"${bAttr} dirty="0"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill><a:latin typeface="Cairo"/><a:cs typeface="Cairo"/></a:rPr><a:t>${xmlEsc(p.text)}</a:t></a:r></a:p>`;
    })
    .join("");

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${Math.round(opts.x)}" y="${Math.round(opts.y)}"/><a:ext cx="${Math.round(opts.w)}" cy="${Math.round(opts.h)}"/></a:xfrm>
      <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
      ${fillXml}
      ${lnXml}
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" lIns="137160" tIns="91440" rIns="137160" bIns="91440" anchor="t"/>
      <a:lstStyle/>
      ${pXml || "<a:p/>"}
    </p:txBody>
  </p:sp>`;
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

    // Freeform path (pen / highlighter / line / arrow)
    const step = st.points.length > 80 ? Math.ceil(st.points.length / 80) : 1;
    const sampled = st.points.filter((_, idx) => idx === 0 || idx === st.points.length - 1 || idx % step === 0);
    const pathCmds = sampled
      .map((p, idx) => {
        const lx = Math.round(((p.x / 1000) * slideW - minX) * 1);
        const ly = Math.round(((p.y / viewH) * slideH - minY) * 1);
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
}): Buffer {
  const { slides, tokens, aspectRatio, annotationsBySlide, includeAnnotations = false, includeTeacherAnswers = true } = params;
  const slideW = aspectRatio === "4:3" ? 9144000 : 12192000; // 10in or 13.333in in EMUs
  const slideH = 6858000; // 7.5in in EMUs
  const viewH = aspectRatio === "4:3" ? 750 : 562.5;

  const primary = hex6(tokens.primaryColor, "1D4ED8");
  const secondary = hex6(tokens.secondaryColor, "0284C7");
  const surface = hex6(tokens.surfaceColor, "F1F6FC");
  const card = hex6(tokens.cardColor, "FFFFFF");
  const textClr = hex6(tokens.textColor, "0F294A");
  const mutedClr = hex6(tokens.mutedTextColor, "475569");
  const footerBg = hex6(tokens.footerBgColor, "0E2A47");
  const successClr = hex6(tokens.successColor, "059669");

  const entries: Array<{ name: string; data: Buffer }> = [];
  const addXml = (name: string, xml: string) => entries.push({ name, data: Buffer.from(xml, "utf8") });

  const slideCount = Math.max(1, slides.length);
  const safeSlides: PresentationSlide[] = slides.length
    ? slides
    : [{ id: "empty", layout: "cover", layoutVariant: 0, direction: "rtl", title: params.title || "عرض تفاعلي" }];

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

  // Minimal valid SlideMaster, SlideLayout, Theme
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
          <a:accent3><a:srgbClr val="${successClr}"/></a:accent3><a:accent4><a:srgbClr val="F59E0B"/></a:accent4>
          <a:accent5><a:srgbClr val="7C3AED"/></a:accent5><a:accent6><a:srgbClr val="DC2626"/></a:accent6>
          <a:hlink><a:srgbClr val="${primary}"/></a:hlink><a:folHlink><a:srgbClr val="${secondary}"/></a:folHlink>
        </a:clrScheme>
        <a:fontScheme name="Cairo"><a:majorFont><a:latin typeface="Cairo"/><a:ea typeface=""/><a:cs typeface="Cairo"/></a:majorFont><a:minorFont><a:latin typeface="Cairo"/><a:ea typeface=""/><a:cs typeface="Cairo"/></a:minorFont></a:fontScheme>
        <a:fmtScheme name="Studio"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
      </a:themeElements>
    </a:theme>`,
  );

  // Build each slide + notesSlide
  const margin = 520000;
  const contentW = slideW - margin * 2;

  safeSlides.forEach((slide, idx) => {
    const rtl = slide.direction !== "ltr";
    const align = rtl ? "r" : "l";
    const isCover = slide.layout === "cover" || slide.layout === "section_divider";
    const bgHex = isCover ? footerBg : surface;
    const headingClr = isCover ? "FFFFFF" : textClr;
    const bodyClr = isCover ? "E2E8F0" : textClr;

    let spId = 2;
    const shapes: string[] = [];

    // Eyebrow pill
    if (slide.eyebrow) {
      shapes.push(
        makeTextBox({
          id: spId++,
          name: "Eyebrow",
          x: rtl ? slideW - margin - 3800000 : margin,
          y: 340000,
          w: 3800000,
          h: 420000,
          fillHex: primary,
          rounded: true,
          paragraphs: [{ text: slide.eyebrow, sizePt: 13, bold: true, color: "FFFFFF", align: "ctr", rtl }],
        }),
      );
    }

    // Page number
    shapes.push(
      makeTextBox({
        id: spId++,
        name: "PageNum",
        x: rtl ? margin : slideW - margin - 1300000,
        y: 340000,
        w: 1300000,
        h: 420000,
        paragraphs: [{ text: `${idx + 1} / ${slideCount}`, sizePt: 12, bold: true, color: isCover ? "94A3B8" : mutedClr, align: rtl ? "l" : "r", rtl: false }],
      }),
    );

    // Title + Subtitle
    shapes.push(
      makeTextBox({
        id: spId++,
        name: "Title",
        x: margin,
        y: isCover ? 1900000 : 860000,
        w: contentW,
        h: isCover ? 1500000 : 860000,
        paragraphs: [
          { text: slide.title, sizePt: isCover ? 34 : 26, bold: true, color: headingClr, align: isCover ? "ctr" : align, rtl },
          ...(slide.subtitle
            ? [{ text: slide.subtitle, sizePt: isCover ? 18 : 14, color: isCover ? "CBD5E1" : mutedClr, align: (isCover ? "ctr" : align) as "r" | "l" | "ctr", rtl }]
            : []),
        ],
      }),
    );

    // Body content area
    const bodyY = isCover ? 3700000 : 1820000;
    const bodyH = slide.takeaway ? 3850000 : 4450000;

    if (slide.questionData) {
      const q = slide.questionData;
      shapes.push(
        makeTextBox({
          id: spId++,
          name: "QuestionPrompt",
          x: margin,
          y: bodyY,
          w: contentW,
          h: 1250000,
          fillHex: card,
          borderHex: primary,
          rounded: true,
          paragraphs: [{ text: q.prompt, sizePt: 19, bold: true, color: textClr, align, rtl }],
        }),
      );

      if (q.options && q.options.length > 0) {
        const cols = 2;
        const gap = 180000;
        const optW = (contentW - gap) / cols;
        const optH = 740000;
        q.options.slice(0, 6).forEach((opt, oi) => {
          const col = oi % cols;
          const row = Math.floor(oi / cols);
          const ox = rtl ? slideW - margin - (col + 1) * optW - col * gap : margin + col * (optW + gap);
          const oy = bodyY + 1420000 + row * (optH + 140000);
          const isCorrect = includeTeacherAnswers && oi === q.correctIndex;
          shapes.push(
            makeTextBox({
              id: spId++,
              name: `Option${oi + 1}`,
              x: ox,
              y: oy,
              w: optW,
              h: optH,
              fillHex: isCorrect ? "ECFDF5" : card,
              borderHex: isCorrect ? successClr : "CBD5E1",
              rounded: true,
              paragraphs: [
                {
                  text: `${["أ", "ب", "ج", "د", "هـ", "و"][oi] || oi + 1}) ${opt}`,
                  sizePt: 15,
                  bold: isCorrect,
                  color: isCorrect ? "065F46" : textClr,
                  align,
                  rtl,
                },
              ],
            }),
          );
        });
      } else if (includeTeacherAnswers && q.modelAnswer) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "ModelAnswer",
            x: margin,
            y: bodyY + 1450000,
            w: contentW,
            h: 2100000,
            fillHex: "ECFDF5",
            borderHex: successClr,
            rounded: true,
            paragraphs: [
              { text: "الإجابة النموذجية:", sizePt: 14, bold: true, color: "065F46", align, rtl },
              { text: q.modelAnswer, sizePt: 15, color: "064E3B", align, rtl },
            ],
          }),
        );
      }
    } else if (slide.leftColumn && slide.rightColumn) {
      const colW = (contentW - 220000) / 2;
      const cols = [
        { data: slide.rightColumn, x: rtl ? slideW - margin - colW : margin, accent: primary },
        { data: slide.leftColumn, x: rtl ? margin : margin + colW + 220000, accent: secondary },
      ];
      for (const col of cols) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: col.data.title,
            x: col.x,
            y: bodyY,
            w: colW,
            h: bodyH,
            fillHex: card,
            borderHex: col.accent,
            rounded: true,
            paragraphs: [
              { text: col.data.title, sizePt: 18, bold: true, color: col.accent, align, rtl },
              ...col.data.points.slice(0, 7).map((pt) => ({
                text: `• ${pt}`,
                sizePt: 14,
                color: textClr,
                align: align as "r" | "l",
                rtl,
              })),
            ],
          }),
        );
      }
    } else if (slide.items && slide.items.length > 0) {
      const items = slide.items.slice(0, 6);
      const cols = items.length <= 2 ? items.length : items.length === 3 ? 3 : 2;
      const rows = Math.ceil(items.length / cols);
      const gap = 180000;
      const itemW = (contentW - gap * (cols - 1)) / cols;
      const itemH = Math.min(2000000, (bodyH - gap * (rows - 1)) / rows);
      items.forEach((it, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const ix = rtl ? slideW - margin - (col + 1) * itemW - col * gap : margin + col * (itemW + gap);
        const iy = bodyY + row * (itemH + gap);
        shapes.push(
          makeTextBox({
            id: spId++,
            name: `Card${i + 1}`,
            x: ix,
            y: iy,
            w: itemW,
            h: itemH,
            fillHex: isCover ? "1E293B" : card,
            borderHex: isCover ? secondary : "CBD5E1",
            rounded: true,
            paragraphs: [
              ...(it.metric ? [{ text: it.metric, sizePt: 22, bold: true, color: primary, align: align as "r" | "l", rtl }] : []),
              { text: it.title, sizePt: 16, bold: true, color: isCover ? "FFFFFF" : primary, align, rtl },
              ...(it.body ? [{ text: it.body, sizePt: 13, color: bodyClr, align: align as "r" | "l", rtl }] : []),
            ],
          }),
        );
      });
    } else if (slide.codeBlock) {
      shapes.push(
        makeTextBox({
          id: spId++,
          name: "CodeBlock",
          x: margin,
          y: bodyY,
          w: contentW,
          h: 2400000,
          fillHex: "0F172A",
          borderHex: secondary,
          rounded: true,
          paragraphs: slide.codeBlock.code.split("\n").slice(0, 14).map((line) => ({
            text: line || " ",
            sizePt: 13,
            color: "E2E8F0",
            align: "l" as const,
            rtl: false,
          })),
        }),
      );
      if (slide.codeBlock.steps?.length) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "CodeSteps",
            x: margin,
            y: bodyY + 2550000,
            w: contentW,
            h: 1350000,
            fillHex: card,
            borderHex: "CBD5E1",
            rounded: true,
            paragraphs: slide.codeBlock.steps.slice(0, 5).map((s, si) => ({
              text: `${si + 1}. ${s}`,
              sizePt: 14,
              color: textClr,
              align,
              rtl,
            })),
          }),
        );
      }
    } else {
      const paras: Array<{ text: string; sizePt?: number; bold?: boolean; color?: string; align?: "r" | "l" | "ctr"; rtl?: boolean }> = [];
      if (slide.body) paras.push({ text: slide.body, sizePt: 17, color: bodyClr, align, rtl });
      if (slide.bullets?.length) {
        slide.bullets.slice(0, 8).forEach((b) => paras.push({ text: `• ${b}`, sizePt: 16, color: bodyClr, align, rtl }));
      }
      if (slide.chartData?.series?.length) {
        slide.chartData.series.forEach((pt) =>
          paras.push({
            text: `▪ ${pt.label}: ${pt.value}${slide.chartData?.unit ? ` ${slide.chartData.unit}` : ""}`,
            sizePt: 16,
            bold: true,
            color: primary,
            align,
            rtl,
          }),
        );
      }
      if (paras.length > 0) {
        shapes.push(
          makeTextBox({
            id: spId++,
            name: "BodyContent",
            x: margin,
            y: bodyY,
            w: contentW,
            h: bodyH,
            fillHex: isCover ? undefined : card,
            borderHex: isCover ? undefined : "CBD5E1",
            rounded: true,
            paragraphs: paras,
          }),
        );
      }
    }

    // Takeaway footer bar
    if (slide.takeaway && !isCover) {
      shapes.push(
        makeTextBox({
          id: spId++,
          name: "TakeawayFooter",
          x: margin,
          y: slideH - 860000,
          w: contentW,
          h: 580000,
          fillHex: footerBg,
          rounded: true,
          paragraphs: [{ text: `💡 ${slide.takeaway}`, sizePt: 14, bold: true, color: "FFFFFF", align, rtl }],
        }),
      );
    }

    // Optional Vector Ink Annotations
    if (includeAnnotations && annotationsBySlide?.[slide.id]?.length) {
      shapes.push(makeInkStrokeShapes(annotationsBySlide[slide.id], spId + 50, slideW, slideH, viewH));
    }

    addXml(
      `ppt/slides/slide${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
        <p:cSld>
          <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
          <p:spTree>
            <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
            <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
            ${shapes.join("\n")}
          </p:spTree>
        </p:cSld>
      </p:sld>`,
    );

    addXml(
      `ppt/slides/_rels/slide${idx + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${idx + 1}.xml"/>
      </Relationships>`,
    );

    // Speaker Notes Slide
    const notesParts: string[] = [];
    if (slide.speakerNotes) notesParts.push(slide.speakerNotes);
    if (slide.questionData?.explanation) notesParts.push(`شرح السؤال: ${slide.questionData.explanation}`);
    if (slide.sourceRef) notesParts.push(`المصدر: ${slide.sourceRef}`);
    const notesText = notesParts.join("\n") || " ";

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
            <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ar-EG"/><a:t>${xmlEsc(notesText)}</a:t></a:r></a:p></p:txBody>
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

  return buildZip(entries);
}
