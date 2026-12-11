import React, { useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  Globe,
  HelpCircle,
  Layers,
  Lightbulb,
  Network,
  Server,
  ShieldCheck,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import type { BrandTokens, PresentationSlide } from "./types";
import { getRadiusClass, isDarkColor } from "./design-systems";
import { StructuredModelAnswer } from "@/components/kholasa/StructuredModelAnswer";

export interface SlideRendererProps {
  slide: PresentationSlide;
  tokens: BrandTokens;
  slideIndex: number;
  totalSlides: number;
  fontScale?: number;
  revealedSteps?: number;
  answerRevealed?: boolean;
  explanationRevealed?: boolean;
  selectedOption?: number | null;
  onSelectOption?: (idx: number) => void;
  teacherView?: boolean;
  compactThumbnail?: boolean;
  animationLevel?: "none" | "subtle" | "dynamic";
  studentEssayDraft?: string;
  onStudentEssayChange?: (val: string) => void;
}

const AR_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const EN_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function getSlideMaxSteps(slide: PresentationSlide): number {
  if (slide.algorithmSteps?.length) return slide.algorithmSteps.length;
  if (slide.items?.length) return slide.items.length;
  if (slide.bullets?.length) return slide.bullets.length;
  if (slide.codeBlock?.steps?.length) return slide.codeBlock.steps.length;
  if (slide.diagramNodes?.length) return slide.diagramNodes.length;
  if (slide.leftColumn?.points?.length || slide.rightColumn?.points?.length) {
    return Math.max(slide.leftColumn?.points?.length || 0, slide.rightColumn?.points?.length || 0);
  }
  return 1;
}

function getBackgroundStyle(tokens: BrandTokens): React.CSSProperties {
  const dark = isDarkColor(tokens.surfaceColor);
  const dotColor = dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.06)";
  const lineColor = dark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.045)";

  if (tokens.backgroundPattern === "dots") {
    return {
      backgroundColor: tokens.surfaceColor,
      backgroundImage: `radial-gradient(${dotColor} 1.25px, transparent 1.25px)`,
      backgroundSize: "22px 22px",
    };
  }
  if (tokens.backgroundPattern === "grid") {
    return {
      backgroundColor: tokens.surfaceColor,
      backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: "28px 28px",
    };
  }
  if (tokens.backgroundPattern === "gradient") {
    return {
      backgroundColor: tokens.surfaceColor,
      backgroundImage: dark
        ? `radial-gradient(ellipse at top right, ${tokens.primaryColor}24, transparent 58%), radial-gradient(ellipse at bottom left, ${tokens.secondaryColor}18, transparent 55%)`
        : `radial-gradient(ellipse at top right, ${tokens.secondaryColor}18, transparent 52%), radial-gradient(ellipse at bottom left, ${tokens.primaryColor}12, transparent 55%)`,
    };
  }
  if (tokens.backgroundPattern === "paper") {
    return {
      backgroundColor: tokens.surfaceColor,
      backgroundImage: `linear-gradient(180deg, ${tokens.surfaceColor} 0%, ${dark ? "#131922" : "#F3EFE4"} 100%)`,
    };
  }
  return { backgroundColor: tokens.surfaceColor };
}

