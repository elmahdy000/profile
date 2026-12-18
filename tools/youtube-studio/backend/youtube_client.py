"""
Official YouTube Data API v3 OAuth 2.0 Client & Resumable Uploader.
Runs strictly locally on localhost:8787 — never exposes credentials or tokens.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Callable, Optional

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

BASE_DIR = Path(__file__).resolve().parent.parent
CREDS_DIR = BASE_DIR / "credentials"
CLIENT_SECRET_PATH = CREDS_DIR / "client_secret.json"
TOKEN_PATH = CREDS_DIR / "token.json"
SETTINGS_PATH = CREDS_DIR / "settings.json"

SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/youtube.readonly",
]

REDIRECT_URI = "http://localhost:8787/api/oauth/callback"

# Allow HTTP on localhost only for Google OAuth2 local redirect
os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"
os.environ["OAUTHLIB_RELAX_TOKEN_SCOPE"] = "1"

_active_flows: dict[str, Flow] = {}


def ensure_dirs() -> None:
    CREDS_DIR.mkdir(parents=True, exist_ok=True)


def load_settings() -> dict[str, Any]:
    ensure_dirs()
    data: dict[str, Any] = {}
    if SETTINGS_PATH.is_file():
        try:
            data = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
        except Exception:
            data = {}
    # Optionally fallback to workspace .env GEMINI_API_KEY without ever returning it raw to client
    if not data.get("gemini_api_key"):
        for env_path in [BASE_DIR.parent.parent / ".env", BASE_DIR.parent.parent / "artifacts" / "api-server" / ".env"]:
            if env_path.is_file():
                for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
                    t = line.strip()
                    if t.startswith("GEMINI_API_KEY="):
                        val = t.split("=", 1)[1].strip().strip('"').strip("'")
                        if val:
                            data["gemini_api_key"] = val
                            break
            if data.get("gemini_api_key"):
                break
    return data


def save_settings(patch: dict[str, Any]) -> None:
    ensure_dirs()
    current = {}
    if SETTINGS_PATH.is_file():
        try:
            current = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
        except Exception:
            current = {}
    for k, v in patch.items():
        if v is not None:
            current[k] = v
    SETTINGS_PATH.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")


def save_client_secret(raw_json: str) -> dict[str, Any]:
    ensure_dirs()
    parsed = json.loads(raw_json)
    if "web" not in parsed and "installed" not in parsed:
        raise ValueError("ملف client_secret.json غير صالح — يجب أن يحتوي على مفتاح 'web' أو 'installed'.")
    CLIENT_SECRET_PATH.write_text(json.dumps(parsed, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "type": "web" if "web" in parsed else "installed"}


def has_client_secret() -> bool:
    return CLIENT_SECRET_PATH.is_file()


def get_credentials() -> Optional[Credentials]:
    ensure_dirs()
    if not TOKEN_PATH.is_file():
        return None
    try:
        creds = Credentials.from_authorized_user_file(str(TOKEN_PATH), SCOPES)
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
            TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
        if creds and creds.valid:
            return creds
    except Exception:
        return None
    return None


def start_oauth_flow() -> str:
    if not has_client_secret():
        raise RuntimeError("يرجى حفظ ملف client_secret.json من Google Cloud Console أولاً في الإعدادات.")
    flow = Flow.from_client_secrets_file(
        str(CLIENT_SECRET_PATH),
        scopes=SCOPES,
        redirect_uri=REDIRECT_URI,
    )
    auth_url, state = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
    )
    _active_flows[state] = flow
    return auth_url


def finish_oauth_flow(state: str, full_callback_url: str) -> dict[str, Any]:
    flow = _active_flows.pop(state, None)
    if flow is None:
        if not has_client_secret():
            raise RuntimeError("Missing client_secret.json")
        flow = Flow.from_client_secrets_file(
            str(CLIENT_SECRET_PATH),
            scopes=SCOPES,
            state=state,
            redirect_uri=REDIRECT_URI,
        )
    flow.fetch_token(authorization_response=full_callback_url)
    creds = flow.credentials
    ensure_dirs()
    TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
    return get_channel_status()


def disconnect_account() -> None:
    if TOKEN_PATH.is_file():
        TOKEN_PATH.unlink()


def get_youtube_service():
    creds = get_credentials()
    if not creds:
        raise RuntimeError("القناة غير مربوطة بعد. اضغط «ربط قناة يوتيوب» أولاً.")
    return build("youtube", "v3", credentials=creds, cache_discovery=False)


def get_channel_status() -> dict[str, Any]:
    creds = get_credentials()
    settings = load_settings()
    base = {
        "has_client_secret": has_client_secret(),
        "has_gemini_key": bool(settings.get("gemini_api_key")),
        "connected": False,
        "channel": None,
        "playlists": [],
        "redirect_uri": REDIRECT_URI,
    }
    if not creds:
        return base
    try:
        yt = build("youtube", "v3", credentials=creds, cache_discovery=False)
        ch_res = yt.channels().list(part="snippet,statistics", mine=True).execute()
        items = ch_res.get("items") or []
        if items:
            ch = items[0]
            sn = ch.get("snippet", {})
            st = ch.get("statistics", {})
            base["connected"] = True
            base["channel"] = {
                "id": ch.get("id"),
                "title": sn.get("title"),
                "customUrl": sn.get("customUrl"),
                "thumbnail": (sn.get("thumbnails", {}).get("default") or {}).get("url"),
                "subscribers": st.get("subscriberCount"),
                "videoCount": st.get("videoCount"),
            }
        pl_res = yt.playlists().list(part="snippet", mine=True, maxResults=50).execute()
        base["playlists"] = [
            {"id": p["id"], "title": p.get("snippet", {}).get("title", "")}
            for p in (pl_res.get("items") or [])
        ]
    except Exception as exc:
        base["error"] = str(exc)
    return base


def upload_video_to_youtube(
    *,
    video_path: Path,
    title: str,
    description: str,
    tags: list[str],
    privacy_status: str = "unlisted",
    publish_at: Optional[str] = None,
    category_id: str = "27",  # 27 = Education
    default_language: str = "ar",
    thumbnail_path: Optional[Path] = None,
    srt_path: Optional[Path] = None,
    playlist_id: Optional[str] = None,
    pinned_comment: Optional[str] = None,
    on_progress: Optional[Callable[[int, str], None]] = None,
) -> dict[str, Any]:
    yt = get_youtube_service()
    clean_tags = [t.strip() for t in tags if t and t.strip()][:25]

    status_body: dict[str, Any] = {
        "privacyStatus": "private" if publish_at else privacy_status,
        "selfDeclaredMadeForKids": False,
    }
    if publish_at:
        status_body["publishAt"] = publish_at

    body = {
        "snippet": {
            "title": title[:100],
            "description": description[:5000],
            "tags": clean_tags,
            "categoryId": category_id,
            "defaultLanguage": default_language,
            "defaultAudioLanguage": default_language,
        },
        "status": status_body,
    }

    media = MediaFileUpload(
        str(video_path),
        chunksize=8 * 1024 * 1024,
        resumable=True,
        mimetype="video/*",
    )

    if on_progress:
        on_progress(5, "جاري بدء الرفع المباشر إلى يوتيوب...")

    req = yt.videos().insert(part="snippet,status", body=body, media_body=media)
    response = None
    while response is None:
        status, response = req.next_chunk()
        if status and on_progress:
            pct = 5 + int(status.progress() * 75)
            on_progress(pct, f"جاري رفع الفيديو على يوتيوب... {int(status.progress() * 100)}%")

    video_id = response["id"]
    warnings: list[str] = []

    if thumbnail_path and thumbnail_path.is_file():
        if on_progress:
            on_progress(84, "جاري رفع الصورة المصغّرة (Thumbnail)...")
        try:
            yt.thumbnails().set(
                videoId=video_id,
                media_body=MediaFileUpload(str(thumbnail_path), mimetype="image/*"),
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّر رفع الصورة المصغّرة (تأكد أن القناة موثّقة برقم هاتف): {exc}")

    if srt_path and srt_path.is_file():
        if on_progress:
            on_progress(90, "جاري رفع ملف الترجمة (SRT)...")
        try:
            yt.captions().insert(
                part="snippet",
                body={
                    "snippet": {
                        "videoId": video_id,
                        "language": default_language,
                        "name": "العربية" if default_language == "ar" else "English",
                        "isDraft": False,
                    }
                },
                media_body=MediaFileUpload(str(srt_path), mimetype="application/octet-stream"),
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّر رفع الترجمة التلقائية: {exc}")

    if playlist_id:
        if on_progress:
            on_progress(94, "جاري إضافة الفيديو لقائمة التشغيل...")
        try:
            yt.playlistItems().insert(
                part="snippet",
                body={
                    "snippet": {
                        "playlistId": playlist_id,
                        "resourceId": {"kind": "youtube#video", "videoId": video_id},
                    }
                },
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّرت الإضافة لقائمة التشغيل: {exc}")

    if pinned_comment and pinned_comment.strip():
        if on_progress:
            on_progress(97, "جاري نشر التعليق الأول...")
        try:
            yt.commentThreads().insert(
                part="snippet",
                body={
                    "snippet": {
                        "videoId": video_id,
                        "topLevelComment": {"snippet": {"textOriginal": pinned_comment.strip()}},
                    }
                },
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّر نشر التعليق (قد يكون الفيديو خاصاً أو التعليقات معطلة): {exc}")

    if on_progress:
        on_progress(100, "تم الرفع بنجاح على يوتيوب!")

    return {
        "videoId": video_id,
        "watchUrl": f"https://www.youtube.com/watch?v={video_id}",
        "studioUrl": f"https://studio.youtube.com/video/{video_id}/edit",
        "privacyStatus": status_body["privacyStatus"],
        "warnings": warnings,
    }


def update_existing_youtube_video(
    *,
    video_id: str,
    title: str,
    description: str,
    tags: list[str],
    privacy_status: Optional[str] = None,
    category_id: str = "27",
    thumbnail_path: Optional[Path] = None,
    srt_path: Optional[Path] = None,
    playlist_id: Optional[str] = None,
    pinned_comment: Optional[str] = None,
    default_language: str = "ar",
    on_progress: Optional[Callable[[int, str], None]] = None,
) -> dict[str, Any]:
    yt = get_youtube_service()
    if on_progress:
        on_progress(25, "جاري تحديث عنوان ووصف وفصول الفيديو على يوتيوب...")

    body: dict[str, Any] = {
        "id": video_id,
        "snippet": {
            "title": title[:100],
            "description": description[:5000],
            "tags": [t.strip() for t in tags if t and t.strip()][:25],
            "categoryId": category_id,
            "defaultLanguage": default_language,
        },
    }
    parts = "snippet"
    if privacy_status:
        body["status"] = {"privacyStatus": privacy_status}
        parts = "snippet,status"

    yt.videos().update(part=parts, body=body).execute()
    warnings: list[str] = []

    if thumbnail_path and thumbnail_path.is_file():
        if on_progress:
            on_progress(60, "جاري رفع الصورة المصغّرة...")
        try:
            yt.thumbnails().set(
                videoId=video_id,
                media_body=MediaFileUpload(str(thumbnail_path), mimetype="image/*"),
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّر تحديث الصورة المصغّرة: {exc}")

    if srt_path and srt_path.is_file():
        if on_progress:
            on_progress(78, "جاري رفع ملف الترجمة (SRT)...")
        try:
            yt.captions().insert(
                part="snippet",
                body={
                    "snippet": {
                        "videoId": video_id,
                        "language": default_language,
                        "name": "العربية" if default_language == "ar" else "English",
                        "isDraft": False,
                    }
                },
                media_body=MediaFileUpload(str(srt_path), mimetype="application/octet-stream"),
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّر رفع الترجمة: {exc}")

    if playlist_id:
        try:
            yt.playlistItems().insert(
                part="snippet",
                body={
                    "snippet": {
                        "playlistId": playlist_id,
                        "resourceId": {"kind": "youtube#video", "videoId": video_id},
                    }
                },
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّرت الإضافة لقائمة التشغيل: {exc}")

    if pinned_comment and pinned_comment.strip():
        try:
            yt.commentThreads().insert(
                part="snippet",
                body={
                    "snippet": {
                        "videoId": video_id,
                        "topLevelComment": {"snippet": {"textOriginal": pinned_comment.strip()}},
                    }
                },
            ).execute()
        except Exception as exc:
            warnings.append(f"تعذّر نشر التعليق: {exc}")

    if on_progress:
        on_progress(100, "تم تحديث الفيديو على يوتيوب بنجاح!")

    return {
        "videoId": video_id,
        "watchUrl": f"https://www.youtube.com/watch?v={video_id}",
        "studioUrl": f"https://studio.youtube.com/video/{video_id}/edit",
        "privacyStatus": privacy_status or "unchanged",
        "warnings": warnings,
    }
