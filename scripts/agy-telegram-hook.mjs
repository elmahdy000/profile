#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const CONFIG_PATH = path.join(os.homedir(), ".gemini", "agy-telegram.json");
const STATE_PATH = path.join(os.tmpdir(), "agy_tg_hook_state.json");
const LOG_PATH = path.join(os.tmpdir(), "agy_tg_hook.log");

function finish() {
  process.stdout.write("{}\n");
  process.exit(0);
}

function logError(msg) {
  try {
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {
    // Ignore logging errors
  }
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function truncate(text, maxLen) {
  const s = String(text || "").trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 3)).trimEnd()}...`;
}

function markdownToTelegramHtml(md) {
  let text = String(md || "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  const placeholders = [];
  const hold = (html) => {
    const idx = placeholders.length;
    placeholders.push(html);
    return `\u0000TG${idx}\u0000`;
  };

  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => {
    return hold(`<pre>${escapeHtml(code.trimEnd())}</pre>`);
  });

  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    return hold(`<code>${escapeHtml(code)}</code>`);
  });

  text = text.replace(/\[([^\]]+)\]\((file:\/\/\/[^)]+)\)/g, (_, label) => {
    return hold(`<code>${escapeHtml(label)}</code>`);
  });

  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_, label, url) => {
    return hold(`<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`);
  });

  text = escapeHtml(text);
  text = text.replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, "");
  text = text.replace(/^[ \t]*#{1,6}[ \t]+(.+)$/gm, "<b>$1</b>");
  text = text.replace(/\*\*([^\n*]+?)\*\*/g, "<b>$1</b>");
  text = text.replace(/__([^\n_]+?)__/g, "<b>$1</b>");
  text = text.replace(/^[ \t]*[-*][ \t]+/gm, "• ");
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  text = text.replace(/\u0000TG(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] || "");
  return text;
}

function loadJsonSafe(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function saveJsonSafe(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // Ignore state write failures
  }
}

function readTranscriptTail(transcriptPath, maxBytes = 196608) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return [];
  try {
    const stat = fs.statSync(transcriptPath);
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(transcriptPath, "r");
    const len = stat.size - start;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, start);
    fs.closeSync(fd);

    let text = buf.toString("utf8");
    if (start > 0) {
      const nl = text.indexOf("\n");
      if (nl !== -1) text = text.slice(nl + 1);
    }

    const entries = [];
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        entries.push(JSON.parse(line));
      } catch {
        // Ignore partial line
      }
    }
    return entries;
  } catch (err) {
    logError(`readTranscriptTail error: ${err?.message || err}`);
    return [];
  }
}

function extractLatestTurn(entries) {
  let startIdx = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i]?.type === "USER_INPUT") {
      startIdx = i;
      break;
    }
  }

  let userInput = "";
  let finalResponse = "";
  let finalStepIndex = -1;
  const tools = new Set();

  for (let i = startIdx; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;

    if (entry.type === "USER_INPUT" && typeof entry.content === "string" && entry.content.trim()) {
      userInput = entry.content.trim();
    }

    if (Array.isArray(entry.tool_calls)) {
      for (const tc of entry.tool_calls) {
        const name = tc?.name || tc?.tool_name;
        if (name) tools.add(String(name));
      }
    }

    if (
      entry.source === "MODEL" &&
      entry.type === "PLANNER_RESPONSE" &&
      typeof entry.content === "string" &&
      entry.content.trim()
    ) {
      finalResponse = entry.content.trim();
      if (typeof entry.step_index === "number") {
        finalStepIndex = entry.step_index;
      }
    }
  }

  return { userInput, finalResponse, finalStepIndex, tools: Array.from(tools) };
}

function getModifiedTrackedSummary(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return "";
  try {
    const out = execSync("git diff --name-only", {
      cwd,
      timeout: 2500,
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
    }).trim();
    if (!out) return "";
    const lines = out.split(/\r?\n/).filter((l) => l && !l.includes("__pycache__"));
    if (lines.length === 0) return "";
    const preview = lines.slice(0, 5).map((f) => `• <code>${escapeHtml(path.basename(f))}</code>`).join("\n");
    const extra = lines.length > 5 ? `\n... +${lines.length - 5} ملفات أخرى` : "";
    return `${preview}${extra}`;
  } catch {
    return "";
  }
}

async function sendTelegram(cfg, htmlText) {
  const url = `https://api.telegram.org/bot${cfg.botToken}/sendMessage`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: cfg.allowedChatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(6500),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    logError(`Telegram sendMessage failed (${resp.status}): ${body}`);
  }
}

