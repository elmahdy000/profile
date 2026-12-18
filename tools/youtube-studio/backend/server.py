"""
Dr. Mahmoud Elmahdy — Local AI YouTube Publishing Studio (FastAPI Server on localhost:8787)
100% local & isolated from the live student platform.
Uses local NVIDIA RTX A2000 GPU (faster-whisper large-v3-turbo), FFmpeg,
YouTube Agent Skills, Gemini AI Packaging, and official YouTube Data API v3.
"""

from __future__ import annotations

import json
import shutil
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .pipeline import (
    DATA_DIR,
    JOBS_DIR,
    _mmss_to_seconds,
    download_video_from_url,
    export_shorts_clips,
    extract_youtube_video_id,
    fmt_mmss,
    generate_ai_youtube_package,
    probe_duration_seconds,
    run_deadair,
    run_transcription,
    score_title_pairing,
)
from .skills_suite import (
    auto_clean_video_ffmpeg,
    compute_readiness_score,
    run_audit_skill,
    run_comments_skill,
    run_plan_skill,
    run_retention_skill,
    run_script_skill,
    run_viral_skill,
)
from .youtube_client import (
    disconnect_account,
    finish_oauth_flow,
    get_channel_status,
    save_client_secret,
    save_settings,
    start_oauth_flow,
    update_existing_youtube_video,
    upload_video_to_youtube,
)

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
HISTORY_PATH = DATA_DIR / "history.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)
JOBS_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Dr. Elmahdy YouTube Publishing Studio (Local)")

_jobs: dict[str, dict[str, Any]] = {}
_jobs_lock = threading.Lock()


def _load_history() -> list[dict[str, Any]]:
    if not HISTORY_PATH.is_file():
        return []
    try:
        return json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
    except Exception:
        return []


def _save_history_entry(entry: dict[str, Any]) -> None:
    items = _load_history()
    items = [x for x in items if x.get("jobId") != entry.get("jobId")]
    items.insert(0, entry)
    HISTORY_PATH.write_text(json.dumps(items[:50], ensure_ascii=False, indent=2), encoding="utf-8")


def _update_job(job_id: str, **patch: Any) -> None:
    with _jobs_lock:
        if job_id in _jobs:
            _jobs[job_id].update(patch)
            _jobs[job_id]["updatedAt"] = datetime.now().isoformat(timespec="seconds")


def _get_job(job_id: str) -> dict[str, Any]:
    with _jobs_lock:
        job = _jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="المهمة غير موجودة")
        return dict(job)


# ── Static UI ─────────────────────────────────────────────────────────────────

@app.get("/", response_class=HTMLResponse)
def serve_home():
    index_path = STATIC_DIR / "index.html"
    if not index_path.is_file():
        return HTMLResponse("<h1>YouTube Studio UI missing</h1>", status_code=500)
    return HTMLResponse(index_path.read_text(encoding="utf-8"))


# ── Health & Status & OAuth ──────────────────────────────────────────────────

@app.get("/api/health")
def health():
    return {"ok": True, "service": "youtube-studio-local", "time": datetime.now().isoformat(timespec="seconds")}


@app.get("/api/status")
def status():
    st = get_channel_status()
    st["history"] = _load_history()[:15]
    return st


class SettingsPayload(BaseModel):
    gemini_api_key: Optional[str] = None
    client_secret_json: Optional[str] = None


@app.post("/api/settings")
def update_settings_endpoint(payload: SettingsPayload):
    res: dict[str, Any] = {"ok": True}
    if payload.client_secret_json and payload.client_secret_json.strip():
        try:
            res["clientSecret"] = save_client_secret(payload.client_secret_json.strip())
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc))
    if payload.gemini_api_key is not None and payload.gemini_api_key.strip():
        save_settings({"gemini_api_key": payload.gemini_api_key.strip()})
        res["geminiSaved"] = True
    return res


@app.get("/api/oauth/start")
def oauth_start():
    try:
        auth_url = start_oauth_flow()
        return {"authUrl": auth_url}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/oauth/callback")
