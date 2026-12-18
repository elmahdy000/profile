"""
Full YouTube Agent Skills Suite (all 11 skills + 6 Python tools) +
Pre-Publish Quality Readiness Score + FFmpeg Auto-Clean (silence cut + trim + -14 LUFS audio).
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Optional

import requests

from .pipeline import (
    SKILLS_ROOT,
    VOICE_MD,
    _mmss_to_seconds,
    fmt_mmss,
    probe_duration_seconds,
    score_title_pairing,
)
from .youtube_client import get_youtube_service, load_settings

HOOKSCORE_PY = SKILLS_ROOT / "yt-script" / "hookscore.py"
HOOKS_JSON = SKILLS_ROOT / "yt-script" / "hooks.json"
RETENTION_PY = SKILLS_ROOT / "yt-retention" / "retention.py"
SWIPE_PY = SKILLS_ROOT / "yt-viral" / "swipe.py"


def _read_voice() -> str:
    return VOICE_MD.read_text(encoding="utf-8", errors="ignore")[:2500] if VOICE_MD.is_file() else ""


def _call_gemini_text(prompt: str, *, json_mode: bool = False, temperature: float = 0.45) -> Optional[str]:
    key = (load_settings().get("gemini_api_key") or "").strip()
    if not key:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={key}"
    gen_cfg: dict[str, Any] = {"temperature": temperature}
    if json_mode:
        gen_cfg["responseMimeType"] = "application/json"
    resp = requests.post(
        url,
        json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": gen_cfg},
        timeout=90,
    )
    if not resp.ok:
        raise RuntimeError(f"Gemini API error ({resp.status_code}): {resp.text[:250]}")
    data = resp.json()
    text = (
        data.get("candidates", [{}])[0]
        .get("content", {})
        .get("parts", [{}])[0]
        .get("text", "")
    )
    return re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip()) if json_mode else text.strip()


def score_hook(hook_text: str) -> dict[str, Any]:
    if not HOOKSCORE_PY.is_file() or not hook_text.strip():
        return {"score": None, "raw": ""}
    proc = subprocess.run(
        [sys.executable, str(HOOKSCORE_PY), "--hook", hook_text.strip()],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    out = (proc.stdout or "").strip()
    m = re.search(r"(\d+)\s*/\s*100", out)
    return {"score": int(m.group(1)) if m else None, "raw": out}


# ── 1. Pre-Publish Quality Readiness Score (0–100) ───────────────────────────

def compute_readiness_score(
    *,
    pkg: dict[str, Any],
    deadair: dict[str, Any],
    duration_seconds: float,
    srt_path: Optional[Path] = None,
    has_cleaned_video: bool = False,
) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []
    score = 0

    # Check 1: Title + Thumbnail Pairing (25 pts)
    top_title = (pkg.get("titles") or [{}])[0]
    t_str = str(top_title.get("title") or "")
    thumb_str = str(top_title.get("thumbText") or "")
    lint = top_title.get("lint") or score_title_pairing(t_str, thumb_str)
    t_score = lint.get("score") or 0
    if t_score >= 85 and len(t_str) <= 60:
        score += 25
        checks.append({"id": "title", "status": "ok", "label": f"العنوان والـ Thumbnail ممتازان ({t_score}/100 · {len(t_str)} حرف)"})
    elif t_score >= 65:
        score += 16
        checks.append({"id": "title", "status": "warn", "label": f"العنوان مقبول ({t_score}/100) — يُفضّل تقصيره إلى ≤ 60 حرفاً بدون تكرار"})
    else:
        score += 8
        checks.append({"id": "title", "status": "bad", "label": "العنوان يحتاج تحسيناً (أضف رقماً أو مصطلحاً واضحاً في أول 40 حرفاً)"})

    # Check 2: Long Silence / Dead Air (25 pts)
    long_pauses = deadair.get("longPauses") or []
    removed_s = float(deadair.get("totalRemovedSeconds") or 0)
    if has_cleaned_video or len(long_pauses) == 0:
        score += 25
        checks.append({"id": "deadair", "status": "ok", "label": "لا توجد وقفات صامتة طويلة مزعجة (تم التنظيف أو الإيقاع ممتاز)"})
    elif len(long_pauses) <= 2 and removed_s < 45:
        score += 16
        checks.append({"id": "deadair", "status": "warn", "label": f"يوجد {len(long_pauses)} وقفات صمت طويلة ({removed_s:.0f}ث) — يُفضّل تشغيل المونتاج التلقائي"})
    else:
        score += 6
        checks.append({"id": "deadair", "status": "bad", "label": f"يوجد {len(long_pauses)} وقفات صمت طويلة (إجمالي {removed_s:.0f}ث) — اضغط «تنظيف ومونتاج تلقائي بـ FFmpeg» قبل الرفع!"})

    # Check 3: Validated YouTube Chapters (20 pts)
    chapters = pkg.get("chapters") or []
    starts_zero = bool(chapters and str(chapters[0].get("time", "")).strip() in ("0:00", "00:00", "00:00:00"))
    if starts_zero and len(chapters) >= 3:
        score += 20
        checks.append({"id": "chapters", "status": "ok", "label": f"الفصول مطابقة لشروط يوتيوب ({len(chapters)} فصول تبدأ بـ 00:00)"})
    else:
        score += 5
        checks.append({"id": "chapters", "status": "warn", "label": "تأكد أن الفصول تبدأ بـ 00:00 وتحتوي على 3 فصول على الأقل"})

    # Check 4: SEO Description & Tags (15 pts)
    desc = str(pkg.get("description") or "")
    tags = pkg.get("tags") or []
    if len(desc) >= 120 and "drelmahdy.com" in desc and 5 <= len(tags) <= 20:
        score += 15
        checks.append({"id": "seo", "status": "ok", "label": f"الوصف والـ SEO جاهزان (رابط المنصة فوق الطية + {len(tags)} تاج مركّز)"})
    else:
        score += 8
        checks.append({"id": "seo", "status": "warn", "label": "تأكد من وجود رابط المنصة في أول سطرين ومن 8–15 تاج مركّز"})

    # Check 5: Zoom Outro / Ending Chatter Warning (15 pts)
    has_zoom_chatter = False
    if srt_path and srt_path.is_file():
        tail = srt_path.read_text(encoding="utf-8", errors="ignore")[-1600:].lower()
        if any(w in tail for w in ["الشات", "كاميرا", "المايك", "سامعيني", "مفتوح", "zoom", "record", "الركورد"]):
            has_zoom_chatter = True
    if not has_zoom_chatter or has_cleaned_video:
        score += 15
        checks.append({"id": "outro", "status": "ok", "label": "نهاية الفيديو نظيفة ومناسبة ليوتيوب"})
    else:
        score += 6
        checks.append({"id": "outro", "status": "warn", "label": "يبدو أن آخر دقيقة فيها حوار Zoom جانبي (شات/كاميرا/مايك) — يمكنك قصّها من أداة المونتاج التلقائي بالأسفل"})

    grade = "ممتاز وجاهز للنشر" if score >= 85 else ("جيد — يُفضّل تحسين نقطة واحدة" if score >= 65 else "يحتاج تنظيفاً قبل النشر")
    return {"score": min(100, score), "grade": grade, "checks": checks}


# ── 2. FFmpeg Auto-Clean: Trim Start/End + Cut Long Silences + -14 LUFS ──────

def auto_clean_video_ffmpeg(
    *,
    video_path: Path,
    out_path: Path,
    long_pauses: list[dict[str, Any]],
    trim_start_sec: float = 0.0,
    trim_end_sec: float = 0.0,
    cut_silences: bool = True,
    normalize_audio: bool = True,
    on_progress: Optional[Callable[[int, str], None]] = None,
) -> dict[str, Any]:
    total_dur = probe_duration_seconds(video_path)
    if total_dur <= 0:
        raise RuntimeError("تعذّر قراءة مدة الفيديو عبر ffprobe.")

    start_bound = max(0.0, trim_start_sec)
    end_bound = min(total_dur, trim_end_sec) if trim_end_sec > start_bound + 2 else total_dur

    # Build keep-intervals by subtracting long silences (>= 5s) with 0.35s breath margin
    cuts: list[tuple[float, float]] = []
    if cut_silences:
        for p in long_pauses:
            ps = _mmss_to_seconds(str(p.get("start", "00:00"))) + 0.35
            pe = _mmss_to_seconds(str(p.get("end", "00:00"))) - 0.35
            if pe - ps >= 4.0 and pe > start_bound and ps < end_bound:
                cuts.append((max(start_bound, ps), min(end_bound, pe)))
    cuts.sort()

    keeps: list[tuple[float, float]] = []
    cursor = start_bound
    for cs, ce in cuts:
        if cs > cursor + 0.5:
            keeps.append((cursor, cs))
        cursor = max(cursor, ce)
    if end_bound > cursor + 0.5:
        keeps.append((cursor, end_bound))

    if not keeps:
        keeps = [(start_bound, end_bound)]

    # Cap segments to 20 so ffmpeg filter_complex stays fast and stable
    if len(keeps) > 20:
        keeps = [(start_bound, end_bound)]
        cuts = []

    if on_progress:
        on_progress(20, f"جاري المونتاج التلقائي ({len(cuts)} وقفات محذوفة + ضبط الصوت -14 LUFS)...")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    filter_parts: list[str] = []
    concat_inputs: list[str] = []
    for idx, (ks, ke) in enumerate(keeps):
        filter_parts.append(f"[0:v]trim=start={ks:.2f}:end={ke:.2f},setpts=PTS-STARTPTS[v{idx}]")
        filter_parts.append(f"[0:a]atrim=start={ks:.2f}:end={ke:.2f},asetpts=PTS-STARTPTS[a{idx}]")
        concat_inputs.append(f"[v{idx}][a{idx}]")

    n = len(keeps)
    if n == 1:
        v_out = "[v0]"
        a_mid = "[a0]"
    else:
        filter_parts.append(f"{''.join(concat_inputs)}concat=n={n}:v=1:a=1[vcat][acat]")
        v_out = "[vcat]"
        a_mid = "[acat]"

    if normalize_audio:
        filter_parts.append(f"{a_mid}loudnorm=I=-14:TP=-1.5:LRA=11[aout]")
        a_out = "[aout]"
    else:
        a_out = a_mid

    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-filter_complex",
        ";".join(filter_parts),
        "-map",
        v_out,
        "-map",
        a_out,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        str(out_path),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace")
    if proc.returncode != 0 or not out_path.is_file():
        raise RuntimeError(f"فشل المونتاج التلقائي بـ FFmpeg: {proc.stderr[-400:]}")

    new_dur = probe_duration_seconds(out_path)
    saved_sec = max(0.0, total_dur - new_dur)
    return {
        "cleanedPath": str(out_path),
        "originalDuration": fmt_mmss(total_dur),
        "newDuration": fmt_mmss(new_dur),
        "savedSeconds": round(saved_sec, 1),
        "cutsApplied": len(cuts),
        "audioNormalized": normalize_audio,
        "sizeMB": round(out_path.stat().st_size / (1024 * 1024), 2),
    }


# ── 3. Remaining YouTube Agent Skills (yt-script, yt-retention, yt-comment, yt-plan, yt-audit, yt-viral) ──

def run_script_skill(idea: str, target_minutes: int = 12, track: str = "ar") -> dict[str, Any]:
    hooks_catalog = ""
    if HOOKS_JSON.is_file():
        try:
            hooks_catalog = HOOKS_JSON.read_text(encoding="utf-8")[:3500]
        except Exception:
            pass
    prompt = f"""أنت كاتب سكريبت يوتيوب محترف تعمل بأسلوب د. محمود المهدي ({_read_voice()}).
