import { Component, type ReactNode, type ErrorInfo } from "react";
import { AlertTriangle, RefreshCw, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props { children: ReactNode }
interface State { hasError: boolean; isUpdating: boolean; message: string; showDetails: boolean }

function isDeployChunkError(message: string): boolean {
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|dynamically imported module|Unable to preload CSS|Loading chunk|Importing a module script failed|Cannot read properties of undefined/i.test(
    message || "",
  );
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, isUpdating: false, message: "", showDetails: false };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    const msg = error?.message || "";
    const isUpdating = isDeployChunkError(msg);
    if (isUpdating) {
      const key = "chunk_reload_retry_ts";
      const last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last > 15_000) {
        sessionStorage.setItem(key, String(Date.now()));
        setTimeout(async () => {
          try {
            if ("caches" in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            }
          } catch {}
          window.location.reload();
        }, 900);
      }
    }
    return { hasError: true, isUpdating, message: msg || "حدث خطأ غير متوقع" };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error caught by ErrorBoundary:", error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, isUpdating: false, message: "", showDetails: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.state.isUpdating) {
        return (
          <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8" dir="rtl">
            <div className="text-center max-w-md w-full rounded-3xl border border-primary/20 bg-card p-8 shadow-sm">
              <div className="w-16 h-16 bg-primary/10 border border-primary/20 rounded-2xl flex items-center justify-center mx-auto mb-5">
                <Sparkles className="w-8 h-8 text-primary animate-pulse" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-foreground mb-2.5">
                بنحدّث المنصة دلوقتي عشانك
              </h1>
              <p className="text-muted-foreground mb-6 text-sm leading-relaxed">
                نزلنا تحسينات جديدة على المنصة! لحظات وهتفتح معاك لوحدها، أو اضغط الزر تحت لو مستعجل.
              </p>
              <Button
                onClick={this.handleRetry}
                className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-extrabold rounded-xl px-6 h-11 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 me-2" />
                حدّث الصفحة دلوقتي
              </Button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8" dir="rtl">
          <div className="text-center max-w-md w-full">
            <div className="w-16 h-16 bg-destructive/10 border border-destructive/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <AlertTriangle className="w-8 h-8 text-destructive" />
            </div>
            <h1 className="text-2xl font-bold text-foreground mb-3">حصلت مشكلة بسيطة</h1>
            <p className="text-foreground/55 mb-6 text-sm leading-relaxed">
              حصلت مشكلة في تحميل الصفحة. جرّب تعيد التحميل أو تواصل معنا لو استمرت معاك.
            </p>

            {this.state.message && (
              <div className="mb-6 text-right">
                <button
                  type="button"
                  onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mx-auto mb-2 cursor-pointer"
                >
                  <span>{this.state.showDetails ? "إخفاء التفاصيل الفنية" : "عرض التفاصيل الفنية"}</span>
                  {this.state.showDetails ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
                {this.state.showDetails && (
                  <pre className="p-3 bg-muted rounded-xl text-[11px] font-mono text-destructive overflow-x-auto text-left border border-border" dir="ltr">
                    {this.state.message}
                  </pre>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button
                onClick={this.handleRetry}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
              >
                <RefreshCw className="w-4 h-4 me-2" />
                إعادة التحميل
              </Button>
              <Button asChild variant="outline" className="border-border hover:border-primary/40">
                <a href="https://wa.me/201066711545" target="_blank" rel="noreferrer">
                  تواصل معنا
                </a>
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

