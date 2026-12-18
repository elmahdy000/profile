"""
Local GPU Transcription + YouTube Agent Skills + Gemini AI Packaging + FFmpeg Shorts Pipeline.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import parse_qs, urlparse

import requests

from .youtube_client import load_settings

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
JOBS_DIR = DATA_DIR / "jobs"

SKILLS_ROOT = Path.home() / ".gemini" / "config" / "skills"
VIDEO_TO_SRT = SKILLS_ROOT / "yt-edit" / "video_to_srt.py"
DEADAIR_PY = SKILLS_ROOT / "yt-edit" / "deadair.py"
CHAPTERS_PY = SKILLS_ROOT / "yt-chapters" / "chapters.py"
TITLE_PY = SKILLS_ROOT / "yt-package" / "title.py"
VOICE_MD = Path.home() / ".claude" / "youtube" / "voice.md"


def extract_youtube_video_id(url: str) -> Optional[str]:
    u = (url or "").strip()
    patterns = [
        r"(?:youtube\.com/watch\?.*?v=|youtu\.be/|youtube\.com/shorts/|studio\.youtube\.com/video/)([A-Za-z0-9_-]{11})",
    ]
    for pat in patterns:
        m = re.search(pat, u)
        if m:
            return m.group(1)
    return None


def extract_google_drive_id(url: str) -> Optional[str]:
    u = (url or "").strip()
    m = re.search(r"drive\.google\.com/file/d/([A-Za-z0-9_-]+)", u)
    if m:
        return m.group(1)
    if "drive.google.com" in u:
        qs = parse_qs(urlparse(u).query)
        if "id" in qs and qs["id"]:
            return qs["id"][0]
    return None


def download_video_from_url(
    url: str,
    dest_dir: Path,
    on_progress: Optional[Callable[[int, str], None]] = None,
) -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) YouTubeStudioLocal/1.0"}

    gd_id = extract_google_drive_id(url)
    target_url = (
        f"https://drive.usercontent.google.com/download?id={gd_id}&export=download&confirm=t"
        if gd_id
        else url.strip()
    )

    if on_progress:
        on_progress(5, "جاري الاتصال برابط الفيديو وبدء التحميل...")

    resp = session.get(target_url, headers=headers, stream=True, timeout=60, allow_redirects=True)
    resp.raise_for_status()

    ctype = (resp.headers.get("content-type") or "").lower()
    if "text/html" in ctype:
        raise RuntimeError(
            "الرابط أعاد صفحة HTML وليس ملف فيديو مباشر. "
            "في Google Drive تأكد أن المشاركة مضبوطة على «أي شخص لديه الرابط»، "
            "أو استخدم مسار الملف المحلي مباشرة."
        )

    # Infer filename
    cd = resp.headers.get("content-disposition") or ""
    fn_match = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";]+)"?', cd)
    filename = fn_match.group(1).strip() if fn_match else Path(urlparse(target_url).path).name
    if not filename or "." not in filename:
        filename = "downloaded_video.mp4"
    filename = re.sub(r'[<>:"/\\|?*]', "_", filename)
    out_path = dest_dir / filename

    total = int(resp.headers.get("content-length") or 0)
    downloaded = 0
    last_pct = -1
    with out_path.open("wb") as f:
        for chunk in resp.iter_content(chunk_size=1024 * 1024):
            if not chunk:
                continue
            f.write(chunk)
            downloaded += len(chunk)
            if total > 0 and on_progress:
                pct = 5 + int((downloaded / total) * 20)
                if pct != last_pct:
                    last_pct = pct
                    mb_done = downloaded / (1024 * 1024)
                    mb_tot = total / (1024 * 1024)
                    on_progress(pct, f"جاري تحميل الفيديو... {mb_done:.1f} / {mb_tot:.1f} MB")

    return out_path


def probe_duration_seconds(video_path: Path) -> float:
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(video_path),
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    try:
        return float((proc.stdout or "0").strip())
    except Exception:
        return 0.0


def fmt_mmss(seconds: float) -> str:
    s = max(0, int(round(seconds)))
    hrs, rem = divmod(s, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def run_transcription(
    video_path: Path,
    srt_path: Path,
    *,
    model: str = "large-v3-turbo",
    lang: str = "ar",
    prompt: str = "",
) -> Path:
    cmd = [
        sys.executable,
        "-u",
        str(VIDEO_TO_SRT),
        str(video_path),
        "--model",
        model,
        "--lang",
        lang,
        "--out",
        str(srt_path),
    ]
    if prompt.strip():
        cmd += ["--prompt", prompt.strip()]

    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"فشل التفريغ الصوتي: {proc.stderr or proc.stdout}")
    return srt_path


def run_deadair(srt_path: Path) -> dict[str, Any]:
    if not DEADAIR_PY.is_file() or not srt_path.is_file():
        return {"cuts": [], "longPauses": [], "totalRemovedSeconds": 0.0, "summaryText": ""}
    proc = subprocess.run(
        [sys.executable, str(DEADAIR_PY), str(srt_path), "--json"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        return {"cuts": [], "longPauses": [], "totalRemovedSeconds": 0.0, "summaryText": proc.stderr}
    try:
        data = json.loads(proc.stdout)
    except Exception:
        return {"cuts": [], "longPauses": [], "totalRemovedSeconds": 0.0, "summaryText": proc.stdout[:400]}

    cuts = data.get("cuts") or []
    long_pauses = [
        {
            "start": fmt_mmss(c["start"]),
            "end": fmt_mmss(c["end"]),
            "duration": round(float(c["end"]) - float(c["start"]), 1),
            "kind": c.get("kind", "DEAD"),
        }
        for c in cuts
        if (float(c.get("end", 0)) - float(c.get("start", 0))) >= 4.0
    ]
    removed = round(sum(max(0.0, float(c["end"]) - float(c["start"])) for c in cuts), 1)
    return {
        "totalCuts": len(cuts),
        "totalRemovedSeconds": removed,
        "longPauses": long_pauses[:15],
    }


def score_title_pairing(title: str, thumb: str = "") -> dict[str, Any]:
    if not TITLE_PY.is_file() or not title.strip():
        return {"score": None, "chars": len(title), "notes": []}
    cmd = [sys.executable, str(TITLE_PY), "--title", title.strip()]
    if thumb.strip():
        cmd += ["--thumb", thumb.strip()]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    out = proc.stdout or ""
    score_m = re.search(r"score\s+(\d+)/100", out)
    notes = [ln.strip() for ln in out.splitlines() if ln.strip().startswith(("x ", "ok "))]
    return {
        "score": int(score_m.group(1)) if score_m else None,
        "chars": len(title.strip()),
        "notes": notes,
        "raw": out.strip(),
    }


def parse_srt_compact(srt_path: Path, max_chars: int = 24000) -> str:
    txt = srt_path.read_text(encoding="utf-8", errors="replace")
    blocks = re.split(r"\n\s*\n", txt.strip())
    rows: list[str] = []
    for b in blocks:
        lines = [l.strip() for l in b.splitlines() if l.strip()]
        if len(lines) < 3:
            continue
        m = re.match(r"(\d+):(\d+):(\d+),\d+\s*-->", lines[1])
        if not m:
            continue
        h, mn, sc = map(int, m.groups())
        total_m = h * 60 + mn
        ts = f"{total_m:02d}:{sc:02d}"
        rows.append(f"[{ts}] {' '.join(lines[2:])}")
    joined = "\n".join(rows)
    if len(joined) <= max_chars:
        return joined
    # Uniformly sample across full timeline so beginning, middle, and end are all preserved
    step = max(1, len(rows) // 260)
    sampled = rows[::step]
    return "\n".join(sampled)[:max_chars]


def generate_ai_youtube_package(
    *,
    srt_path: Optional[Path],
    duration_seconds: float,
    topic_hint: str,
    track: str,
    deadair_info: dict[str, Any],
) -> dict[str, Any]:
    settings = load_settings()
    gemini_key = settings.get("gemini_api_key") or ""
    voice_text = VOICE_MD.read_text(encoding="utf-8", errors="ignore") if VOICE_MD.is_file() else ""
    transcript_compact = parse_srt_compact(srt_path) if (srt_path and srt_path.is_file()) else ""

    if gemini_key and transcript_compact:
        prompt = f"""أنت خبير نمو قنوات يوتيوب تعليمية وتعمل بأسلوب د. محمود المهدي المحدد في voice.md التالي:
{voice_text[:2500]}