استخدم 21 صيغة Hook التالية:
{hooks_catalog}

الفكرة المطلوبة: {idea}
المدة المستهدفة: {target_minutes} دقيقة | المسار: {track}

أعد JSON صالح فقط:
{{
  "hooks": [
    {{"formula": "اسم الصيغة", "line": "جملة افتتاحية منطوقة أول 10 ثوانٍ"}}
  ],
  "scriptMarkdown": "السكريبت الكامل مقسّماً إلى [00:00 المقدمة] و [إيقاع الاحتفاظ / Retention Beats] و [أمثلة عملية] و [فخ امتحان] و [خاتمة بدون حشو]"
}}
اكتب 5 Hooks مختلفة في hooks."""
    raw = _call_gemini_text(prompt, json_mode=True)
    if not raw:
        raise RuntimeError("يرجى إضافة مفتاح Gemini API في الإعدادات لتشغيل كاتب السكريبت (yt-script).")
    data = json.loads(raw)
    for h in data.get("hooks", []):
        h["lint"] = score_hook(h.get("line", ""))
    return data


def run_retention_skill(csv_path: Path, video_title: str = "") -> dict[str, Any]:
    if not RETENTION_PY.is_file():
        raise RuntimeError("لم يتم العثور على retention.py.")
    proc = subprocess.run(
        [sys.executable, str(RETENTION_PY), str(csv_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    raw_report = (proc.stdout or proc.stderr or "").strip()
    ai_advice = None
    try:
        ai_advice = _call_gemini_text(
            f"أنت خبير تحليل احتفاظ يوتيوب بأسلوب د. محمود المهدي.\nعنوان الفيديو: {video_title}\nتقرير retention.py:\n{raw_report}\n\n"
            "اشرح بالعربية بوضوح: 1) أين تسرب المشاهدون في أول 30 ثانية؟ 2) أخطر 2 هبوط حاد (Cliffs) وسببهما المحتمل 3) تعديل عملي واحد للفيديو القادم."
        )
    except Exception:
        ai_advice = None
    return {"rawReport": raw_report, "aiAdvice": ai_advice}


def run_comments_skill(pasted_comments: str = "", youtube_video_id: str = "") -> dict[str, Any]:
    comments_list: list[str] = []
    if youtube_video_id.strip():
        yt = get_youtube_service()
        res = yt.commentThreads().list(
            part="snippet",
            videoId=youtube_video_id.strip(),
            maxResults=40,
            order="relevance",
        ).execute()
        for item in res.get("items") or []:
            sn = item.get("snippet", {}).get("topLevelComment", {}).get("snippet", {})
            author = sn.get("authorDisplayName", "مستخدم")
            txt = sn.get("textOriginal", "").strip()
            if txt:
                comments_list.append(f"{author}: {txt}")

    if pasted_comments.strip():
        comments_list.extend([ln.strip() for ln in pasted_comments.splitlines() if ln.strip()])

    if not comments_list:
        raise RuntimeError("يرجى لصق التعليقات أو إدخال رابط/معرّف فيديو يوتيوب لسحب تعليقاته.")

    joined = "\n".join(f"- {c}" for c in comments_list[:40])
    prompt = f"""أنت تدير تعليقات قناة د. محمود المهدي وفق قواعد yt-comment وملف الصوت:
{_read_voice()}

