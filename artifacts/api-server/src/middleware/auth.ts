import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { db, subadminAccountsTable, siteSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

let cachedAdminPass: string | null = null;
let cachedSubAdminPass: string | null = null;
let lastPassFetch = 0;
let lastSubPassFetch = 0;

export async function getDynamicAdminPassword(): Promise<string> {
  const now = Date.now();
  if (cachedAdminPass && now - lastPassFetch < 5000) {
    return cachedAdminPass;
  }
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "admin_password_hash"))
      .limit(1);
    if (row?.value) {
      cachedAdminPass = row.value;
      lastPassFetch = now;
      return row.value;
    }
  } catch (e) {
    // DB fallback
  }
  cachedAdminPass = process.env.ADMIN_PASSWORD ?? "";
  lastPassFetch = now;
  return cachedAdminPass;
}

export async function getDynamicSubAdminPassword(): Promise<string> {
  const now = Date.now();
  if (cachedSubAdminPass !== null && now - lastSubPassFetch < 5000) {
    return cachedSubAdminPass;
  }
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "subadmin_password_hash"))
      .limit(1);
    if (row?.value) {
      cachedSubAdminPass = row.value;
      lastSubPassFetch = now;
      return row.value;
    }
  } catch (e) {
    // DB fallback
  }
  cachedSubAdminPass = process.env.SUBADMIN_PASSWORD ?? "";
  lastSubPassFetch = now;
  return cachedSubAdminPass;
}

export function clearAdminPassCache() {
  cachedAdminPass = null;
  cachedSubAdminPass = null;
  lastPassFetch = 0;
  lastSubPassFetch = 0;
}

const getAdminPassword = () => cachedAdminPass ?? process.env.ADMIN_PASSWORD ?? "";
const getSubAdminPassword = () => cachedSubAdminPass ?? process.env.SUBADMIN_PASSWORD ?? "";

// قائمة المشرفين المساعدين المعتمدين بالأسماء والباسوردات الخاص بهم
export const SUBADMIN_ACCOUNTS: Record<string, { name: string; pass: string }> = {};
if (process.env.SUBADMIN_AHMED_PASS) {
  SUBADMIN_ACCOUNTS.ahmed = { name: "أحمد (المشرف المساعد)", pass: process.env.SUBADMIN_AHMED_PASS };
}
if (process.env.SUBADMIN_ASSISTANT_PASS) {
  SUBADMIN_ACCOUNTS.assistant = { name: "مساعد الإدارة 2", pass: process.env.SUBADMIN_ASSISTANT_PASS };
}

if (!getAdminPassword()) {
  throw new Error(
    "ADMIN_PASSWORD environment variable is required but was not provided.",
  );
}

export const ADMIN_COOKIE = "admin_session";
const ADMIN_SESSION_SECONDS = 60 * 60 * 12;

/** Constant-time string comparison to avoid timing attacks. */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

const PASSWORD_PREFIX = "scrypt";

export function hashAdminPassword(password: string): string {
  const salt = randomBytes(16).toString("base64url");
  const derived = scryptSync(password, salt, 64).toString("base64url");
  return `${PASSWORD_PREFIX}$${salt}$${derived}`;
}

function verifyStoredPassword(input: string, stored: string): boolean {
  if (!stored.startsWith(`${PASSWORD_PREFIX}$`)) return safeEqual(input, stored);
  const [, salt, expected] = stored.split("$");
  if (!salt || !expected) return false;
  const actual = scryptSync(input, salt, 64).toString("base64url");
  return safeEqual(actual, expected);
}

export const ALL_SUBADMIN_PERMISSIONS = [
  "attendance",
  "students",
  "center-bookings",
  "summaries",
  "grades-sheet",
  "subscriptions",
  "payments",
  "essay-exams",
  "reports",
  "self-assessment-packs",
  "parents",
  "notifications",
] as const;

export type SubadminPermission = (typeof ALL_SUBADMIN_PERMISSIONS)[number];

