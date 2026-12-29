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
    let authBlocked = false;
    let everOpened = false;
    let retries = 0;
    const MAX_RETRIES = 10;

    const getToken = () =>
      tokenOverride || localStorage.getItem("dr_mahmoud_student_token") || "";

    const scheduleReconnect = () => {
      if (disposed || authBlocked || retries >= MAX_RETRIES) return;
      const base = Math.min(30_000, 3000 * 2 ** retries);
      const delay = Math.round(base * (0.85 + Math.random() * 0.3));
      retries += 1;
      reconnectTimer = window.setTimeout(connect, delay);
    };

    const verifyAuthOnHandshakeFail = async () => {
      const token = getToken();
      if (!token) {
        authBlocked = true;
        return;
      }
      try {
        const res = await fetch("/api/student/me", {
          credentials: "include",
          headers: { Authorization: `Bearer ${token}`, "X-Student-Token": token },
        });
        if (res.status === 401 || res.status === 403) {
          authBlocked = true;
          return;
        }
      } catch {
        // Network offline — allow normal backoff retry
      }
      scheduleReconnect();
    };

    const connect = () => {
      if (disposed || authBlocked) return;
      const token = getToken();
      if (!token) {
        // Avoid unauthenticated /ws/duels 401 spam; wait for student-auth-changed
        return;
      }

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams();
      params.set("token", token);

      const url = `${protocol}//${window.location.host}/ws/duels?${params.toString()}`;
      everOpened = false;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        everOpened = true;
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
        if (disposed || authBlocked) return;
        if (!everOpened) {
          void verifyAuthOnHandshakeFail();
          return;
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
      if (!disposed && !authBlocked && (!ws || ws.readyState === WebSocket.CLOSED)) {
        retries = 0;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connect();
      }
    };

    const onAuthChanged = () => {
      authBlocked = false;
      retries = 0;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        connect();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tryReconnectNow();
      }
    };

    window.addEventListener("online", tryReconnectNow);
    window.addEventListener("student-auth-changed", onAuthChanged);
    document.addEventListener("visibilitychange", onVisibilityChange);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener("online", tryReconnectNow);
      window.removeEventListener("student-auth-changed", onAuthChanged);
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