التعليقات:
{joined}

المطلوب:
1. افرز التعليقات إلى 4 مجموعات مع ذكر العدد في كل مجموعة: (أسئلة | تصحيحات | إشادات | سبام/استفزاز لا يُرد عليه).
2. اكتب رداً قصيراً (أقل من 30 كلمة، يجاوب في أول جملة) لكل سؤال أو إشادة تستحق الرد.
3. حدد تعليقاً واحداً فقط للتثبيت (Pin) مع السبب."""
    out = _call_gemini_text(prompt)
    if not out:
        raise RuntimeError("يرجى إضافة مفتاح Gemini API في الإعدادات لتشغيل إدارة التعليقات (yt-comment).")
    return {"count": len(comments_list), "resultMarkdown": out}


def run_plan_skill(hours_per_week: int = 4, focus: str = "") -> dict[str, Any]:
    prompt = f"""أنت مخطط محتوى يوتيوب وفق مهارة yt-plan وبأسلوب د. محمود المهدي:
{_read_voice()}

الوقت المتاح أسبوعياً: {hours_per_week} ساعات.
التركيز المطلوب: {focus or "منهج البرمجة والذكاء الاصطناعي للصف الثاني البكالوريا المصرية (عربي ولغات) + تقييمات الوزارة"}.

