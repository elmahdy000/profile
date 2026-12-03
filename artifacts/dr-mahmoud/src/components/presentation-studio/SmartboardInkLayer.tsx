import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InkTool, VectorStroke } from "./types";

interface SmartboardInkLayerProps {
  aspectRatio: "16:9" | "4:3";
  tool: InkTool;
  color: string;
  strokeWidth: number;
  opacity: number;
  palmRejection: boolean;
  strokes: VectorStroke[];
  onAddStroke: (stroke: VectorStroke) => void;
  onEraseStroke: (strokeId: string) => void;
  spotlightEnabled?: boolean;
  magnifierEnabled?: boolean;
  onPointerMoveNormalized?: (pos: { x: number; y: number; clientX: number; clientY: number } | null) => void;
  replayCutoffMs?: number | null;
  recordingStartedAt?: number | null;
}

function getViewBoxHeight(aspectRatio: "16:9" | "4:3"): number {
  return aspectRatio === "4:3" ? 750 : 562.5;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} l 0.1 0.1`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTestStroke(stroke: VectorStroke, x: number, y: number, threshold = 16): boolean {
  const pts = stroke.points;
  if (!pts.length) return false;
  if (stroke.tool === "text") {
    const p = pts[0];
    const widthEst = Math.max(60, (stroke.text?.length || 4) * 11);
    return x >= p.x - widthEst && x <= p.x + widthEst && Math.abs(y - p.y) <= 28;
  }
  if ((stroke.tool === "rectangle" || stroke.tool === "circle") && pts.length >= 2) {
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    const minX = Math.min(p0.x, p1.x) - threshold;
    const maxX = Math.max(p0.x, p1.x) + threshold;
    const minY = Math.min(p0.y, p1.y) - threshold;
    const maxY = Math.max(p0.y, p1.y) + threshold;
    return x >= minX && x <= maxX && y >= minY && y <= maxY;
  }
  if (pts.length === 1) {
    return Math.hypot(x - pts[0].x, y - pts[0].y) <= threshold + stroke.width;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (distToSegment(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= threshold + stroke.width) {
      return true;
    }
  }
  return false;
}

export function renderStrokeSvgElement(stroke: VectorStroke): React.ReactNode {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return null;

  if (stroke.tool === "pen" || stroke.tool === "highlighter") {
    const avgPressure =
      pts.reduce((sum, p) => sum + (typeof p.p === "number" && p.p > 0 ? p.p : 0.5), 0) / pts.length;
    const pressureFactor = stroke.tool === "pen" ? 0.72 + avgPressure * 0.56 : 1;
    const effectiveWidth = stroke.tool === "highlighter" ? Math.max(18, stroke.width * 4.2) : stroke.width * pressureFactor;
    const effectiveOpacity = stroke.tool === "highlighter" ? Math.min(0.42, stroke.opacity) : stroke.opacity;

    return (
      <path
        key={stroke.id}
        d={buildSmoothPath(pts)}
        fill="none"
        stroke={stroke.color}
        strokeWidth={effectiveWidth}
        strokeOpacity={effectiveOpacity}
        strokeLinecap={stroke.tool === "highlighter" ? "butt" : "round"}
        strokeLinejoin="round"
        style={stroke.tool === "highlighter" ? { mixBlendMode: "multiply" } : undefined}
      />
    );
  }

  if (stroke.tool === "line" && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    return (
      <line
        key={stroke.id}
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={stroke.color}
        strokeWidth={stroke.width}
        strokeOpacity={stroke.opacity}
        strokeLinecap="round"
      />
    );
  }

  if (stroke.tool === "arrow" && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const headLen = Math.max(14, stroke.width * 3.8);
    const h1x = b.x - headLen * Math.cos(angle - Math.PI / 6);
    const h1y = b.y - headLen * Math.sin(angle - Math.PI / 6);
    const h2x = b.x - headLen * Math.cos(angle + Math.PI / 6);
    const h2y = b.y - headLen * Math.sin(angle + Math.PI / 6);
    return (
      <g key={stroke.id} stroke={stroke.color} strokeWidth={stroke.width} strokeOpacity={stroke.opacity} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        <polyline points={`${h1x.toFixed(1)},${h1y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)} ${h2x.toFixed(1)},${h2y.toFixed(1)}`} />
      </g>
    );
  }

  if (stroke.tool === "rectangle" && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    return (
      <rect
        key={stroke.id}
        x={Math.min(a.x, b.x)}
        y={Math.min(a.y, b.y)}
        width={Math.abs(b.x - a.x)}
        height={Math.abs(b.y - a.y)}
        rx={6}
        fill="none"
        stroke={stroke.color}
        strokeWidth={stroke.width}
        strokeOpacity={stroke.opacity}
      />
    );
  }

  if (stroke.tool === "circle" && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const rx = Math.abs(b.x - a.x) / 2;
    const ry = Math.abs(b.y - a.y) / 2;
    return (
      <ellipse
        key={stroke.id}
        cx={cx}
        cy={cy}
        rx={Math.max(2, rx)}
        ry={Math.max(2, ry)}
        fill="none"
        stroke={stroke.color}
        strokeWidth={stroke.width}
        strokeOpacity={stroke.opacity}
      />
    );
  }

  if (stroke.tool === "text" && stroke.text) {
    const a = pts[0];
    const fontSize = Math.max(18, Math.min(44, stroke.width * 5 + 14));
    return (
      <text
        key={stroke.id}
        x={a.x}
        y={a.y}
        fill={stroke.color}
        fillOpacity={stroke.opacity}
        fontSize={fontSize}
        fontWeight="700"
        fontFamily="'Cairo', 'Tajawal', sans-serif"
        textAnchor="middle"
        style={{ paintOrder: "stroke", stroke: "rgba(255,255,255,0.85)", strokeWidth: 3 }}
      >
        {stroke.text}
      </text>
    );
  }

  return null;
}

export const SmartboardInkLayer: React.FC<SmartboardInkLayerProps> = ({
  aspectRatio,
  tool,
  color,
  strokeWidth,
  opacity,
  palmRejection,
  strokes,
  onAddStroke,
  onEraseStroke,
  spotlightEnabled = false,
  magnifierEnabled = false,
  onPointerMoveNormalized,
  replayCutoffMs = null,
  recordingStartedAt = null,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeStroke, setActiveStroke] = useState<VectorStroke | null>(null);
  const [laserTrail, setLaserTrail] = useState<Array<{ x: number; y: number; t: number }>>([]);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const isErasingRef = useRef(false);
  const viewH = getViewBoxHeight(aspectRatio);

  // Decay laser pointer trail smoothly
  useEffect(() => {
    if (laserTrail.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLaserTrail((prev) => prev.filter((p) => now - p.t < 420));
    }, 45);
    return () => window.clearInterval(timer);
  }, [laserTrail.length > 0]);

  const toNormalizedPoint = useCallback(
    (e: React.PointerEvent<SVGSVGElement>): { x: number; y: number; p: number } | null => {
      const el = svgRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const x = ((e.clientX - rect.left) / rect.width) * 1000;
      const y = ((e.clientY - rect.top) / rect.height) * viewH;
      const p = e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
      return { x, y, p };
    },
    [viewH],
  );

  const visibleStrokes = useMemo(() => {
    if (replayCutoffMs == null) return strokes;
    return strokes.filter((s) => s.timestamp <= replayCutoffMs);
  }, [strokes, replayCutoffMs]);

  const interactiveCapture = tool !== "cursor" || spotlightEnabled || magnifierEnabled;

  const commitTextDraft = useCallback(() => {
    if (!textDraft) return;
    const cleaned = textDraft.value.trim();
    if (cleaned) {
      const ts = recordingStartedAt ? Date.now() - recordingStartedAt : Date.now();
      onAddStroke({
        id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: "text",
        color,
        width: strokeWidth,
        opacity,
        points: [{ x: textDraft.x, y: textDraft.y }],
        text: cleaned,
        timestamp: ts,
      });
    }
    setTextDraft(null);
  }, [textDraft, color, strokeWidth, opacity, onAddStroke, recordingStartedAt]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (palmRejection && e.pointerType === "touch") return;
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    if (tool === "cursor") return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === "text") {
      setTextDraft({ x: pt.x, y: pt.y, value: "" });
      return;
    }

    if (tool === "eraser") {
      isErasingRef.current = true;
      const hit = strokes.find((s) => hitTestStroke(s, pt.x, pt.y));
      if (hit) onEraseStroke(hit.id);
      return;
    }

    if (tool === "laser") {
      setLaserTrail([{ x: pt.x, y: pt.y, t: Date.now() }]);
      return;
    }

    const ts = recordingStartedAt ? Date.now() - recordingStartedAt : Date.now();
    setActiveStroke({
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      width: strokeWidth,
      opacity,
      points: [pt],
      timestamp: ts,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    setPointerPos({ x: pt.x, y: pt.y });
    onPointerMoveNormalized?.({ x: pt.x, y: pt.y, clientX: e.clientX, clientY: e.clientY });

    if (palmRejection && e.pointerType === "touch") return;

    if (tool === "laser" && (e.buttons > 0 || e.pointerType === "mouse")) {
      setLaserTrail((prev) => [...prev.slice(-24), { x: pt.x, y: pt.y, t: Date.now() }]);
      return;
    }

    if (tool === "eraser" && isErasingRef.current) {
      const hit = strokes.find((s) => hitTestStroke(s, pt.x, pt.y));
      if (hit) onEraseStroke(hit.id);
      return;
    }

    if (!activeStroke) return;
    e.preventDefault();

    if (activeStroke.tool === "pen" || activeStroke.tool === "highlighter") {
      const last = activeStroke.points[activeStroke.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
        setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
      }
    } else {
      setActiveStroke((prev) => (prev ? { ...prev, points: [prev.points[0], pt] } : null));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    isErasingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (activeStroke) {
      onAddStroke(activeStroke);
      setActiveStroke(null);
    }
  };

  const handlePointerLeave = () => {
    isErasingRef.current = false;
    setPointerPos(null);
    onPointerMoveNormalized?.(null);
  };

  const usesCustomToolCursor =
    tool === "pen" ||
    tool === "highlighter" ||
    tool === "eraser" ||
    tool === "laser" ||
    tool === "line" ||
    tool === "arrow" ||
    tool === "circle" ||
    tool === "rectangle";

  const cursorClass =
    tool === "cursor"
      ? spotlightEnabled || magnifierEnabled
        ? "cursor-none"
        : "cursor-default"
      : tool === "text"
        ? "cursor-text"
        : usesCustomToolCursor
          ? "cursor-none"
          : "cursor-crosshair";

  return (
    <div className={`absolute inset-0 z-20 ${interactiveCapture ? "pointer-events-auto" : "pointer-events-none"}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 1000 ${viewH}`}
        preserveAspectRatio="none"
        className={`w-full h-full select-none touch-none ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      >
        <defs>
          <filter id="laser-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="tool-shadow" x="-30%" y="-30%" width="180%" height="180%">
            <feDropShadow dx="1.5" dy="3" stdDeviation="2.2" floodColor="#0F172A" floodOpacity="0.42" />
          </filter>
          {spotlightEnabled && pointerPos && (
            <mask id="studio-spotlight-mask">
              <rect x="0" y="0" width="1000" height={viewH} fill="white" />
              <circle cx={pointerPos.x} cy={pointerPos.y} r="115" fill="black" />
            </mask>
          )}
        </defs>

        {/* Saved Vector Strokes */}
        {visibleStrokes.map((stroke) => renderStrokeSvgElement(stroke))}

        {/* Active In-Progress Stroke */}
        {activeStroke && renderStrokeSvgElement(activeStroke)}

        {/* Laser Pointer Trail */}
        {laserTrail.length > 0 && (
          <g filter="url(#laser-glow)">
            {laserTrail.length > 1 && (
              <path
                d={buildSmoothPath(laserTrail)}
                fill="none"
                stroke="#EF4444"
                strokeWidth="4.5"
                strokeOpacity="0.65"
                strokeLinecap="round"
              />
            )}
            <circle
              cx={laserTrail[laserTrail.length - 1].x}
              cy={laserTrail[laserTrail.length - 1].y}
              r="7.5"
              fill="#EF4444"
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
          </g>
        )}

        {/* Interactive Classroom Spotlight Overlay */}
        {spotlightEnabled && pointerPos && (
          <g className="pointer-events-none">
            <rect
              x="0"
              y="0"
              width="1000"
              height={viewH}
              fill="rgba(7, 13, 28, 0.72)"
              mask="url(#studio-spotlight-mask)"
            />
            <circle
              cx={pointerPos.x}
              cy={pointerPos.y}
              r="116"
              fill="none"
              stroke="rgba(56, 189, 248, 0.75)"
              strokeWidth="2.5"
            />
          </g>
        )}

        {/* Realistic Live Pen / Highlighter / Eraser / Laser Cursor while Explaining */}
        {usesCustomToolCursor && pointerPos && !magnifierEnabled && (
          <g
            transform={`translate(${pointerPos.x.toFixed(1)}, ${pointerPos.y.toFixed(1)})`}
            className="pointer-events-none"
          >
            {tool === "pen" && (
              <g filter="url(#tool-shadow)">
                {/* Ink tip contact point (exact 0,0) */}
                {activeStroke && (
                  <circle
                    cx="0"
                    cy="0"
                    r={Math.max(6, strokeWidth * 1.35)}
                    fill={color}
                    fillOpacity="0.22"
                  />
                )}
                <circle
                  cx="0"
                  cy="0"
                  r={Math.max(2.4, strokeWidth * 0.55)}
                  fill={color}
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                />
                {/* Realistic angled Smartboard Stylus / Pen */}
                <g transform={`rotate(${activeStroke ? -38 : -44})`}>
                  {/* Precision nib cone */}
                  <polygon points="0,0 13,-4.2 13,4.2" fill="#E2E8F0" stroke="#334155" strokeWidth="0.9" />
                  <polygon points="0,0 5,-1.6 5,1.6" fill={color} />
                  {/* Colored ink collar band */}
                  <rect x="13" y="-4.6" width="6.5" height="9.2" rx="1" fill={color} stroke="#0F172A" strokeWidth="0.7" />
                  {/* Sleek ergonomic pen barrel */}
                  <rect x="19.5" y="-5" width="34" height="10" rx="2.5" fill="#1E293B" stroke="#0F172A" strokeWidth="0.9" />
                  {/* Specular light reflection along barrel */}
                  <line x1="21" y1="-2.4" x2="51" y2="-2.4" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.4" strokeLinecap="round" />
                  {/* Metallic tail cap with ink indicator */}
                  <rect x="52" y="-4.6" width="7" height="9.2" rx="3" fill={color} stroke="#0F172A" strokeWidth="0.8" />
                </g>
              </g>
            )}

            {tool === "highlighter" && (
              <g filter="url(#tool-shadow)">
                {/* Translucent chisel highlight preview at tip */}
                <rect
                  x="-3"
                  y={-Math.max(9, strokeWidth * 2)}
                  width="6"
                  height={Math.max(18, strokeWidth * 4)}
                  rx="2"
                  fill={color}
                  fillOpacity="0.45"
                  stroke={color}
                  strokeWidth="0.9"
                />
                <g transform={`rotate(${activeStroke ? -36 : -42})`}>
                  {/* Chisel felt tip */}
                  <polygon points="0,-4 10,-6 10,6 0,4" fill={color} stroke="#0F172A" strokeWidth="0.8" />
                  {/* Wide highlighter barrel */}
                  <rect x="10" y="-7.5" width="38" height="15" rx="3.5" fill="#0F172A" stroke="#334155" strokeWidth="0.9" />
                  <rect x="16" y="-5.2" width="24" height="10.4" rx="2" fill={color} fillOpacity="0.9" />
                  <line x1="17" y1="-2.5" x2="39" y2="-2.5" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="1.5" strokeLinecap="round" />
                  <rect x="47" y="-6.5" width="6.5" height="13" rx="2.5" fill="#334155" />
                </g>
              </g>
            )}

            {tool === "eraser" && (
              <g filter="url(#tool-shadow)">
                <circle
                  cx="0"
                  cy="0"
                  r="16"
                  fill="rgba(244, 63, 94, 0.1)"
                  stroke="#F43F5E"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                />
                <g transform="translate(8, -14) rotate(-32)">
                  <rect x="0" y="-6" width="14" height="12" rx="2.5" fill="#FDA4AF" stroke="#881337" strokeWidth="0.9" />
                  <rect x="12" y="-6" width="14" height="12" rx="2.5" fill="#F8FAFC" stroke="#334155" strokeWidth="0.9" />
                  <rect x="10" y="-6" width="4" height="12" fill="#3B82F6" />
                </g>
              </g>
            )}

            {tool === "laser" && (
              <g filter="url(#laser-glow)">
                <circle cx="0" cy="0" r="11" fill="#EF4444" fillOpacity="0.28" />
                <circle cx="0" cy="0" r="6" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
              </g>
            )}

            {(tool === "line" || tool === "arrow" || tool === "circle" || tool === "rectangle") && (
              <g>
                <line x1="-10" y1="0" x2="10" y2="0" stroke={color} strokeWidth="1.6" />
                <line x1="0" y1="-10" x2="0" y2="10" stroke={color} strokeWidth="1.6" />
                <circle cx="0" cy="0" r="3" fill={color} stroke="#FFFFFF" strokeWidth="1.2" />
              </g>
            )}
          </g>
        )}
      </svg>

      {/* Inline Text Annotation Input */}
      {textDraft && (
        <div
          className="absolute z-30 -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${(textDraft.x / 1000) * 100}%`,
            top: `${(textDraft.y / viewH) * 100}%`,
          }}
        >
          <input
            autoFocus
            type="text"
            dir="auto"
            value={textDraft.value}
            onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitTextDraft();
              } else if (e.key === "Escape") {
                setTextDraft(null);
              }
            }}
            onBlur={commitTextDraft}
            placeholder="اكتب تعليقاً..."
            className="min-w-[160px] px-3 py-1.5 rounded-lg bg-slate-950/90 text-white border-2 border-sky-400 text-sm font-bold shadow-xl outline-none"
            style={{ color }}
          />
        </div>
      )}
    </div>
  );
};
