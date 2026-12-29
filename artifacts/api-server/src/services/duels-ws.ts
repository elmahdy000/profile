import { createHash } from "crypto";
import type { Server as HttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { and, eq, gt, ne } from "drizzle-orm";
import { db, siteSettingsTable, studentSessionsTable, studentsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import {
  ADMIN_COOKIE,
  getAdminIdentity,
  getDynamicAdminPassword,
  getDynamicSubAdminPassword,
} from "../middleware/auth";

let cachedDuelsPublicWs: { value: boolean; fetchedAt: number } | null = null;
async function isDuelsPublicInDb(): Promise<boolean> {
  if (process.env.DUELS_PUBLIC_ENABLED === "true") return true;
  const now = Date.now();
  if (cachedDuelsPublicWs && now - cachedDuelsPublicWs.fetchedAt < 5_000) {
    return cachedDuelsPublicWs.value;
  }
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "duels_public_enabled"))
      .limit(1);
    const enabled = row?.value === "true";
    cachedDuelsPublicWs = { value: enabled, fetchedAt: now };
    return enabled;
  } catch {
    return false;
  }
}

export interface DuelWsEvent {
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

let presenceTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePresenceBroadcast() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    const evt: DuelWsEvent = { type: "duel:presence", payload: { ts: Date.now() } };
    for (const set of studentSockets.values()) {
      for (const ws of set) {
        safeSend(ws, evt);
      }
    }
  }, 1500);
}

const studentSockets = new Map<number, Set<WebSocket>>();
const adminSockets = new Set<WebSocket>();
let wssInstance: WebSocketServer | null = null;

function broadcastToAdmins(event: DuelWsEvent) {
  if (adminSockets.size === 0) return;
  for (const ws of adminSockets) {
    safeSend(ws, event);
  }
}

export function getOnlineDuelStudentIds(): Set<number> {
  const online = new Set<number>();
  for (const [studentId, set] of studentSockets.entries()) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        online.add(studentId);
        break;
      }
    }
  }
  return online;
}

