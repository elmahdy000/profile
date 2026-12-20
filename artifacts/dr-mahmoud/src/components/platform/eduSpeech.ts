export function isEnglishText(text?: string | null): boolean {
  if (!text) return false;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

export function speakTerm(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const en = isEnglishText(text);
    utter.lang = en ? "en-US" : "ar-EG";
    utter.rate = en ? 0.92 : 0.98;
    window.speechSynthesis.speak(utter);
  } catch {
    // Non-fatal on browsers without speech voices
  }
}

export function textDirection(text?: string | null): "ltr" | "rtl" {
  return isEnglishText(text) ? "ltr" : "rtl";
}
