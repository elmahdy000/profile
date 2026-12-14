import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2, MessageSquareHeart, RefreshCw, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AdminReviewRow {
  id: number;
  reviewerName: string;
  reviewerRole: string;
  rating: number;
  comment: string;
  likedTag: string | null;
  pagePath: string | null;
  isPublic: boolean;
  createdAt: string;
}

interface AdminReviewsResponse {
  totalCount: number;
  avgRating: number;
  publicCount: number;
  hiddenCount: number;
  distribution: Record<number, number>;
  reviews: AdminReviewRow[];
}

export function PlatformReviewsAdminTab() {
  const [data, setData] = useState<AdminReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/platform-reviews", { credentials: "include" });
      if (res.ok) setData((await res.json()) as AdminReviewsResponse);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const togglePublic = async (row: AdminReviewRow) => {
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/admin/platform-reviews/${row.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: !row.isPublic }),
      });
      if (res.ok) await load();
    } finally {
      setBusyId(null);
    }
  };

  const deleteReview = async (id: number) => {
    if (!window.confirm("متأكد من حذف هذا التقييم نهائياً؟")) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/platform-reviews/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div dir="rtl" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-foreground flex items-center gap-2">
            <MessageSquareHeart className="h-5 w-5 text-amber-500" />
            تقييمات وآراء زوار وطلاب المنصة
          </h2>
          <p className="text-xs text-muted-foreground">
            كل الآراء والتقييمات الصريحة التي يرسلها الزوار والطلاب مع إمكانية الإظهار أو الإخفاء على الصفحة الرئيسية.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} className="rounded-xl gap-1.5 text-xs font-bold cursor-pointer">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          تحديث
        </Button>
      </div>

      {loading && !data ? (
        <div className="grid place-items-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
        </div>
      ) : !data ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center text-sm font-bold text-rose-700">
          تعذر تحميل التقييمات.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold">متوسط التقييم</p>
              <p className="text-2xl font-black mt-1 text-amber-500 flex items-center gap-1.5">
                {data.avgRating} / 5
                <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold">إجمالي التقييمات</p>
              <p className="text-2xl font-black mt-1">{data.totalCount}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold">ظاهرة للزوار</p>
              <p className="text-2xl font-black mt-1 text-emerald-600">{data.publicCount}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold">مخفية</p>
              <p className="text-2xl font-black mt-1 text-muted-foreground">{data.hiddenCount}</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {data.reviews.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground font-semibold">
                لا توجد تقييمات بعد — بمجرد ما أي زائر يقيّم المنصة هيظهر هنا فوراً.
              </div>
            ) : (
              data.reviews.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                    r.isPublic ? "border-border bg-card" : "border-border/60 bg-muted/40 opacity-75"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-foreground">{r.reviewerName}</span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {r.reviewerRole === "student" ? "طالب" : r.reviewerRole === "parent" ? "ولي أمر" : "زائر"}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-3.5 w-3.5 ${
                              s <= r.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/25"
                            }`}
                          />
                        ))}
                      </div>
                      {r.likedTag && (
                        <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold">
                          {r.likedTag}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">{r.comment}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString("ar-EG")} {r.pagePath ? `· الصفحة: ${r.pagePath}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      onClick={() => void togglePublic(r)}
                      className="h-8 rounded-xl text-[11px] font-bold gap-1 cursor-pointer"
                    >
                      {r.isPublic ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {r.isPublic ? "إخفاء" : "إظهار"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      onClick={() => void deleteReview(r.id)}
                      className="h-8 w-8 p-0 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label="حذف"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