export const DEFAULT_SUBADMIN_PERMISSIONS: SubadminPermission[] = [
  "attendance",
  "students",
  "center-bookings",
  "summaries",
  "grades-sheet",
  "subscriptions",
  "payments",
  "essay-exams",
  "reports",
  "self-assessment-packs",
];

const VALID_SUBADMIN_PERM_SET = new Set<string>(ALL_SUBADMIN_PERMISSIONS);

export function sanitizeSubadminPermissions(input: unknown): SubadminPermission[] | null {
  if (input === null || input === undefined) return null;
  if (!Array.isArray(input)) return null;
  const cleaned = Array.from(
    new Set(
      input
        .map((v) => String(v || "").trim())
        .filter((v): v is SubadminPermission => VALID_SUBADMIN_PERM_SET.has(v)),
    ),
  );
  return cleaned;
}

type CachedSubadminRecord = {
  username: string;
  displayName: string;
  isActive: boolean;
  permissions: SubadminPermission[] | null;
};

let cachedSubadminMap: Map<string, CachedSubadminRecord> | null = null;
let lastSubadminMapFetch = 0;

export function clearSubadminAccountsCache() {
  cachedSubadminMap = null;
  lastSubadminMapFetch = 0;
}

async function loadSubadminAccountsMap(): Promise<Map<string, CachedSubadminRecord>> {
  const now = Date.now();
  if (cachedSubadminMap && now - lastSubadminMapFetch < 10_000) {
    return cachedSubadminMap;
  }
  const map = new Map<string, CachedSubadminRecord>();
  try {
    const rows = await db
      .select({
        username: subadminAccountsTable.username,
        displayName: subadminAccountsTable.displayName,
        isActive: subadminAccountsTable.isActive,
        permissions: subadminAccountsTable.permissions,
      })
      .from(subadminAccountsTable);
    for (const r of rows) {
      map.set(r.username.toLowerCase(), {
        username: r.username.toLowerCase(),
        displayName: r.displayName,
        isActive: r.isActive,
        permissions: sanitizeSubadminPermissions(r.permissions),
      });
    }
  } catch {
    // Fallback to empty map on DB error
  }
  cachedSubadminMap = map;
  lastSubadminMapFetch = now;
  return map;
}

export async function resolveAdminPermissions(
  identity: { role: "superadmin" | "subadmin"; username: string; accountKey?: string },
): Promise<{ active: boolean; permissions: SubadminPermission[] | null }> {
  if (identity.role === "superadmin") {
    return { active: true, permissions: null };
  }
  // Legacy fixed subadmin account ("ahmed")
  if (identity.accountKey === "ahmed" || identity.username === "أحمد (المشرف المساعد)") {
    return { active: true, permissions: DEFAULT_SUBADMIN_PERMISSIONS };
  }
  const map = await loadSubadminAccountsMap();
  let rec: CachedSubadminRecord | undefined;
  if (identity.accountKey) {
    rec = map.get(identity.accountKey.toLowerCase());
  }
  if (!rec) {
    // Legacy v2 token fallback: match by username or displayName
    rec = map.get(identity.username.toLowerCase());
    if (!rec) {
      for (const candidate of map.values()) {
        if (candidate.displayName === identity.username) {
          rec = candidate;
          break;
        }
      }
    }
  }
  if (!rec) {
    // If account was deleted from DB, invalidate active session
    return { active: false, permissions: [] };
  }
  if (!rec.isActive) {
    return { active: false, permissions: [] };
  }
  return {
    active: true,
    permissions: rec.permissions ?? DEFAULT_SUBADMIN_PERMISSIONS,
  };
}