def oauth_callback(request: Request, state: str = "", error: str = ""):
    if error:
        return HTMLResponse(
            f"<html dir='rtl'><body style='font-family:sans-serif;background:#0b1120;color:#fff;padding:40px;text-align:center'>"
            f"<h2>تم إلغاء الربط: {error}</h2><a href='/' style='color:#38bdf8'>العودة للاستوديو</a></body></html>"
        )
    try:
        finish_oauth_flow(state, str(request.url))
        return RedirectResponse(url="/?connected=1")
    except Exception as exc:
        return HTMLResponse(
            f"<html dir='rtl'><body style='font-family:sans-serif;background:#0b1120;color:#fff;padding:40px;text-align:center'>"
            f"<h2>فشل ربط القناة</h2><p>{exc}</p><a href='/' style='color:#38bdf8'>العودة للاستوديو</a></body></html>",
            status_code=400,
        )


@app.post("/api/oauth/disconnect")
def oauth_disconnect():
    disconnect_account()
    return {"ok": True}


# ── Live Title + Thumbnail Linter (`title.py`) ───────────────────────────────

class LintTitlePayload(BaseModel):
    title: str
    thumb: str = ""


@app.post("/api/lint-title")
def lint_title_endpoint(payload: LintTitlePayload):
    return score_title_pairing(payload.title, payload.thumb)


# ── Step 1 & 2: Start Analyze & Package Job ──────────────────────────────────

def _run_prepare_job(
    job_id: str,
    *,
    source_type: str,
    video_url: str,
    local_path_str: str,
    uploaded_video_path: Optional[Path],
    uploaded_srt_path: Optional[Path],
    topic_hint: str,
    track: str,
    whisper_model: str,
    lang: str,
) -> None:
    job_dir = JOBS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    try:
        video_path: Optional[Path] = None
        existing_yt_id: Optional[str] = None

        if source_type == "url":
            yt_id = extract_youtube_video_id(video_url)
            if yt_id:
                existing_yt_id = yt_id
                _update_job(
                    job_id,
                    status="processing",
                    progress=25,
                    stageText=f"تم التعرف على فيديو يوتيوب ({yt_id}) — جاري تجهيز البيانات...",
                    existingYoutubeId=yt_id,
                )
            else:
                video_path = download_video_from_url(
                    video_url,
                    job_dir,
                    on_progress=lambda p, msg: _update_job(job_id, progress=p, stageText=msg),
                )
        elif source_type == "local_path":
            clean_p = local_path_str.strip().strip('"').strip("'")
            p = Path(clean_p).expanduser()
            if not p.is_file():
                raise RuntimeError(f"الملف غير موجود على الجهاز: {p}")
            video_path = p
            _update_job(job_id, progress=20, stageText=f"تم فتح الملف المحلي مباشرة: {p.name}")
        elif source_type == "upload" and uploaded_video_path:
            video_path = uploaded_video_path
            _update_job(job_id, progress=20, stageText=f"تم استلام الفيديو: {uploaded_video_path.name}")

        duration_sec = probe_duration_seconds(video_path) if video_path else 0.0
        _update_job(
            job_id,
            videoPath=str(video_path) if video_path else None,
            videoName=video_path.name if video_path else (f"YouTube:{existing_yt_id}" if existing_yt_id else ""),
            durationSeconds=round(duration_sec, 1),
            durationLabel=fmt_mmss(duration_sec) if duration_sec > 0 else "—",
        )

        # Resolve or generate SRT
        srt_path: Optional[Path] = None
        if uploaded_srt_path and uploaded_srt_path.is_file():
            srt_path = uploaded_srt_path
            _update_job(job_id, progress=55, stageText="تم استخدام ملف الترجمة (.srt) المرفق...")
        elif video_path:
            # Check if a matching .srt already exists right next to the video!
            sibling_srt = video_path.with_suffix(".srt")
            target_srt = job_dir / (video_path.stem + ".srt")
            if sibling_srt.is_file() and sibling_srt.stat().st_size > 200:
                shutil.copy2(sibling_srt, target_srt)
                srt_path = target_srt
                _update_job(
                    job_id,
                    progress=55,
                    stageText=f"تم العثور على ملف SRT جاهز بجانب الفيديو ({sibling_srt.name}) — تخطي إعادة التفريغ!",
                )
            else:
                _update_job(
                    job_id,
                    progress=30,
                    stageText=f"جاري التفريغ الصوتي على كارت الشاشة RTX A2000 ({whisper_model})...",
                )
                srt_path = run_transcription(
                    video_path,
                    target_srt,
                    model=whisper_model,
                    lang=lang,
                    prompt=topic_hint,
                )
                # Also save a copy next to local video for convenience
                try:
                    if source_type == "local_path" and not sibling_srt.exists():
                        shutil.copy2(srt_path, sibling_srt)
                except Exception:
                    pass
                _update_job(job_id, progress=65, stageText="اكتمل التفريغ الصوتي! جاري تحليل الصمت والفصول...")

        deadair_info = run_deadair(srt_path) if srt_path else {"totalCuts": 0, "totalRemovedSeconds": 0.0, "longPauses": []}

        _update_job(
            job_id,
            progress=78,
            stageText="جاري توليد العناوين والفصول والوصف والـ Shorts بأسلوب د. محمود...",
            srtPath=str(srt_path) if srt_path else None,
            deadair=deadair_info,
        )

        pkg = generate_ai_youtube_package(
            srt_path=srt_path,
            duration_seconds=duration_sec,
            topic_hint=topic_hint,
            track=track,
            deadair_info=deadair_info,
        )

        readiness = compute_readiness_score(
            pkg=pkg,
            deadair=deadair_info,
            duration_seconds=duration_sec,
            srt_path=srt_path,
            has_cleaned_video=False,
        )

        _update_job(
            job_id,
            status="ready",
            progress=100,
            stageText="جاهز للمراجعة والرفع المباشر على يوتيوب!",
            package=pkg,
            readiness=readiness,
            originalVideoPath=str(video_path) if video_path else None,
        )
    except Exception as exc:
        _update_job(job_id, status="error", stageText=str(exc), error=str(exc))


