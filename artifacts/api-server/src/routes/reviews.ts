import { createHash } from "crypto";
import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, platformReviewsTable } from "@workspace/db";
import { requireAdmin } from "../middleware/auth";

const router: IRouter = Router();

function hashVisitorIp(req: Request): string {
  const raw =
    String(req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      ?.trim() ||
    req.ip ||
    "unknown";
  return createHash("sha256").update(`review_ip:${raw}`).digest("hex").slice(0, 32);
}

function buildRatingSummary(rows: Array<{ rating: number }>) {
  const totalCount = rows.length;
  const dist: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  for (const r of rows) {
    const clamped = Math.max(1, Math.min(5, Math.round(r.rating)));
    dist[clamped] = (dist[clamped] || 0) + 1;
    sum += clamped;
  }
  const avgRating = totalCount > 0 ? Number((sum / totalCount).toFixed(1)) : 0;
  return { totalCount, avgRating, distribution: dist };
}

// ── 1. Public GET /api/platform-reviews ──────────────────────────────────────
router.get("/platform-reviews", async (_req, res, next) => {
  try {
    const publicRows = await db
      .select({
        id: platformReviewsTable.id,
        reviewerName: platformReviewsTable.reviewerName,
        reviewerRole: platformReviewsTable.reviewerRole,
        rating: platformReviewsTable.rating,
        comment: platformReviewsTable.comment,
        likedTag: platformReviewsTable.likedTag,
        createdAt: platformReviewsTable.createdAt,
      })
      .from(platformReviewsTable)
      .where(eq(platformReviewsTable.isPublic, true))
      .orderBy(desc(platformReviewsTable.createdAt))
      .limit(40);

    const summary = buildRatingSummary(publicRows);
    res.json({
      ...summary,
      reviews: publicRows.slice(0, 20),
    });
  } catch (err) {
    next(err);
  }
});

// ── 2. Public POST /api/platform-reviews (Open to ANY visitor!) ──────────────
router.post("/platform-reviews", async (req, res, next) => {
  try {
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || "").trim();
    const rawName = String(req.body?.reviewerName || "").trim().slice(0, 60);
    const reviewerName = rawName.length >= 2 ? rawName : "زائر";
    const rawRole = String(req.body?.reviewerRole || "visitor").trim();
    const reviewerRole = ["visitor", "student", "parent"].includes(rawRole) ? rawRole : "visitor";
    const likedTag = String(req.body?.likedTag || "").trim().slice(0, 60) || null;
    const pagePath = String(req.body?.pagePath || "/").trim().slice(0, 120);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: "اختر تقييم من 1 إلى 5 نجوم أولاً." });
      return;
    }
    if (comment.length < 3) {
      res.status(400).json({ error: "اكتب رأيك بصراحة (على الأقل 3 حروف)." });
      return;
    }
    if (comment.length > 800) {
      res.status(400).json({ error: "التعليق طويل جداً (الحد الأقصى 800 حرف)." });
      return;
    }

    // Anti-spam rate limit: max 3 reviews per IP per 24 hours
    const ipHash = hashVisitorIp(req);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [recent] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(platformReviewsTable)
      .where(and(eq(platformReviewsTable.ipHash, ipHash), gte(platformReviewsTable.createdAt, since)));

    if ((recent?.cnt ?? 0) >= 3) {
      res.status(429).json({ error: "شكراً لمشاركتك! تم تسجيل تقييمك اليوم بالفعل." });
      return;
    }

    const [inserted] = await db
      .insert(platformReviewsTable)
      .values({
        reviewerName,
        reviewerRole,
        rating,
        comment,
        likedTag,
        pagePath,
        isPublic: true,
        ipHash,
      })
      .returning({
        id: platformReviewsTable.id,
        reviewerName: platformReviewsTable.reviewerName,
        reviewerRole: platformReviewsTable.reviewerRole,
        rating: platformReviewsTable.rating,
        comment: platformReviewsTable.comment,
        likedTag: platformReviewsTable.likedTag,
        createdAt: platformReviewsTable.createdAt,
      });

    res.status(201).json({ ok: true, review: inserted });
  } catch (err) {
    next(err);
  }
});

// ── 3. Admin GET /api/admin/platform-reviews ─────────────────────────────────
router.get("/admin/platform-reviews", requireAdmin, async (_req, res, next) => {
  try {
    const allRows = await db
      .select({
        id: platformReviewsTable.id,
        reviewerName: platformReviewsTable.reviewerName,
        reviewerRole: platformReviewsTable.reviewerRole,
        rating: platformReviewsTable.rating,
        comment: platformReviewsTable.comment,
        likedTag: platformReviewsTable.likedTag,
        pagePath: platformReviewsTable.pagePath,
        isPublic: platformReviewsTable.isPublic,
        createdAt: platformReviewsTable.createdAt,
      })
      .from(platformReviewsTable)
      .orderBy(desc(platformReviewsTable.createdAt))
      .limit(200);

    const summary = buildRatingSummary(allRows);
    res.json({
      ...summary,
      publicCount: allRows.filter((r) => r.isPublic).length,
      hiddenCount: allRows.filter((r) => !r.isPublic).length,
      reviews: allRows,
    });
  } catch (err) {
    next(err);
  }
});

// ── 4. Admin PATCH /api/admin/platform-reviews/:id (Show / Hide) ─────────────
router.patch("/admin/platform-reviews/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف غير صالح." });
      return;
    }
    const isPublic = Boolean(req.body?.isPublic);
    const [updated] = await db
      .update(platformReviewsTable)
      .set({ isPublic })
      .where(eq(platformReviewsTable.id, id))
      .returning({ id: platformReviewsTable.id, isPublic: platformReviewsTable.isPublic });
    if (!updated) {
      res.status(404).json({ error: "التقييم غير موجود." });
      return;
    }
    res.json({ ok: true, review: updated });
  } catch (err) {
    next(err);
  }
});

// ── 5. Admin DELETE /api/admin/platform-reviews/:id ──────────────────────────
router.delete("/admin/platform-reviews/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف غير صالح." });
      return;
    }
    await db.delete(platformReviewsTable).where(eq(platformReviewsTable.id, id));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