function isPathAllowedForSubadmin(
  method: string,
  rawUrl: string,
  permissions: SubadminPermission[],
): boolean {
  const pathOnly = rawUrl.split("?")[0].toLowerCase();
  const m = method.toUpperCase();
  const perms = new Set(permissions);

  // Always allowed session/health endpoints
  if (
    pathOnly === "/api/admin/me" ||
    pathOnly === "/api/admin/logout" ||
    pathOnly === "/api/healthz" ||
    (m === "GET" && (pathOnly === "/api/settings" || pathOnly === "/api/site-settings"))
  ) {
    return true;
  }

  // Attendance permission
  if (perms.has("attendance")) {
    if (pathOnly.startsWith("/api/admin/attendance") || pathOnly.startsWith("/api/attendance")) {
      return true;
    }
    // Read-only student & course metadata needed by attendance scanner UI
    if (
      m === "GET" &&
      (pathOnly === "/api/learning/students" ||
        pathOnly === "/api/admin/students" ||
        pathOnly === "/api/courses" ||
        pathOnly === "/api/learning/courses")
    ) {
      return true;
    }
  }

  if (perms.has("students")) {
    if (
      pathOnly.startsWith("/api/learning/students") ||
      pathOnly.startsWith("/api/admin/students") ||
      pathOnly.startsWith("/api/learning/courses") ||
      (m === "GET" && (pathOnly.startsWith("/api/courses") || pathOnly.startsWith("/api/learning/overview")))
    ) {
      return true;
    }
  }

  if (perms.has("center-bookings")) {
    if (
      pathOnly.startsWith("/api/learning/center-bookings") ||
      pathOnly.startsWith("/api/admin/center-bookings") ||
      pathOnly.startsWith("/api/bookings")
    ) {
      return true;
    }
  }

  if (perms.has("payments")) {
    if (
      pathOnly.startsWith("/api/learning/payment") ||
      pathOnly.startsWith("/api/admin/payment") ||
      pathOnly.startsWith("/api/payments")
    ) {
      return true;
    }
  }

  if (perms.has("subscriptions")) {
    if (
      pathOnly.startsWith("/api/learning/subscription") ||
      pathOnly.startsWith("/api/admin/subscription") ||
      pathOnly.startsWith("/api/subscriptions")
    ) {
      return true;
    }
  }

  if (perms.has("grades-sheet")) {
    if (
      pathOnly.startsWith("/api/learning/grades") ||
      pathOnly.startsWith("/api/admin/grades") ||
      pathOnly.startsWith("/api/learning/quizzes") ||
      pathOnly.startsWith("/api/learning/attempts")
    ) {
      return true;
    }
  }

  if (perms.has("summaries")) {
    if (
      pathOnly.startsWith("/api/learning/summar") ||
      pathOnly.startsWith("/api/learning/lesson-summar") ||
      pathOnly.startsWith("/api/admin/summar")
    ) {
      return true;
    }
  }

  if (perms.has("essay-exams")) {
    if (pathOnly.startsWith("/api/learning/essay") || pathOnly.startsWith("/api/admin/essay")) {
      return true;
    }
  }

  if (perms.has("self-assessment-packs")) {
    if (
      pathOnly.startsWith("/api/learning/self-assessment") ||
      pathOnly.startsWith("/api/admin/self-assessment")
    ) {
      return true;
    }
  }

  if (perms.has("reports")) {
    if (
      pathOnly.startsWith("/api/learning/report") ||
      pathOnly.startsWith("/api/learning/analytics") ||
      pathOnly.startsWith("/api/learning/duels") ||
      pathOnly.startsWith("/api/learning/diagnostic") ||
      pathOnly.startsWith("/api/learning/overview") ||
      pathOnly.startsWith("/api/admin/diagnostic-analytics") ||
      pathOnly.startsWith("/api/admin/platform-reviews") ||
      pathOnly.startsWith("/api/admin/duels") ||
      pathOnly.startsWith("/api/admin/guest-challengers")
    ) {
      return true;
    }
  }

  if (perms.has("parents")) {
    if (pathOnly.startsWith("/api/parents") || pathOnly.startsWith("/api/parent") || pathOnly.startsWith("/api/admin/parents")) {
      return true;
    }
  }

  if (perms.has("notifications")) {
    if (pathOnly.startsWith("/api/learning/notifications") || pathOnly.startsWith("/api/notifications") || pathOnly.startsWith("/api/admin/notifications")) {
      return true;
    }
  }

  // If subadmin has broad default permissions (e.g. students + reports), allow general read-only counts
  if (m === "GET" && perms.size >= 4 && (pathOnly === "/api/learning/overview" || pathOnly === "/api/admin/overview")) {
    return true;
  }

  return false;
}