معلومات الفيديو:
- المدة الإجمالية: {fmt_mmss(duration_seconds)} ({int(duration_seconds)} ثانية)
- المسار/السياق الإضافي من الدكتور: {topic_hint or "درس من منهج البرمجة والذكاء الاصطناعي للبكالوريا المصرية"}
- اللغة/المسار: {track}

نص الفيديو المفرّغ بالتوقيت (لاحظ أن التفريغ الآلي قد يحتوي أخطاء إملائية بسيطة في العامية المصرية — استنتج المصطلحات العلمية الصحيحة من السياق):
{transcript_compact}

المطلوب إخراج JSON صالح فقط (بدون markdown fences) يلتزم 100% بقواعد YouTube Agent Skills:
{{
  "titles": [
    {{"title": "عنوان <= 60 حرف فيه رقم أو مصطلح واضح بدون حشو", "thumbText": "3 كلمات كحد أقصى بدون تكرار كلمات العنوان", "thumbBrief": "توجيه بصري مختصر للصورة المصغرة"}}
  ],
  "chapters": [
    {{"time": "00:00", "title": "وعد القسم في 3-6 كلمات واضحة"}}
  ],
  "description": "أول سطرين قويين للبحث + رابط https://drelmahdy.com + قائمة الفصول + ملخص نقاط التعلم",
  "tags": ["15 تاج مركّز فقط بدون حشو"],
  "shorts": [
    {{"start": "MM:SS", "end": "MM:SS", "title": "عنوان الشورت", "hook": "سطر افتتاحي قوي", "onScreenText": "نص الشاشة أول ثانيتين (<=4 كلمات)"}}
  ],
  "pinnedComment": "تعليق مثبّت قصير بسؤال تفاعلي حقيقي ورابط https://drelmahdy.com",
  "targetQueries": ["3 استعلامات بحث يوتيوب حقيقية يستهدفها الفيديو"]
}}

