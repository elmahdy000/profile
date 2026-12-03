import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useRoute } from "wouter";
import {
  ArrowRight,
  BookOpen,
  Layers,
  Loader2,
  Lock,
  Palette,
  Play,
  Plus,
  Presentation,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { DESIGN_SYSTEM_PRESETS } from "@/components/presentation-studio/design-systems";
import { GenerationWizard } from "@/components/presentation-studio/GenerationWizard";
import { InteractivePlayer } from "@/components/presentation-studio/InteractivePlayer";
import type { BrandKitRecord, PresentationDeckRecord, VectorStroke } from "@/components/presentation-studio/types";

interface SessionData {
  session_name?: string;
  annotations_by_slide?: Record<string, VectorStroke[]>;
  stroke_timeline?: Array<{ slideId: string; strokeId: string; timestamp: number }>;
  current_slide_index?: number;
}

export default function PresentationStudioPage() {
  const [, setLocation] = useLocation();
  const [matchWithId, params] = useRoute("/admin/presentation/:id");
  const routeDeckId = matchWithId && params?.id ? Number(params.id) : null;

  const [authStatus, setAuthStatus] = useState<"checking" | "authed" | "unauthed">("checking");
  const [view, setView] = useState<"library" | "wizard" | "player">(routeDeckId ? "player" : "library");

  const [decks, setDecks] = useState<PresentationDeckRecord[]>([]);
  const [brandKits, setBrandKits] = useState<BrandKitRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const [activeDeck, setActiveDeck] = useState<PresentationDeckRecord | null>(null);
  const [activeSession, setActiveSession] = useState<SessionData | null>(null);
  const [loadingDeck, setLoadingDeck] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Verify admin authentication
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/me", { credentials: "include" });
        if (!alive) return;
        setAuthStatus(res.ok ? "authed" : "unauthed");
      } catch {
        if (alive) setAuthStatus("unauthed");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const [dRes, bkRes] = await Promise.all([
        fetch("/api/admin/presentation-studio/decks", { credentials: "include" }),
        fetch("/api/admin/presentation-studio/brand-kits", { credentials: "include" }),
      ]);
      if (dRes.ok) {
        const dData = await dRes.json();
        setDecks(dData.decks || []);
      }
      if (bkRes.ok) {
        const bkData = await bkRes.json();
        setBrandKits(bkData.brandKits || []);
      }
    } finally {
      setLoadingLibrary(false);
    }
  }, []);

  const openDeckById = useCallback(async (id: number) => {
    setLoadingDeck(true);
    try {
      const res = await fetch(`/api/admin/presentation-studio/decks/${id}`, { credentials: "include" });
      if (!res.ok) {
        setView("library");
        setLocation("/admin/presentation");
        return;
      }
      const data = await res.json();
      setActiveDeck(data.deck);
      setActiveSession(data.session || null);
      setView("player");
    } finally {
      setLoadingDeck(false);
    }
  }, [setLocation]);

  useEffect(() => {
    if (authStatus !== "authed") return;
    void loadLibrary();
  }, [authStatus, loadLibrary]);

  useEffect(() => {
    if (authStatus !== "authed") return;
    if (routeDeckId && Number.isInteger(routeDeckId) && routeDeckId > 0) {
      if (!activeDeck || activeDeck.id !== routeDeckId) {
        void openDeckById(routeDeckId);
      }
    } else if (view === "player") {
      setView("library");
      setActiveDeck(null);
    }
  }, [authStatus, routeDeckId, activeDeck?.id]);

  const handleDeleteDeck = async (id: number) => {
    if (!window.confirm("هل أنت متأكد من حذف هذا العرض التفاعلي نهائياً؟")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/presentation-studio/decks/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setDecks((prev) => prev.filter((d) => d.id !== id));
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteBrandKit = async (id: number) => {
    if (!window.confirm("حذف هذه الهوية البصرية؟")) return;
    const res = await fetch(`/api/admin/presentation-studio/brand-kits/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) setBrandKits((prev) => prev.filter((b) => b.id !== id));
  };

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        (d.subtitle || "").toLowerCase().includes(q) ||
        (d.stage || "").toLowerCase().includes(q) ||
        (d.unit || "").toLowerCase().includes(q) ||
        (d.lesson || "").toLowerCase().includes(q),
    );
  }, [decks, searchQuery]);

  // 1. Checking Auth
  if (authStatus === "checking") {
    return (
      <div dir="rtl" className="min-h-screen bg-[#0B1120] text-slate-200 flex items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
        <span className="text-sm font-bold">جاري التحقق من صلاحيات الإدارة...</span>
      </div>
    );
  }

  // 2. Unauthenticated Guard
  if (authStatus === "unauthed") {
    return (
      <div dir="rtl" className="min-h-screen bg-[#0B1120] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-[#131C31] border border-slate-700 p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-7 h-7 text-amber-400" />
          </div>
          <h1 className="text-lg font-black text-white">يتطلب تسجيل دخول الإدارة</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            استوديو العروض التفاعلية متاح للمعلم والإدارة فقط. يرجى تسجيل الدخول من لوحة التحكم أولاً.
          </p>
          <button
            type="button"
            onClick={() => setLocation("/admin")}
            className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-black transition"
          >
            الانتقال لتسجيل دخول الإدارة
          </button>
        </div>
      </div>
    );
  }

  // 3. Loading specific deck
  if (loadingDeck) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#0B1120] text-slate-200 flex items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
        <span className="text-sm font-bold">جاري فتح العرض التفاعلي وتحميل السبورة...</span>
      </div>
    );
  }

  // 4. Fullscreen Interactive Smartboard Player
  if (view === "player" && activeDeck) {
    return (
      <InteractivePlayer
        deck={activeDeck}
        initialSession={activeSession}
        brandKits={brandKits}
        onBack={() => {
          setActiveDeck(null);
          setView("library");
          setLocation("/admin/presentation");
          void loadLibrary();
        }}
        onDeckUpdated={(updated) => {
          setActiveDeck(updated);
          setDecks((prev) => prev.map((d) => (d.id === updated.id ? { ...d, ...updated } : d)));
        }}
      />
    );
  }

  // 5. AI Presentation Generation Wizard
  if (view === "wizard") {
    return (
      <GenerationWizard
        brandKits={brandKits}
        onBrandKitsChanged={() => void loadLibrary()}
        onCancel={() => setView("library")}
        onDeckReady={(deck) => {
          setActiveDeck(deck);
          setActiveSession(null);
          setView("player");
          setLocation(`/admin/presentation/${deck.id}`);
          void loadLibrary();
        }}
      />
    );
  }

  // 6. Studio Library Home
  return (
    <div dir="rtl" className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Studio Top Nav */}
      <header className="h-16 border-b border-slate-800/90 bg-[#0F172A]/95 backdrop-blur px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLocation("/admin")}
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
          >
            <ArrowRight className="w-4 h-4" />
            <span>لوحة الإدارة</span>
          </button>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
            <Presentation className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-black text-white">AI Presentation Studio</h1>
            <p className="text-[11px] text-slate-400">
              استوديو الشرح التفاعلي والعروض الذكية للسبورات والشاشات التعليمية (معزول بالكامل عن المنصة)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setView("wizard")}
          className="h-10 px-4 sm:px-5 rounded-xl bg-gradient-to-l from-blue-600 to-indigo-600 hover:opacity-95 text-white text-xs sm:text-sm font-black flex items-center gap-2 shadow-lg shadow-blue-600/30 transition"
        >
          <Plus className="w-4 h-4" />
          <span>إنشاء عرض تفاعلي جديد</span>
        </button>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8">
        {/* Hero Capabilities Banner */}
        <section className="rounded-3xl bg-gradient-to-l from-[#172554] via-[#131C31] to-[#0F172A] border border-blue-500/25 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-2xl">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-sky-300 text-xs font-extrabold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>28 تخطيط ذكي · 16 نظام تصميم · سبورة قلم رقمية · التزام حرفي 100% بالمنهج</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight">
              حوّل دروسك وبنك الأسئلة أو أي ملفات إلى عرض شرح تفاعلي فوري
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              اختر درساً من المنهج أو امتحاناً منشوراً أو ارفع ملفات PDF / Word / PPTX / Excel / صور — مع التحكم الكامل في
              إظهار الإجابة والشرح خطوة بخطوة، القلم الذكي، الليزر، المؤقت، المكبر، والسبورة البيضاء.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setView("wizard")}
              className="h-12 px-6 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-black flex items-center gap-2 shadow-xl shadow-blue-600/30 transition"
            >
              <Wand2 className="w-4 h-4" />
              <span>ابدأ معالج إنشاء العرض</span>
            </button>
          </div>
        </section>

        {/* Saved Presentations Library */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-sky-400" />
              <h3 className="text-base font-black text-white">مكتبة العروض المحفوظة ({decks.length})</h3>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم الدرس أو العرض..."
                className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#131C31] border border-slate-800 text-xs text-white placeholder:text-slate-500 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {loadingLibrary ? (
            <div className="py-16 flex items-center justify-center gap-3 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
              <span className="text-sm font-bold">جاري تحميل مكتبة العروض...</span>
            </div>
          ) : filteredDecks.length === 0 ? (
            <div className="rounded-3xl bg-[#131C31] border border-dashed border-slate-700 p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-600/15 border border-blue-500/30 mx-auto flex items-center justify-center">
                <BookOpen className="w-7 h-7 text-sky-400" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-black text-white">لا توجد عروض محفوظة بعد</h4>
                <p className="text-xs text-slate-400">
                  اضغط على "إنشاء عرض تفاعلي جديد" لتوليد أول عرض من المنهج وبنك الأسئلة في ثوانٍ.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView("wizard")}
                className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء أول عرض الآن</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDecks.map((d) => {
                const preset =
                  DESIGN_SYSTEM_PRESETS.find((p) => p.id === d.design_style) || DESIGN_SYSTEM_PRESETS[0];
                const slidesCount = Number(d.slides_count || d.slides?.length || 0);
                return (
                  <div
                    key={d.id}
                    className="group rounded-2xl bg-[#131C31] border border-slate-800 hover:border-blue-500/60 overflow-hidden flex flex-col transition shadow-lg"
                  >
                    {/* Visual Theme Preview Header */}
                    <div
                      onClick={() => setLocation(`/admin/presentation/${d.id}`)}
                      className="h-28 p-4 cursor-pointer flex flex-col justify-between relative overflow-hidden"
                      style={{ backgroundColor: preset.tokens.surfaceColor, color: preset.tokens.textColor }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-black text-white"
                          style={{ backgroundColor: preset.tokens.primaryColor }}
                        >
                          {d.source_mode === "strict"
                            ? "التزام حرفي 100%"
                            : d.source_mode === "enhanced"
                              ? "محسّن ذكياً"
                              : "بحثي"}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-900/80 text-white text-[10px] font-mono font-bold">
                          {slidesCount} شريحة
                        </span>
                      </div>
                      <div className="font-black text-sm line-clamp-2 leading-snug">{d.title}</div>
                    </div>

                    {/* Metadata & Actions */}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        {d.subtitle && <p className="text-xs text-slate-400 line-clamp-1">{d.subtitle}</p>}
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 font-bold">
                          <span className="flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="w-3 h-3" />
                            {preset.nameAr}
                          </span>
                          <span>•</span>
                          <span>{d.aspect_ratio || "16:9"}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => setLocation(`/admin/presentation/${d.id}`)}
                          className="flex-1 h-9 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>فتح وتشغيل العرض</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === d.id}
                          onClick={() => void handleDeleteDeck(d.id)}
                          className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 border border-slate-700 flex items-center justify-center transition"
                          title="حذف العرض"
                        >
                          {deletingId === d.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Saved Brand Kits Section */}
        {brandKits.length > 0 && (
          <section className="space-y-3 pt-4 border-t border-slate-800/80">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-black text-white">الهويات البصرية المستخرجة (Brand Kits)</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {brandKits.map((bk) => (
                <div
                  key={bk.id}
                  className="p-3.5 rounded-2xl bg-[#131C31] border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-white truncate">{bk.name}</span>
                      {bk.locked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                    </div>
                    <div className="flex items-center gap-1">
                      {[
                        bk.tokens.primaryColor,
                        bk.tokens.secondaryColor,
                        bk.tokens.accentColor,
                        bk.tokens.surfaceColor,
                        bk.tokens.footerBgColor,
                      ].map((hex, i) => (
                        <span
                          key={i}
                          className="w-4 h-4 rounded-md border border-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteBrandKit(bk.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="حذف الهوية"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