export type AdminAuthResult = {
  role: "superadmin" | "subadmin";
  username: string;
  accountKey?: string;
  permissions?: SubadminPermission[] | null;
};

export async function verifyAdminCredentialsAsync(passwordInput: string, usernameInput?: string): Promise<AdminAuthResult | null> {
  const pass = passwordInput.trim();
  const user = (usernameInput || "").trim().toLowerCase();

  const adminPassword = await getDynamicAdminPassword();
  const subAdminPassword = await getDynamicSubAdminPassword();

  // Exactly two named accounts are allowed. The username selects which
  // credential may be checked, preventing one password from silently falling
  // through to another role.
  if (user === "mahmoud" && verifyStoredPassword(pass, adminPassword)) {
    return { role: "superadmin", username: "د. محمود المهدي (المدير الرئيسي)", accountKey: "mahmoud", permissions: null };
  }
  if (user === "ahmed" && subAdminPassword && verifyStoredPassword(pass, subAdminPassword)) {
    return { role: "subadmin", username: "أحمد (المشرف المساعد)", accountKey: "ahmed", permissions: DEFAULT_SUBADMIN_PERMISSIONS };
  }

  try {
    const [dbSubadmin] = await db
      .select()
      .from(subadminAccountsTable)
      .where(eq(subadminAccountsTable.username, user))
      .limit(1);

    if (dbSubadmin && dbSubadmin.isActive && verifyStoredPassword(pass, dbSubadmin.passwordHash)) {
      const perms = sanitizeSubadminPermissions(dbSubadmin.permissions) ?? DEFAULT_SUBADMIN_PERMISSIONS;
      return {
        role: "subadmin",
        username: dbSubadmin.displayName || dbSubadmin.username,
        accountKey: dbSubadmin.username,
        permissions: perms,
      };
    }
  } catch (e) {
    // Ignore DB error fallback
  }

  return null;
}

export function verifyAdminPassword(password: string): "superadmin" | "subadmin" | null {
  const adminPassword = getAdminPassword();
  const subAdminPassword = getSubAdminPassword();
  const pass = password.trim();
  if (verifyStoredPassword(pass, adminPassword)) return "superadmin";
  if (subAdminPassword && verifyStoredPassword(pass, subAdminPassword)) return "subadmin";
  return null;
}

export function createAdminSessionToken(
  role: "superadmin" | "subadmin" = "superadmin",
  username?: string,
  accountKey?: string,
): string {
  const adminPassword = getAdminPassword();
  const subAdminPassword = getSubAdminPassword();
  const expiresAt = Math.floor(Date.now() / 1000) + ADMIN_SESSION_SECONDS;
  const name = username || (role === "superadmin" ? "المدير الرئيسي" : "مشرف مساعد");
  // Security: always derive a role-specific secret so a subadmin token can never
  // be mistaken for a superadmin token, even when SUBADMIN_PASSWORD is not set.
  const baseSecret = role === "subadmin" && subAdminPassword ? subAdminPassword : adminPassword;
  const secret = `${role}:${baseSecret}`;
  const encodedName = Buffer.from(name).toString("base64url");
  if (accountKey) {
    const encodedKey = Buffer.from(accountKey.toLowerCase()).toString("base64url");
    const payload = `v3.${role}.${expiresAt}.${encodedName}.${encodedKey}`;
    const signature = createHmac("sha256", secret).update(payload).digest("base64url");
    return `${payload}.${signature}`;
  }
  const signature = createHmac("sha256", secret).update(`v2.${role}.${expiresAt}.${encodedName}`).digest("base64url");
  return `v2.${role}.${expiresAt}.${encodedName}.${signature}`;
}