async function main() {
  if (process.env.AGY_FROM_TELEGRAM === "1") {
    return finish();
  }

  const cfg = loadJsonSafe(CONFIG_PATH, null);
  if (!cfg?.botToken || !cfg?.allowedChatId) {
    return finish();
  }

  let stdinRaw = "";
  try {
    stdinRaw = fs.readFileSync(0, "utf8");
  } catch {
    return finish();
  }

  let payload = {};
  try {
    payload = stdinRaw.trim() ? JSON.parse(stdinRaw) : {};
  } catch {
    return finish();
  }

  const eventName = payload.hookEventName || "Stop";
  const convId = String(payload.conversationId || "unknown");
  const cwd =
    (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
    payload.cwd ||
    cfg.workspacePath ||
    "";

  const state = loadJsonSafe(STATE_PATH, { stops: {}, milestones: {} });
  state.stops = state.stops || {};
  state.milestones = state.milestones || {};

  if (eventName === "PostToolUse") {
    if (cfg.notifyOnMajorTools === false) return finish();

    const now = Date.now();
    const convState = state.milestones[convId] || { startedAt: now, lastSentAt: 0, count: 0 };
    convState.count += 1;
    const elapsed = now - convState.startedAt;
    const sinceLast = now - convState.lastSentAt;

    if (elapsed < 45000 || sinceLast < 60000) {
      state.milestones[convId] = convState;
      saveJsonSafe(STATE_PATH, state);
      return finish();
    }

    convState.lastSentAt = now;
    state.milestones[convId] = convState;
    saveJsonSafe(STATE_PATH, state);

    const toolName = payload.toolName || payload.tool_name || "tool";
    const msg = [
      `⚙️ <b>Antigravity يعمل على طلبك في الـ IDE</b>`,
      `الأداة الحالية: <code>${escapeHtml(toolName)}</code> (خطوة #${convState.count})`,
    ].join("\n");

    await sendTelegram(cfg, msg);
    return finish();
  }

  if (eventName !== "Stop" || cfg.notifyOnStop === false) {
    return finish();
  }

  if (state.milestones[convId]) {
    delete state.milestones[convId];
  }

  const entries = readTranscriptTail(payload.transcriptPath);
  const turn = extractLatestTurn(entries);
  const dedupeKey = turn.finalStepIndex >= 0 ? turn.finalStepIndex : `${payload.executionNum || 0}:${turn.finalResponse.slice(0, 60)}`;

  if (!payload.error && state.stops[convId] === dedupeKey && !turn.finalResponse) {
    saveJsonSafe(STATE_PATH, state);
    return finish();
  }

  if (!turn.finalResponse && !payload.error) {
    saveJsonSafe(STATE_PATH, state);
    return finish();
  }

  state.stops[convId] = dedupeKey;
  saveJsonSafe(STATE_PATH, state);

  const promptText = truncate(payload.lastUserInput || turn.userInput || "مهمة داخل IDE", 260);
  const formattedSummary = markdownToTelegramHtml(truncate(turn.finalResponse || "انتهى التنفيذ.", 2600));
  const modifiedSummary = getModifiedTrackedSummary(cwd);

  const parts = [];
  if (payload.error) {
    parts.push(`⚠️ <b>توقف Antigravity (IDE) مع خطأ</b>`);
    parts.push(`<code>${escapeHtml(truncate(payload.error, 400))}</code>`);
  } else {
    parts.push(`✅ <b>تحديث من Antigravity IDE</b>`);
  }

  parts.push(`<b>الطلب:</b> ${escapeHtml(promptText)}`);
  parts.push(`\n${formattedSummary}`);

  if (modifiedSummary) {
    parts.push(`\n<b>ملفات معدّلة:</b>\n${modifiedSummary}`);
  }

  await sendTelegram(cfg, truncate(parts.join("\n"), 4000));
  return finish();
}

main().catch((err) => {
  logError(`Unhandled error: ${err?.message || err}`);
  finish();
});
