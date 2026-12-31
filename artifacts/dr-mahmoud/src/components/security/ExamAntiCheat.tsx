import { useEffect, useRef } from "react";

const shadowRootCache = new WeakMap<HTMLElement, ShadowRoot>();

export function isTrustedUserEvent(e: unknown): boolean {
  if (!e || typeof e !== "object") return true;
  const ev = e as { nativeEvent?: { isTrusted?: boolean }; isTrusted?: boolean };
  if (ev.nativeEvent && typeof ev.nativeEvent.isTrusted === "boolean") {
    return ev.nativeEvent.isTrusted;
  }
  if (typeof ev.isTrusted === "boolean") {
    return ev.isTrusted;
  }
  return true;
}

/**
 * Renders exam/duel text inside a Closed Shadow DOM (`mode: "closed"`).
 * Browser extensions running in content-script worlds cannot traverse closed shadow roots
 * or read their text via `document.body.innerText` / `textContent` / `querySelectorAll`.
 * Inherited CSS properties (color, font-family, font-size, font-weight, line-height)
 * pass through automatically for seamless light/dark mode and responsive typography.
 */
export function ClosedShadowText({
  text,
  dir = "auto",
  className = "",
  asBlock = false,
}: {
  text: string;
  dir?: "rtl" | "ltr" | "auto";
  className?: string;
  asBlock?: boolean;
}) {
  const hostRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let root = shadowRootCache.get(host);
    if (!root) {
      try {
        root = host.attachShadow({ mode: "closed" });
        shadowRootCache.set(host, root);
      } catch {
        // Fallback if browser doesn't support Shadow DOM
        host.textContent = text;
        return;
      }
    }

    root.innerHTML = "";
    const style = document.createElement("style");
    style.textContent = `
      :host {
        display: ${asBlock ? "block" : "inline"};
        user-select: none !important;
        -webkit-user-select: none !important;
        -webkit-touch-callout: none !important;
      }
      .wrap {
        white-space: pre-line;
        word-break: break-word;
        unicode-bidi: plaintext;
      }
      .ltr-seg {
        direction: ltr;
        unicode-bidi: isolate;
        display: inline;
      }
    `;
    root.appendChild(style);

    const container = document.createElement(asBlock ? "div" : "span");
    container.className = "wrap";
    if (dir !== "auto") {
      container.setAttribute("dir", dir);
    }

    // Preserve bidi isolation for inline English/code runs inside Arabic prompts
    const raw = String(text ?? "");
    const segRegex = /([A-Za-z0-9][A-Za-z0-9_./:=+\-<>()[\]{}*,;\s]*[A-Za-z0-9_./:=+\-<>()[\]{}*]|[A-Za-z]{2,})/g;
    let lastIdx = 0;
    let m: RegExpExecArray | null;
    while ((m = segRegex.exec(raw)) !== null) {
      if (m.index > lastIdx) {
        container.appendChild(document.createTextNode(raw.slice(lastIdx, m.index)));
      }
      const span = document.createElement("span");
      span.className = "ltr-seg";
      span.textContent = m[0];
      container.appendChild(span);
      lastIdx = m.index + m[0].length;
    }
    if (lastIdx < raw.length) {
      container.appendChild(document.createTextNode(raw.slice(lastIdx)));
    }

    root.appendChild(container);
  }, [text, dir, asBlock]);

  return (
    <span
      ref={hostRef}
      className={className}
      style={{
        display: asBlock ? "block" : "inline",
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
    />
  );
}

export type AntiCheatViolationKind =
  | "copy_attempt"
  | "devtools_shortcut"
  | "tab_switch"
  | "extension_injected"
  | "bot_click";

const EXTENSION_SIGNATURE_RX =
  /(chatgpt|openai|claude|gemini|monica|merlin|socratic|gauth|brainly|quizlet|chegg|harpa|maxai|liner|question-?ai|ai-?solver|quiz-?solver)/i;

export function useExamAntiCheat({
  enabled,
  allowInputTyping = true,
  onViolation,
}: {
  enabled: boolean;
  allowInputTyping?: boolean;
  onViolation?: (kind: AntiCheatViolationKind) => void;
}) {
  const onViolationRef = useRef(onViolation);
  onViolationRef.current = onViolation;

  useEffect(() => {
    if (!enabled) return;

    const isEditable = (target: EventTarget | null) => {
      if (!allowInputTyping || !(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "TEXTAREA" || tag === "INPUT" || target.isContentEditable;
    };

    const onCopyOrCut = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
      onViolationRef.current?.("copy_attempt");
    };

    const onContextMenu = (e: MouseEvent) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      // Block DevTools & Save/Source shortcuts
      if (
        e.key === "F12" ||
        (ctrlOrMeta && e.shiftKey && (k === "i" || k === "j" || k === "c")) ||
        (ctrlOrMeta && (k === "u" || k === "s"))
      ) {
        e.preventDefault();
        onViolationRef.current?.("devtools_shortcut");
        return;
      }

      // Block Ctrl+C / Ctrl+X outside editable essay textareas
      if (ctrlOrMeta && (k === "c" || k === "x") && !isEditable(e.target)) {
        e.preventDefault();
        onViolationRef.current?.("copy_attempt");
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        onViolationRef.current?.("tab_switch");
      }
    };

    // Detect third-party AI extension DOM injections outside #root
    const rootEl = document.getElementById("root");
    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined" && document.body) {
      observer = new MutationObserver((mutations) => {
        for (const mut of mutations) {
          for (const node of Array.from(mut.addedNodes)) {
            if (!(node instanceof HTMLElement)) continue;
            if (rootEl && rootEl.contains(node)) continue;
            const sig = `${node.id || ""} ${node.className || ""} ${node.getAttribute("data-extension") || ""}`;
            if (EXTENSION_SIGNATURE_RX.test(sig)) {
              onViolationRef.current?.("extension_injected");
              // Neutralize injected floating extension node silently
              node.style.display = "none";
            }
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: false });
    }

    document.addEventListener("copy", onCopyOrCut);
    document.addEventListener("cut", onCopyOrCut);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("copy", onCopyOrCut);
      document.removeEventListener("cut", onCopyOrCut);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, [enabled, allowInputTyping]);
}