@app.post("/api/jobs/prepare")
async def prepare_job(
    source_type: str = Form(...),  # "url" | "local_path" | "upload"
    video_url: str = Form(""),
    local_path: str = Form(""),
    topic_hint: str = Form(""),
    track: str = Form("ar"),
    whisper_model: str = Form("large-v3-turbo"),
    lang: str = Form("ar"),
    video_file: Optional[UploadFile] = File(None),
    srt_file: Optional[UploadFile] = File(None),
):
    job_id = f"yt-{uuid.uuid4().hex[:10]}"
    job_dir = JOBS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    uploaded_video_path: Optional[Path] = None
    uploaded_srt_path: Optional[Path] = None

    if source_type == "upload":
        if not video_file or not video_file.filename:
            raise HTTPException(status_code=400, detail="يرجى اختيار ملف فيديو للرفع.")
        uploaded_video_path = job_dir / Path(video_file.filename).name
        with uploaded_video_path.open("wb") as out_f:
            shutil.copyfileobj(video_file.file, out_f)

    if srt_file and srt_file.filename:
        uploaded_srt_path = job_dir / Path(srt_file.filename).name
        with uploaded_srt_path.open("wb") as out_f:
            shutil.copyfileobj(srt_file.file, out_f)

    with _jobs_lock:
        _jobs[job_id] = {
            "jobId": job_id,
            "status": "processing",
            "progress": 3,
            "stageText": "تم إنشاء المهمة وجاري التحضير...",
            "sourceType": source_type,
            "topicHint": topic_hint,
            "track": track,
            "createdAt": datetime.now().isoformat(timespec="seconds"),
            "updatedAt": datetime.now().isoformat(timespec="seconds"),
            "package": None,
            "deadair": None,
            "exportedShorts": [],
            "uploadResult": None,
        }

    t = threading.Thread(
        target=_run_prepare_job,
        args=(job_id,),
        kwargs={
            "source_type": source_type,
            "video_url": video_url,
            "local_path_str": local_path,
            "uploaded_video_path": uploaded_video_path,
            "uploaded_srt_path": uploaded_srt_path,
            "topic_hint": topic_hint,
            "track": track,
            "whisper_model": whisper_model,
            "lang": lang,
        },
        daemon=True,
    )
    t.start()
    return {"jobId": job_id}


@app.get("/api/jobs/{job_id}")
def get_job_status(job_id: str):
    return _get_job(job_id)


@app.get("/api/jobs/{job_id}/srt")
def download_job_srt(job_id: str):
    job = _get_job(job_id)
    srt_p = job.get("srtPath")
    if not srt_p or not Path(srt_p).is_file():
        raise HTTPException(status_code=404, detail="ملف SRT غير متوفر لهذه المهمة.")
    return FileResponse(srt_p, filename=Path(srt_p).name, media_type="text/plain; charset=utf-8")


# ── Export YouTube Shorts Clips with FFmpeg ──────────────────────────────────