export const SlideRenderer: React.FC<SlideRendererProps> = ({
  slide,
  tokens,
  slideIndex,
  totalSlides,
  fontScale = 1,
  revealedSteps,
  answerRevealed = false,
  explanationRevealed = false,
  selectedOption = null,
  onSelectOption,
  teacherView = true,
  compactThumbnail = false,
  animationLevel = "subtle",
  studentEssayDraft = "",
  onStudentEssayChange,
}) => {
  const dir = slide.direction || "rtl";
  const isRtl = dir === "rtl";
  const dark = isDarkColor(tokens.surfaceColor);
  const radius = getRadiusClass(tokens.borderRadius);
  const shadow =
    tokens.shadowStyle === "elevated"
      ? "shadow-md"
      : tokens.shadowStyle === "subtle"
        ? "shadow-xs"
        : "";
  const hairline = dark ? "rgba(226,232,240,0.12)" : "rgba(15,41,74,0.10)";
  const stepLimit = compactThumbnail ? 999 : (revealedSteps ?? 999);
  const variant = (slide.layoutVariant || 0) % 2;

  const outerRef = useRef<HTMLDivElement | null>(null);
  const [autoFitScale, setAutoFitScale] = useState(1);

  // Reset auto-fit whenever slide content or visibility state changes
  useLayoutEffect(() => {
    if (compactThumbnail) return;
    setAutoFitScale(1);
  }, [
    compactThumbnail,
    slide.id,
    slide.layoutVariant,
    fontScale,
    answerRevealed,
    explanationRevealed,
    revealedSteps,
    teacherView,
  ]);

  // Automatically shrink typography & spacing slightly if content overflows slide height (zero clipping!)
  useLayoutEffect(() => {
    if (compactThumbnail) return;
    const el = outerRef.current;
    if (!el) return;

    const measureAndFit = () => {
      const clientH = el.clientHeight;
      const scrollH = el.scrollHeight;
      if (clientH <= 0 || scrollH <= clientH + 2) return;
      setAutoFitScale((prev) => {
        if (prev <= 0.64) return prev;
        const ratio = clientH / scrollH;
        const next = Math.max(0.64, Number((prev * Math.pow(ratio, 0.72) * 0.97).toFixed(3)));
        return next < prev - 0.005 ? next : prev;
      });
    };

    measureAndFit();
    const rafId = window.requestAnimationFrame(measureAndFit);

    if (typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(rafId);
    }
    const ro = new ResizeObserver(() => measureAndFit());
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [
    compactThumbnail,
    autoFitScale,
    slide.id,
    slide.layoutVariant,
    fontScale,
    answerRevealed,
    explanationRevealed,
    revealedSteps,
    teacherView,
  ]);

  const effectiveScale = compactThumbnail ? fontScale : Number((fontScale * autoFitScale).toFixed(3));
  const isDense = !compactThumbnail && autoFitScale < 0.92;

  const headingSize = Math.round((compactThumbnail ? 15 : 28) * effectiveScale);
  const bodySize = Math.round((compactThumbnail ? 10 : 16) * effectiveScale);
  const smallSize = Math.round((compactThumbnail ? 9 : 13.5) * effectiveScale);
  const shouldAnim = !compactThumbnail && animationLevel !== "none";
  const isDynamic = animationLevel === "dynamic";
  const baseDur = isDynamic ? 0.42 : 0.26;
  const staggerGap = isDynamic ? 0.075 : 0.04;
  const slideEase = [0.22, 1, 0.36, 1] as const;

  const animProps = (order = 0, extraY = isDynamic ? 16 : 8) =>
    shouldAnim
      ? {
          initial: { opacity: 0, y: extraY, scale: isDynamic ? 0.985 : 1 },
          animate: { opacity: 1, y: 0, scale: 1 },
          transition: { duration: baseDur, delay: order * staggerGap, ease: slideEase },
        }
      : {};

  const renderHeader = (customBadge?: string) => (
    <motion.div {...animProps(0, 10)} className="flex items-start justify-between gap-3 mb-4">
      <div className="space-y-1.5 min-w-0 flex-1">
        {(customBadge || slide.eyebrow) && (
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold tracking-tight"
              style={{
                backgroundColor: tokens.headerStyle === "ribbon" ? tokens.primaryColor : `${tokens.primaryColor}16`,
                color: tokens.headerStyle === "ribbon" ? "#FFFFFF" : tokens.primaryColor,
                fontSize: compactThumbnail ? 9 : 12,
              }}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>{customBadge || slide.eyebrow}</span>
            </span>
            {slide.isAddedEnhancement && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: `${tokens.accentColor}20`, color: tokens.warningColor }}
              >
                <Sparkles className="w-3 h-3" />
                <span>إثراء إضافي</span>
              </span>
            )}
          </div>
        )}
        <h2
          className="leading-snug tracking-tight"
          style={{
            color: tokens.textColor,
            fontWeight: tokens.headingWeight,
            fontSize: headingSize,
          }}
        >
          {slide.title}
        </h2>
        {slide.subtitle && !compactThumbnail && (
          <p style={{ color: tokens.mutedTextColor, fontSize: smallSize }} className="font-semibold">
            {slide.subtitle}
          </p>
        )}
      </div>

      {tokens.showPageNumbers && !compactThumbnail && (
        <span
          className="font-mono text-xs font-bold px-2.5 py-1 rounded-xl shrink-0"
          style={{
            backgroundColor: `${tokens.primaryColor}12`,
            color: tokens.primaryColor,
          }}
        >
          {slideIndex + 1} / {totalSlides}
        </span>
      )}
    </motion.div>
  );

  const renderTakeawayBar = () => {
    if (!slide.takeaway && !slide.sourceRef) return null;
    if (compactThumbnail) return null;
    return (
      <motion.div
        {...animProps(5, 10)}
        className={`mt-auto ${isDense ? "pt-2" : "pt-2.5"} flex items-center justify-between gap-3 shrink-0 ${slide.takeaway ? `px-3.5 py-2 ${radius}` : "border-t"}`}
        style={
          slide.takeaway
            ? { backgroundColor: tokens.footerBgColor, color: "#FFFFFF" }
            : { borderColor: hairline, color: tokens.mutedTextColor }
        }
      >
        {slide.takeaway ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-black shrink-0"
              style={{ backgroundColor: tokens.accentColor, color: "#0F172A" }}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>معلومة مهمة</span>
            </span>
            <p className="text-xs sm:text-sm font-bold leading-snug">{slide.takeaway}</p>
          </div>
        ) : (
          <span />
        )}
        {slide.sourceRef && (
          <span
            className="text-[11px] font-semibold shrink-0 opacity-80 truncate max-w-[260px]"
            title={slide.sourceRef}
          >
            {slide.sourceRef}
          </span>
        )}
      </motion.div>
    );
  };

  // ── 1. COVER SLIDE ──
  const renderCover = () => (
    <div className="flex-1 flex flex-col justify-center gap-6 py-2">
      <div className="space-y-3 max-w-3xl">
        {slide.eyebrow && (
          <motion.span
            {...animProps(0, 10)}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold"
            style={{ backgroundColor: `${tokens.primaryColor}18`, color: tokens.primaryColor }}
          >
            <Target className="w-3.5 h-3.5" />
            <span>{slide.eyebrow}</span>
          </motion.span>
        )}
        <motion.h1
          {...animProps(1, 18)}
          className="leading-tight tracking-tight"
          style={{
            color: tokens.textColor,
            fontWeight: "900",
            fontSize: Math.round((compactThumbnail ? 16 : 38) * effectiveScale),
          }}
        >
          {slide.title}
        </motion.h1>
        {slide.subtitle && (
          <motion.p
            {...animProps(2, 12)}
            className="font-semibold leading-relaxed"
            style={{ color: tokens.mutedTextColor, fontSize: Math.round((compactThumbnail ? 10 : 18) * effectiveScale) }}
          >
            {slide.subtitle}
          </motion.p>
        )}
        <motion.div
          initial={shouldAnim ? { scaleX: 0, opacity: 0 } : undefined}
          animate={shouldAnim ? { scaleX: 1, opacity: 1 } : undefined}
          transition={shouldAnim ? { duration: 0.45, delay: 0.22, ease: slideEase } : undefined}
          style={{
            background: `linear-gradient(90deg, ${tokens.primaryColor}, ${tokens.secondaryColor})`,
            transformOrigin: isRtl ? "right center" : "left center",
          }}
          className="h-1.5 w-24 rounded-full"
        />
      </div>

      {slide.items && slide.items.length > 0 && !compactThumbnail && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          {slide.items.slice(0, 4).map((it, idx) => (
            <motion.div
              key={idx}
              {...animProps(3 + idx, 18)}
              className={`${radius} ${shadow} p-4 border`}
              style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
            >
              <div className="text-xs font-bold" style={{ color: tokens.mutedTextColor }}>
                {it.title}
              </div>
              <div
                className="text-2xl font-black font-mono mt-1"
                style={{ color: tokens.primaryColor }}
              >
                {it.metric || it.body}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );

  // ── 2. SECTION DIVIDER ──
  const renderSectionDivider = () => (
    <div
      className={`flex-1 flex flex-col justify-center items-center text-center gap-4 px-6 ${radius}`}
      style={{
        background: `linear-gradient(135deg, ${tokens.primaryColor}, ${tokens.footerBgColor})`,
        color: "#FFFFFF",
      }}
    >
      {slide.eyebrow && (
        <motion.span {...animProps(0, 10)} className="px-3.5 py-1 rounded-full bg-white/15 text-xs font-extrabold tracking-wide">
          {slide.eyebrow}
        </motion.span>
      )}
      <motion.h2
        {...animProps(1, 20)}
        className="font-black leading-snug max-w-2xl"
        style={{ fontSize: Math.round((compactThumbnail ? 14 : 34) * effectiveScale) }}
      >
        {slide.title}
      </motion.h2>
      {slide.subtitle && !compactThumbnail && (
        <motion.p {...animProps(2, 12)} className="text-white/85 font-medium max-w-xl" style={{ fontSize: bodySize }}>
          {slide.subtitle}
        </motion.p>
      )}
      {slide.bullets && slide.bullets.length > 0 && !compactThumbnail && (
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {slide.bullets.slice(0, stepLimit).map((b, i) => (
            <motion.span key={i} {...animProps(3 + i, 10)} className="px-3 py-1 rounded-xl bg-white/15 text-xs font-bold">
              {b}
            </motion.span>
          ))}
        </div>
      )}
    </div>
  );

  // ── 3. DEFINITION SLIDE (Reference Screenshot Signature Style!) ──
  const renderDefinition = () => (
    <div className="flex-1 flex flex-col gap-4">
      {renderHeader(slide.eyebrow || "التعريف | Definition")}

      <div className={`grid grid-cols-1 ${variant === 0 ? "md:grid-cols-12" : "md:grid-cols-1"} gap-4 items-center`}>
        <motion.div
          {...animProps(1, 14)}
          className={`${variant === 0 ? "md:col-span-8" : ""} ${radius} ${shadow} p-5 border-r-4 border`}
          style={{
            backgroundColor: tokens.cardColor,
            borderColor: hairline,
            borderRightColor: tokens.primaryColor,
          }}
        >
          <p
            className="font-bold leading-loose"
            style={{ color: tokens.textColor, fontSize: Math.round((compactThumbnail ? 10 : 18) * effectiveScale) }}
          >
            {slide.body || slide.bullets?.join(" — ")}
          </p>
        </motion.div>

        {variant === 0 && !compactThumbnail && (
          <motion.div
            {...animProps(2, 16)}
            className={`md:col-span-4 ${radius} p-5 border flex flex-col items-center justify-center text-center gap-2.5`}
            style={{
              backgroundColor: `${tokens.primaryColor}10`,
              borderColor: `${tokens.primaryColor}30`,
            }}
          >
            <div
              className="w-16 h-16 rounded-2xl grid place-items-center text-white shadow-sm"
              style={{ background: `linear-gradient(135deg, ${tokens.primaryColor}, ${tokens.secondaryColor})` }}
            >
              <Globe className="w-8 h-8" />
            </div>
            <span className="text-xs font-black" style={{ color: tokens.primaryColor }}>
              {slide.eyebrow || slide.title.slice(0, 32)}
            </span>
          </motion.div>
        )}
      </div>

      {slide.items && slide.items.length > 0 && (
        <div className="space-y-2">
          {!compactThumbnail && (
            <motion.span
              {...animProps(2, 8)}
              className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-extrabold text-white"
              style={{ backgroundColor: tokens.secondaryColor }}
            >
              أمثلة وتطبيقات | Examples
            </motion.span>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {slide.items.slice(0, stepLimit).map((item, idx) => (
              <motion.div
                key={idx}
                {...animProps(3 + idx, 14)}
                className={`${radius} ${shadow} p-3.5 border text-center space-y-1`}
                style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
              >
                <div className="font-black text-xs sm:text-sm" style={{ color: tokens.primaryColor }}>
                  {item.title}
                </div>
                {item.body && !compactThumbnail && (
                  <p className="text-xs leading-snug" style={{ color: tokens.mutedTextColor }}>
                    {item.body}
                  </p>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      )}
      {renderTakeawayBar()}
    </div>
  );

  // ── 4. COMPARISON / PROS-CONS / BEFORE-AFTER ──
  const renderComparison = () => {
    const leftTitle =
      slide.leftColumn?.title ||
      (slide.layout === "pros_cons" ? "المميزات" : slide.layout === "before_after" ? "قبل" : "الطرف الأول");
    const rightTitle =
      slide.rightColumn?.title ||
      (slide.layout === "pros_cons" ? "العيوب والتحديات" : slide.layout === "before_after" ? "بعد" : "الطرف الثاني");
    const leftPoints = slide.leftColumn?.points || slide.items?.slice(0, Math.ceil((slide.items.length || 0) / 2)).map((i) => `${i.title}: ${i.body}`) || [];
    const rightPoints = slide.rightColumn?.points || slide.items?.slice(Math.ceil((slide.items.length || 0) / 2)).map((i) => `${i.title}: ${i.body}`) || [];

    return (
      <div className="flex-1 flex flex-col gap-4">
        {renderHeader(
          slide.eyebrow ||
            (slide.layout === "pros_cons" ? "مميزات وعيوب" : slide.layout === "before_after" ? "قبل وبعد" : "مقارنة"),
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
          {[
            { title: leftTitle, pts: leftPoints, accent: tokens.primaryColor },
            { title: rightTitle, pts: rightPoints, accent: slide.layout === "pros_cons" ? tokens.dangerColor : tokens.secondaryColor },
          ].map((col, ci) => (
            <motion.div
              key={ci}
              {...animProps(1 + ci * 2, 16)}
              className={`${radius} ${shadow} border overflow-hidden flex flex-col`}
              style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
            >
              <div
                className="px-4 py-3 text-white font-black text-sm sm:text-base"
                style={{ backgroundColor: col.accent }}
              >
                {col.title}
              </div>
              <ul className="p-4 space-y-2.5 flex-1">
                {col.pts.slice(0, stepLimit).map((pt, pi) => (
                  <motion.li key={pi} {...animProps(2 + ci + pi * 0.5, 10)} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-1" style={{ color: col.accent }} />
                    <span className="font-semibold leading-relaxed" style={{ color: tokens.textColor, fontSize: smallSize }}>
                      {pt}
                    </span>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>
        {renderTakeawayBar()}
      </div>
    );
  };

  // ── 5. PROCESS / TIMELINE / WORKFLOW / CAUSE-EFFECT ──
  const renderProcess = () => {
    const steps =
      slide.items && slide.items.length > 0
        ? slide.items
        : (slide.bullets || []).map((b, i) => ({ title: `الخطوة ${i + 1}`, body: b, metric: String(i + 1) }));

    return (
      <div className="flex-1 flex flex-col gap-4">
        {renderHeader(
          slide.eyebrow ||
            (slide.layout === "timeline"
              ? "خط زمني"
              : slide.layout === "cause_effect"
                ? "السبب والنتيجة"
                : "المراحل وخطوات العمل"),
        )}
        <div
          className={`grid grid-cols-1 ${
            steps.length <= 3 ? "md:grid-cols-3" : "md:grid-cols-2 lg:grid-cols-4"
          } gap-3.5 items-stretch my-auto`}
        >
          {steps.slice(0, stepLimit).map((st, idx) => (
            <motion.div
              key={idx}
              {...animProps(1 + idx, 18)}
              className={`relative ${radius} ${shadow} p-4 border flex flex-col gap-2`}
              style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="w-9 h-9 rounded-full grid place-items-center text-white font-black font-mono text-sm shadow-xs"
                  style={{ backgroundColor: idx % 2 === 0 ? tokens.primaryColor : tokens.secondaryColor }}
                >
                  {st.metric || idx + 1}
                </span>
                {idx < steps.length - 1 && !compactThumbnail && (
                  isRtl ? (
                    <ArrowLeft className="w-4 h-4 opacity-40" style={{ color: tokens.primaryColor }} />
                  ) : (
                    <ArrowRight className="w-4 h-4 opacity-40" style={{ color: tokens.primaryColor }} />
                  )
                )}
              </div>
              <h3 className="font-black" style={{ color: tokens.textColor, fontSize: Math.round(15 * effectiveScale) }}>
                {st.title}
              </h3>
              <p className="leading-relaxed font-medium" style={{ color: tokens.mutedTextColor, fontSize: smallSize }}>
                {st.body}
              </p>
            </motion.div>
          ))}
        </div>
        {renderTakeawayBar()}
      </div>
    );
  };

  // ── 6. ARCHITECTURE / NETWORK / LAYERED / HIERARCHY / MIND MAP / CONCEPT DIAGRAM ──
  const renderDiagram = () => {
    const nodes =
      slide.diagramNodes && slide.diagramNodes.length > 0
        ? slide.diagramNodes
        : (slide.items || []).map((it, i) => ({ id: `n-${i}`, label: it.title, sublabel: it.body }));

    const isMindMap = slide.layout === "mind_map" || slide.layout === "concept_diagram";
    const isLayered = slide.layout === "layered_architecture" || slide.layout === "hierarchy";

    return (
      <div className="flex-1 flex flex-col gap-4">
        {renderHeader(
          slide.eyebrow ||
            (isMindMap ? "خريطة مفاهيم" : isLayered ? "معمارية متعددة الطبقات" : "المعمارية والمخطط"),
        )}

        {isMindMap ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-5">
            <div
              className="px-6 py-3.5 rounded-2xl text-white font-black text-center shadow-md"
              style={{
                background: `linear-gradient(135deg, ${tokens.primaryColor}, ${tokens.secondaryColor})`,
                fontSize: Math.round(18 * effectiveScale),
              }}
            >
              {slide.title}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 w-full">
              {nodes.slice(0, stepLimit).map((n, idx) => {
                const branchColors = [tokens.primaryColor, tokens.secondaryColor, tokens.successColor, tokens.accentColor, "#7C3AED", "#0D9488"];
                const col = branchColors[idx % branchColors.length];
                return (
                  <div
                    key={n.id}
                    className={`${radius} ${shadow} p-3.5 border-t-4 border`}
                    style={{
                      backgroundColor: tokens.cardColor,
                      borderColor: hairline,
                      borderTopColor: col,
                    }}
                  >
                    <div className="font-black text-sm" style={{ color: col }}>
                      {n.label}
                    </div>
                    {n.sublabel && (
                      <div className="text-xs mt-1 font-medium leading-relaxed" style={{ color: tokens.mutedTextColor }}>
                        {n.sublabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : isLayered ? (
          <div className="flex-1 flex flex-col justify-center gap-2.5 max-w-3xl mx-auto w-full">
            {nodes.slice(0, stepLimit).map((n, idx) => (
              <div
                key={n.id}
                className={`${radius} ${shadow} px-5 py-3.5 border flex items-center justify-between gap-3`}
                style={{
                  backgroundColor: tokens.cardColor,
                  borderColor: hairline,
                  borderRight: `5px solid ${idx % 2 === 0 ? tokens.primaryColor : tokens.secondaryColor}`,
                }}
              >
                <div className="flex items-center gap-3">
                  <Layers className="w-5 h-5 shrink-0" style={{ color: tokens.primaryColor }} />
                  <div>
                    <div className="font-black text-sm sm:text-base" style={{ color: tokens.textColor }}>
                      {n.label}
                    </div>
                    {n.sublabel && (
                      <div className="text-xs font-medium" style={{ color: tokens.mutedTextColor }}>
                        {n.sublabel}
                      </div>
                    )}
                  </div>
                </div>
                <span className="font-mono text-xs font-bold opacity-60">L{idx + 1}</span>
              </div>
            ))}
          </div>
        ) : (
          // Architecture / Network flow (Client -> Server -> Database style from reference!)
          <div className="flex-1 flex flex-wrap items-center justify-center gap-3">
            {nodes.slice(0, stepLimit).map((n, idx) => {
              const Icon = idx === 0 ? Cpu : idx === nodes.length - 1 ? Database : idx === 1 ? Server : Network;
              return (
                <React.Fragment key={n.id}>
                  <div
                    className={`${radius} ${shadow} p-5 border min-w-[165px] max-w-[230px] flex-1 text-center space-y-2`}
                    style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
                  >
                    <div
                      className="w-12 h-12 mx-auto rounded-2xl grid place-items-center text-white"
                      style={{ backgroundColor: idx % 2 === 0 ? tokens.primaryColor : tokens.secondaryColor }}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <div className="font-black text-sm sm:text-base" style={{ color: tokens.textColor }}>
                      {n.label}
                    </div>
                    {n.sublabel && (
                      <p className="text-xs font-medium leading-snug" style={{ color: tokens.mutedTextColor }}>
                        {n.sublabel}
                      </p>
                    )}
                  </div>
                  {idx < nodes.length - 1 && !compactThumbnail && (
                    <div className="flex flex-col items-center gap-0.5 px-1">
                      {isRtl ? (
                        <ArrowLeft className="w-5 h-5" style={{ color: tokens.primaryColor }} />
                      ) : (
                        <ArrowRight className="w-5 h-5" style={{ color: tokens.primaryColor }} />
                      )}
                      {slide.diagramEdges?.[idx]?.label && (
                        <span className="text-[10px] font-bold" style={{ color: tokens.mutedTextColor }}>
                          {slide.diagramEdges[idx].label}
                        </span>
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
        {renderTakeawayBar()}
      </div>
    );
  };

  // ── 7. CODE EXPLANATION & ALGORITHM VISUALIZATION SLIDE ──
  const renderCodeExplanation = () => {
    const code = slide.codeBlock?.code || slide.body || "// Example code";
    const lang = slide.codeBlock?.language || "javascript";
    const codeLines = code.split("\n");
    const algoSteps = slide.algorithmSteps || [];
    const activeAlgoIdx = algoSteps.length > 0 ? Math.min(algoSteps.length - 1, Math.max(0, stepLimit - 1)) : -1;
    const activeLineNumber = activeAlgoIdx >= 0 ? algoSteps[activeAlgoIdx].line : -1;
    const steps = slide.codeBlock?.steps?.length ? slide.codeBlock.steps : slide.bullets || [];

    return (
      <div className="flex-1 flex flex-col gap-4">
        {renderHeader(
          slide.eyebrow ||
            (slide.layout === "algorithm_visualization" ? `تتبع الخوارزمية · ${lang}` : `شرح برمجي · ${lang}`),
        )}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 items-stretch min-h-0">
          <div
            className="lg:col-span-7 rounded-2xl bg-[#0D1117] text-[#E6EDF3] border border-slate-700/80 overflow-hidden flex flex-col"
            dir="ltr"
          >
            <div className="px-4 py-2 bg-[#161B22] border-b border-slate-700/70 flex items-center justify-between text-xs font-mono text-slate-400">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
              </div>
              <span className="inline-flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5" />
                <span>{lang}</span>
                {activeLineNumber > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px]">
                    Line {activeLineNumber}
                  </span>
                )}
              </span>
            </div>
            <div className="p-3.5 text-xs sm:text-sm font-mono leading-relaxed overflow-auto flex-1 text-left space-y-0.5">
              {codeLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isHighlighted = lineNum === activeLineNumber;
                return (
                  <div
                    key={idx}
                    className={`flex items-start gap-3 px-2 py-0.5 rounded-md transition-colors ${
                      isHighlighted ? "bg-sky-500/25 ring-1 ring-sky-400/60 text-white font-bold" : ""
                    }`}
                  >
                    <span className="w-6 text-right text-slate-500 select-none shrink-0 text-[11px] pt-0.5">
                      {lineNum}
                    </span>
                    <code className="whitespace-pre-wrap break-all">{lineText || " "}</code>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="lg:col-span-5 flex flex-col gap-2.5 justify-center overflow-auto">
            {algoSteps.length > 0 ? (
              <>
                <div
                  className={`${radius} p-3.5 border-2 space-y-1.5`}
                  style={{ backgroundColor: `${tokens.primaryColor}12`, borderColor: tokens.primaryColor }}
                >
                  <div className="text-[11px] font-black" style={{ color: tokens.primaryColor }}>
                    حالة المتغيرات (الخطوة {activeAlgoIdx + 1} / {algoSteps.length})
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-bold" dir="ltr" style={{ color: tokens.textColor }}>
                    {algoSteps[activeAlgoIdx].state}
                  </div>
                  <p className="text-xs font-semibold" style={{ color: tokens.mutedTextColor }}>
                    {algoSteps[activeAlgoIdx].note}
                  </p>
                </div>
                <div className="space-y-1.5">
                  {algoSteps.slice(0, stepLimit).map((st, i) => (
                    <div
                      key={i}
                      className={`${radius} px-3 py-2 border flex items-center justify-between gap-2 text-xs`}
                      style={{
                        backgroundColor: i === activeAlgoIdx ? `${tokens.primaryColor}18` : tokens.cardColor,
                        borderColor: i === activeAlgoIdx ? tokens.primaryColor : hairline,
                      }}
                    >
                      <span className="font-bold truncate" style={{ color: tokens.textColor }}>
                        {i + 1}. {st.note}
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 shrink-0">
                        L{st.line}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              steps.slice(0, stepLimit).map((step, i) => (
                <div
                  key={i}
                  className={`${radius} ${shadow} p-3.5 border flex items-start gap-3`}
                  style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
                >
                  <span
                    className="w-7 h-7 rounded-lg grid place-items-center text-white font-black text-xs shrink-0"
                    style={{ backgroundColor: tokens.primaryColor }}
                  >
                    {i + 1}
                  </span>
                  <p className="font-semibold leading-relaxed" style={{ color: tokens.textColor, fontSize: smallSize }}>
                    {step}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
        {renderTakeawayBar()}
      </div>
    );
  };

  // ── 8. INTERACTIVE QUESTION SLIDES (MCQ / TRUE-FALSE / ESSAY) ──
  const renderQuestionSlide = () => {
    const q = slide.questionData;
    const prompt = q?.prompt || slide.title;
    const qType =
      q?.questionType ||
      (slide.layout === "tf_question" ? "true_false" : slide.layout === "essay_question" ? "essay" : "mcq");
    const options =
      q?.options && q.options.length > 0
        ? q.options
        : qType === "true_false"
          ? ["صواب", "خطأ"]
          : [];
    const letters = isRtl ? AR_LETTERS : EN_LETTERS;

    const showingExplanation = Boolean((explanationRevealed || (answerRevealed && q?.explanation)) && q?.explanation && !compactThumbnail);
    const compactQuestionSpacing = isDense || showingExplanation;

    return (
      <div className={`flex-1 flex flex-col ${compactQuestionSpacing ? "gap-2.5 sm:gap-3" : "gap-3.5 sm:gap-4"}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold text-white"
              style={{ backgroundColor: tokens.primaryColor }}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>
                {slide.eyebrow ||
                  (qType === "essay" ? "سؤال مقالي" : qType === "true_false" ? "صواب أم خطأ" : "اختيار من متعدد")}
              </span>
            </span>
            {q?.points && !compactThumbnail && (
              <span
                className="px-2.5 py-0.5 rounded-full text-xs font-bold"
                style={{ backgroundColor: `${tokens.accentColor}20`, color: tokens.warningColor }}
              >
                {q.points} درجات
              </span>
            )}
          </div>
          {q?.concept && !compactThumbnail && (
            <span className="text-xs font-bold" style={{ color: tokens.mutedTextColor }}>
              {q.concept}
            </span>
          )}
        </div>

        <motion.h2
          {...animProps(1, 14)}
          className={`${compactQuestionSpacing ? "leading-snug" : "leading-relaxed"} tracking-tight shrink-0`}
          style={{
            color: tokens.textColor,
            fontWeight: "900",
            fontSize: Math.round((compactThumbnail ? 12 : showingExplanation ? 21 : 23) * effectiveScale),
          }}
        >
          {prompt}
        </motion.h2>

        {qType === "essay" ? (
          <div className="flex-1 flex flex-col gap-3">
            <AnimatePresence mode="wait">
              {!answerRevealed ? (
                <motion.div
                  key="essay-prompt-area"
                  initial={shouldAnim ? { opacity: 0, y: 10 } : undefined}
                  animate={shouldAnim ? { opacity: 1, y: 0 } : undefined}
                  exit={shouldAnim ? { opacity: 0, y: -8 } : undefined}
                  transition={{ duration: 0.25 }}
                  className="flex-1 flex flex-col gap-2"
                >
                  {!teacherView && onStudentEssayChange && !compactThumbnail ? (
                    <textarea
                      value={studentEssayDraft}
                      onChange={(e) => onStudentEssayChange(e.target.value)}
                      placeholder="مساحة كتابة إجابة الطالب..."
                      className={`w-full flex-1 min-h-[140px] p-4 ${radius} border font-semibold resize-none focus:outline-none`}
                      style={{
                        backgroundColor: tokens.cardColor,
                        borderColor: hairline,
                        color: tokens.textColor,
                        fontSize: smallSize,
                      }}
                    />
                  ) : (
                    <div
                      className={`flex-1 min-h-[130px] ${radius} border-2 border-dashed flex flex-col items-center justify-center text-center p-6 gap-2`}
                      style={{ borderColor: `${tokens.primaryColor}35`, backgroundColor: `${tokens.primaryColor}06` }}
                    >
                      <p className="text-sm font-bold" style={{ color: tokens.mutedTextColor }}>
                        مساحة الشرح والمناقشة — اضغط «إظهار الإجابة» أو Enter لكشف الإجابة النموذجية
                      </p>
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key="essay-model-answer"
                  initial={shouldAnim ? { opacity: 0, y: 18, scale: 0.97 } : undefined}
                  animate={shouldAnim ? { opacity: 1, y: 0, scale: 1 } : undefined}
                  exit={shouldAnim ? { opacity: 0, y: -8 } : undefined}
                  transition={{ duration: 0.36, ease: slideEase }}
                  className={`${radius} ${isDense ? "p-3.5 space-y-1.5" : "p-4 sm:p-5 space-y-2"} border-2`}
                  style={{
                    backgroundColor: `${tokens.successColor}12`,
                    borderColor: tokens.successColor,
                  }}
                >
                  <div className="flex items-center gap-2 text-xs font-black" style={{ color: tokens.successColor }}>
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isRtl ? "الإجابة النموذجية المعتمدة" : "Model Answer"}</span>
                  </div>
                  <StructuredModelAnswer
                    text={q?.modelAnswer || q?.correctAnswer || q?.explanation || "—"}
                    className="font-bold"
                    bulletColor={tokens.successColor}
                    style={{ color: tokens.textColor, fontSize: bodySize }}
                    dir={isRtl ? "rtl" : "ltr"}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 ${
              qType === "true_false" || variant === 0 ? "sm:grid-cols-2" : "sm:grid-cols-1"
            } ${compactQuestionSpacing ? "gap-2.5" : "gap-3"}`}
          >
            {options.map((opt, idx) => {
              const isCorrect = q?.correctIndex === idx;
              const isPicked = selectedOption === idx;
              let bg = tokens.cardColor;
              let borderCol = hairline;
              let badgeBg = `${tokens.primaryColor}14`;
              let badgeFg = tokens.primaryColor;
              let opacity = 1;

              if (answerRevealed) {
                if (isCorrect) {
                  bg = `${tokens.successColor}16`;
                  borderCol = tokens.successColor;
                  badgeBg = tokens.successColor;
                  badgeFg = "#FFFFFF";
                } else if (isPicked) {
                  bg = `${tokens.dangerColor}14`;
                  borderCol = tokens.dangerColor;
                  badgeBg = tokens.dangerColor;
                  badgeFg = "#FFFFFF";
                } else {
                  opacity = 0.5;
                }
              } else if (isPicked) {
                bg = `${tokens.primaryColor}14`;
                borderCol = tokens.primaryColor;
                badgeBg = tokens.primaryColor;
                badgeFg = "#FFFFFF";
              }

              return (
                <motion.button
                  key={idx}
                  type="button"
                  disabled={compactThumbnail}
                  onClick={() => onSelectOption?.(idx)}
                  initial={shouldAnim ? { opacity: 0, y: 14, scale: 0.98 } : undefined}
                  animate={
                    shouldAnim
                      ? {
                          opacity,
                          y: 0,
                          scale: answerRevealed && isCorrect ? [1, 1.025, 1] : 1,
                        }
                      : undefined
                  }
                  whileHover={!compactThumbnail && !answerRevealed ? { y: -2, scale: 1.008 } : undefined}
                  whileTap={!compactThumbnail ? { scale: 0.988 } : undefined}
                  transition={{
                    duration: answerRevealed && isCorrect ? 0.42 : baseDur,
                    delay: answerRevealed ? 0 : (1.6 + idx * 0.85) * staggerGap,
                    ease: slideEase,
                  }}
                  className={`${radius} ${shadow} ${
                    compactQuestionSpacing ? "p-2.5 sm:p-3" : "p-3 sm:p-3.5"
                  } border-2 flex items-center gap-2.5 sm:gap-3 transition-colors cursor-pointer ${
                    isRtl ? "text-right" : "text-left"
                  }`}
                  style={{ backgroundColor: bg, borderColor: borderCol, opacity: shouldAnim ? undefined : opacity }}
                >
                  <span
                    className="w-8 h-8 rounded-xl shrink-0 grid place-items-center font-black text-xs sm:text-sm"
                    style={{ backgroundColor: badgeBg, color: badgeFg }}
                  >
                    {letters[idx] || idx + 1}
                  </span>
                  <span className="font-bold leading-snug flex-1" style={{ color: tokens.textColor, fontSize: bodySize }}>
                    {opt}
                  </span>
                  {answerRevealed && isCorrect && (
                    <motion.span
                      initial={shouldAnim ? { scale: 0, rotate: -25 } : undefined}
                      animate={shouldAnim ? { scale: 1, rotate: 0 } : undefined}
                      transition={{ type: "spring", stiffness: 360, damping: 20 }}
                    >
                      <CheckCircle2 className="w-5 h-5 shrink-0" style={{ color: tokens.successColor }} />
                    </motion.span>
                  )}
                  {answerRevealed && isPicked && !isCorrect && (
                    <XCircle className="w-5 h-5 shrink-0" style={{ color: tokens.dangerColor }} />
                  )}
                </motion.button>
              );
            })}
          </div>
        )}

        <AnimatePresence>
          {showingExplanation && q?.explanation && (
            <motion.div
              key="explanation-banner"
              initial={shouldAnim ? { opacity: 0, y: 12, scale: 0.98 } : undefined}
              animate={shouldAnim ? { opacity: 1, y: 0, scale: 1 } : undefined}
              exit={shouldAnim ? { opacity: 0, y: 8 } : undefined}
              transition={{ duration: 0.3, ease: slideEase }}
              className={`${radius} ${isDense ? "px-3.5 py-2" : "px-4 py-2.5"} border flex items-start gap-2.5 shrink-0`}
              style={{ backgroundColor: `${tokens.primaryColor}0D`, borderColor: `${tokens.primaryColor}30` }}
            >
              <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" style={{ color: tokens.primaryColor }} />
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="text-xs font-black" style={{ color: tokens.primaryColor }}>
                  {isRtl ? "التفسير والشرح:" : "Explanation:"}
                </div>
                <p className="font-semibold leading-snug" style={{ color: tokens.textColor, fontSize: smallSize }}>
                  {q.explanation}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {renderTakeawayBar()}
      </div>
    );
  };

  // ── 9. COMMON MISTAKES ──
  const renderCommonMistakes = () => (
    <div className="flex-1 flex flex-col gap-4">
      {renderHeader(slide.eyebrow || "فخاخ وأخطاء شائعة")}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 my-auto">
        {(slide.items || []).slice(0, stepLimit).map((item, idx) => (
          <div
            key={idx}
            className={`${radius} ${shadow} p-4 border-2 space-y-2`}
            style={{ backgroundColor: `${tokens.warningColor}0F`, borderColor: `${tokens.warningColor}45` }}
          >
            <div className="flex items-center gap-2 font-black text-sm sm:text-base" style={{ color: tokens.warningColor }}>
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{item.title}</span>
            </div>
            <p className="font-semibold leading-relaxed" style={{ color: tokens.textColor, fontSize: smallSize }}>
              {item.body}
            </p>
          </div>
        ))}
      </div>
      {renderTakeawayBar()}
    </div>
  );

  // ── 10. STATISTICS & DATA VISUALIZATION CHARTS (Bar / Line / Donut + KPIs) ──
  const renderStatistics = () => {
    const palette = [
      tokens.primaryColor,
      tokens.secondaryColor,
      tokens.accentColor,
      tokens.successColor,
      "#7C3AED",
      "#EC4899",
    ];
    const derivedSeries: Array<{ label: string; value: number; color?: string }> =
      slide.chartData?.series?.length
        ? slide.chartData.series
        : (slide.items || [])
            .map((it) => {
              const num = parseFloat(String(it.metric || "").replace(/[^\d.-]/g, ""));
              return Number.isFinite(num) ? { label: it.title, value: num } : null;
            })
            .filter((x): x is { label: string; value: number; color?: string } => Boolean(x));

    const chartType = slide.chartData?.type || (variant === 1 ? "line" : variant === 2 ? "pie" : "bar");
    const unit = slide.chartData?.unit || "";
    const maxVal = Math.max(1, ...derivedSeries.map((s) => Math.abs(s.value)));
    const totalVal = Math.max(1, derivedSeries.reduce((acc, s) => acc + Math.max(0, s.value), 0));

    return (
      <div className="flex-1 flex flex-col gap-4 min-h-0">
        {renderHeader(
          slide.eyebrow || (slide.layout === "data_dashboard" ? "لوحة البيانات والرسوم البيانية" : "إحصائيات وأرقام"),
        )}

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center min-h-0">
          {/* Interactive SVG Data Visualization Chart */}
          {derivedSeries.length >= 2 && (
            <div
              className={`${
                slide.items?.length ? "lg:col-span-7" : "lg:col-span-12"
              } ${radius} ${shadow} p-4 border h-full flex flex-col justify-center`}
              style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
            >
              {chartType === "bar" && (
                <svg viewBox="0 0 520 230" className="w-full h-full max-h-[250px]">
                  {[0.25, 0.5, 0.75, 1].map((g) => (
                    <line
                      key={g}
                      x1="36"
                      x2="500"
                      y1={190 - g * 150}
                      y2={190 - g * 150}
                      stroke={hairline}
                      strokeDasharray="4 4"
                    />
                  ))}
                  {derivedSeries.slice(0, 7).map((pt, i) => {
                    const count = Math.min(7, derivedSeries.length);
                    const slotW = 450 / count;
                    const barW = Math.min(48, slotW * 0.56);
                    const barH = Math.max(6, (Math.max(0, pt.value) / maxVal) * 150);
                    const x = 44 + i * slotW + (slotW - barW) / 2;
                    const y = 190 - barH;
                    const fill = pt.color || palette[i % palette.length];
                    return (
                      <g key={i}>
                        <rect x={x} y={y} width={barW} height={barH} rx={8} fill={fill} opacity="0.92" />
                        <text
                          x={x + barW / 2}
                          y={y - 7}
                          textAnchor="middle"
                          fontSize="12"
                          fontWeight="800"
                          fill={tokens.textColor}
                        >
                          {pt.value}
                          {unit}
                        </text>
                        <text
                          x={x + barW / 2}
                          y={212}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="700"
                          fill={tokens.mutedTextColor}
                        >
                          {pt.label.slice(0, 14)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}

              {chartType === "line" && (
                <svg viewBox="0 0 520 230" className="w-full h-full max-h-[250px]">
                  {[0.25, 0.5, 0.75, 1].map((g) => (
                    <line
                      key={g}
                      x1="36"
                      x2="500"
                      y1={190 - g * 150}
                      y2={190 - g * 150}
                      stroke={hairline}
                      strokeDasharray="4 4"
                    />
                  ))}
                  {(() => {
                    const pts = derivedSeries.slice(0, 8).map((pt, i, arr) => ({
                      ...pt,
                      x: 52 + (i * 420) / Math.max(1, arr.length - 1),
                      y: 190 - (Math.max(0, pt.value) / maxVal) * 148,
                    }));
                    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
                    const areaD = `${d} L ${pts[pts.length - 1].x} 190 L ${pts[0].x} 190 Z`;
                    return (
                      <>
                        <path d={areaD} fill={tokens.primaryColor} opacity="0.12" />
                        <path d={d} fill="none" stroke={tokens.primaryColor} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                        {pts.map((p, i) => (
                          <g key={i}>
                            <circle cx={p.x} cy={p.y} r="6" fill="#FFFFFF" stroke={tokens.primaryColor} strokeWidth="3" />
                            <text x={p.x} y={p.y - 12} textAnchor="middle" fontSize="11" fontWeight="800" fill={tokens.textColor}>
                              {p.value}
                              {unit}
                            </text>
                            <text x={p.x} y={212} textAnchor="middle" fontSize="10" fontWeight="700" fill={tokens.mutedTextColor}>
                              {p.label.slice(0, 12)}
                            </text>
                          </g>
                        ))}
                      </>
                    );
                  })()}
                </svg>
              )}

              {chartType === "pie" && (
                <div className="flex items-center justify-center gap-6 flex-wrap">
                  <svg viewBox="0 0 200 200" className="w-44 h-44 shrink-0">
                    {(() => {
                      let cum = 0;
                      const r = 68;
                      const circ = 2 * Math.PI * r;
                      return derivedSeries.slice(0, 6).map((pt, i) => {
                        const frac = Math.max(0, pt.value) / totalVal;
                        const dash = frac * circ;
                        const offset = -cum * circ;
                        cum += frac;
                        return (
                          <circle
                            key={i}
                            cx="100"
                            cy="100"
                            r={r}
                            fill="none"
                            stroke={pt.color || palette[i % palette.length]}
                            strokeWidth="28"
                            strokeDasharray={`${dash} ${circ - dash}`}
                            strokeDashoffset={offset}
                            transform="rotate(-90 100 100)"
                          />
                        );
                      });
                    })()}
                    <text x="100" y="104" textAnchor="middle" fontSize="16" fontWeight="900" fill={tokens.textColor}>
                      {totalVal}
                      {unit}
                    </text>
                  </svg>
                  <div className="space-y-1.5 text-xs">
                    {derivedSeries.slice(0, 6).map((pt, i) => (
                      <div key={i} className="flex items-center gap-2 font-bold" style={{ color: tokens.textColor }}>
                        <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: pt.color || palette[i % palette.length] }} />
                        <span>{pt.label}:</span>
                        <span className="font-mono" style={{ color: tokens.primaryColor }}>
                          {pt.value}
                          {unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* KPI Metric Cards */}
          {(slide.items || []).length > 0 && (
            <div
              className={`${
                derivedSeries.length >= 2 ? "lg:col-span-5 grid-cols-2" : "lg:col-span-12 sm:grid-cols-2 lg:grid-cols-4"
              } grid gap-3`}
            >
              {(slide.items || []).slice(0, stepLimit).map((item, idx) => (
                <div
                  key={idx}
                  className={`${radius} ${shadow} p-4 border text-center space-y-1.5`}
                  style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
                >
                  <div className="text-2xl sm:text-3xl font-black font-mono" style={{ color: palette[idx % palette.length] }}>
                    {item.metric || `${idx + 1}`}
                  </div>
                  <div className="font-black text-xs sm:text-sm" style={{ color: tokens.textColor }}>
                    {item.title}
                  </div>
                  {item.body && (
                    <p className="text-[11px] font-medium leading-relaxed" style={{ color: tokens.mutedTextColor }}>
                      {item.body}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        {renderTakeawayBar()}
      </div>
    );
  };

  // ── 11. SUMMARY / REFERENCES ──
  const renderSummary = () => (
    <div className="flex-1 flex flex-col gap-4">
      {renderHeader(slide.eyebrow || (slide.layout === "references" ? "المصادر والمراجع" : "ملخص المحاضرة"))}
      <div className="space-y-2.5 my-auto">
        {(slide.bullets || slide.items?.map((i) => `${i.title}: ${i.body}`) || [])
          .slice(0, stepLimit)
          .map((point, idx) => (
            <div
              key={idx}
              className={`${radius} ${shadow} px-4 py-3.5 border flex items-start gap-3`}
              style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" style={{ color: tokens.successColor }} />
              <span className="font-bold leading-relaxed" style={{ color: tokens.textColor, fontSize: bodySize }}>
                {point}
              </span>
            </div>
          ))}
      </div>
      {renderTakeawayBar()}
    </div>
  );

  // ── 12. BLANK TEACHING WHITEBOARD SLIDE ──
  const renderBlankTeaching = () => (
    <div className="flex-1 flex flex-col">
      <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: hairline }}>
        <span className="text-xs font-black" style={{ color: tokens.mutedTextColor }}>
          {slide.title || "سبورة شرح حرة — استخدم القلم والأدوات للكتابة"}
        </span>
        {!compactThumbnail && (
          <span className="font-mono text-xs font-bold" style={{ color: tokens.mutedTextColor }}>
            {slideIndex + 1} / {totalSlides}
          </span>
        )}
      </div>
      <div className="flex-1" />
    </div>
  );

  // ── 13. CONCEPT EXPLANATION / CASE STUDY / ANSWER REVEAL (Adaptive Multi-Card or Editorial) ──
  const renderConceptExplanation = () => {
    const items = slide.items || [];
    const bullets = slide.bullets || [];
    return (
      <div className="flex-1 flex flex-col gap-4">
        {renderHeader()}
        {slide.body && (
          <div
            className={`${radius} ${shadow} p-4 border flex flex-col md:flex-row items-center gap-4`}
            style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
          >
            <p className="flex-1 font-semibold leading-loose whitespace-pre-line" style={{ color: tokens.textColor, fontSize: bodySize }}>
              {slide.body}
            </p>
            {slide.imageUrl && (
              <img
                src={slide.imageUrl}
                alt={slide.title}
                className="w-full md:w-56 max-h-44 object-cover rounded-xl border shrink-0"
                style={{ borderColor: hairline }}
              />
            )}
          </div>
        )}
        {!slide.body && slide.imageUrl && (
          <div
            className={
              items.length === 0 && bullets.length === 0
                ? "flex-1 min-h-0 flex items-center justify-center overflow-hidden"
                : "flex justify-center"
            }
          >
            <img
              src={slide.imageUrl}
              alt={slide.title}
              className={
                items.length === 0 && bullets.length === 0
                  ? "max-h-full max-w-full rounded-2xl border object-contain shadow-md bg-white/95 p-1.5"
                  : "max-h-56 rounded-2xl border object-contain shadow-sm"
              }
              style={{ borderColor: hairline }}
            />
          </div>
        )}
        {items.length > 0 && (
          <div
            className={`grid grid-cols-1 ${
              variant === 0 && items.length >= 2 ? "md:grid-cols-2" : "md:grid-cols-1"
            } gap-3`}
          >
            {items.slice(0, stepLimit).map((item, idx) => (
              <div
                key={idx}
                className={`${radius} ${shadow} p-4 border space-y-1.5`}
                style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-black" style={{ color: tokens.primaryColor, fontSize: Math.round(16 * effectiveScale) }}>
                    {item.title}
                  </h3>
                  {item.tag && (
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0"
                      style={{ backgroundColor: `${tokens.primaryColor}14`, color: tokens.primaryColor }}
                    >
                      {item.tag}
                    </span>
                  )}
                </div>
                <p
                  className="font-medium leading-relaxed whitespace-pre-line"
                  style={{ color: tokens.mutedTextColor, fontSize: smallSize }}
                >
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        )}
        {bullets.length > 0 && (
          <ul className="space-y-2.5">
            {bullets.slice(0, stepLimit).map((b, i) => (
              <motion.li
                key={i}
                {...animProps(1 + i, 12)}
                className={`${radius} px-4 py-3 border flex items-start gap-2.5`}
                style={{ backgroundColor: tokens.cardColor, borderColor: hairline }}
              >
                <span
                  className="w-6 h-6 rounded-lg grid place-items-center text-white text-xs font-black shrink-0 mt-0.5"
                  style={{ backgroundColor: tokens.primaryColor }}
                >
                  {i + 1}
                </span>
                <span className="font-semibold leading-relaxed" style={{ color: tokens.textColor, fontSize: bodySize }}>
                  {b}
                </span>
              </motion.li>
            ))}
          </ul>
        )}
        {renderTakeawayBar()}
      </div>
    );
  };

  const renderByLayout = () => {
    switch (slide.layout) {
      case "cover":
        return renderCover();
      case "section_divider":
        return renderSectionDivider();
      case "definition":
        return renderDefinition();
      case "comparison":
      case "pros_cons":
      case "before_after":
        return renderComparison();
      case "process":
      case "timeline":
      case "workflow":
      case "cause_effect":
        return renderProcess();
      case "architecture":
      case "network_diagram":
      case "layered_architecture":
      case "hierarchy":
      case "mind_map":
      case "concept_diagram":
        return renderDiagram();
      case "code_explanation":
      case "algorithm_visualization":
        return renderCodeExplanation();
      case "mcq_question":
      case "tf_question":
      case "essay_question":
        return renderQuestionSlide();
      case "common_mistakes":
        return renderCommonMistakes();
      case "statistics":
      case "data_dashboard":
        return renderStatistics();
      case "summary":
      case "references":
        return renderSummary();
      case "blank_teaching":
        return renderBlankTeaching();
      case "answer_reveal":
      case "case_study":
      case "concept_explanation":
      default:
        return renderConceptExplanation();
    }
  };

  const logoPosClass =
    tokens.logoPlacement === "top-left"
      ? "top-4 left-5"
      : tokens.logoPlacement === "bottom-left"
        ? "bottom-4 left-5"
        : "top-4 right-5";

  return (
    <div
      ref={outerRef}
      key={compactThumbnail ? undefined : slide.id}
      dir={dir}
      className={`relative w-full h-full flex flex-col justify-between select-none ${
        compactThumbnail
          ? "p-3 overflow-hidden"
          : `${isDense ? "p-4 sm:p-5" : "p-5 sm:p-7"} overflow-y-auto overflow-x-hidden`
      }`}
      style={getBackgroundStyle(tokens)}
    >
      {!compactThumbnail && tokens.logoDataUrl && tokens.logoPlacement !== "none" && (
        <img
          src={tokens.logoDataUrl}
          alt="Brand Logo"
          className={`pointer-events-none absolute ${logoPosClass} max-h-9 max-w-[110px] object-contain opacity-90 z-10`}
        />
      )}
      {renderByLayout()}
    </div>
  );
};
