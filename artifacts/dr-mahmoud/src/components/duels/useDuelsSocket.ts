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
    | "tournament:update"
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
    let retries = 0;
    const MAX_RETRIES = 10;

    const scheduleReconnect = () => {
      if (disposed || retries >= MAX_RETRIES) return;
      const base = Math.min(30_000, 3000 * 2 ** retries);
      const delay = Math.round(base * (0.85 + Math.random() * 0.3));
      retries += 1;
      reconnectTimer = window.setTimeout(connect, delay);
    };

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams();
      if (tokenOverride) {
        params.set("token", tokenOverride);
      } else {
        const token = localStorage.getItem("dr_mahmoud_student_token") || "";
        if (token) params.set("token", token);
      }

      const url = `${protocol}//${window.location.host}/ws/duels${params.toString() ? `?${params.toString()}` : ""}`;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        retries = 0;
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
        scheduleReconnect();
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    const tryReconnectNow = () => {
      if (!disposed && (!ws || ws.readyState === WebSocket.CLOSED)) {
        retries = 0;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connect();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tryReconnectNow();
      }
    };

    window.addEventListener("online", tryReconnectNow);
    document.addEventListener("visibilitychange", onVisibilityChange);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener("online", tryReconnectNow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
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
