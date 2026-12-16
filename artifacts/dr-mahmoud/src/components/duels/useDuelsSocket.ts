import { useEffect, useRef, useState } from "react";

export interface IncomingDuelEvent {
  type:
    | "duel:connected"
    | "duel:presence"
    | "duel:challenge"
    | "duel:started"
    | "duel:progress"
    | "duel:grace_countdown"
    | "duel:finished"
    | "duel:declined"
    | "duel:lobby_update"
    | "pong";
  payload?: Record<string, unknown>;
}

export function useDuelsSocket(
  onEvent: (event: IncomingDuelEvent) => void,
  options?: { enabled?: boolean; tokenOverride?: string | null },
) {
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;
  const enabled = options?.enabled ?? true;
  const tokenOverride = options?.tokenOverride ?? null;

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams();
      if (tokenOverride) {
        params.set("token", tokenOverride);
      } else {
        const token = localStorage.getItem("dr_mahmoud_student_token") || "";
        const code = localStorage.getItem("dr_mahmoud_student_code") || "";
        if (token) params.set("token", token);
        if (code) params.set("accessCode", code);
      }

      const url = `${protocol}//${window.location.host}/ws/duels${params.toString() ? `?${params.toString()}` : ""}`;
      try {
        ws = new WebSocket(url);
      } catch {
        reconnectTimer = window.setTimeout(connect, 3000);
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        setConnected(true);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25_000);
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as IncomingDuelEvent;
          handlerRef.current(parsed);
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [enabled, tokenOverride]);

  return { connected };
}
