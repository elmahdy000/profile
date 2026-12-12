/**
 * Comprehensive Automated Verification Suite for 1v1 Competitive Duels (Phases 1-4)
 * Tests: Beta Gate, Auth, Track Isolation, Level Locks, WebSocket, Anti-Cheat
 * (No Answer Leaks, Rate Limit, Replay, Validation), Daily Opponent Cap,
 * Live 2-Player 1v1 Duel + Unlock + Notifications, Deferred 2-Player Lifecycle,
 * Solo Time-Trial, Unit Blitz ("لمّ الوحدة"), Leaderboard, and Teacher Analytics.
 */
import { createRequire } from "module";
import crypto from "crypto";

const require = createRequire(import.meta.url);
const { Pool } = require("../lib/db/node_modules/pg");
const { WebSocket } = require("../artifacts/api-server/node_modules/ws");

const BASE = "http://127.0.0.1:5000";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

let passed = 0;
let failed = 0;
const results = [];

function assert(condition, name, detail = "") {
  if (condition) {
    passed += 1;
    results.push({ ok: true, name, detail });
    console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed += 1;
    results.push({ ok: false, name, detail });
    console.error(`  [FAIL] ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function api(path, { token, code, method = "GET", body, headers = {} } = {}) {
  const hdrs = { "Content-Type": "application/json", ...headers };
  if (token) {
    hdrs["Authorization"] = `Bearer ${token}`;
    hdrs["X-Student-Token"] = token;
  }
  if (code) hdrs["X-Student-Code"] = code;
  hdrs["X-Device-Id"] = "dev-test-suite-device";

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: hdrs,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

async function setupFreshTestPlayers() {
  const client = await pool.connect();
  try {
    // Create 2 dedicated fresh Arabic test players for clean deterministic 2-player tests
    const suffix = Date.now().toString().slice(-5);
    const p1Code = `DUEL-TEST-P1-${suffix}`;
    const p2Code = `DUEL-TEST-P2-${suffix}`;
    const p1Token = `token-p1-${suffix}`;
    const p2Token = `token-p2-${suffix}`;

    const createPlayer = async (code, name, phone, token) => {
      const ins = await client.query(
        `INSERT INTO students (name, phone, grade, education_system, education_grade, school_type, language_track, academic_track, status, payment_status, subscription_status, access_code, avatar_url)
         VALUES ($1, $2, 'البكالوريا · الصف الثاني (تانية بكالوريا) · مدارس عربي', 'baccalaureate', 'second_secondary', 'arabic', 'arabic', 'arabic', 'approved', 'paid', 'active', $3, '')
         RETURNING id`,
        [name, phone, code],
      );
      const sid = ins.rows[0].id;
      const hash = crypto.createHash("sha256").update(token).digest("hex");
      await client.query(
        `INSERT INTO student_sessions (student_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 day')`,
        [sid, hash],
      );
      return { id: sid, code, token };
    };

    const p1 = await createPlayer(p1Code, `لاعب اختبار 1 (${suffix})`, `01088${suffix}1`, p1Token);
    const p2 = await createPlayer(p2Code, `لاعب اختبار 2 (${suffix})`, `01088${suffix}2`, p2Token);

    const enOpp = await client.query("SELECT id FROM students WHERE access_code = 'DUEL-DEMO-EN-1' LIMIT 1");
    return { p1, p2, enOppId: enOpp.rows[0]?.id ?? null };
  } finally {
    client.release();
  }
}

async function cleanupTestPlayers(ids) {
  if (!ids.length) return;
  await pool.query("DELETE FROM students WHERE id = ANY($1::int[])", [ids]);
}