قواعد إلزامية:
1. أعد 3 عناوين في titles، كل عنوان <= 60 حرفاً.
2. chapters يجب أن تبدأ بـ "00:00" وتحتوي بين 5 و 12 فصلاً مرتبة زمنياً وبفارق >= 10 ثوانٍ، وجميع التوقيتات حقيقية من النص.
3. shorts يجب أن تحتوي 4-5 مقاطع مستقلة مدة كل منها 20-55 ثانية بتوقيتات حقيقية من النص.
4. لا تخترع أرقاماً أو نسب نجاح غير حقيقية.
"""
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
        resp = requests.post(
            url,
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.4},
            },
            timeout=90,
        )
        if resp.ok:
            data = resp.json()
            raw_text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text.strip())
            pkg = json.loads(cleaned)
            # Score every title with title.py!
            for t in pkg.get("titles", []):
                t["lint"] = score_title_pairing(t.get("title", ""), t.get("thumbText", ""))
            pkg["aiPowered"] = True
            return pkg

    # Deterministic fallback if Gemini key is not configured
    fallback_title = (topic_hint.strip() or "شرح درس البرمجة والذكاء الاصطناعي 2 بكالوريا")[:60]
    fallback_thumb = "الخلاصة بدون حفظ"
    chapters = [
        {"time": "00:00", "title": "مقدمة الدرس وخطة الشرح"},
        {"time": fmt_mmss(duration_seconds * 0.25), "title": "المفاهيم الأساسية والأمثلة العملية"},
        {"time": fmt_mmss(duration_seconds * 0.65), "title": "تطبيقات وفخاخ الامتحان"},
        {"time": fmt_mmss(duration_seconds * 0.90), "title": "الخلاصة والمراجعة النهائية"},
    ]
    chapters_block = "\n".join(f"{c['time']} {c['title']}" for c in chapters)
    return {
        "aiPowered": False,
        "titles": [
            {
                "title": fallback_title,
                "thumbText": fallback_thumb,
                "thumbBrief": "صورة د. محمود على اليمين + نص عريض واضح على خلفية داكنة على اليسار.",
                "lint": score_title_pairing(fallback_title, fallback_thumb),
            }
        ],
        "chapters": chapters,
        "description": (
            f"{fallback_title} — شرح عملي مبسّط لطلاب البكالوريا المصرية بدون حفظ ولا تلقين.\n\n"
            f"لتحميل الخلاصة وحل الاختبارات التفاعلية وتقييمات الوزارة:\nhttps://drelmahdy.com\n\n"
            f"فصول الفيديو:\n{chapters_block}"
        ),
        "tags": [
            "برمجة تانية بكالوريا",
            "البرمجة والذكاء الاصطناعي",
            "البكالوريا المصرية",
            "د محمود المهدي",
            "drelmahdy",
        ],
        "shorts": [],
        "pinnedComment": "لو عندك أي سؤال في الدرس اكتبه في التعليقات! وذاكر الخلاصة والاختبارات التفاعلية على المنصة: https://drelmahdy.com",
        "targetQueries": [fallback_title],
        "note": "أضف مفتاح Gemini API في الإعدادات لتفعيل التوليد الذكي الكامل للفصول والعناوين والـ Shorts.",
    }


def _mmss_to_seconds(ts: str) -> float:
    parts = [int(p) for p in ts.strip().split(":") if p.isdigit()]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return 0.0


def export_shorts_clips(
    video_path: Path,
    shorts: list[dict[str, Any]],
    out_dir: Path,
    vertical: bool = True,
) -> list[dict[str, Any]]:
    out_dir.mkdir(parents=True, exist_ok=True)
    exported: list[dict[str, Any]] = []
    for idx, sh in enumerate(shorts[:6], start=1):
        start_s = _mmss_to_seconds(str(sh.get("start", "00:00")))
        end_s = _mmss_to_seconds(str(sh.get("end", "00:35")))
        dur = max(5.0, min(60.0, end_s - start_s))
        out_file = out_dir / f"short_{idx}.mp4"
        cmd = [
            "ffmpeg",
            "-y",
            "-ss",
            str(start_s),
            "-i",
            str(video_path),
            "-t",
            str(dur),
        ]
        if vertical:
            # Clean 9:16 vertical short with subtle blurred backdrop so 16:9 slides stay 100% readable!
            vf = (
                "split[bg][fg];"
                "[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:10[bgb];"
                "[fg]scale=1080:-2[fgs];"
                "[bgb][fgs]overlay=(W-w)/2:(H-h)/2"
            )
            cmd += ["-filter_complex", vf]
        cmd += [
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "22",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(out_file),
        ]
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        if proc.returncode == 0 and out_file.is_file():
            exported.append(
                {
                    "index": idx,
                    "title": sh.get("title", f"Short #{idx}"),
                    "start": sh.get("start"),
                    "end": sh.get("end"),
                    "filename": out_file.name,
                    "path": str(out_file),
                    "sizeMB": round(out_file.stat().st_size / (1024 * 1024), 2),
                }
            )
    return exported
