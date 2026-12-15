import { Router, type IRouter } from "express";
import fs from "fs";
import path from "path";
import { desc, eq } from "drizzle-orm";
import { auditLogsTable, db, subadminAccountsTable, siteSettingsTable } from "@workspace/db";
import {
  ADMIN_COOKIE,
  adminSessionCookieOptions,
  clearAdminPassCache,
  clearSubadminAccountsCache,
  createAdminSessionToken,
  DEFAULT_SUBADMIN_PERMISSIONS,
  getAdminIdentity,
  getAdminRole,
  hashAdminPassword,
  requireAdmin,
  requireSuperAdmin,
  resolveAdminPermissions,
  sanitizeSubadminPermissions,
  verifyAdminCredentialsAsync,
} from "../middleware/auth";
import { fixedWindowRateLimit } from "../middleware/rate-limit";
import { logAudit } from "./learning";

const router: IRouter = Router();
const adminLoginLimit = fixedWindowRateLimit({ name: "admin-login", limit: 25, windowMs: 15 * 60 * 1000 });

router.post("/admin/login", adminLoginLimit, async (req, res) => {
  const password = String(req.body.password ?? "");
  // The main admin page intentionally has a password-only form; an omitted
  // username is therefore the fixed Mahmoud account, never a wildcard.
  const username = String(req.body.username ?? "").trim() || "mahmoud";
  const auth = await verifyAdminCredentialsAsync(password, username);
  if (!auth) {
    res.status(401).json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" });
    return;
  }
  res.cookie(
    ADMIN_COOKIE,
    createAdminSessionToken(auth.role, auth.username, auth.accountKey),
    adminSessionCookieOptions(),
  );
  await logAudit(
    req,
    "LOGIN",
    "session",
    null,
    `تسجيل دخول ناجح بصلاحية ${auth.role === "superadmin" ? "مدير رئيسي" : "مشرف مساعد"}`,
    auth,
  );
  res.json({
    success: true,
    role: auth.role,
    username: auth.username,
    permissions: auth.permissions ?? null,
  });
});

router.get("/admin/me", async (req, res) => {
  const identity = getAdminIdentity(req);
  if (!identity) {
    res.json({ authenticated: false });
    return;
  }
  const resolved = await resolveAdminPermissions(identity);
  if (!resolved.active) {
    res.clearCookie(ADMIN_COOKIE, { path: "/" });
    res.json({ authenticated: false });
    return;
  }
  res.json({
    authenticated: true,
    role: identity.role,
    username: identity.username,
    permissions: resolved.permissions,
  });
});

router.post("/admin/logout", (req, res) => {
  logAudit(req, "LOGOUT", "session", null, "تسجيل خروج من اللوحة");
  res.clearCookie(ADMIN_COOKIE, { path: "/" });
  res.json({ success: true });
});