class ExportShortsPayload(BaseModel):
    shorts: list[dict[str, Any]]
    vertical: bool = True


@app.post("/api/jobs/{job_id}/export-shorts")
def export_shorts_endpoint(job_id: str, payload: ExportShortsPayload):
    job = _get_job(job_id)
    vpath = job.get("videoPath")
    if not vpath or not Path(vpath).is_file():
        raise HTTPException(status_code=400, detail="لا يوجد ملف فيديو محلي لقصّ مقاطع Shorts منه.")

    out_dir = JOBS_DIR / job_id / "shorts"
    exported = export_shorts_clips(Path(vpath), payload.shorts, out_dir, vertical=payload.vertical)
    _update_job(job_id, exportedShorts=exported)
    return {"ok": True, "shorts": exported, "folder": str(out_dir)}


@app.get("/api/jobs/{job_id}/shorts/{filename}")
def download_short_clip(job_id: str, filename: str):
    safe_name = Path(filename).name
    clip_path = JOBS_DIR / job_id / "shorts" / safe_name
    if not clip_path.is_file():
        raise HTTPException(status_code=404, detail="المقطع غير موجود.")
    return FileResponse(clip_path, filename=safe_name, media_type="video/mp4")


# ── Step 4: Publish / Update Directly to YouTube ─────────────────────────────

@app.post("/api/jobs/{job_id}/publish")
async def publish_to_youtube(
    job_id: str,
    title: str = Form(...),
    description: str = Form(""),
    tags_json: str = Form("[]"),
    privacy_status: str = Form("unlisted"),
    publish_at: str = Form(""),
    playlist_id: str = Form(""),
    pinned_comment: str = Form(""),
    upload_captions: str = Form("true"),
    default_language: str = Form("ar"),
    thumbnail_file: Optional[UploadFile] = File(None),
):
    job = _get_job(job_id)
    job_dir = JOBS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    thumb_path: Optional[Path] = None
    if thumbnail_file and thumbnail_file.filename:
        thumb_path = job_dir / ("thumb_" + Path(thumbnail_file.filename).name)
        with thumb_path.open("wb") as tf:
            shutil.copyfileobj(thumbnail_file.file, tf)

    try:
        tags = json.loads(tags_json) if tags_json else []
        if not isinstance(tags, list):
            tags = []
    except Exception:
        tags = [t.strip() for t in tags_json.split(",") if t.strip()]

    want_captions = upload_captions.lower() in ("true", "1", "yes", "on")
    srt_path = Path(job["srtPath"]) if (want_captions and job.get("srtPath")) else None

    _update_job(job_id, status="uploading", progress=5, stageText="جاري بدء الاتصال بـ YouTube Data API...")

    def _run_upload():
        try:
            existing_id = job.get("existingYoutubeId")
            if existing_id:
                result = update_existing_youtube_video(
                    video_id=existing_id,
                    title=title,
                    description=description,
                    tags=tags,
                    privacy_status=privacy_status,
                    thumbnail_path=thumb_path,
                    srt_path=srt_path,
                    playlist_id=playlist_id.strip() or None,
                    pinned_comment=pinned_comment.strip() or None,
                    default_language=default_language,
                    on_progress=lambda p, msg: _update_job(job_id, progress=p, stageText=msg),
                )
            else:
                vpath = job.get("videoPath")
                if not vpath or not Path(vpath).is_file():
                    raise RuntimeError("ملف الفيديو غير موجود للرفع.")
                result = upload_video_to_youtube(
                    video_path=Path(vpath),
                    title=title,
                    description=description,
                    tags=tags,
                    privacy_status=privacy_status,
                    publish_at=publish_at.strip() or None,
                    default_language=default_language,
                    thumbnail_path=thumb_path,
                    srt_path=srt_path,
                    playlist_id=playlist_id.strip() or None,
                    pinned_comment=pinned_comment.strip() or None,
                    on_progress=lambda p, msg: _update_job(job_id, progress=p, stageText=msg),
                )

            _update_job(
                job_id,
                status="published",
                progress=100,
                stageText="تم النشر على يوتيوب بنجاح!",
                uploadResult=result,
            )
            _save_history_entry(
                {
                    "jobId": job_id,
                    "title": title,
                    "videoId": result["videoId"],
                    "watchUrl": result["watchUrl"],
                    "studioUrl": result["studioUrl"],
                    "privacyStatus": result["privacyStatus"],
                    "publishedAt": datetime.now().isoformat(timespec="seconds"),
                }
            )
        except Exception as exc:
            _update_job(job_id, status="upload_error", stageText=str(exc), error=str(exc))

    threading.Thread(target=_run_upload, daemon=True).start()
    return {"ok": True, "jobId": job_id}


