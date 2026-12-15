import React, { useState } from "react";
import { Loader2, CheckCircle2, Eye, EyeOff, Plus, Trash2, X, ShieldCheck, Pencil } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  DEFAULT_SUBADMIN_PERMISSIONS,
  PERMISSION_LABEL_MAP,
  SUBADMIN_PERMISSION_OPTIONS,
  type SubadminPermissionKey,
} from "../subadminPermissions";

export interface SubAdminAccount {
  id: number;
  username: string;
  displayName: string;
  permissions?: SubadminPermissionKey[];
  isActive: boolean;
  createdAt: string;
}

const PermissionsPicker: React.FC<{
  selected: SubadminPermissionKey[];
  onChange: (next: SubadminPermissionKey[]) => void;
}> = ({ selected, onChange }) => {
  const selectedSet = new Set(selected);
  const toggle = (key: SubadminPermissionKey) => {
    if (selectedSet.has(key)) {
      onChange(selected.filter((k) => k !== key));
    } else {
      onChange([...selected, key]);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="font-extrabold text-foreground flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-primary" />
          صلاحيات المشرف المساعد ({selected.length} مختارة)
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange(["attendance"])}
            className="rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer"
          >
            غياب وحضور فقط
          </button>
          <button
            type="button"
            onClick={() => onChange(["attendance", "students", "center-bookings", "parents"])}
            className="rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer"
          >
            شؤون طلاب وسنتر
          </button>
          <button
            type="button"
            onClick={() => onChange([...DEFAULT_SUBADMIN_PERMISSIONS])}
            className="rounded-lg border border-border bg-muted/60 hover:bg-muted text-foreground px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer"
          >
            مشرف مساعد كامل
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
        {SUBADMIN_PERMISSION_OPTIONS.map((opt) => {
          const checked = selectedSet.has(opt.key);
          return (
            <label
              key={opt.key}
              className={`flex items-start gap-2.5 rounded-xl border p-2.5 cursor-pointer transition ${
                checked
                  ? "border-primary/60 bg-primary/5"
                  : "border-border/80 bg-background hover:bg-muted/30"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(opt.key)}
                className="mt-0.5 h-4 w-4 rounded accent-primary cursor-pointer shrink-0"
              />
              <div className="min-w-0">
                <div className="font-extrabold text-foreground text-[11px] leading-snug">
                  {opt.label}
                </div>
                <div className="text-[10px] text-muted-foreground leading-relaxed mt-0.5">
                  {opt.description}
                </div>
              </div>
            </label>
          );
        })}
      </div>
      {selected.length === 0 && (
        <p className="text-[11px] font-bold text-red-600">
          يجب اختيار صلاحية واحدة على الأقل.
        </p>
      )}
    </div>
  );
};

export interface AdminAccountsTabProps {
  role?: "superadmin" | "subadmin";
  handlePasswordChange: (e: React.FormEvent) => Promise<void>;
  lastUpdatedInfo: { pass?: string; subPass?: string; time: string } | null;
  superAdminPass: string;
  setSuperAdminPass: (val: string) => void;
  showSuperAdminPass: boolean;
  setShowSuperAdminPass: (val: boolean) => void;
  subAdminPass: string;
  setSubAdminPass: (val: string) => void;
  showSubAdminPass: boolean;
  setShowSubAdminPass: (val: boolean) => void;
  isUpdatingPasswords: boolean;
  showSubAdminModal: boolean;
  setShowSubAdminModal: (val: boolean) => void;
  loadingSubAdminAccounts: boolean;
  subAdminAccounts: SubAdminAccount[];
  fetchSubAdminAccounts: () => void;
  newSubAdminUsername: string;
  setNewSubAdminUsername: (val: string) => void;
  newSubAdminDisplayName: string;
  setNewSubAdminDisplayName: (val: string) => void;
  newSubAdminPassword: string;
  setNewSubAdminPassword: (val: string) => void;
  isCreatingSubAdmin: boolean;
  setIsCreatingSubAdmin: (val: boolean) => void;
}

export const AdminAccountsTab: React.FC<AdminAccountsTabProps> = ({
  role,
  handlePasswordChange,
  lastUpdatedInfo,
  superAdminPass,
  setSuperAdminPass,
  showSuperAdminPass,
  setShowSuperAdminPass,
  subAdminPass,
  setSubAdminPass,
  showSubAdminPass,
  setShowSubAdminPass,
  isUpdatingPasswords,
  showSubAdminModal,
  setShowSubAdminModal,
  loadingSubAdminAccounts,
  subAdminAccounts,
  fetchSubAdminAccounts,
  newSubAdminUsername,
  setNewSubAdminUsername,
  newSubAdminDisplayName,
  setNewSubAdminDisplayName,
  newSubAdminPassword,
  setNewSubAdminPassword,
  isCreatingSubAdmin,
  setIsCreatingSubAdmin,
}) => {
  const { toast } = useToast();
  const [newSubAdminPermissions, setNewSubAdminPermissions] = useState<SubadminPermissionKey[]>([
    "attendance",
  ]);
  const [editingAccount, setEditingAccount] = useState<SubAdminAccount | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editPermissions, setEditPermissions] = useState<SubadminPermissionKey[]>([]);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editPassword, setEditPassword] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const openEditModal = (acc: SubAdminAccount) => {
    setEditingAccount(acc);
    setEditDisplayName(acc.displayName);
    setEditPermissions(
      acc.permissions && acc.permissions.length > 0
        ? [...acc.permissions]
        : [...DEFAULT_SUBADMIN_PERMISSIONS],
    );
    setEditIsActive(acc.isActive);
    setEditPassword("");
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border/60 pb-3">
        <h3 className="text-lg font-bold text-foreground">
          التحكم في الحسابات وكلمات المرور والصلاحيات
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          إدارة كاملة لكلمات مرور المدير الرئيسي (Super Admin) والمشرف المساعد (Subadmin).
        </p>
      </div>

      {role !== "superadmin" ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-5 text-xs text-amber-900 font-semibold leading-relaxed">
          عذرًا، تغيير كلمات المرور وإدارة الحسابات مقتصر فقط على المدير الرئيسي (Super Admin).
        </div>
      ) : (
        <form
          onSubmit={handlePasswordChange}
          className="space-y-5 max-w-xl bg-card border border-border p-6 rounded-2xl shadow-2xs"
        >
          {lastUpdatedInfo && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/50 p-4 space-y-2 text-emerald-950 dark:text-emerald-200 text-xs font-semibold">
              <div className="flex items-center gap-2 font-extrabold text-sm text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>تم حفظ وتأكيد كلمة المرور بنجاح في قاعدة البيانات!</span>
              </div>
              {lastUpdatedInfo.pass && (
                <p className="dir-rtl">
                  • تم تحديث كلمة مرور المدير الرئيسي بنجاح.
                </p>
              )}
              {lastUpdatedInfo.subPass && (
                <p className="dir-rtl">
                  • تم تحديث كلمة مرور المشرف المساعد بنجاح.
                </p>
              )}
              <span className="block text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-1">
                وقت التحديث: {lastUpdatedInfo.time} — كلمة المرور الآن نشطة ومحفوظة بصفة دائمة ولن تتأثر بفرق التحديثات مستقبلاً.
              </span>
            </div>
          )}

          <div className="space-y-4">
            <div className="rounded-xl bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 p-4 space-y-2">
              <strong className="block text-sm font-bold text-blue-900 dark:text-blue-300">
                كلمة مرور المدير الرئيسي (Super Admin)
              </strong>
              <p className="text-xs text-blue-700 dark:text-blue-400">
                تتيح الوصول لجميع الصلاحيات والإعدادات وحذف الطلاب.
              </p>
              <div className="relative flex items-center">
                <input
                  type={showSuperAdminPass ? "text" : "password"}
                  value={superAdminPass}
                  onChange={(e) => setSuperAdminPass(e.target.value)}
                  placeholder="أدخل كلمة مرور جديدة للـ Super Admin (أو اتركها فارغة)..."
                  className="w-full bg-background border border-border rounded-xl pl-10 pr-4 py-2.5 text-sm font-sans"
                />
                <button
                  type="button"
                  onClick={() => setShowSuperAdminPass(!showSuperAdminPass)}
                  className="absolute left-3 text-muted-foreground hover:text-foreground transition-colors p-1"
                  title={showSuperAdminPass ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                >
                  {showSuperAdminPass ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-amber-50/60 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 p-4 space-y-2">
              <strong className="block text-sm font-bold text-amber-900 dark:text-amber-300">
                كلمة مرور المشرف المساعد (Subadmin)
              </strong>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                تتيح إدارة الطلاب كاملة والرد والحجوزات والإشعارات وقبول الإيصالات (بدون حذف).
              </p>
              <div className="relative flex items-center">
                <input
                  type={showSubAdminPass ? "text" : "password"}
                  value={subAdminPass}
                  onChange={(e) => setSubAdminPass(e.target.value)}
                  placeholder="أدخل كلمة مرور جديدة للـ Subadmin..."
                  className="w-full bg-background border border-border rounded-xl pl-10 pr-4 py-2.5 text-sm font-sans"
                />
                <button
                  type="button"
                  onClick={() => setShowSubAdminPass(!showSubAdminPass)}
                  className="absolute left-3 text-muted-foreground hover:text-foreground transition-colors p-1"
                  title={showSubAdminPass ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                >
                  {showSubAdminPass ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isUpdatingPasswords || (!superAdminPass && !subAdminPass)}
            className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-bold text-xs shadow-sm hover:bg-primary/90 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isUpdatingPasswords ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "حفظ وتأكيد كلمات المرور في قاعدة البيانات"
            )}
          </button>
        </form>
      )}

      {/* Dynamic Subadmin Accounts Management Section */}
      {role === "superadmin" && (
        <div className="space-y-4 pt-6 border-t border-border/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-extrabold text-foreground">
                👥 إنشاء وإدارة حسابات المشرفين المساعدين
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                يمكنك إنشاء حسابات منفصلة بأسماء مختلفة وكلمات مرور خاصة بكل مشرف لتوثيق إجراءاته بدقة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSubAdminModal(true)}
              className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Plus className="h-4 w-4" /> إضافة مشرف مساعد جديد
            </button>
          </div>

          {loadingSubAdminAccounts ? (
            <div className="py-8 text-center text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span className="text-xs font-bold">جاري تحميل حسابات المشرفين...</span>
            </div>
          ) : subAdminAccounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-6 text-center text-xs text-muted-foreground bg-muted/20">
              لا توجد حسابات ديناميكية مضافة بعد. يمكنك إنشاء حساب جديد بالضغط على الزر أعلاه.
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-muted/50 text-muted-foreground font-bold border-b border-border">
                    <tr>
                      <th className="p-3">اسم المشرف (الاسم الظاهر)</th>
                      <th className="p-3">اسم المستخدم (Username)</th>
                      <th className="p-3">الصلاحيات المسموحة</th>
                      <th className="p-3">الحالة</th>
                      <th className="p-3 text-left">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {subAdminAccounts.map((acc) => {
                      const perms =
                        acc.permissions && acc.permissions.length > 0
                          ? acc.permissions
                          : DEFAULT_SUBADMIN_PERMISSIONS;
                      const isAttendanceOnly = perms.length === 1 && perms[0] === "attendance";
                      return (
                      <tr key={acc.id} className="hover:bg-muted/30 transition-colors">
                        <td className="p-3 font-extrabold text-foreground">
                          <div>👤 {acc.displayName}</div>
                          <div className="text-[10px] font-medium text-muted-foreground mt-0.5">
                            أُنشئ في {new Date(acc.createdAt).toLocaleDateString("ar-EG")}
                          </div>
                        </td>
                        <td className="p-3 font-mono text-primary font-bold dir-ltr text-right">
                          @{acc.username}
                        </td>
                        <td className="p-3">
                          {isAttendanceOnly ? (
                            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
                              غياب وحضور فقط
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {perms.slice(0, 3).map((p) => (
                                <span
                                  key={p}
                                  className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold bg-muted text-foreground border border-border"
                                >
                                  {PERMISSION_LABEL_MAP[p] || p}
                                </span>
                              ))}
                              {perms.length > 3 && (
                                <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-extrabold bg-primary/10 text-primary">
                                  +{perms.length - 3} أخرى
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          {acc.isActive ? (
                            <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200">
                              نشط ومفعّل
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold bg-red-500/10 text-red-700 border border-red-200">
                              موقوف مؤقتاً
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-left">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(acc)}
                              className="h-8 px-2.5 rounded-lg border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" /> تعديل الصلاحيات
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  !confirm(
                                    `هل أنت متأكد من حذف حساب المشرف (${acc.displayName})؟`,
                                  )
                                )
                                  return;
                                try {
                                  const res = await fetch(
                                    `/api/admin/subadmins/${acc.id}`,
                                    {
                                      method: "DELETE",
                                      credentials: "include",
                                    },
                                  );
                                  if (!res.ok) throw new Error("فشل حذف الحساب");
                                  toast({
                                    variant: "success",
                                    title: "تم حذف حساب المشرف بنجاح",
                                  });
                                  fetchSubAdminAccounts();
                                } catch (err: any) {
                                  toast({
                                    title: "خطأ",
                                    description: err.message,
                                    variant: "destructive",
                                  });
                                }
                              }}
                              className="h-8 px-2.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Create Subadmin Account */}
      {showSubAdminModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs dir-rtl">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-card border border-border rounded-3xl p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-extrabold text-base text-foreground flex items-center gap-2">
                <span>👤</span> إضافة حساب مشرف مساعد جديد
              </h3>
              <button
                type="button"
                onClick={() => setShowSubAdminModal(false)}
                className="rounded-xl p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newSubAdminPermissions.length === 0) {
                  toast({
                    title: "اختر صلاحية واحدة على الأقل",
                    variant: "destructive",
                  });
                  return;
                }
                setIsCreatingSubAdmin(true);
                try {
                  const res = await fetch("/api/admin/subadmins", {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      username: newSubAdminUsername,
                      displayName: newSubAdminDisplayName,
                      password: newSubAdminPassword,
                      permissions: newSubAdminPermissions,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok)
                    throw new Error(data.error || "فشل إنشاء حساب المشرف");
                  toast({
                    variant: "success",
                    title: "تم إنشاء حساب المشرف بنجاح 🎉",
                    description: `يمكن للمشرف الدخول باستخدام اسم المستخدم @${newSubAdminUsername}`,
                  });
                  setShowSubAdminModal(false);
                  setNewSubAdminUsername("");
                  setNewSubAdminDisplayName("");
                  setNewSubAdminPassword("");
                  setNewSubAdminPermissions(["attendance"]);
                  fetchSubAdminAccounts();
                } catch (err: any) {
                  toast({
                    title: "خطأ في الإضافة",
                    description: err.message,
                    variant: "destructive",
                  });
                } finally {
                  setIsCreatingSubAdmin(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-foreground mb-1">
                    اسم المشرف (الاسم الظاهر)
                  </label>
                  <input
                    type="text"
                    required
                    value={newSubAdminDisplayName}
                    onChange={(e) => setNewSubAdminDisplayName(e.target.value)}
                    placeholder="مثال: أستاذ أحمد / مسؤول الغياب"
                    className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-bold text-foreground mb-1">
                    اسم المستخدم للدخول (Username بالإنجليزية)
                  </label>
                  <input
                    type="text"
                    required
                    value={newSubAdminUsername}
                    onChange={(e) => setNewSubAdminUsername(e.target.value)}
                    placeholder="مثال: attendance1"
                    className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm dir-ltr text-right"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-foreground mb-1">
                  كلمة المرور (لا تقل عن 8 أحرف)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newSubAdminPassword}
                  onChange={(e) => setNewSubAdminPassword(e.target.value)}
                  placeholder="أدخل كلمة مرور قوية..."
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <PermissionsPicker
                selected={newSubAdminPermissions}
                onChange={setNewSubAdminPermissions}
              />

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowSubAdminModal(false)}
                  className="h-10 px-4 rounded-xl border border-border text-foreground font-bold hover:bg-muted"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isCreatingSubAdmin || newSubAdminPermissions.length === 0}
                  className="h-10 px-5 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-50"
                >
                  {isCreatingSubAdmin ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "إنشاء الحساب بالصلاحيات المحددة"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Existing Subadmin Permissions & Status */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs dir-rtl">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-card border border-border rounded-3xl p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="font-extrabold text-base text-foreground flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  تعديل صلاحيات وحساب: {editingAccount.displayName}
                </h3>
                <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                  @{editingAccount.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="rounded-xl p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (editPermissions.length === 0) {
                  toast({
                    title: "اختر صلاحية واحدة على الأقل",
                    variant: "destructive",
                  });
                  return;
                }
                setIsSavingEdit(true);
                try {
                  const res = await fetch(`/api/admin/subadmins/${editingAccount.id}`, {
                    method: "PATCH",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      displayName: editDisplayName,
                      permissions: editPermissions,
                      isActive: editIsActive,
                      ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || "فشل تحديث الصلاحيات");
                  toast({
                    variant: "success",
                    title: "تم حفظ تعديلات المشرف فوراً ✓",
                    description: "التغييرات أصبحت سارية فوراً على حساب المشرف.",
                  });
                  setEditingAccount(null);
                  fetchSubAdminAccounts();
                } catch (err: any) {
                  toast({
                    title: "خطأ في التعديل",
                    description: err.message,
                    variant: "destructive",
                  });
                } finally {
                  setIsSavingEdit(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-foreground mb-1">
                    الاسم الظاهر
                  </label>
                  <input
                    type="text"
                    required
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-bold text-foreground mb-1">
                    تغيير كلمة المرور (اختياري)
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="اتركها فارغة للإبقاء على الحالية..."
                    className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 cursor-pointer">
                <div>
                  <div className="font-extrabold text-foreground">حالة الحساب</div>
                  <div className="text-[11px] text-muted-foreground">
                    إيقاف الحساب يمنع المشرف من الدخول فوراً حتى لو كان مسجّل دخول.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 cursor-pointer"
                />
              </label>

              <PermissionsPicker
                selected={editPermissions}
                onChange={setEditPermissions}
              />

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="h-10 px-4 rounded-xl border border-border text-foreground font-bold hover:bg-muted"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit || editPermissions.length === 0}
                  className="h-10 px-5 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-50"
                >
                  {isSavingEdit ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "حفظ التعديلات فوراً ✓"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
