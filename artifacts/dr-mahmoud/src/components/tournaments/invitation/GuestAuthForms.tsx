import { useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  LogIn,
  MapPin,
  Phone,
  CheckCircle2,
  User,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  EGYPT_GOVERNORATES,
  normalizeArabicDigits,
  normalizeEgyptPhoneInput,
} from "./types";

interface GuestRegistrationFormProps {
  name: string;
  phone: string;
  pin: string;
  governorate: string;
  avatarPreset: "boy" | "girl";
  avatarFile: File | null;
  submitting: boolean;
  regOpen: boolean;
  formError: string | null;
  existingPlatformHint: boolean;
  onNameChange: (v: string) => void;
  onPhoneChange: (v: string) => void;
  onPinChange: (v: string) => void;
  onGovernorateChange: (v: string) => void;
  onAvatarPresetChange: (v: "boy" | "girl") => void;
  onAvatarFileChange: (f: File | null) => void;
  onSubmit: (e: React.FormEvent) => void;
  onGoPlatformLogin: () => void;
  submitRef?: React.RefObject<HTMLButtonElement | null>;
}

interface GuestLoginFormProps {
  phone: string;
  pin: string;
  submitting: boolean;
  formError: string | null;
  existingPlatformHint: boolean;
  onPhoneChange: (v: string) => void;
  onPinChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onGoPlatformLogin: () => void;
  submitRef?: React.RefObject<HTMLButtonElement | null>;
}

function PinFourSlotInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex items-center gap-2.5" dir="ltr">
      <div
        className="relative flex-1 grid grid-cols-4 gap-2.5"
        onClick={() => inputRef.current?.focus()}
      >
        {[0, 1, 2, 3].map((slotIdx) => {
          const ch = value[slotIdx] || "";
          const isActive =
            focused && (value.length === slotIdx || (value.length === 4 && slotIdx === 3));
          return (
            <div
              key={slotIdx}
              aria-hidden="true"
              className={`h-[52px] sm:h-[56px] rounded-[14px] border flex items-center justify-center text-xl font-bold tabular-nums transition-all ${
                isActive
                  ? "border-[#2563EB] ring-2 ring-[#2563EB]/25 bg-white dark:bg-[#060D1B]"
                  : ch
                    ? "border-slate-300 dark:border-white/[0.16] bg-white dark:bg-[#060D1B]"
                    : "border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B]/80"
              } text-slate-900 dark:text-[#F8FAFC]`}
            >
              {ch ? (showPin ? ch : "•") : ""}
            </div>
          );
        })}

        <input
          ref={inputRef}
          id={id}
          type={showPin ? "text" : "password"}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          required
          dir="ltr"
          aria-label="رمز الأمان الشخصي المكون من 4 أرقام"
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const normalized = normalizeArabicDigits(e.target.value).replace(/\D/g, "").slice(0, 4);
            onChange(normalized);
          }}
          className="absolute inset-0 w-full h-full opacity-0 cursor-text"
        />
      </div>

      <button
        type="button"
        onClick={() => setShowPin((s) => !s)}
        aria-label={showPin ? "إخفاء رمز الأمان" : "إظهار رمز الأمان"}
        className="h-[52px] sm:h-[56px] w-[52px] rounded-[14px] border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] hover:bg-slate-100 dark:hover:bg-[#172541] text-slate-500 dark:text-[#94A3B8] grid place-items-center shrink-0 transition cursor-pointer"
      >
        {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function GovernorateSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return EGYPT_GOVERNORATES;
    return EGYPT_GOVERNORATES.filter((g) => g.includes(q));
  }, [query]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full h-[52px] sm:h-[56px] pr-11 pl-10 rounded-[14px] border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] text-sm font-medium text-right flex items-center justify-between focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 cursor-pointer"
      >
        <MapPin className="h-4 w-4 text-slate-400 dark:text-[#94A3B8] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <span className={value ? "text-slate-900 dark:text-[#F8FAFC]" : "text-slate-400 dark:text-[#94A3B8]"}>
          {value || "اختر المحافظة (اختياري)"}
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute z-30 mt-1.5 w-full rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172541] shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-white/[0.08]">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن المحافظة..."
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B1529] text-xs font-medium text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div className="max-h-48 overflow-y-auto p-1">
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="w-full text-right px-3 py-2 rounded-lg text-xs text-slate-500 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                بدون تحديد محافظة
              </button>
            )}
            {filtered.map((gov) => (
              <button
                key={gov}
                type="button"
                onClick={() => {
                  onChange(gov);
                  setOpen(false);
                  setQuery("");
                }}
                className={`w-full text-right px-3 py-2 rounded-lg text-xs font-medium cursor-pointer transition ${
                  value === gov
                    ? "bg-[#2563EB] text-white"
                    : "text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                }`}
              >
                {gov}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="py-3 text-center text-xs text-slate-400 dark:text-[#94A3B8]">
                لا توجد نتائج مطابقة
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function GuestRegistrationForm({
  name,
  phone,
  pin,
  governorate,
  avatarPreset,
  avatarFile,
  submitting,
  regOpen,
  formError,
  existingPlatformHint,
  onNameChange,
  onPhoneChange,
  onPinChange,
  onGovernorateChange,
  onAvatarPresetChange,
  onAvatarFileChange,
  onSubmit,
  onGoPlatformLogin,
  submitRef,
}: GuestRegistrationFormProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const customPreview = useMemo(
    () => (avatarFile ? URL.createObjectURL(avatarFile) : null),
    [avatarFile],
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="guest-name" className="block text-xs font-semibold text-slate-700 dark:text-[#B4C2D9] mb-1.5">
          الاسم الحقيقي
        </label>
        <div className="relative">
          <User className="h-4 w-4 text-slate-400 dark:text-[#94A3B8] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="guest-name"
            type="text"
            required
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="مثال: أحمد محمد علي"
            className="w-full h-[52px] sm:h-[56px] pr-11 pl-4 rounded-[14px] border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] text-sm font-medium text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
          />
        </div>
        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1.5">
          سيظهر اسمك في النتائج وشهادة التتويج
        </p>
      </div>

      <div>
        <label htmlFor="guest-reg-phone" className="block text-xs font-semibold text-slate-700 dark:text-[#B4C2D9] mb-1.5">
          رقم الموبايل المصري
        </label>
        <div className="relative">
          <Phone className="h-4 w-4 text-slate-400 dark:text-[#94A3B8] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="guest-reg-phone"
            type="tel"
            inputMode="tel"
            required
            dir="ltr"
            value={phone}
            onChange={(e) => onPhoneChange(normalizeEgyptPhoneInput(e.target.value))}
            placeholder="01012345678"
            className="w-full h-[52px] sm:h-[56px] pr-11 pl-4 rounded-[14px] border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] text-sm font-medium tabular-nums text-left text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
          />
        </div>
      </div>

      <div>
        <label htmlFor="guest-reg-pin" className="block text-xs font-semibold text-slate-700 dark:text-[#B4C2D9] mb-1.5">
          رمز الأمان الشخصي
        </label>
        <PinFourSlotInput id="guest-reg-pin" value={pin} onChange={onPinChange} />
        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1.5 flex items-center gap-1">
          <KeyRound className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>احتفظ برمز الأمان لتسجيل الدخول مرة أخرى.</span>
        </p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-[#B4C2D9] mb-1.5">
          المحافظة (اختياري)
        </label>
        <GovernorateSelect value={governorate} onChange={onGovernorateChange} />
      </div>

      {/* Avatar Picker (Boy / Girl) or Optional Photo Upload */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-[#B4C2D9]">
            اختر شكل الحساب (أفاتار)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              onAvatarFileChange(f);
              e.target.value = "";
            }}
          />
          {!avatarFile ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>أو ارفع صورة (اختياري)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onAvatarFileChange(null)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-[#FB7185] hover:underline cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إزالة الصورة</span>
            </button>
          )}
        </div>

        {avatarFile && customPreview ? (
          <div className="flex items-center gap-3 p-2.5 rounded-[14px] border border-[#2563EB]/40 bg-[#2563EB]/10">
            <img
              src={customPreview}
              alt="صورتك المختارة"
              className="h-11 w-11 rounded-full object-cover border border-[#2563EB]/40 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                {avatarFile.name}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                سيتم استخدام صورتك الشخصية في البطولة
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { key: "boy" as const, label: "أفاتار ولد", src: "/images/avatars/boy-avatar.webp" },
                { key: "girl" as const, label: "أفاتار بنت", src: "/images/avatars/girl-avatar.webp" },
              ]
            ).map((opt) => {
              const active = avatarPreset === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onAvatarPresetChange(opt.key)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-[14px] border transition cursor-pointer text-right ${
                    active
                      ? "border-[#2563EB] bg-[#2563EB]/10 ring-2 ring-[#2563EB]/20"
                      : "border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] hover:border-slate-300 dark:hover:border-white/[0.16]"
                  }`}
                >
                  <img
                    src={opt.src}
                    alt={opt.label}
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-full object-cover shrink-0"
                  />
                  <span
                    className={`text-xs font-bold ${
                      active
                        ? "text-[#2563EB] dark:text-[#60A5FA]"
                        : "text-slate-700 dark:text-[#B4C2D9]"
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 p-3 text-xs font-semibold text-rose-700 dark:text-[#FB7185] space-y-2"
        >
          <p>{formError}</p>
          {existingPlatformHint && (
            <Button
              type="button"
              size="sm"
              onClick={onGoPlatformLogin}
              className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold rounded-xl"
            >
              تسجيل الدخول بحساب المنصة
            </Button>
          )}
        </div>
      )}

      <Button
        ref={submitRef}
        type="submit"
        disabled={submitting || !regOpen}
        className="w-full h-14 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#2563EB]/20 transition cursor-pointer disabled:opacity-50"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin ml-2" />
            جاري تأكيد التسجيل...
          </>
        ) : (
          <>
            <CheckCircle2 className="h-4 w-4 ml-2" />
            تأكيد التسجيل والمشاركة
          </>
        )}
      </Button>
    </form>
  );
}

export function GuestLoginForm({
  phone,
  pin,
  submitting,
  formError,
  existingPlatformHint,
  onPhoneChange,
  onPinChange,
  onSubmit,
  onGoPlatformLogin,
  submitRef,
}: GuestLoginFormProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="guest-login-phone" className="block text-xs font-semibold text-slate-700 dark:text-[#B4C2D9] mb-1.5">
          رقم الموبايل المصري
        </label>
        <div className="relative">
          <Phone className="h-4 w-4 text-slate-400 dark:text-[#94A3B8] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="guest-login-phone"
            type="tel"
            inputMode="tel"
            required
            dir="ltr"
            value={phone}
            onChange={(e) => onPhoneChange(normalizeEgyptPhoneInput(e.target.value))}
            placeholder="01012345678"
            className="w-full h-[52px] sm:h-[56px] pr-11 pl-4 rounded-[14px] border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] text-sm font-medium tabular-nums text-left text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
          />
        </div>
      </div>

      <div>
        <label htmlFor="guest-login-pin" className="block text-xs font-semibold text-slate-700 dark:text-[#B4C2D9] mb-1.5">
          رمز الأمان الشخصي
        </label>
        <PinFourSlotInput id="guest-login-pin" value={pin} onChange={onPinChange} />
        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1.5">
          أدخل رمز الأمان (4 أرقام) الذي اخترته عند التسجيل.
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 p-3 text-xs font-semibold text-rose-700 dark:text-[#FB7185] space-y-2"
        >
          <p>{formError}</p>
          {existingPlatformHint && (
            <Button
              type="button"
              size="sm"
              onClick={onGoPlatformLogin}
              className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold rounded-xl"
            >
              تسجيل الدخول بحساب المنصة
            </Button>
          )}
        </div>
      )}

      <Button
        ref={submitRef}
        type="submit"
        disabled={submitting}
        className="w-full h-14 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#2563EB]/20 transition cursor-pointer disabled:opacity-50"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin ml-2" />
            جاري تسجيل الدخول...
          </>
        ) : (
          <>
            <LogIn className="h-4 w-4 ml-2" />
            الدخول إلى البطولة
          </>
        )}
      </Button>
    </form>
  );
}
