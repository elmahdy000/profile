#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execSync } from "node:child_process";

const CONFIG_PATH = path.join(os.homedir(), ".gemini", "agy-telegram.json");
const STATE_PATH = path.join(os.tmpdir(), "agy_tg_bridge_state.json");
const LOCK_PATH = path.join(os.tmpdir(), "agy_tg_bridge.lock");
const LOG_PATH = path.join(os.tmpdir(), "agy_tg_bridge.log");
const UPLOAD_DIR = path.join(os.tmpdir(), "agy_tg_uploads");
const BRAIN_DIR = path.join(os.homedir(), ".gemini", "antigravity", "brain");
const AGY_DEFAULT_BIN = path.join(os.homedir(), "AppData", "Local", "agy", "bin", "agy.exe");

const MODEL_CHOICES = [
  { id: "gemini-3.8-flash-high", label: "⚡ Flash High (سريع وذكي)" },
  { id: "gemini-3.8-flash-low", label: "🚀 Flash Low (فوري)" },
  { id: "gemini-4-neon-high", label: "🧠 Gemini 4 Neon" },
  { id: "claude-sonnet-5-5-high", label: "✨ Claude Sonnet 5.5" },
  { id: "claude-opus-5-5-high", label: "👑 Claude Opus 5.5" },
  { id: "", label: "الافتراضي (Auto)" },
];

const DEFAULT_MODEL = "gemini-3.8-flash-high";
const DEFAULT_MODE = "accept-edits";

let isProcessing = false;
const taskQueue = [];

// Persistent warm agy.exe worker state
const worker = {
  child: null,
  ready: false,
  warmPromise: null,
  mode: null,
  model: null,
  conversationId: null,
  stdoutBuf: "",
  currentTurn: null, // { resolve, onProgress, liveText, finalResultText, stepCount, stepType, durationSec, status }
};

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    fs.appendFileSync(LOG_PATH, line, "utf8");
  } catch {
    // Ignore log errors
  }
  process.stdout.write(line);
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error(`Missing config file: ${CONFIG_PATH}`);
  }
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  if (!cfg.botToken || !cfg.allowedChatId) {
    throw new Error("Invalid agy-telegram.json: botToken and allowedChatId are required.");
  }
  return cfg;
}

function loadState() {
  const defaults = {
    offset: 0,
    conversationId: null,
    mode: DEFAULT_MODE,
    model: DEFAULT_MODEL,
  };
  try {
    if (!fs.existsSync(STATE_PATH)) return defaults;
    const saved = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
    return {
      offset: saved.offset || 0,
      conversationId: saved.conversationId || null,
      mode: saved.mode === "plan" ? "plan" : DEFAULT_MODE,
      model: typeof saved.model === "string" ? saved.model : DEFAULT_MODEL,
    };
  } catch {
    return defaults;
  }
}

function saveState(state) {
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    log(`saveState error: ${err?.message || err}`);
  }
}

