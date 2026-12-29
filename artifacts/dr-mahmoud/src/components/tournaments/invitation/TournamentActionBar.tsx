import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TournamentActionBarProps {
  visible: boolean;
  label: string;
  onAction: () => void;
}

export function TournamentActionBar({
  visible,
  label,
  onAction,
}: TournamentActionBarProps) {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      // Heuristic: virtual keyboard reduces visualViewport height significantly
      setKeyboardOpen(vv.height < window.innerHeight * 0.72);
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  if (!visible || keyboardOpen) return null;

  return (
    <div
      className="lg:hidden fixed bottom-0 inset-x-0 z-50 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#060D1B]/95 backdrop-blur-md px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_rgba(0,0,0,0.2)]"
      dir="rtl"
    >
      <Button
        type="button"
        onClick={onAction}
        className="w-full h-12 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm shadow-lg shadow-[#2563EB]/25 cursor-pointer"
      >
        <span>{label}</span>
        <ArrowLeft className="h-4 w-4 mr-2" />
      </Button>
    </div>
  );
}