export function isStudentOnlineInDuels(studentId: number): boolean {
  const set = studentSockets.get(studentId);
  if (!set) return false;
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

async function authenticateWsStudent(urlStr: string, cookieHeader?: string): Promise<number | null> {
  try {
    const parsedUrl = new URL(urlStr, "http://localhost");
    const cookies = parseCookies(cookieHeader);
    const token =
      cookies["student_session"] ||
      parsedUrl.searchParams.get("token")?.trim() ||
      "";

    if (token) {
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const [row] = await db
        .select({ studentId: studentsTable.id, accessCode: studentsTable.accessCode, status: studentsTable.status })
        .from(studentSessionsTable)
        .innerJoin(studentsTable, eq(studentSessionsTable.studentId, studentsTable.id))
        .where(
          and(
            eq(studentSessionsTable.tokenHash, tokenHash),
            gt(studentSessionsTable.expiresAt, new Date()),
            ne(studentsTable.status, "suspended"),
          ),
        )
        .limit(1);
      if (row?.studentId) {
        const code = String(row.accessCode || "").trim().toUpperCase();
        if (
          row.status === "guest_trial" ||
          (await isDuelsPublicInDb()) ||
          code.startsWith("DUEL-TEST-") ||
          code.startsWith("DUEL-DEMO-")
        ) {
          return row.studentId;
        }
        return null;
      }
    }

    return null;
  } catch (err) {
    logger.warn({ err }, "Duels WS auth failed");
    return null;
  }
}

async function authenticateAdminWs(cookieHeader?: string): Promise<boolean> {
  try {
    const cookies = parseCookies(cookieHeader);
    if (!cookies[ADMIN_COOKIE]) return false;
    await Promise.all([getDynamicAdminPassword(), getDynamicSubAdminPassword()]);
    const identity = getAdminIdentity({ cookies } as unknown as Parameters<typeof getAdminIdentity>[0]);
    return Boolean(identity);
  } catch {
    return false;
  }
}

export function attachDuelsWebSocketServer(server: HttpServer) {
  if (wssInstance) return wssInstance;

  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  // Heartbeat to evict dead/ghost mobile connections
  const aliveSockets = new WeakMap<WebSocket, boolean>();
  const heartbeat = setInterval(() => {
    for (const [studentId, sockets] of studentSockets.entries()) {
      for (const ws of sockets) {
        if (aliveSockets.get(ws) === false) {
          sockets.delete(ws);
          try {
            ws.terminate();
          } catch {
            // ignore
          }
          continue;
        }
        aliveSockets.set(ws, false);
        try {
          ws.ping();
        } catch {
          sockets.delete(ws);
        }
      }
      if (sockets.size === 0) studentSockets.delete(studentId);
    }
    for (const ws of adminSockets) {
      if (aliveSockets.get(ws) === false) {
        adminSockets.delete(ws);
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      aliveSockets.set(ws, false);
      try {
        ws.ping();
      } catch {
        adminSockets.delete(ws);
      }
    }
  }, 30_000);
  heartbeat.unref?.();
  wss.on("close", () => clearInterval(heartbeat));

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = request.url || "";
    if (reqUrl.startsWith("/ws/admin-live")) {
      void authenticateAdminWs(request.headers.cookie).then((ok) => {
        if (!ok) {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request, -1);
        });
      });
      return;
    }

    if (!reqUrl.startsWith("/ws/duels")) {
      return;
    }

    void authenticateWsStudent(reqUrl, request.headers.cookie).then((studentId) => {
      if (!studentId) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request, studentId);
      });
    });
  });

  wss.on("connection", (ws: WebSocket, _req: unknown, studentId: number) => {
    if (studentId === -1) {
      adminSockets.add(ws);
      aliveSockets.set(ws, true);
      ws.on("pong", () => {
        aliveSockets.set(ws, true);
      });
      safeSend(ws, { type: "duel:connected", payload: { admin: true, connectedAt: Date.now() } });
      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(String(raw));
          if (msg?.type === "ping") {
            safeSend(ws, { type: "pong", payload: { ts: Date.now() } });
          }
        } catch {
          // Ignore malformed frames
        }
      });
      ws.on("close", () => adminSockets.delete(ws));
      ws.on("error", () => adminSockets.delete(ws));
      return;
    }

    let set = studentSockets.get(studentId);
    if (!set) {
      set = new Set();
      studentSockets.set(studentId, set);
    }
    set.add(ws);
    aliveSockets.set(ws, true);
    ws.on("pong", () => {
      aliveSockets.set(ws, true);
    });

    safeSend(ws, { type: "duel:connected", payload: { studentId, connectedAt: Date.now() } });
    schedulePresenceBroadcast();

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === "ping") {
          safeSend(ws, { type: "pong", payload: { ts: Date.now() } });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on("close", () => {
      const current = studentSockets.get(studentId);
      if (current) {
        current.delete(ws);
        if (current.size === 0) studentSockets.delete(studentId);
      }
      schedulePresenceBroadcast();
    });

    ws.on("error", () => {
      const current = studentSockets.get(studentId);
      if (current) {
        current.delete(ws);
        if (current.size === 0) studentSockets.delete(studentId);
      }
      schedulePresenceBroadcast();
    });
  });

  logger.info("Duels WebSocket server attached at /ws/duels");
  return wss;
}

function safeSend(ws: WebSocket, event: DuelWsEvent) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(event));
    } catch {
      // Ignore transient send errors
    }
  }
}

export function emitDuelEventToStudent(studentId: number, event: DuelWsEvent) {
  const sockets = studentSockets.get(studentId);
  if (sockets && sockets.size > 0) {
    for (const ws of sockets) {
      safeSend(ws, event);
    }
  }
  broadcastToAdmins(event);
}

export function emitDuelEventToStudents(studentIds: Array<number | null | undefined>, event: DuelWsEvent) {
  const unique = new Set<number>();
  for (const id of studentIds) {
    if (typeof id === "number" && Number.isFinite(id)) {
      unique.add(id);
    }
  }
  for (const id of unique) {
    const sockets = studentSockets.get(id);
    if (!sockets || sockets.size === 0) continue;
    for (const ws of sockets) {
      safeSend(ws, event);
    }
  }
  broadcastToAdmins(event);
}

const tournamentBroadcastTimers = new Map<number, ReturnType<typeof setTimeout>>();

/** Throttled global WebSocket broadcast so live tournament screens update immediately without DB/WS spam */
export function broadcastTournamentUpdate(
  tournamentId: number,
  reason: string,
  extra?: Record<string, unknown>,
) {
  if (tournamentBroadcastTimers.has(tournamentId)) return;
  const timer = setTimeout(() => {
    tournamentBroadcastTimers.delete(tournamentId);
    const evt: DuelWsEvent = {
      type: "tournament:update",
      payload: {
        tournamentId,
        reason,
        ts: Date.now(),
        ...(extra ?? {}),
      },
    };
    for (const set of studentSockets.values()) {
      for (const ws of set) {
        safeSend(ws, evt);
      }
    }
    broadcastToAdmins(evt);
  }, 350);
  tournamentBroadcastTimers.set(tournamentId, timer);
}