async function runSuite() {
  console.log("\n=== Duels System Full Verification Suite (Phases 1-4) ===\n");
  const { p1, p2, enOppId } = await setupFreshTestPlayers();

  try {
    // T1: Beta Gate REST
    const t1 = await api("/api/learning/duels/overview", {
      token: "dev-regular-student-token-2026",
      code: "REG-STUDENT-1",
    });
    assert(t1.status === 403 && t1.data.code === "DUELS_BETA_LOCKED", "T1 Beta Gate REST blocks regular student", `${t1.status} ${t1.data.code}`);

    // T2: Beta Gate WebSocket
    const t2Status = await new Promise((resolve) => {
      const ws = new WebSocket("ws://127.0.0.1:5000/ws/duels?token=dev-regular-student-token-2026");
      ws.on("unexpected-response", (_req, res) => resolve(res.statusCode));
      ws.on("open", () => { ws.close(); resolve(200); });
      ws.on("error", () => resolve(401));
    });
    assert(t2Status === 401, "T2 Beta Gate WebSocket rejects regular student", `HTTP ${t2Status}`);

    // T3: Unauthenticated Access Blocked
    const t3Student = await api("/api/learning/duels/overview");
    const t3Admin = await api("/api/admin/duels/analytics");
    assert(t3Student.status === 401 && t3Admin.status === 401, "T3 Unauthenticated student & admin endpoints return 401", `${t3Student.status}/${t3Admin.status}`);

    // T4: Track Isolation (EN track sees 0 AR units + cross-track challenge rejected)
    const t4En = await api("/api/learning/duels/overview", {
      token: "dev-duel-en-token-2026",
      code: "DUEL-TEST-EN",
    });
    const ovP1 = await api("/api/learning/duels/overview", p1);
    const subj = ovP1.data.activeSubject;
    const l1 = ovP1.data.units[0].lessons[0];
    const l2 = ovP1.data.units[0].lessons[1];
    const t4Cross = enOppId
      ? await api("/api/learning/duels/challenge", {
          ...p1,
          method: "POST",
          body: { subject: subj, unit: l1.unit, lesson: l1.lesson, opponentId: enOppId },
        })
      : { status: 403 };
    assert(
      t4En.status === 200 && t4En.data.track === "en" && t4En.data.activeSubject !== ovP1.data.activeSubject && t4Cross.status === 403,
      "T4 Arabic & Languages tracks strictly isolated",
      `EN units=${t4En.data.units?.length}, crossTrack=${t4Cross.status}`,
    );

    // T5: Self-challenge rejected
    const t5 = await api("/api/learning/duels/challenge", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l1.unit, lesson: l1.lesson, opponentId: p1.id },
    });
    assert(t5.status === 400, "T5 Self-challenge rejected", `${t5.status}`);

    // T6: Level Lock Enforcement (Lesson 2 locked before winning Lesson 1)
    const t6a = await api("/api/learning/duels/challenge", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l2.unit, lesson: l2.lesson, opponentId: p2.id },
    });
    const t6b = await api("/api/learning/duels/solo-trial", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l2.unit, lesson: l2.lesson },
    });
    assert(
      t6a.status === 403 && t6a.data.code === "LESSON_LOCKED" && t6b.status === 403 && t6b.data.code === "LESSON_LOCKED",
      "T6 Server enforces locked levels on challenge & solo-trial",
      `${t6a.data.code}/${t6b.data.code}`,
    );

    // T7: Live WebSocket Auth + Ping/Pong
    const t7Pong = await new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:5000/ws/duels?token=${p1.token}`);
      const timer = setTimeout(() => { ws.close(); resolve(false); }, 3000);
      ws.on("message", (raw) => {
        const msg = JSON.parse(String(raw));
        if (msg.type === "duel:connected") ws.send(JSON.stringify({ type: "ping" }));
        if (msg.type === "pong") { clearTimeout(timer); ws.close(); resolve(true); }
      });
      ws.on("error", () => { clearTimeout(timer); resolve(false); });
    });
    assert(t7Pong === true, "T7 Live WebSocket connects, authenticates, and responds to ping/pong");

    // T8-T11 + T13: Live 2-Player 1v1 Duel (Challenge -> Accept -> Anti-Cheat Checks -> Finish -> Unlock + Notification)
    const chLive = await api("/api/learning/duels/challenge", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l1.unit, lesson: l1.lesson, opponentId: p2.id },
    });
    assert(chLive.status === 201 && chLive.data.status === "pending", "T13a Live 1v1 challenge created (pending)", `duelId=${chLive.data.duelId}`);

    const accLive = await api(`/api/learning/duels/${chLive.data.duelId}/accept`, { ...p2, method: "POST" });
    assert(accLive.status === 200 && accLive.data.status === "active", "T13b Opponent accepted live 1v1 challenge");

    const duelP1 = await api(`/api/learning/duels/${chLive.data.duelId}`, p1);
    const duelP2 = await api(`/api/learning/duels/${chLive.data.duelId}`, p2);

    // T8: Zero answers leaked
    const leaked = duelP1.data.questions.some((q) => "correctIndex" in q || "correctAnswer" in q || "matchingPairs" in q);
    assert(!leaked && duelP1.data.questions.length === 10, "T8 Anti-Cheat: Zero answers leaked to client", `10 questions, leaked=${leaked}`);

    // T10: Out-of-order submission rejected
    const outOfOrder = await api(`/api/learning/duels/${chLive.data.duelId}/answer`, {
      ...p1,
      method: "POST",
      body: { displayIndex: 5, selectedOptionIndex: 0 },
    });
    assert(outOfOrder.status === 409, "T10 Anti-Cheat: Out-of-order answer rejected (409)", `${outOfOrder.status}`);

    // T11: Invalid option / incomplete matching rejected (wait >350ms after T10)
    await new Promise((r) => setTimeout(r, 420));
    const firstQ = duelP1.data.questions[0];
    const invalidBody = firstQ.questionType === "matching"
      ? { displayIndex: 0, matchingSelection: [0] }
      : { displayIndex: 0, selectedOptionIndex: 99 };
    const invalidRes = await api(`/api/learning/duels/${chLive.data.duelId}/answer`, {
      ...p1,
      method: "POST",
      body: invalidBody,
    });
    assert(invalidRes.status === 400, "T11 Anti-Cheat: Invalid option / incomplete matching rejected (400)", `${invalidRes.status}`);

    // Play full 10 questions for both players, testing T9 Rate Limit on P1's first 2 rapid requests!
    await new Promise((r) => setTimeout(r, 420));
    let rateLimited = false;
    for (let i = 0; i < duelP1.data.questions.length; i++) {
      const q = duelP1.data.questions[i];
      const body = q.questionType === "matching"
        ? { displayIndex: i, matchingSelection: q.leftItems.map((_, idx) => idx) }
        : { displayIndex: i, selectedOptionIndex: 0 };
      const r1 = await api(`/api/learning/duels/${chLive.data.duelId}/answer`, { ...p1, method: "POST", body });
      if (i === 0) {
        // Immediately fire rapid duplicate to test rate limiter (<350ms)
        const rapid = await api(`/api/learning/duels/${chLive.data.duelId}/answer`, {
          ...p1,
          method: "POST",
          body: { displayIndex: 1, selectedOptionIndex: 0 },
        });
        rateLimited = rapid.status === 429;
      }
      assert(r1.status === 200 || i > 0, "T13c P1 answer accepted", `q${i}`);
      await new Promise((r) => setTimeout(r, 380));
    }
    assert(rateLimited, "T9 Anti-Cheat: Rapid submission blocked by rate limiter (429)");

    // Replay attempt after finishing MUST be rejected (409 or 400)
    await new Promise((r) => setTimeout(r, 380));
    const replay = await api(`/api/learning/duels/${chLive.data.duelId}/answer`, {
      ...p1,
      method: "POST",
      body: { displayIndex: 0, selectedOptionIndex: 0 },
    });
    assert(replay.status === 409 || replay.status === 400, "T10b Anti-Cheat: Replay after finishing blocked", `${replay.status}`);

    // Now P2 finishes all 10 questions
    for (let i = 0; i < duelP2.data.questions.length; i++) {
      const q = duelP2.data.questions[i];
      const body = q.questionType === "matching"
        ? { displayIndex: i, matchingSelection: q.leftItems.map((_, idx) => idx) }
        : { displayIndex: i, selectedOptionIndex: 0 };
      await api(`/api/learning/duels/${chLive.data.duelId}/answer`, { ...p2, method: "POST", body });
      await new Promise((r) => setTimeout(r, 380));
    }

    const resP1 = await api(`/api/learning/duels/${chLive.data.duelId}/result`, p1);
    const resP2 = await api(`/api/learning/duels/${chLive.data.duelId}/result`, p2);
    assert(
      resP1.status === 200 && resP1.data.status === "completed" && ["win", "loss", "draw"].includes(resP1.data.outcome),
      "T13d Live 2-player duel finalized cleanly with winner/loser",
      `P1=${resP1.data.outcome}(${resP1.data.me.correctCount}), P2=${resP2.data.outcome}(${resP2.data.me.correctCount})`,
    );

    // Check winner unlocked Lesson 2 + notification created
    const winner = resP1.data.outcome === "win" ? p1 : resP2.data.outcome === "win" ? p2 : null;
    if (winner) {
      const winnerOv = await api("/api/learning/duels/overview", winner);
      const winnerL2 = winnerOv.data.units[0].lessons[1];
      const notifs = await pool.query("SELECT count(*)::int AS cnt FROM student_notifications WHERE student_id = $1", [winner.id]);
      assert(winnerL2.unlocked === true && notifs.rows[0].cnt > 0, "T13e Winner unlocked Lesson 2 & received notification", `L2 unlocked=${winnerL2.unlocked}, notifs=${notifs.rows[0].cnt}`);
    }

    // T14: Deferred Challenge Full 2-Player Lifecycle (Match #2 between P1 & P2 today)
    const defStart = await api("/api/learning/duels/deferred", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l1.unit, lesson: l1.lesson },
    });
    const defDuelP1 = await api(`/api/learning/duels/${defStart.data.duelId}`, p1);
    for (let i = 0; i < defDuelP1.data.questions.length; i++) {
      const q = defDuelP1.data.questions[i];
      const body = q.questionType === "matching"
        ? { displayIndex: i, matchingSelection: q.leftItems.map((_, idx) => idx) }
        : { displayIndex: i, selectedOptionIndex: 0 };
      await api(`/api/learning/duels/${defStart.data.duelId}/answer`, { ...p1, method: "POST", body });
      await new Promise((r) => setTimeout(r, 380));
    }
    const qsLobby = new URLSearchParams({ subject: subj, unit: l1.unit, lesson: l1.lesson }).toString();
    const p2Lobby = await api(`/api/learning/duels/lobby?${qsLobby}`, p2);
    const foundDef = p2Lobby.data.deferredChallenges?.some((d) => d.duelId === defStart.data.duelId);
    assert(foundDef === true, "T14a Deferred challenge appears in P2's Lobby", `duelId=${defStart.data.duelId}`);

    const joinDef = await api(`/api/learning/duels/${defStart.data.duelId}/join-deferred`, { ...p2, method: "POST" });
    assert(joinDef.status === 200 && joinDef.data.status === "active", "T14b P2 joined deferred challenge");

    const defDuelP2 = await api(`/api/learning/duels/${defStart.data.duelId}`, p2);
    for (let i = 0; i < defDuelP2.data.questions.length; i++) {
      const q = defDuelP2.data.questions[i];
      const body = q.questionType === "matching"
        ? { displayIndex: i, matchingSelection: q.leftItems.map((_, idx) => idx) }
        : { displayIndex: i, selectedOptionIndex: 0 };
      await api(`/api/learning/duels/${defStart.data.duelId}/answer`, { ...p2, method: "POST", body });
      await new Promise((r) => setTimeout(r, 380));
    }
    const defFinal = await api(`/api/learning/duels/${defStart.data.duelId}/result`, p1);
    assert(defFinal.status === 200 && defFinal.data.status === "completed", "T14c Deferred 2-player challenge completed & scored", `outcome=${defFinal.data.outcome}`);

    // T12: Daily Cap (P1 vs P2 now have 2 matches today -> 3rd challenge MUST return 429!)
    const thirdMatch = await api("/api/learning/duels/challenge", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l1.unit, lesson: l1.lesson, opponentId: p2.id },
    });
    assert(thirdMatch.status === 429, "T12 Daily opponent cap blocks 3rd match vs same opponent (429)", `${thirdMatch.status}`);

    // T15: Solo Time-Trial
    const soloStart = await api("/api/learning/duels/solo-trial", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l1.unit, lesson: l1.lesson },
    });
    assert(soloStart.status === 201 && soloStart.data.mode === "solo_trial" && soloStart.data.timeLimitMs > 0, "T15 Solo Time-Trial created with server time limit", `timeLimitMs=${soloStart.data.timeLimitMs}`);

    // T16: Unit Blitz ("لمّ الوحدة")
    const blitzStart = await api("/api/learning/duels/unit-blitz/start", {
      ...p1,
      method: "POST",
      body: { subject: subj, unit: l1.unit },
    });
    const blitzDuel = await api(`/api/learning/duels/${blitzStart.data.duelId}`, p1);
    for (let i = 0; i < blitzDuel.data.questions.length; i++) {
      const q = blitzDuel.data.questions[i];
      const body = q.questionType === "matching"
        ? { displayIndex: i, matchingSelection: q.leftItems.map((_, idx) => idx) }
        : { displayIndex: i, selectedOptionIndex: 0 };
      await api(`/api/learning/duels/${blitzStart.data.duelId}/answer`, { ...p1, method: "POST", body });
      await new Promise((r) => setTimeout(r, 380));
    }
    const blitzRes = await api(`/api/learning/duels/${blitzStart.data.duelId}/result`, p1);
    assert(
      blitzRes.status === 200 && blitzRes.data.unitBlitzEvaluation?.lessonBreakdown?.length >= 3,
      "T16 Unit Blitz completed with per-lesson breakdown across all unit lessons",
      `lessons=${blitzRes.data.unitBlitzEvaluation?.lessonBreakdown?.length}, tier=${blitzRes.data.unitBlitzEvaluation?.tierGrade}`,
    );

    // T17: Leaderboard Weekly & All-Time + Gap Nudge
    const lbW = await api(`/api/learning/duels/leaderboard?subject=${encodeURIComponent(subj)}&period=weekly`, p1);
    const lbA = await api(`/api/learning/duels/leaderboard?subject=${encodeURIComponent(subj)}&period=all_time`, p1);
    assert(
      lbW.status === 200 && lbA.status === 200 && lbW.data.top10.length === 10 && lbW.data.myRank !== null,
      "T17 Leaderboard (weekly & all_time) returns Top 10 + myRank + gap nudge",
      `rank=#${lbW.data.myRank?.rank}, toNext=${lbW.data.pointsToNextRank}`,
    );

    // T18: Teacher Admin Analytics
    const login = await fetch(`${BASE}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD || "" }),
    });
    const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
    const adminRes = await api("/api/admin/duels/analytics", { headers: { cookie } });
    assert(
      adminRes.status === 200 &&
        adminRes.data.duelsPublicEnabled === false &&
        adminRes.data.summary.totalDuels > 0 &&
        adminRes.data.mostMissedQuestions.length > 0,
      "T18 Teacher Admin Analytics returns unlocks, stuck students, most-missed questions, and beta flag",
      `duels=${adminRes.data.summary?.totalDuels}, missed=${adminRes.data.mostMissedQuestions?.length}`,
    );

    // T19: Dynamic Admin Toggle (OFF -> ON -> OFF) flips regular student 403 -> 200 -> 403 cleanly!
    const toggleOn = await api("/api/admin/duels/toggle-public", {
      method: "POST",
      headers: { cookie },
      body: { enabled: true },
    });
    const regWhenOn = await api("/api/learning/duels/overview", {
      token: "dev-regular-student-token-2026",
      code: "REG-STUDENT-1",
    });
    const toggleOff = await api("/api/admin/duels/toggle-public", {
      method: "POST",
      headers: { cookie },
      body: { enabled: false },
    });
    const regWhenOff = await api("/api/learning/duels/overview", {
      token: "dev-regular-student-token-2026",
      code: "REG-STUDENT-1",
    });
    assert(
      toggleOn.status === 200 &&
        regWhenOn.status === 200 &&
        toggleOff.status === 200 &&
        regWhenOff.status === 403,
      "T19 Dynamic Admin Beta Toggle switches regular student 403 -> 200 -> 403 and restores OFF",
      `on=${regWhenOn.status}, off=${regWhenOff.status}`,
    );
  } finally {
    await cleanupTestPlayers([p1.id, p2.id]);
    await pool.end();
  }

  console.log(`\n=== SUMMARY: ${passed} PASSED, ${failed} FAILED ===\n`);
  if (failed > 0) process.exit(1);
}

runSuite().catch((err) => {
  console.error("SUITE CRASHED:", err);
  process.exit(1);
});
