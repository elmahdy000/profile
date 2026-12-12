/**
 * Dev/Test Seed Script for 1v1 Competitive Duels (Phase 1)
 * - Idempotent: never modifies or deletes any existing student or question_bank row.
 * - Seeds test students (Arabic track + Languages track), waiting opponents in duel_queue,
 *   leaderboard profiles (13 students so rank > 10 is testable), and dev questions ONLY if
 *   question_bank is empty locally.
 */
import { createRequire } from "module";
import crypto from "crypto";

const require = createRequire(import.meta.url);
const { Pool } = require("../lib/db/node_modules/pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SUBJECT_AR = "البرمجة والذكاء الاصطناعي";
const STAGE_AR = "الصف الأول الثانوي - بكالوريا عربي";

async function seed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Seed question_bank ONLY if local DB has 0 questions (never touch existing curriculum!)
    const qbCount = await client.query("SELECT count(*)::int AS cnt FROM question_bank");
    if (qbCount.rows[0].cnt === 0) {
      const sampleQuestions = [
        // Unit 1 - Lesson 1 (10 questions: 5 MCQ, 3 True/False, 2 Matching)
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "mcq",
            prompt: "أي من الأنواع التالية يُستخدم لتخزين الأعداد الصحيحة في بايثون؟",
            options: ["int", "str", "bool", "float"],
            correctIndex: 0,
            explanation: "النوع int (Integer) مخصص لتخزين الأعداد الصحيحة بدون كسور عشرية.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "mcq",
            prompt: "ما ناتج تنفيذ الدالة type('42') في لغة بايثون؟",
            options: ["str", "int", "float", "list"],
            correctIndex: 0,
            explanation: "لأن الرقم محاط بعلامتي تنصيص فإنه يُعامل كنص (String).",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "mcq",
            prompt: "أي اسم متغير من الأسماء التالية يُعد صحيحًا في بايثون؟",
            options: ["student_score", "2nd_name", "student-name", "class"],
            correctIndex: 0,
            explanation: "اسم المتغير لا يبدأ برقم ولا يحتوي على شرطة (-) ولا يكون كلمة محجوزة.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "mcq",
            prompt: "أي دالة تُستخدم لتحويل نص رقمي مثل '15' إلى عدد صحيح؟",
            options: ["int()", "str()", "len()", "input()"],
            correctIndex: 0,
            explanation: "الدالة int() تحوّل السلسلة النصية الرقمية إلى عدد صحيح.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "mcq",
            prompt: "ما نوع البيانات الناتج عن التعبير المنطقي (10 > 5)؟",
            options: ["bool", "int", "str", "None"],
            correctIndex: 0,
            explanation: "عمليات المقارنة ترجع دائمًا قيمة منطقية True أو False من النوع bool.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "true_false",
            prompt: "يمكن أن يبدأ اسم المتغير في بايثون بشرطة سفلية (_) مثل _total.",
            options: ["صح", "خطأ"],
            correctIndex: 0,
            explanation: "نعم، يُسمح ببدء اسم المتغير بحرف أو شرطة سفلية (_).",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "true_false",
            prompt: "الدالة input() في بايثون ترجع دائمًا عددًا صحيحًا (int) بشكل افتراضي.",
            options: ["صح", "خطأ"],
            correctIndex: 1,
            explanation: "خطأ؛ الدالة input() ترجع دائمًا نصًا (str) ويجب تحويله عند الحاجة.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "true_false",
            prompt: "لغة بايثون حساسة لحالة الأحرف، أي أن Age يختلف عن age.",
            options: ["صح", "خطأ"],
            correctIndex: 0,
            explanation: "بايثون لغة Case-Sensitive فتفرق بين الأحرف الكبيرة والصغيرة.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "matching",
            prompt: "وصّل كل نوع بيانات في القائمة (أ) بالمثال المناسب له في القائمة (ب):",
            options: [],
            correctIndex: 0,
            matchingPairs: [
              { left: "int", right: "25" },
              { left: "float", right: "3.14" },
              { left: "bool", right: "True" },
              { left: "str", right: "'مرحبا'" },
            ],
            explanation: "int للأعداد الصحيحة، float للعشرية، bool للمنطقية، وstr للنصوص.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الأول: المتغيرات وأنواع البيانات",
          question: {
            questionType: "matching",
            prompt: "وصّل كل دالة أساسية في القائمة (أ) بوظيفتها في القائمة (ب):",
            options: [],
            correctIndex: 0,
            matchingPairs: [
              { left: "print()", right: "طباعة المخرجات" },
              { left: "input()", right: "قراءة إدخال المستخدم" },
              { left: "type()", right: "معرفة نوع المتغير" },
            ],
            explanation: "print للطباعة، input للإدخال، وtype لمعرفة نوع البيانات.",
          },
        },
        // Unit 1 - Lesson 2 (4 questions to verify multi-lesson map & unlocking)
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الثاني: الجمل الشرطية if",
          question: {
            questionType: "mcq",
            prompt: "أي كلمة مفتاحية تُستخدم لاختبار شرط بديل بعد if في بايثون؟",
            options: ["elif", "elseif", "otherwise", "switch"],
            correctIndex: 0,
            explanation: "في بايثون نستخدم elif كاختصار لـ else if.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الثاني: الجمل الشرطية if",
          question: {
            questionType: "true_false",
            prompt: "المسافات البادئة (Indentation) إجبارية لتحديد جسم جملة if في بايثون.",
            options: ["صح", "خطأ"],
            correctIndex: 0,
            explanation: "تعتمد بايثون على المسافات البادئة لتحديد الكتل البرمجية.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الثاني: الجمل الشرطية if",
          question: {
            questionType: "mcq",
            prompt: "ما الرمز المستخدم للمقارنة بين قيمتين للتحقق من التساوي؟",
            options: ["==", "=", "!=", ":="],
            correctIndex: 0,
            explanation: "== للمقارنة بينما = للتعيين (Assignment).",
          },
        },
        // Unit 1 - Lesson 3
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الثالث: الحلقات التكرارية Loops",
          question: {
            questionType: "mcq",
            prompt: "أي حلقة تُستخدم عادةً عند معرفة عدد مرات التكرار مسبقًا؟",
            options: ["for", "if", "def", "try"],
            correctIndex: 0,
            explanation: "حلقة for مع range() مثالية للتكرار بعدد معروف.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الثالث: الحلقات التكرارية Loops",
          question: {
            questionType: "true_false",
            prompt: "الأمر break يُستخدم للخروج الفوري من الحلقة التكرارية.",
            options: ["صح", "خطأ"],
            correctIndex: 0,
            explanation: "break يوقف تنفيذ الحلقة فورًا وينتقل لما بعدها.",
          },
        },
        {
          unit: "الوحدة الأولى: أساسيات البرمجة",
          lesson: "الدرس الثالث: الحلقات التكرارية Loops",
          question: {
            questionType: "mcq",
            prompt: "كم مرة تعمل الحلقة for i in range(5): ؟",
            options: ["5 مرات", "4 مرات", "6 مرات", "مرة واحدة"],
            correctIndex: 0,
            explanation: "range(5) تولّد الأرقام من 0 إلى 4 أي 5 تكرارات.",
          },
        },
        // Unit 2 - Lesson 1
        {
          unit: "الوحدة الثانية: الذكاء الاصطناعي والبيانات",
          lesson: "الدرس الأول: مقدمة في الذكاء الاصطناعي",
          question: {
            questionType: "mcq",
            prompt: "ما الفرع الذي يمكّن الحاسوب من التعلم من البيانات دون برمجة صريحة لكل قاعدة؟",
            options: ["تعلم الآلة (Machine Learning)", "تنسيق النصوص", "تخزين الملفات", "ضغط الصور"],
            correctIndex: 0,
            explanation: "تعلم الآلة هو فرع الذكاء الاصطناعي المعني بالتعلم من الأنماط في البيانات.",
          },
        },
        {
          unit: "الوحدة الثانية: الذكاء الاصطناعي والبيانات",
          lesson: "الدرس الأول: مقدمة في الذكاء الاصطناعي",
          question: {
            questionType: "true_false",
            prompt: "جودة البيانات تؤثر بشكل مباشر على دقة نماذج الذكاء الاصطناعي.",
            options: ["صح", "خطأ"],
            correctIndex: 0,
            explanation: "البيانات النظيفة والتمثيلية أساسية لدقة أي نموذج ذكاء اصطناعي.",
          },
        },
        {
          unit: "الوحدة الثانية: الذكاء الاصطناعي والبيانات",
          lesson: "الدرس الأول: مقدمة في الذكاء الاصطناعي",
          question: {
            questionType: "mcq",
            prompt: "أي مما يلي يُعد مثالًا على تطبيقات الذكاء الاصطناعي اليومية؟",
            options: ["أنظمة التوصية والترجمة الفورية", "الآلة الحاسبة البسيطة فقط", "المفكرة الورقية", "المصباح اليدوي"],
            correctIndex: 0,
            explanation: "الترجمة الآلية وأنظمة التوصية تعتمد على نماذج ذكاء اصطناعي.",
          },
        },
      ];

      for (const item of sampleQuestions) {
        await client.query(
          `INSERT INTO question_bank (subject, stage, stages, category, unit, lesson, difficulty, points, question)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, 'medium', 1, $7::jsonb)`,
          [
            SUBJECT_AR,
            STAGE_AR,
            JSON.stringify([STAGE_AR]),
            STAGE_AR,
            item.unit,
            item.lesson,
            JSON.stringify(item.question),
          ],
        );
      }
      console.log(`Seeded ${sampleQuestions.length} dev questions into empty local question_bank.`);
    } else {
      console.log(`question_bank already has ${qbCount.rows[0].cnt} rows — untouched.`);
    }

    // 2. Seed Primary Test Student + 12 Demo Opponents/Leaderboard Students (idempotent by access_code)
    const testStudents = [
      { code: "DUEL-TEST-AR", name: "أحمد محمود (حساب اختبار)", phone: "01099990001", pts: 120, wk: 95, wins: 2, streak: 3 },
      { code: "DUEL-DEMO-1", name: "يوسف طارق", phone: "01099990002", pts: 640, wk: 280, wins: 9, streak: 6 },
      { code: "DUEL-DEMO-2", name: "سارة خالد", phone: "01099990003", pts: 590, wk: 245, wins: 8, streak: 5 },
      { code: "DUEL-DEMO-3", name: "عمر حسن", phone: "01099990004", pts: 520, wk: 210, wins: 7, streak: 4 },
      { code: "DUEL-DEMO-4", name: "مريم أشرف", phone: "01099990005", pts: 480, wk: 195, wins: 6, streak: 4 },
      { code: "DUEL-DEMO-5", name: "كريم وليد", phone: "01099990006", pts: 430, wk: 180, wins: 6, streak: 3 },
      { code: "DUEL-DEMO-6", name: "نور محمد", phone: "01099990007", pts: 390, wk: 165, wins: 5, streak: 2 },
      { code: "DUEL-DEMO-7", name: "زياد سامح", phone: "01099990008", pts: 350, wk: 150, wins: 5, streak: 2 },
      { code: "DUEL-DEMO-8", name: "حبيبة أيمن", phone: "01099990009", pts: 310, wk: 140, wins: 4, streak: 2 },
      { code: "DUEL-DEMO-9", name: "آدم مصطفى", phone: "01099990010", pts: 270, wk: 130, wins: 4, streak: 1 },
      { code: "DUEL-DEMO-10", name: "جنى إبراهيم", phone: "01099990011", pts: 240, wk: 115, wins: 3, streak: 1 },
      { code: "DUEL-DEMO-11", name: "بلال عمرو", phone: "01099990012", pts: 200, wk: 105, wins: 3, streak: 1 },
    ];

    const now = new Date();
    const weekKey = (() => {
      const cairoDay = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now);
      const [y, m, d] = cairoDay.split("-").map(Number);
      const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
      const dayNum = utc.getUTCDay() || 7;
      utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
      return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
    })();

    const studentIds = new Map();
    for (const s of testStudents) {
      const existing = await client.query("SELECT id FROM students WHERE access_code = $1 LIMIT 1", [s.code]);
      let sid;
      if (existing.rows.length > 0) {
        sid = existing.rows[0].id;
      } else {
        const ins = await client.query(
          `INSERT INTO students (name, phone, grade, education_system, education_grade, school_type, language_track, academic_track, status, payment_status, subscription_status, access_code, avatar_url)
           VALUES ($1, $2, $3, 'baccalaureate', 'first_secondary', 'arabic', 'arabic', 'arabic', 'approved', 'paid', 'active', $4, '')
           RETURNING id`,
          [s.name, s.phone, STAGE_AR, s.code],
        );
        sid = ins.rows[0].id;
      }
      studentIds.set(s.code, sid);

      await client.query(
        `INSERT INTO duel_profiles (student_id, subject, track, total_points, weekly_points, week_key, current_streak, best_streak, wins)
         VALUES ($1, $2, 'ar', $3, $4, $5, $6, $6, $7)
         ON CONFLICT (student_id, subject, track) DO UPDATE SET week_key = EXCLUDED.week_key, weekly_points = GREATEST(duel_profiles.weekly_points, EXCLUDED.weekly_points)`,
        [sid, SUBJECT_AR, s.pts, s.wk, weekKey, s.streak, s.wins],
      );
    }

    // Create a valid long-lived dev session token for DUEL-TEST-AR so browser verification can log in cleanly
    const testStudentId = studentIds.get("DUEL-TEST-AR");
    const devToken = "dev-duel-session-token-2026";
    const tokenHash = crypto.createHash("sha256").update(devToken).digest("hex");
    await client.query(
      `INSERT INTO student_sessions (student_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '7 days')
       ON CONFLICT (token_hash) DO UPDATE SET expires_at = NOW() + INTERVAL '7 days'`,
      [testStudentId, tokenHash],
    );

    // Put 3 demo opponents into active duel_queue on Lesson 1 (expires in 24h for easy testing)
    for (const code of ["DUEL-DEMO-1", "DUEL-DEMO-2", "DUEL-DEMO-3"]) {
      const sid = studentIds.get(code);
      await client.query("DELETE FROM duel_queue WHERE student_id = $1", [sid]);
      await client.query(
        `INSERT INTO duel_queue (student_id, subject, track, unit, lesson, level, status, expires_at)
         VALUES ($1, $2, 'ar', 'الوحدة الأولى: أساسيات البرمجة', 'الدرس الأول: المتغيرات وأنواع البيانات', 1, 'waiting', NOW() + INTERVAL '24 hours')`,
        [sid, SUBJECT_AR],
      );
    }

    // 3. Seed a Regular Student (to verify beta lock hides Duels from normal students)
    //    AND Languages Track Test Student + Demo Opponent (to verify AR/EN track isolation)
    const extraAccounts = [
      {
        code: "REG-STUDENT-1",
        name: "طالب عادي (اختبار القفل)",
        phone: "01099990099",
        grade: STAGE_AR,
        schoolType: "arabic",
        langTrack: "arabic",
        token: "dev-regular-student-token-2026",
      },
      {
        code: "DUEL-TEST-EN",
        name: "Ahmed Mostafa (Languages Test)",
        phone: "01099990088",
        grade: "الصف الأول الثانوي - بكالوريا لغات",
        schoolType: "languages",
        langTrack: "languages",
        token: "dev-duel-en-token-2026",
      },
      {
        code: "DUEL-DEMO-EN-1",
        name: "Mariam Khaled (Languages)",
        phone: "01099990087",
        grade: "الصف الأول الثانوي - بكالوريا لغات",
        schoolType: "languages",
        langTrack: "languages",
        token: null,
      },
    ];

    for (const acc of extraAccounts) {
      const existing = await client.query("SELECT id FROM students WHERE access_code = $1 LIMIT 1", [acc.code]);
      let sid;
      if (existing.rows.length > 0) {
        sid = existing.rows[0].id;
      } else {
        const ins = await client.query(
          `INSERT INTO students (name, phone, grade, education_system, education_grade, school_type, language_track, academic_track, status, payment_status, subscription_status, access_code, avatar_url)
           VALUES ($1, $2, $3, 'baccalaureate', 'first_secondary', $4, $5, $5, 'approved', 'paid', 'active', $6, '')
           RETURNING id`,
          [acc.name, acc.phone, acc.grade, acc.schoolType, acc.langTrack, acc.code],
        );
        sid = ins.rows[0].id;
      }
      if (acc.token) {
        const tHash = crypto.createHash("sha256").update(acc.token).digest("hex");
        await client.query(
          `INSERT INTO student_sessions (student_id, token_hash, expires_at)
           VALUES ($1, $2, NOW() + INTERVAL '7 days')
           ON CONFLICT (token_hash) DO UPDATE SET expires_at = NOW() + INTERVAL '7 days'`,
          [sid, tHash],
        );
      }
    }

    await client.query("COMMIT");
    console.log("Seeded test accounts: DUEL-TEST-AR (Arabic), DUEL-TEST-EN (Languages), REG-STUDENT-1 (Beta-locked regular student), + 12 demo opponents.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