export function getAdminIdentity(
  req: Request,
): { role: "superadmin" | "subadmin"; username: string; accountKey?: string } | null {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 5 && parts.length !== 6) {
    return null;
  }

  const version = parts[0];
  const role = parts[1];
  const expiresRaw = parts[2];
  const encodedName = parts[3];
  const encodedKey = parts.length === 6 ? parts[4] : undefined;
  const suppliedSignature = parts[parts.length - 1];

  const expiresAt = Number(expiresRaw);
  const validVersion = (version === "v2" && parts.length === 5) || (version === "v3" && parts.length === 6);
  if (
    !validVersion ||
    (role !== "superadmin" && role !== "subadmin") ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= Math.floor(Date.now() / 1000) ||
    !suppliedSignature
  ) {
    return null;
  }

  // Build role-scoped candidate secrets so subadmin credentials can NEVER
  // verify a forged superadmin session token.
  const adminBases = [cachedAdminPass, process.env.ADMIN_PASSWORD].filter(
    (s): s is string => Boolean(s) && typeof s === "string",
  );
  const subadminBases = [
    cachedSubAdminPass,
    process.env.SUBADMIN_PASSWORD,
    process.env.SUBADMIN_AHMED_PASS,
    process.env.SUBADMIN_ASSISTANT_PASS,
  ].filter((s): s is string => Boolean(s) && typeof s === "string");
  const possibleBases: string[] = Array.from(
    new Set(
      role === "superadmin"
        ? adminBases
        : subadminBases.length > 0
          ? subadminBases
          : adminBases,
    ),
  );
  const candidateSecrets: string[] = possibleBases.map((base) => `${role}:${base}`);

  const payload =
    version === "v3"
      ? `v3.${role}.${expiresRaw}.${encodedName}.${encodedKey}`
      : `v2.${role}.${expiresRaw}.${encodedName}`;
  const isValid = candidateSecrets.some((secret) => {
    const expectedSignature = createHmac("sha256", secret).update(payload).digest("base64url");
    return safeEqual(suppliedSignature, expectedSignature);
  });
  if (!isValid) return null;
  const username = Buffer.from(encodedName, "base64url").toString("utf-8");
  const accountKey = encodedKey ? Buffer.from(encodedKey, "base64url").toString("utf-8") : undefined;
  return { role: role as "superadmin" | "subadmin", username, accountKey };
}

export function getAdminRole(req: Request): "superadmin" | "subadmin" | null {
  const identity = getAdminIdentity(req);
  return identity ? identity.role : null;
}

export function adminSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: ADMIN_SESSION_SECONDS * 1000,
    path: "/",
  };
}

export function isAdminRequest(req: Request): boolean {
  return getAdminRole(req) !== null;
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!cachedAdminPass) {
    await getDynamicAdminPassword().catch(() => {});
  }
  const identity = getAdminIdentity(req);
  if (!identity) {
    res.status(401).json({ error: "Unauthorized: Invalid admin password" });
    return;
  }
  if (identity.role === "subadmin") {
    const resolved = await resolveAdminPermissions(identity);
    if (!resolved.active) {
      res.status(401).json({ error: "تم تعطيل هذا الحساب أو حذفه من قبل الإدارة" });
      return;
    }
    const perms = resolved.permissions ?? [];
    if (!isPathAllowedForSubadmin(req.method, req.originalUrl || req.path, perms)) {
      res.status(403).json({ error: "ليس لديك صلاحية للوصول إلى هذا القسم" });
      return;
    }
  }

  next();
}

export async function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!cachedAdminPass) {
    await getDynamicAdminPassword().catch(() => {});
  }
  const role = getAdminRole(req);
  if (role !== "superadmin") {
    res.status(403).json({ error: "Forbidden: Superadmin privilege required" });
    return;
  }

  next();
}