// GET /api/admin/audit-logs (View platform activity log)
router.get("/admin/audit-logs", requireAdmin, async (_req, res, next) => {
  try {
    const logs = await db
      .select()
      .from(auditLogsTable)
      .orderBy(desc(auditLogsTable.createdAt))
      .limit(200);
    res.json(logs);
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/change-passwords (Super Admin only: Update ADMIN_PASSWORD or SUBADMIN_PASSWORD in .env)
router.post("/admin/change-passwords", requireSuperAdmin, async (req, res, next) => {
  try {
    const { superAdminPassword, subAdminPassword } = req.body;
    if (!superAdminPassword && !subAdminPassword) {
      res.status(400).json({ error: "يجب كتابة كلمة مرور واحدة على الأقل للتغيير" });
      return;
    }
    if (superAdminPassword && String(superAdminPassword).trim().length < 8) {
      res.status(400).json({ error: "كلمة مرور المدير الرئيسي يجب ألا تقل عن 8 أحرف" });
      return;
    }
    if (subAdminPassword !== undefined && String(subAdminPassword).trim() && String(subAdminPassword).trim().length < 8) {
      res.status(400).json({ error: "كلمة مرور المشرف المساعد يجب ألا تقل عن 8 أحرف" });
      return;
    }

    const envPath = path.join(process.cwd(), ".env");
    let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";

    if (superAdminPassword) {
      const newPass = hashAdminPassword(String(superAdminPassword).trim());
      if (envContent.includes("ADMIN_PASSWORD=")) {
        envContent = envContent.replace(/^ADMIN_PASSWORD=.*$/m, () => `ADMIN_PASSWORD=${newPass}`);
      } else {
        envContent += `\nADMIN_PASSWORD=${newPass}`;
      }
      process.env.ADMIN_PASSWORD = newPass;

      await db
        .insert(siteSettingsTable)
        .values({ key: "admin_password_hash", value: newPass, type: "text" })
        .onConflictDoUpdate({
          target: siteSettingsTable.key,
          set: { value: newPass, updatedAt: new Date() },
        });
    }

    if (subAdminPassword !== undefined) {
      const rawSubPass = String(subAdminPassword).trim();
      const newSubPass = rawSubPass ? hashAdminPassword(rawSubPass) : "";
      if (envContent.includes("SUBADMIN_PASSWORD=")) {
        envContent = envContent.replace(/^SUBADMIN_PASSWORD=.*$/m, () => `SUBADMIN_PASSWORD=${newSubPass}`);
      } else {
        envContent += `\nSUBADMIN_PASSWORD=${newSubPass}`;
      }
      process.env.SUBADMIN_PASSWORD = newSubPass;

      await db
        .insert(siteSettingsTable)
        .values({ key: "subadmin_password_hash", value: newSubPass, type: "text" })
        .onConflictDoUpdate({
          target: siteSettingsTable.key,
          set: { value: newSubPass, updatedAt: new Date() },
        });
    }

    clearAdminPassCache();
    fs.writeFileSync(envPath, envContent, "utf-8");
    await logAudit(req, "CHANGE_PASSWORDS", "settings", null, "تم تحديث كلمات مرور الإدارة في النظام وتخزينها دائماً في قاعدة البيانات");

    res.json({ success: true, message: "تم تحديث كلمات المرور بنجاح!" });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/subadmins (Super Admin only: List all dynamic subadmin accounts)
router.get("/admin/subadmins", requireSuperAdmin, async (_req, res, next) => {
  try {
    const dbAccounts = await db
      .select({
        id: subadminAccountsTable.id,
        username: subadminAccountsTable.username,
        displayName: subadminAccountsTable.displayName,
        permissions: subadminAccountsTable.permissions,
        isActive: subadminAccountsTable.isActive,
        createdAt: subadminAccountsTable.createdAt,
      })
      .from(subadminAccountsTable)
      .orderBy(desc(subadminAccountsTable.createdAt));

    res.json(
      dbAccounts.map((acc) => ({
        ...acc,
        permissions: sanitizeSubadminPermissions(acc.permissions) ?? DEFAULT_SUBADMIN_PERMISSIONS,
      })),
    );
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/subadmins (Super Admin only: Create a new subadmin account)
router.post("/admin/subadmins", requireSuperAdmin, async (req, res, next) => {
  try {
    const username = String(req.body.username ?? "").trim().toLowerCase();
    const displayName = String(req.body.displayName ?? "").trim();
    const password = String(req.body.password ?? "").trim();
    const rawPermissions = req.body.permissions;

    if (!username || !displayName || !password) {
      res.status(400).json({ error: "اسم المستخدم، الاسم الظاهر، وكلمة المرور مطلوبة" });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: "كلمة المرور يجب أن لا تقل عن 8 أحرف" });
      return;
    }

    const sanitizedPerms =
      rawPermissions !== undefined ? sanitizeSubadminPermissions(rawPermissions) : DEFAULT_SUBADMIN_PERMISSIONS;
    if (!sanitizedPerms || sanitizedPerms.length === 0) {
      res.status(400).json({ error: "يجب اختيار صلاحية واحدة على الأقل للمشرف المساعد" });
      return;
    }

    const [existing] = await db
      .select()
      .from(subadminAccountsTable)
      .where(eq(subadminAccountsTable.username, username))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: "اسم المستخدم مستخدم بالفعل، اختر اسماً آخر" });
      return;
    }

    const [created] = await db
      .insert(subadminAccountsTable)
      .values({
        username,
        displayName,
        passwordHash: hashAdminPassword(password),
        permissions: sanitizedPerms,
        isActive: true,
      })
      .returning({
        id: subadminAccountsTable.id,
        username: subadminAccountsTable.username,
        displayName: subadminAccountsTable.displayName,
        permissions: subadminAccountsTable.permissions,
        isActive: subadminAccountsTable.isActive,
        createdAt: subadminAccountsTable.createdAt,
      });

    clearSubadminAccountsCache();
    await logAudit(
      req,
      "CREATE_SUBADMIN",
      "subadmin",
      String(created.id),
      `تم إنشاء حساب مشرف جديد: ${displayName} (${username}) بصلاحيات: ${sanitizedPerms.join(", ")}`,
    );
    res.json({
      ...created,
      permissions: sanitizedPerms,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/subadmins/:id (Super Admin only: Update permissions, displayName, isActive, or password)
router.patch("/admin/subadmins/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف الحساب غير صالح" });
      return;
    }

    const [existing] = await db
      .select()
      .from(subadminAccountsTable)
      .where(eq(subadminAccountsTable.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "حساب المشرف غير موجود" });
      return;
    }

    const updateData: Partial<typeof subadminAccountsTable.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (req.body.displayName !== undefined) {
      const displayName = String(req.body.displayName).trim();
      if (!displayName) {
        res.status(400).json({ error: "الاسم الظاهر لا يمكن أن يكون فارغاً" });
        return;
      }
      updateData.displayName = displayName;
    }

    if (req.body.permissions !== undefined) {
      const sanitizedPerms = sanitizeSubadminPermissions(req.body.permissions);
      if (!sanitizedPerms || sanitizedPerms.length === 0) {
        res.status(400).json({ error: "يجب اختيار صلاحية واحدة على الأقل للمشرف المساعد" });
        return;
      }
      updateData.permissions = sanitizedPerms;
    }

    if (req.body.isActive !== undefined) {
      updateData.isActive = Boolean(req.body.isActive);
    }

    if (req.body.password !== undefined && String(req.body.password).trim() !== "") {
      const password = String(req.body.password).trim();
      if (password.length < 8) {
        res.status(400).json({ error: "كلمة المرور يجب أن لا تقل عن 8 أحرف" });
        return;
      }
      updateData.passwordHash = hashAdminPassword(password);
    }

    const [updated] = await db
      .update(subadminAccountsTable)
      .set(updateData)
      .where(eq(subadminAccountsTable.id, id))
      .returning({
        id: subadminAccountsTable.id,
        username: subadminAccountsTable.username,
        displayName: subadminAccountsTable.displayName,
        permissions: subadminAccountsTable.permissions,
        isActive: subadminAccountsTable.isActive,
        createdAt: subadminAccountsTable.createdAt,
      });

    clearSubadminAccountsCache();
    await logAudit(
      req,
      "UPDATE_SUBADMIN",
      "subadmin",
      String(id),
      `تم تحديث حساب المشرف: ${updated.displayName} (${updated.username}) — نشط: ${updated.isActive ? "نعم" : "لا"}`,
    );
    res.json({
      ...updated,
      permissions: sanitizeSubadminPermissions(updated.permissions) ?? DEFAULT_SUBADMIN_PERMISSIONS,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/admin/subadmins/:id (Super Admin only: Delete a subadmin account)
router.delete("/admin/subadmins/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(subadminAccountsTable)
      .where(eq(subadminAccountsTable.id, id))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: "حساب المشرف غير موجود" });
      return;
    }

    clearSubadminAccountsCache();
    await logAudit(req, "DELETE_SUBADMIN", "subadmin", String(id), `تم حذف حساب المشرف: ${deleted.displayName} (${deleted.username})`);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export default router;