ضع خطة أسبوعين واقعية تتناسب مع الـ {hours_per_week} ساعات فقط (فيديو أساسي طويل + فيديو سريع/حل تقييم + 3 Shorts مقصوصة من الفيديو الأساسي) مع أفضل أيام وتوقيتات النشر للطلاب في مصر."""
    out = _call_gemini_text(prompt)
    if not out:
        raise RuntimeError("يرجى إضافة مفتاح Gemini API في الإعدادات لتشغيل خطة النشر (yt-plan).")
    return {"planMarkdown": out}


def run_audit_skill(manual_notes: str = "") -> dict[str, Any]:
    channel_snapshot = manual_notes.strip()
    try:
        yt = get_youtube_service()
        ch = yt.channels().list(part="snippet,statistics,contentDetails", mine=True).execute()
        item = (ch.get("items") or [None])[0]
        if item:
            uploads_pl = item["contentDetails"]["relatedPlaylists"]["uploads"]
            pl_items = yt.playlistItems().list(part="snippet", playlistId=uploads_pl, maxResults=15).execute()
            vids = [p["snippet"]["resourceId"]["videoId"] for p in (pl_items.get("items") or [])]
            if vids:
                v_stats = yt.videos().list(part="snippet,statistics,contentDetails", id=",".join(vids)).execute()
                lines = [f"القناة: {item['snippet']['title']} | المشتركون: {item['statistics'].get('subscriberCount')}"]
                for v in v_stats.get("items") or []:
                    lines.append(
                        f"- {v['snippet']['title']} | مشاهدات: {v['statistics'].get('viewCount', 0)} | "
                        f"لايك: {v['statistics'].get('likeCount', 0)} | تعليقات: {v['statistics'].get('commentCount', 0)}"
                    )
                channel_snapshot = "\n".join(lines) + ("\n" + manual_notes if manual_notes else "")
    except Exception:
        pass

    if not channel_snapshot:
        raise RuntimeError("اربط قناة يوتيوب أولاً لسحب آخر 15 فيديو تلقائياً، أو الصق قائمة بعناوين ومشاهدات آخر فيديوهاتك.")

    prompt = f"""أنت مدقق قنوات يوتيوب وفق مهارة yt-audit (تنتهي بإصلاح واحد فقط له أكبر أثر، وليس 20 نصيحة مبعثرة):
{_read_voice()}