function isPidAlive(pid) {
  if (!pid || Number.isNaN(Number(pid))) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLock() {
  if (fs.existsSync(LOCK_PATH)) {
    try {
      const existingPid = Number(fs.readFileSync(LOCK_PATH, "utf8").trim());
      if (existingPid && existingPid !== process.pid && isPidAlive(existingPid)) {
        log(`Bridge already running (PID ${existingPid}). Exiting.`);
        process.exit(0);
      }
    } catch {
      // Stale lock
    }
  }
  fs.writeFileSync(LOCK_PATH, String(process.pid), "utf8");
}

function releaseLock() {
  try {
    if (fs.existsSync(LOCK_PATH)) {
      const pid = Number(fs.readFileSync(LOCK_PATH, "utf8").trim());
      if (pid === process.pid) fs.unlinkSync(LOCK_PATH);
    }
  } catch {
    // Ignore cleanup errors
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
  text = text.replace(/^[ \t]*#{1,6}[ \t]+(.+)$/gm, "\n<b>$1</b>");
  text = text.replace(/\*\*([^\n*]+?)\*\*/g, "<b>$1</b>");
  text = text.replace(/__([^\n_]+?)__/g, "<b>$1</b>");
  text = text.replace(/^[ \t]*[-*][ \t]+/gm, "• ");
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  text = text.replace(/\u0000TG(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] || "");
  return text;
}

function splitChunks(text, maxLen = 3700) {
  const str = String(text || "");
  if (str.length <= maxLen) return [str];
  const chunks = [];
  let remaining = str;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf("\n", maxLen);
    if (splitAt < maxLen * 0.4) splitAt = remaining.lastIndexOf(" ", maxLen);
    if (splitAt < maxLen * 0.4) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function tgApi(botToken, method, payload = {}, timeoutMs = 15000) {
  const url = `https://api.telegram.org/bot${botToken}/${method}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await resp.json().catch(() => ({ ok: false, description: `HTTP ${resp.status}` }));
  if (!data.ok) {
    throw new Error(`Telegram ${method} failed: ${data.description || resp.status}`);
  }
  return data.result;
}

async function sendText(botToken, chatId, htmlText, extraPayload = {}) {
  const chunks = splitChunks(htmlText, 3800);
  let firstMsg = null;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const isLast = i === chunks.length - 1;
    const payload = {
      chat_id: chatId,
      text: chunk,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(isLast ? extraPayload : {}),
    };
    try {
      const msg = await tgApi(botToken, "sendMessage", payload);
      if (!firstMsg) firstMsg = msg;
    } catch (err) {
      const plain = chunk.replace(/<[^>]+>/g, "");
      const msg = await tgApi(botToken, "sendMessage", {
        chat_id: chatId,
        text: plain,
        disable_web_page_preview: true,
        ...(isLast ? extraPayload : {}),
      });
      if (!firstMsg) firstMsg = msg;
      log(`HTML fallback used: ${err?.message || err}`);
    }
  }
  return firstMsg;
}

async function editMessage(botToken, chatId, messageId, htmlText, replyMarkup = undefined) {
  if (!messageId) return;
  try {
    const payload = {
      chat_id: chatId,
      message_id: messageId,
      text: truncate(htmlText, 3900),
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
    if (replyMarkup !== undefined) payload.reply_markup = replyMarkup;
    await tgApi(botToken, "editMessageText", payload);
  } catch {
    // Ignore unchanged/rate-limit errors
  }
}

function getPersistentKeyboard() {
  return {
    keyboard: [
      [{ text: "🎛 لوحة التحكم" }, { text: "📊 حالة المشروع" }],
      [{ text: "📜 آخر شغل IDE" }, { text: "🆕 محادثة جديدة" }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function getPanelInlineKeyboard(state) {
  const modeLabel = state.mode === "plan" ? "📝 الوضع: تخطيط (Plan)" : "⚡ الوضع: تنفيذ مباشر";
  const modelObj = MODEL_CHOICES.find((m) => m.id === (state.model ?? "")) || MODEL_CHOICES[0];
  return {
    inline_keyboard: [
      [
        { text: modeLabel, callback_data: "panel:toggle_mode" },
        { text: modelObj.label, callback_data: "panel:models" },
      ],
      [
        { text: "📊 حالة Git", callback_data: "panel:status" },
        { text: "📜 آخر شغل IDE", callback_data: "panel:last" },
      ],
      [
        { text: "🆕 جلسة جديدة", callback_data: "panel:new" },
        { text: "🛑 إيقاف المهمة", callback_data: "panel:stop" },
      ],
    ],
  };
}

function getModelsInlineKeyboard(currentModel) {
  return {
    inline_keyboard: [
      ...MODEL_CHOICES.map((m) => [
        {
          text: `${(currentModel ?? "") === m.id ? "✅ " : ""}${m.label}`,
          callback_data: `set_model:${m.id}`,
        },
      ]),
      [{ text: "⬅️ رجوع للوحة التحكم", callback_data: "panel:back" }],
    ],
  };
}

function getPanelText(cfg, state) {
  const modeDesc =
    state.mode === "plan"
      ? "تخطيط ومراجعة فقط (بدون تعديل ملفات)"
      : "تنفيذ وتعديل مباشر (Accept Edits)";
  const modelObj = MODEL_CHOICES.find((m) => m.id === (state.model ?? "")) || MODEL_CHOICES[0];
  const workerStatus = worker.ready
    ? "🟢 جلسة ساخنة وجاهزة (رد فوري)"
    : worker.warmPromise
      ? "🟡 جاري تسخين الجلسة..."
      : "⚪ تبدأ تلقائياً مع أول طلب";

  return [
    `🎛 <b>لوحة تحكم Antigravity — د. محمود</b>`,
    "",
    `• <b>المشروع:</b> <code>${escapeHtml(cfg.workspacePath || "d:\\profile")}</code>`,
    `• <b>الحالة:</b> ${workerStatus}`,
    `• <b>الوضع الحالي:</b> ${escapeHtml(modeDesc)}`,
    `• <b>الموديل:</b> ${escapeHtml(modelObj.label)}`,
    `• <b>المحادثة:</b> ${worker.conversationId ? `<code>${escapeHtml(worker.conversationId.slice(0, 8))}</code>` : "جديدة"}`,
    "",
    `أرسل أي سؤال أو أمر مباشرة بالعربي أو الإنجليزي.`,
  ].join("\n");
}

function getGitSnapshotSet(cwd) {
  try {
    const out = execSync("git status -s", { cwd, timeout: 3000, encoding: "utf8" }).trim();
    if (!out) return new Set();
    return new Set(out.split(/\r?\n/).filter((l) => l && !l.includes("__pycache__")));
  } catch {
    return new Set();
  }
}

function getGitStatusText(cwd) {
  try {
    const status = execSync("git status -s", { cwd, timeout: 4000, encoding: "utf8" }).trim();
    const branch = execSync("git branch --show-current", { cwd, timeout: 4000, encoding: "utf8" }).trim();
    const commits = execSync("git log -n 5 --oneline", { cwd, timeout: 4000, encoding: "utf8" }).trim();

    const filteredLines = status
      ? status.split(/\r?\n/).filter((l) => l && !l.includes("__pycache__"))
      : [];

    return [
      `📊 <b>حالة المشروع الآن</b>`,
      `• <b>الفرع:</b> <code>${escapeHtml(branch || "HEAD")}</code>`,
      `• <b>المسار:</b> <code>${escapeHtml(cwd)}</code>`,
      "",
      `<b>تغييرات Git (${filteredLines.length}):</b>`,
      filteredLines.length > 0
        ? `<pre>${escapeHtml(truncate(filteredLines.join("\n"), 1400))}</pre>`
        : "✅ الشجرة نظيفة (لا توجد تغييرات غير محفوظة).",
      "",
      `<b>آخر 5 Commits:</b>`,
      commits ? `<pre>${escapeHtml(truncate(commits, 900))}</pre>` : "—",
    ].join("\n");
  } catch (err) {
    return `⚠️ تعذر قراءة حالة Git: <code>${escapeHtml(err?.message || err)}</code>`;
  }
}

function cleanUserInputText(raw) {
  if (!raw) return "";
  let s = String(raw);
  const userReqMatch = s.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  if (userReqMatch) s = userReqMatch[1];
  s = s.replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, "");
  return s.trim();
}

function readLatestIdeContext(maxResponseChars = 700) {
  try {
    if (!fs.existsSync(BRAIN_DIR)) return null;
    const dirs = fs
      .readdirSync(BRAIN_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== "tempmediaStorage")
      .map((d) => {
        const transcriptPath = path.join(BRAIN_DIR, d.name, ".system_generated", "logs", "transcript.jsonl");
        if (!fs.existsSync(transcriptPath)) return null;
        return {
          id: d.name,
          transcriptPath,
          mtimeMs: fs.statSync(transcriptPath).mtimeMs,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    if (dirs.length === 0) return null;
    const latest = dirs[0];
    const stat = fs.statSync(latest.transcriptPath);
    const maxBytes = 131072;
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(latest.transcriptPath, "r");
    const buf = Buffer.alloc(stat.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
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

    let lastUser = "";
    let lastReply = "";
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (!lastReply && e?.source === "MODEL" && e?.type === "PLANNER_RESPONSE" && typeof e.content === "string" && e.content.trim()) {
        lastReply = e.content.trim();
      }
      if (!lastUser && e?.type === "USER_INPUT" && typeof e.content === "string" && e.content.trim()) {
        lastUser = cleanUserInputText(e.content);
      }
      if (lastUser && lastReply) break;
    }

    if (!lastUser && !lastReply) return null;
    return {
      ideConvId: latest.id,
      lastUser: truncate(lastUser, 220),
      lastReply: truncate(lastReply, maxResponseChars),
    };
  } catch (err) {
    log(`readLatestIdeContext error: ${err?.message || err}`);
    return null;
  }
}

function resolveAgyBin() {
  if (fs.existsSync(AGY_DEFAULT_BIN)) return AGY_DEFAULT_BIN;
  return "agy";
}

function killWorkerProcess() {
  const child = worker.child;
  worker.child = null;
  worker.ready = false;
  worker.warmPromise = null;
  worker.stdoutBuf = "";
  if (worker.currentTurn) {
    const turn = worker.currentTurn;
    worker.currentTurn = null;
    turn.resolve({
      ok: false,
      cancelled: true,
      conversationId: worker.conversationId,
      response: "",
      durationSec: 0,
      stderr: "Cancelled",
    });
  }
  if (child) {
    try {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: "ignore" });
    } catch {
      try {
        child.kill("SIGKILL");
      } catch {
        // Ignore
      }
    }
  }
}

function buildWarmupPrompt(cfg, state) {
  const cwd = cfg.workspacePath || "d:\\profile";
  const ideCtx = readLatestIdeContext(500);
  const lines = [
    `أنت Antigravity تعمل كمساعد هندسي ومبرمج مباشر لدكتور محمود عبر تليجرام (@DrMahmoud_Dev_bot) في المشروع: ${cwd}`,
    `وضع العمل الحالي: ${state.mode === "plan" ? "plan (اقترح فقط بدون تعديل ملفات)" : "accept-edits (نفّذ التعديلات والأوامر مباشرة وأعط النتيجة النهائية)"}.`,
    `خريطة سريعة لتوفير الوقت:`,
    `- الواجهة الأمامية: artifacts/dr-mahmoud ، والسيرفر: artifacts/api-server.`,
    `- قاعدة البيانات الحية على السيرفر (PostgreSQL في /var/www/profile على VPS 72.62.27.196): لفحص الطلاب أو الدرجات أو الامتحانات أو الجداول فوراً استخدم نفس أسلوب paramiko + psql الموجود في scripts/check_attempts.py أو scripts/audit_remote_db.py، وللنشر scripts/deploy.py.`,
    `قواعد الرد لتليجرام:`,
    `- خاطب دكتور محمود بأسلوب مباشر وعملي بالعربية (مع إبقاء أسماء الملفات والأكواد بالإنجليزية).`,
    `- لا تكتب روابط file:///... أبداً؛ اذكر فقط اسم الملف داخل backticks.`,
    `- لا تطلب إذناً متكرراً ولا تطل المقدمات؛ نفّذ المطلوب فوراً وقدّم خلاصة دقيقة ومرتبة للموبايل.`,
  ];
  if (ideCtx) {
    lines.push(
      `\nآخر سياق في Antigravity IDE (${ideCtx.ideConvId.slice(0, 8)}):`,
      `- آخر طلب: ${ideCtx.lastUser}`,
      `- آخر ملخص: ${ideCtx.lastReply}`
    );
  }
  lines.push(`\nرد الآن بكلمة "OK" فقط لتأكيد الجاهزية.`);
  return lines.join("\n");
}

function handleWorkerLine(line, state) {
  if (!line.trim()) return;
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    return;
  }

  if (ev.conversation_id) {
    worker.conversationId = ev.conversation_id;
    state.conversationId = ev.conversation_id;
    saveState(state);
  }

  const turn = worker.currentTurn;
  if (!turn) return;

  if (ev.event === "step_update" && ev.step_update) {
    const su = ev.step_update;
    if (su.conversation_id) worker.conversationId = su.conversation_id;
    turn.stepType = su.step_type || turn.stepType;
    if (typeof su.step_index === "number") turn.stepCount = su.step_index;
    if (typeof su.text_delta === "string") {
      turn.liveText += su.text_delta;
    }
    turn.onProgress?.({
      stepType: turn.stepType,
      stepCount: turn.stepCount,
      liveText: turn.liveText,
    });
  }

  if (ev.event === "result" && ev.result) {
    const res = ev.result;
    if (res.conversation_id) {
      worker.conversationId = res.conversation_id;
      state.conversationId = res.conversation_id;
      saveState(state);
    }
    const response = (typeof res.response === "string" ? res.response : turn.liveText).trim();
    const ok = res.status !== "ERROR";
    worker.currentTurn = null;
    turn.resolve({
      ok,
      cancelled: false,
      conversationId: worker.conversationId,
      response,
      durationSec: res.duration_seconds,
      stderr: res.error || "",
    });
  }
}

function sendTurnToWorker(text, onProgress) {
  return new Promise((resolve) => {
    if (!worker.child || worker.child.killed || !worker.child.stdin.writable) {
      return resolve({
        ok: false,
        cancelled: false,
        response: "",
        stderr: "Worker process not writable",
      });
    }
    worker.currentTurn = {
      resolve,
      onProgress,
      liveText: "",
      stepCount: 0,
      stepType: "user_input",
    };
    const msgLine = JSON.stringify({
      event: "user",
      message: { role: "user", content: text },
    });
    worker.child.stdin.write(`${msgLine}\n`, "utf8");
  });
}

async function ensureWarmWorker(cfg, state) {
  const desiredMode = state.mode === "plan" ? "plan" : "accept-edits";
  const desiredModel = state.model ?? DEFAULT_MODEL;

  if (
    worker.child &&
    worker.ready &&
    worker.mode === desiredMode &&
    worker.model === desiredModel
  ) {
    return;
  }

  if (
    worker.warmPromise &&
    worker.mode === desiredMode &&
    worker.model === desiredModel
  ) {
    return worker.warmPromise;
  }

  // Config changed or worker died: restart cleanly
  if (worker.child) {
    killWorkerProcess();
  }

  worker.mode = desiredMode;
  worker.model = desiredModel;
  worker.ready = false;

  const cwd = cfg.workspacePath || "d:\\profile";
  const args = [
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--mode",
    desiredMode,
    "--dangerously-skip-permissions",
  ];
  if (desiredModel) {
    args.push("--model", desiredModel);
  }

  log(`Spawning persistent agy worker (mode=${desiredMode}, model=${desiredModel || "default"})`);

  const child = spawn(resolveAgyBin(), args, {
    cwd,
    env: { ...process.env, AGY_FROM_TELEGRAM: "1" },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  worker.child = child;
  worker.stdoutBuf = "";

  let stderrBuf = "";
  child.stdout.on("data", (chunk) => {
    if (worker.child !== child) return;
    worker.stdoutBuf += chunk.toString("utf8");
    let nlIdx;
    while ((nlIdx = worker.stdoutBuf.indexOf("\n")) !== -1) {
      const line = worker.stdoutBuf.slice(0, nlIdx);
      worker.stdoutBuf = worker.stdoutBuf.slice(nlIdx + 1);
      handleWorkerLine(line, state);
    }
  });

  child.stderr.on("data", (chunk) => {
    stderrBuf += chunk.toString("utf8");
  });

  child.on("close", (code) => {
    if (worker.child === child) {
      log(`Persistent agy worker exited (code=${code}) ${stderrBuf.trim().slice(0, 200)}`);
      worker.child = null;
      worker.ready = false;
      worker.warmPromise = null;
      if (worker.currentTurn) {
        const turn = worker.currentTurn;
        worker.currentTurn = null;
        turn.resolve({
          ok: false,
          cancelled: false,
          response: turn.liveText.trim(),
          stderr: stderrBuf.trim() || `Exit code ${code}`,
        });
      }
    }
  });

  worker.warmPromise = (async () => {
    const t0 = Date.now();
    const warmupPrompt = buildWarmupPrompt(cfg, state);
    const warmRes = await sendTurnToWorker(warmupPrompt, null);
    if (!warmRes.ok && desiredModel && warmRes.stderr?.toLowerCase().includes("model")) {
      log(`Model ${desiredModel} rejected during warmup; falling back to auto default`);
      state.model = "";
      saveState(state);
      worker.warmPromise = null;
      return ensureWarmWorker(cfg, state);
    }
    if (warmRes.ok) {
      worker.ready = true;
      log(`Persistent agy worker warmed in ${((Date.now() - t0) / 1000).toFixed(1)}s (conv=${worker.conversationId})`);
    } else {
      log(`Warmup ended with status ok=${warmRes.ok}: ${warmRes.stderr}`);
    }
    worker.warmPromise = null;
  })();

  return worker.warmPromise;
}

function formatStepPhase(stepType) {
  switch (stepType) {
    case "user_input":
      return "📖 تم استلام طلبك...";
    case "planner_thought":
      return "🧠 Antigravity يفكر...";
    case "tool_call":
      return "⚙️ جاري الفحص أو التنفيذ...";
    case "agent_response":
      return "✍️ جاري كتابة الرد...";
    default:
      return "⚙️ جاري التنفيذ...";
  }
}

async function processPrompt(cfg, state, chatId, userText, attachmentPath = null) {
  const cwd = cfg.workspacePath || "d:\\profile";
  const statusMsg = await sendText(
    cfg.botToken,
    chatId,
    worker.ready
      ? `⚡ <b>جاري التنفيذ...</b>`
      : `🔥 <b>جاري تجهيز الجلسة وتنفيذ طلبك...</b>\n<i>(أول رسالة تستغرق ~20ث للتشغيل وبعدها تصبح الردود فورية)</i>`
  );

  void tgApi(cfg.botToken, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
  const typingTimer = setInterval(() => {
    void tgApi(cfg.botToken, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
  }, 4500);

  let lastEditAt = 0;
  let lastRendered = "";

  const onProgress = (info) => {
    const now = Date.now();
    if (now - lastEditAt < 2500) return;
    lastEditAt = now;

    const phaseLabel = formatStepPhase(info.stepType);
    const preview = info.liveText
      ? `\n\n${markdownToTelegramHtml(truncate(info.liveText, 900))}`
      : "";
    const nextText = `${phaseLabel}${preview}`;
    if (nextText === lastRendered) return;
    lastRendered = nextText;
    void editMessage(cfg.botToken, chatId, statusMsg?.message_id, nextText);
  };

  const beforeGit = getGitSnapshotSet(cwd);
  const tStart = Date.now();

  let res;
  try {
    await ensureWarmWorker(cfg, state);
    const turnPrompt = attachmentPath
      ? `${userText}\n\n[مرفق محلي مرسل من المستخدم: ${attachmentPath}]`
      : userText;

    res = await sendTurnToWorker(turnPrompt, onProgress);

    // Retry once if worker unexpectedly died mid-turn
    if (!res.ok && !res.cancelled && !res.response && !worker.child) {
      log(`Worker died mid-turn; respawning once...`);
      await ensureWarmWorker(cfg, state);
      res = await sendTurnToWorker(turnPrompt, onProgress);
    }
  } finally {
    clearInterval(typingTimer);
  }

  if (res.cancelled) {
    await editMessage(cfg.botToken, chatId, statusMsg?.message_id, "🛑 <b>تم إيقاف المهمة.</b>");
    return;
  }

  const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);

  if (!res.ok && !res.response) {
    const errOut = truncate(res.stderr || "تعذر التنفيذ", 1500);
    await editMessage(
      cfg.botToken,
      chatId,
      statusMsg?.message_id,
      `❌ <b>تعذر إكمال المهمة (${elapsedSec}ث)</b>\n<pre>${escapeHtml(errOut)}</pre>`
    );
    return;
  }

  const afterGit = getGitSnapshotSet(cwd);
  const newChanges = Array.from(afterGit).filter((line) => !beforeGit.has(line));

  const blocks = [];
  blocks.push(res.response ? markdownToTelegramHtml(res.response) : "✅ تم التنفيذ بنجاح.");

  if (newChanges.length > 0) {
    const preview = newChanges.slice(0, 6).join("\n");
    const extra = newChanges.length > 6 ? `\n... +${newChanges.length - 6} ملفات أخرى` : "";
    blocks.push(`\n<b>ملفات تم تعديلها الآن:</b>\n<pre>${escapeHtml(preview + extra)}</pre>`);
  }

  // Replace transient status message directly with a clean checkmark + send full formatted reply
  await editMessage(cfg.botToken, chatId, statusMsg?.message_id, `✅ <b>تم الرد في ${elapsedSec}ث</b>`);
  await sendText(cfg.botToken, chatId, blocks.join("\n"));
}

async function drainQueue(cfg, state) {
  if (isProcessing) return;
  isProcessing = true;
  try {
    while (taskQueue.length > 0) {
      const item = taskQueue.shift();
      await processPrompt(cfg, state, item.chatId, item.prompt, item.attachmentPath);
    }
  } finally {
    isProcessing = false;
  }
}

async function downloadTelegramFile(botToken, fileId, fallbackExt = ".bin") {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const fileInfo = await tgApi(botToken, "getFile", { file_id: fileId });
  if (!fileInfo?.file_path) throw new Error("Telegram did not return file_path");
  const ext = path.extname(fileInfo.file_path) || fallbackExt;
  const localPath = path.join(UPLOAD_DIR, `${Date.now()}_${path.basename(fileInfo.file_path, ext)}${ext}`);
  const dlUrl = `https://api.telegram.org/file/bot${botToken}/${fileInfo.file_path}`;
  const resp = await fetch(dlUrl, { signal: AbortSignal.timeout(20000) });
  if (!resp.ok) throw new Error(`Download failed (${resp.status})`);
  const arrBuf = await resp.arrayBuffer();
  fs.writeFileSync(localPath, Buffer.from(arrBuf));
  return localPath;
}

function runDirectShell(cwd, commandText) {
  try {
    const out = execSync(commandText, {
      cwd,
      timeout: 20000,
      encoding: "utf8",
      shell: "powershell.exe",
    }).trim();
    return `💻 <b>نتيجة الأمر:</b>\n<pre>${escapeHtml(truncate(out || "(لا يوجد مخرجات)", 3200))}</pre>`;
  } catch (err) {
    const combined = [err?.stdout, err?.stderr, err?.message].filter(Boolean).join("\n");
    return `⚠️ <b>فشل الأمر:</b>\n<pre>${escapeHtml(truncate(combined, 3200))}</pre>`;
  }
}

async function handleCallbackQuery(cfg, state, cq) {
  const chatId = String(cq?.message?.chat?.id || "");
  const messageId = cq?.message?.message_id;
  if (!chatId || chatId !== String(cfg.allowedChatId)) return;

  const data = String(cq.data || "");
  const cwd = cfg.workspacePath || "d:\\profile";

  if (data === "panel:toggle_mode") {
    state.mode = state.mode === "plan" ? "accept-edits" : "plan";
    saveState(state);
    await tgApi(cfg.botToken, "answerCallbackQuery", {
      callback_query_id: cq.id,
      text: state.mode === "plan" ? "وضع التخطيط (Plan)" : "وضع التنفيذ المباشر ⚡",
    });
    void ensureWarmWorker(cfg, state);
    await editMessage(cfg.botToken, chatId, messageId, getPanelText(cfg, state), getPanelInlineKeyboard(state));
    return;
  }

  if (data === "panel:models") {
    await tgApi(cfg.botToken, "answerCallbackQuery", { callback_query_id: cq.id });
    await editMessage(
      cfg.botToken,
      chatId,
      messageId,
      `🧠 <b>اختر الموديل المفضل (الافتراضي الآن Flash High للسرعة):</b>`,
      getModelsInlineKeyboard(state.model)
    );
    return;
  }

  if (data.startsWith("set_model:")) {
    state.model = data.slice("set_model:".length);
    saveState(state);
    const chosen = MODEL_CHOICES.find((m) => m.id === state.model)?.label || "الافتراضي";
    await tgApi(cfg.botToken, "answerCallbackQuery", {
      callback_query_id: cq.id,
      text: `تم اختيار: ${chosen}`,
    });
    void ensureWarmWorker(cfg, state);
    await editMessage(cfg.botToken, chatId, messageId, getPanelText(cfg, state), getPanelInlineKeyboard(state));
    return;
  }

  if (data === "panel:back") {
    await tgApi(cfg.botToken, "answerCallbackQuery", { callback_query_id: cq.id });
    await editMessage(cfg.botToken, chatId, messageId, getPanelText(cfg, state), getPanelInlineKeyboard(state));
    return;
  }

  if (data === "panel:status") {
    await tgApi(cfg.botToken, "answerCallbackQuery", { callback_query_id: cq.id });
    await sendText(cfg.botToken, chatId, getGitStatusText(cwd));
    return;
  }

  if (data === "panel:last") {
    await tgApi(cfg.botToken, "answerCallbackQuery", { callback_query_id: cq.id });
    const ideCtx = readLatestIdeContext(2200);
    if (!ideCtx) {
      await sendText(cfg.botToken, chatId, "ℹ️ لا توجد محادثة حديثة مقروءة من الـ IDE حالياً.");
    } else {
      const msg = [
        `📜 <b>آخر شغل من Antigravity IDE</b> (<code>${escapeHtml(ideCtx.ideConvId.slice(0, 8))}</code>)`,
        `\n<b>الطلب:</b> ${escapeHtml(ideCtx.lastUser)}`,
        `\n<b>الملخص:</b>\n${markdownToTelegramHtml(ideCtx.lastReply)}`,
      ].join("\n");
      await sendText(cfg.botToken, chatId, msg);
    }
    return;
  }

  if (data === "panel:new") {
    state.conversationId = null;
    saveState(state);
    killWorkerProcess();
    void ensureWarmWorker(cfg, state);
    await tgApi(cfg.botToken, "answerCallbackQuery", {
      callback_query_id: cq.id,
      text: "تم تصفير الجلسة وتجهيز جلسة جديدة",
    });
    await editMessage(cfg.botToken, chatId, messageId, getPanelText(cfg, state), getPanelInlineKeyboard(state));
    return;
  }

  if (data === "panel:stop") {
    taskQueue.length = 0;
    if (worker.currentTurn || worker.child) {
      killWorkerProcess();
      void ensureWarmWorker(cfg, state);
      await tgApi(cfg.botToken, "answerCallbackQuery", { callback_query_id: cq.id, text: "تم الإيقاف ✅" });
    } else {
      await tgApi(cfg.botToken, "answerCallbackQuery", { callback_query_id: cq.id, text: "لا توجد مهمة نشطة" });
    }
  }
}

async function handleIncomingMessage(cfg, state, msg) {
  const chatId = String(msg?.chat?.id || "");
  if (!chatId || chatId !== String(cfg.allowedChatId)) {
    log(`Ignored unauthorized chat_id=${chatId} user=${msg?.from?.username || "unknown"}`);
    return;
  }

  const cwd = cfg.workspacePath || "d:\\profile";
  let text = (msg.text || msg.caption || "").trim();
  let attachmentPath = null;

  try {
    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      const bestPhoto = msg.photo[msg.photo.length - 1];
      attachmentPath = await downloadTelegramFile(cfg.botToken, bestPhoto.file_id, ".jpg");
      if (!text) text = "افحص هذه الصورة المرفقة واشرح المطلوب أو أصلح المشكلة الظاهرة فيها.";
    } else if (msg.document?.file_id) {
      attachmentPath = await downloadTelegramFile(cfg.botToken, msg.document.file_id, "");
      if (!text) text = "راجع الملف المرفق وحدد المطلوب تنفيذه في المشروع.";
    }
  } catch (err) {
    await sendText(cfg.botToken, chatId, `⚠️ تعذر تحميل المرفق: <code>${escapeHtml(err?.message || err)}</code>`);
    return;
  }

  if (!text) return;

  const buttonAliases = {
    "🎛 لوحة التحكم": "/panel",
    "📊 حالة المشروع": "/status",
    "📜 آخر شغل IDE": "/last",
    "🆕 محادثة جديدة": "/new",
  };
  if (buttonAliases[text]) text = buttonAliases[text];

  const [cmdRaw, ...rest] = text.split(/\s+/);
  const cmd = cmdRaw.toLowerCase().split("@")[0];
  const restText = rest.join(" ").trim();

  if (cmd === "/start" || cmd === "/help" || cmd === "/panel") {
    await sendText(cfg.botToken, chatId, getPanelText(cfg, state), {
      reply_markup: getPanelInlineKeyboard(state),
    });
    if (cmd === "/start") {
      await sendText(cfg.botToken, chatId, "👇 أزرار التحكم السريعة مفعّلة بالأسفل:", {
        reply_markup: getPersistentKeyboard(),
      });
    }
    return;
  }

  if (cmd === "/status" || cmd === "/git") {
    await sendText(cfg.botToken, chatId, getGitStatusText(cwd));
    return;
  }

  if (cmd === "/last") {
    const ideCtx = readLatestIdeContext(2200);
    if (!ideCtx) {
      await sendText(cfg.botToken, chatId, "ℹ️ لا توجد محادثة حديثة مقروءة من الـ IDE حالياً.");
    } else {
      const reply = [
        `📜 <b>آخر شغل من Antigravity IDE</b> (<code>${escapeHtml(ideCtx.ideConvId.slice(0, 8))}</code>)`,
        `\n<b>الطلب:</b> ${escapeHtml(ideCtx.lastUser)}`,
        `\n<b>الملخص:</b>\n${markdownToTelegramHtml(ideCtx.lastReply)}`,
      ].join("\n");
      await sendText(cfg.botToken, chatId, reply);
    }
    return;
  }

  if (cmd === "/mode") {
    if (restText === "plan" || restText === "accept-edits") {
      state.mode = restText;
      saveState(state);
      void ensureWarmWorker(cfg, state);
    }
    await sendText(cfg.botToken, chatId, getPanelText(cfg, state), {
      reply_markup: getPanelInlineKeyboard(state),
    });
    return;
  }

  if (cmd === "/model") {
    await sendText(cfg.botToken, chatId, `🧠 <b>اختر الموديل المفضل:</b>`, {
      reply_markup: getModelsInlineKeyboard(state.model),
    });
    return;
  }

  if (cmd === "/run") {
    if (!restText) {
      await sendText(cfg.botToken, chatId, "اكتب الأمر بعد <code>/run</code> مثل: <code>/run git log -n 3</code>");
      return;
    }
    await sendText(cfg.botToken, chatId, runDirectShell(cwd, restText));
    return;
  }

  if (cmd === "/stop") {
    taskQueue.length = 0;
    if (worker.currentTurn || worker.child) {
      killWorkerProcess();
      void ensureWarmWorker(cfg, state);
      await sendText(cfg.botToken, chatId, "🛑 تم إيقاف المهمة الحالية وتجهيز جلسة نظيفة.");
    } else {
      await sendText(cfg.botToken, chatId, "ℹ️ لا توجد مهمة قيد التشغيل حالياً.");
    }
    return;
  }

  if (cmd === "/new") {
    state.conversationId = null;
    saveState(state);
    killWorkerProcess();
    void ensureWarmWorker(cfg, state);
    if (!restText) {
      await sendText(cfg.botToken, chatId, "🆕 تم تصفير الجلسة وجاري تجهيزها للرد السريع.");
      return;
    }
    taskQueue.push({ chatId, prompt: restText, attachmentPath });
    void drainQueue(cfg, state);
    return;
  }

  if (isProcessing || taskQueue.length > 0) {
    await sendText(
      cfg.botToken,
      chatId,
      `📥 تم وضع طلبك في الدور (رقم ${taskQueue.length + 1}) وسأبدأ فيه فور انتهاء المهمة الحالية.`
    );
  }

  taskQueue.push({ chatId, prompt: text, attachmentPath });
  void drainQueue(cfg, state);
}

async function registerBotCommands(botToken) {
  try {
    await tgApi(botToken, "setMyCommands", {
      commands: [
        { command: "panel", description: "لوحة تحكم Antigravity" },
        { command: "status", description: "حالة المشروع و Git" },
        { command: "last", description: "آخر شغل تم في الـ IDE" },
        { command: "mode", description: "تبديل وضع التنفيذ (تنفيذ / تخطيط)" },
        { command: "model", description: "تغيير الموديل" },
        { command: "run", description: "تشغيل أمر سريع في المشروع" },
        { command: "new", description: "بدء محادثة جديدة" },
        { command: "stop", description: "إيقاف المهمة الجارية" },
      ],
    });
  } catch (err) {
    log(`setMyCommands warning: ${err?.message || err}`);
  }
}

async function pollLoop() {
  const cfg = loadConfig();
  const state = loadState();
  acquireLock();

  const cleanup = () => {
    killWorkerProcess();
    releaseLock();
    process.exit(0);
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  await registerBotCommands(cfg.botToken);
  log(`Bridge started for @${cfg.botUsername || "DrMahmoud_Dev_bot"} (workspace=${cfg.workspacePath})`);

  // Pre-warm agy worker immediately in background so first user message answers fast!
  void ensureWarmWorker(cfg, state);

  let backoffMs = 2000;
  while (true) {
    try {
      const updates = await tgApi(
        cfg.botToken,
        "getUpdates",
        {
          offset: state.offset || 0,
          timeout: 25,
          allowed_updates: ["message", "callback_query"],
        },
        35000
      );
      backoffMs = 2000;

      for (const upd of updates) {
        state.offset = upd.update_id + 1;
        saveState(state);
        if (upd.callback_query) {
          await handleCallbackQuery(cfg, state, upd.callback_query);
        } else if (upd.message) {
          await handleIncomingMessage(cfg, state, upd.message);
        }
      }
    } catch (err) {
      log(`Polling error: ${err?.message || err}`);
      await new Promise((r) => setTimeout(r, backoffMs));
      backoffMs = Math.min(backoffMs * 2, 30000);
    }
  }
}

pollLoop().catch((err) => {
  log(`Fatal error: ${err?.message || err}`);
  killWorkerProcess();
  releaseLock();
  process.exit(1);
});