# ── FFmpeg Auto-Clean (Cut Long Silences + Start/End Trim + -14 LUFS Audio) ──

class AutoCleanPayload(BaseModel):
    trim_start: str = ""
    trim_end: str = ""
    cut_silences: bool = True
    normalize_audio: bool = True


@app.post("/api/jobs/{job_id}/auto-clean")
def auto_clean_endpoint(job_id: str, payload: AutoCleanPayload):
    job = _get_job(job_id)
    src_path_str = job.get("originalVideoPath") or job.get("videoPath")
    if not src_path_str or not Path(src_path_str).is_file():
        raise HTTPException(status_code=400, detail="لا يوجد ملف فيديو محلي للمونتاج التلقائي.")

    out_path = JOBS_DIR / job_id / ("cleaned_" + Path(src_path_str).stem + ".mp4")
    trim_s = _mmss_to_seconds(payload.trim_start) if payload.trim_start.strip() else 0.0
    trim_e = _mmss_to_seconds(payload.trim_end) if payload.trim_end.strip() else 0.0
    long_pauses = (job.get("deadair") or {}).get("longPauses") or []

    try:
        res = auto_clean_video_ffmpeg(
            video_path=Path(src_path_str),
            out_path=out_path,
            long_pauses=long_pauses,
            trim_start_sec=trim_s,
            trim_end_sec=trim_e,
            cut_silences=payload.cut_silences,
            normalize_audio=payload.normalize_audio,
        )
        new_readiness = compute_readiness_score(
            pkg=job.get("package") or {},
            deadair=job.get("deadair") or {},
            duration_seconds=probe_duration_seconds(out_path),
            srt_path=Path(job["srtPath"]) if job.get("srtPath") else None,
            has_cleaned_video=True,
        )
        _update_job(
            job_id,
            videoPath=str(out_path),
            durationLabel=res["newDuration"],
            cleanedResult=res,
            readiness=new_readiness,
        )
        return {"ok": True, "cleaned": res, "readiness": new_readiness}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ── All Additional YouTube Agent Skills Endpoints ────────────────────────────

class ScriptPayload(BaseModel):
    idea: str
    target_minutes: int = 12
    track: str = "ar"


@app.post("/api/skills/script")
def skill_script(payload: ScriptPayload):
    try:
        return run_script_skill(payload.idea, payload.target_minutes, payload.track)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/skills/retention")
async def skill_retention(
    video_title: str = Form(""),
    csv_file: UploadFile = File(...),
):
    tmp_dir = DATA_DIR / "retention_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    dst = tmp_dir / f"{uuid.uuid4().hex[:8]}_{Path(csv_file.filename or 'ret.csv').name}"
    with dst.open("wb") as f:
        shutil.copyfileobj(csv_file.file, f)
    try:
        return run_retention_skill(dst, video_title=video_title)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        dst.unlink(missing_ok=True)


class CommentsPayload(BaseModel):
    pasted_comments: str = ""
    youtube_url_or_id: str = ""


@app.post("/api/skills/comments")
def skill_comments(payload: CommentsPayload):
    vid = extract_youtube_video_id(payload.youtube_url_or_id) or payload.youtube_url_or_id.strip()
    try:
        return run_comments_skill(pasted_comments=payload.pasted_comments, youtube_video_id=vid)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class PlanPayload(BaseModel):
    hours_per_week: int = 4
    focus: str = ""


@app.post("/api/skills/plan")
def skill_plan(payload: PlanPayload):
    try:
        return run_plan_skill(payload.hours_per_week, payload.focus)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class AuditPayload(BaseModel):
    manual_notes: str = ""


@app.post("/api/skills/audit")
def skill_audit(payload: AuditPayload):
    try:
        return run_audit_skill(payload.manual_notes)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class ViralPayload(BaseModel):
    niche_topic: str = ""
    json_data: str = ""


@app.post("/api/skills/viral")
def skill_viral(payload: ViralPayload):
    try:
        return run_viral_skill(payload.niche_topic, payload.json_data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


if STATIC_DIR.is_dir():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