بيانات القناة:
{channel_snapshot}

قدّم تدقيقاً دقيقاً بالعربية:
1. تقييم العناوين والتغليف (Packaging) والاتساق.
2. أقوى 2 فيديو في القناة ولماذا تفوّقا على متوسط القناة.
3. **التعديل الواحد الأهم (THE ONE FIX)** الذي يجب تطبيقه في الفيديو القادم فوراً."""
    out = _call_gemini_text(prompt)
    if not out:
        raise RuntimeError("يرجى إضافة مفتاح Gemini API في الإعدادات لتشغيل تدقيق القناة (yt-audit).")
    return {"auditMarkdown": out}


def run_viral_skill(niche_topic: str = "", json_data: str = "") -> dict[str, Any]:
    swipe_out = ""
    if json_data.strip() and SWIPE_PY.is_file():
        tmp = Path(SKILLS_ROOT).parent / "_tmp_swipe.json"
        tmp.write_text(json_data, encoding="utf-8")
        try:
            proc = subprocess.run(
                [sys.executable, str(SWIPE_PY), str(tmp), "--min", "1.5"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            swipe_out = (proc.stdout or proc.stderr or "").strip()
        finally:
            tmp.unlink(missing_ok=True)

    prompt = f"""أنت محلل انتشار يوتيوب وفق مهارة yt-viral وبأسلوب د. محمود المهدي:
{_read_voice()}

المجال/الموضوع: {niche_topic or "شرح البرمجة والذكاء الاصطناعي لطلاب الثانوية والبكالوريا المصرية"}
{('نتيجة swipe.py:\n' + swipe_out) if swipe_out else ''}

استخرج 5 صيغ عناوين وأفكار فيديوهات قابلة للانتشار بقوة لطلاب الثانوية/البكالوريا المصرية في هذا الموضوع، واذكر لكل فكرة: اسم الصيغة + عنوان ≤ 60 حرف + نص Thumbnail (≤ 3 كلمات) + ليه الفكرة دي بتجذب الطالب."""
    out = _call_gemini_text(prompt)
    if not out:
        raise RuntimeError("يرجى إضافة مفتاح Gemini API في الإعدادات لتشغيل تحليل الفيروسية (yt-viral).")
    return {"swipeReport": swipe_out, "viralMarkdown": out}
