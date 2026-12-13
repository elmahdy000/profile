import React, { useEffect, useRef, useState } from "react";
import { Crop, Loader2, Maximize2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CropBox {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  w: number; // 0..1 normalized
  h: number; // 0..1 normalized
}

interface PhotoQuestionCropModalProps {
  imageUrl: string;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: (croppedBase64: string, mimeType: string) => void;
}

type DragMode = "move" | "nw" | "ne" | "sw" | "se" | null;

const MIN_SIZE = 0.12;

export function PhotoQuestionCropModal({
  imageUrl,
  submitting,
  onCancel,
  onConfirm,
}: PhotoQuestionCropModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [box, setBox] = useState<CropBox>({ x: 0.08, y: 0.18, w: 0.84, h: 0.45 });
  const dragStateRef = useRef<{
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    startBox: CropBox;
    rect: DOMRect;
  } | null>(null);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds || !ds.mode) return;
      e.preventDefault();
      const dx = (e.clientX - ds.startClientX) / Math.max(1, ds.rect.width);
      const dy = (e.clientY - ds.startClientY) / Math.max(1, ds.rect.height);
      const sb = ds.startBox;

      if (ds.mode === "move") {
        const nx = Math.max(0, Math.min(1 - sb.w, sb.x + dx));
        const ny = Math.max(0, Math.min(1 - sb.h, sb.y + dy));
        setBox({ x: nx, y: ny, w: sb.w, h: sb.h });
        return;
      }

      let x = sb.x;
      let y = sb.y;
      let right = sb.x + sb.w;
      let bottom = sb.y + sb.h;

      if (ds.mode === "nw" || ds.mode === "sw") {
        x = Math.max(0, Math.min(right - MIN_SIZE, sb.x + dx));
      }
      if (ds.mode === "ne" || ds.mode === "se") {
        right = Math.min(1, Math.max(x + MIN_SIZE, sb.x + sb.w + dx));
      }
      if (ds.mode === "nw" || ds.mode === "ne") {
        y = Math.max(0, Math.min(bottom - MIN_SIZE, sb.y + dy));
      }
      if (ds.mode === "sw" || ds.mode === "se") {
        bottom = Math.min(1, Math.max(y + MIN_SIZE, sb.y + sb.h + dy));
      }

      setBox({ x, y, w: right - x, h: bottom - y });
    };

    const handleUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener("pointermove", handleMove, { passive: false });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, []);

  const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const el = containerRef.current;
    if (!el) return;
    dragStateRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBox: { ...box },
      rect: el.getBoundingClientRect(),
    };
  };

  const handleConfirmCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const sx = Math.round(box.x * img.naturalWidth);
    const sy = Math.round(box.y * img.naturalHeight);
    const sw = Math.max(20, Math.round(box.w * img.naturalWidth));
    const sh = Math.max(20, Math.round(box.h * img.naturalHeight));

    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * scale));
    const outH = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.74);
    onConfirm(dataUrl, "image/jpeg");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      dir="rtl"
    >
      <div className="w-full max-w-lg rounded-3xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 grid place-items-center shrink-0">
              <Crop className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-foreground truncate">
                حدّد السؤال اللي عاوز حله
              </h3>
              <p className="text-[11px] text-muted-foreground truncate">
                اسحب الإطار على السؤال بس لو الصفحة فيها أكتر من سؤال
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="h-8 w-8 rounded-xl bg-muted hover:bg-muted/80 grid place-items-center text-muted-foreground"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Image + Crop Overlay */}
        <div className="p-4 flex-1 overflow-y-auto flex items-center justify-center bg-slate-950/90 select-none">
          <div
            ref={containerRef}
            className="relative inline-block max-w-full max-h-[56vh] touch-none"
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt="صورة السؤال"
              draggable={false}
              className="block max-w-full max-h-[56vh] rounded-xl object-contain pointer-events-none"
            />

            {/* Google Lens–style Crop Frame with L-shaped brackets & subtle 3x3 guide grid */}
            <div
              onPointerDown={startDrag("move")}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.w * 100}%`,
                height: `${box.h * 100}%`,
                boxShadow: "0 0 0 9999px rgba(9, 13, 22, 0.68)",
              }}
              className="absolute border border-white/75 rounded-2xl cursor-move transition-[border-color]"
            >
              {/* Subtle Rule-of-Thirds Guide Grid */}
              <div className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden opacity-35">
                <div className="absolute top-1/3 inset-x-0 h-px bg-white/70" />
                <div className="absolute top-2/3 inset-x-0 h-px bg-white/70" />
                <div className="absolute left-1/3 inset-y-0 w-px bg-white/70" />
                <div className="absolute left-2/3 inset-y-0 w-px bg-white/70" />
              </div>

              {/* Center hint pill */}
              <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#2563EB] text-white px-2.5 py-0.5 text-[10px] font-extrabold shadow-md">
                اسحب الإطار أو الزوايا على السؤال
              </div>

              {/* 4 Oversized Touch-Friendly Corner Resize Handles with Crisp L-Brackets */}
              <button
                type="button"
                aria-label="تعديل الزاوية العلوية اليسرى"
                onPointerDown={startDrag("nw")}
                className="absolute -top-4 -left-4 h-10 w-10 flex items-center justify-center cursor-nwse-resize"
              >
                <span className="h-5 w-5 border-t-[3.5px] border-l-[3.5px] border-white rounded-tl-lg drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
              </button>
              <button
                type="button"
                aria-label="تعديل الزاوية العلوية اليمنى"
                onPointerDown={startDrag("ne")}
                className="absolute -top-4 -right-4 h-10 w-10 flex items-center justify-center cursor-nesw-resize"
              >
                <span className="h-5 w-5 border-t-[3.5px] border-r-[3.5px] border-white rounded-tr-lg drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
              </button>
              <button
                type="button"
                aria-label="تعديل الزاوية السفلية اليسرى"
                onPointerDown={startDrag("sw")}
                className="absolute -bottom-4 -left-4 h-10 w-10 flex items-center justify-center cursor-nesw-resize"
              >
                <span className="h-5 w-5 border-b-[3.5px] border-l-[3.5px] border-white rounded-bl-lg drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
              </button>
              <button
                type="button"
                aria-label="تعديل الزاوية السفلية اليمنى"
                onPointerDown={startDrag("se")}
                className="absolute -bottom-4 -right-4 h-10 w-10 flex items-center justify-center cursor-nwse-resize"
              >
                <span className="h-5 w-5 border-b-[3.5px] border-r-[3.5px] border-white rounded-br-lg drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-border bg-card flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => setBox({ x: 0.02, y: 0.02, w: 0.96, h: 0.96 })}
            className="rounded-xl text-xs font-bold gap-1.5 h-10"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            الصورة كاملة
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={onCancel}
              className="rounded-xl text-xs font-bold h-10"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={handleConfirmCrop}
              className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold text-xs sm:text-sm h-10 px-5 gap-1.5 shadow-sm"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  جاري قراءة السؤال...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  هات الحل فورًا
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
