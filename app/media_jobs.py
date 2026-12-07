from __future__ import annotations

import asyncio
import base64
import json
import secrets
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Mapping
from typing import TYPE_CHECKING, Any

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse, StreamingResponse

from app.colab_manager import RuntimeState

if TYPE_CHECKING:
    from app.audit import AuditLogger
    from app.colab_manager import ColabManager

_MAX_JOBS = 128
_MAX_IMAGE_CACHE = 24
_SYNC_FAST_RETURN_SEC = 8.0
_SYNC_HEARTBEAT_SEC = 15.0
_MAX_MEDIA_JOB_SEC = 2400.0


def _extract_error_obj(resp: httpx.Response, default_msg: str) -> dict[str, Any]:
    try:
        parsed = resp.json()
        if isinstance(parsed, dict):
            err = parsed.get("error") or (parsed.get("detail") if isinstance(parsed.get("detail"), dict) else None)
            if isinstance(err, dict):
                return err
            detail = parsed.get("detail")
            if isinstance(detail, str) and detail.strip():
                return {"message": detail.strip(), "type": "server_error"}
    except Exception:
        pass
    text = resp.text[:400].strip() if hasattr(resp, "text") else ""
    return {"message": text or default_msg, "type": "server_error"}


class MediaJobBroker:
    """Controller-side async job broker for MiniMax-H3 video and image requests.

    Ensures callers (especially behind Cloudflare 100s/120s origin read timeouts) get an
    immediate response during Colab GPU provisioning/loading and slow diffusion sampling.
    """

    def __init__(
        self,
        manager: ColabManager,
        audit: AuditLogger,
        *,
        media_manager: ColabManager | None = None,
    ) -> None:
        self.manager = manager
        self.audit = audit
        self.media_manager = media_manager
        self._jobs: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._img_bytes: OrderedDict[str, tuple[bytes, str]] = OrderedDict()
        self._tasks: set[asyncio.Task[Any]] = set()

    def _target_manager(self) -> ColabManager:
        cfg = self.manager.store.config
        if self.media_manager is not None and cfg.media_slot_enabled and cfg.engine != "sd_cpp_h3":
            return self.media_manager
        return self.manager

    def _job_manager(self, rec: dict[str, Any]) -> ColabManager:
        if rec.get("_slot_id") == "media" and self.media_manager is not None:
            return self.media_manager
        if rec.get("_slot_id") == "llm":
            return self.manager
        return self._target_manager()

    @property
    def active_job_count(self) -> int:
        return sum(1 for rec in self._jobs.values() if rec.get("status") in ("queued", "in_progress"))

    def active_job_count_for(self, slot_id: str) -> int:
        return sum(
            1
            for rec in self._jobs.values()
            if rec.get("_slot_id", "llm") == slot_id and rec.get("status") in ("queued", "in_progress")
        )

    async def shutdown(self) -> None:
        for t in list(self._tasks):
            if not t.done():
                t.cancel()
                try:
                    await t
                except (asyncio.CancelledError, Exception):
                    pass
        self._tasks.clear()

    def check_can_accept(self) -> str | None:
        """Return a rejection message if the target slot is offline and auto-wake is disabled."""
        mgr = self._target_manager()
        cfg = mgr._effective_cfg()
        if mgr.state in (RuntimeState.PROVISIONING, RuntimeState.DEPLOYING, RuntimeState.RUNNING):
            return None
        if cfg.auto_wake_on_request:
            return None
        slot_name = "MiniMax-H3 媒体槽位" if mgr.slot_id == "media" else "Colab 模型服务"
        return (
            f"{slot_name}当前处于 {mgr.state.value} 状态，未开启按需自动唤醒。"
            "请在控制 Web 手动启动后再试。"
        )

    def _prune_jobs(self) -> None:
        while len(self._jobs) > _MAX_JOBS:
            old_id, _ = self._jobs.popitem(last=False)
            self._img_bytes.pop(old_id, None)
        while len(self._img_bytes) > _MAX_IMAGE_CACHE:
            self._img_bytes.popitem(last=False)

    def _track_task(self, coro: Any) -> asyncio.Task[Any]:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    def _stage_detail_from_manager(self, mgr: ColabManager | None = None) -> str:
        m = mgr or self._target_manager()
        st = m.state
        sub = (m.stage or "").strip()
        if st == RuntimeState.PROVISIONING:
            return f"正在抢占分配 Colab GPU ({sub or 'provisioning'})"
        if st == RuntimeState.DEPLOYING:
            gpu = m.active_gpu_type or "GPU"
            return f"GPU ({gpu}) 正在下载/加载 H3 模型与初始化服务 ({sub or 'loading'})"
        if st == RuntimeState.STOPPING:
            return "正在安全停止旧实例，随后重新排队"
        if st == RuntimeState.RUNNING:
            return "实例已就绪，正在提交至推理队列"
        return f"正在唤醒 GPU 实例 ({st.value})"

    def _public_job_view(self, rec: dict[str, Any]) -> dict[str, Any]:
        if rec["kind"] == "video":
            out: dict[str, Any] = {
                "id": rec["id"],
                "object": "video",
                "model": rec["model"],
                "status": rec["status"],
                "stage": rec.get("stage", rec["status"]),
                "stage_detail": rec.get("stage_detail", ""),
                "progress": rec.get("progress", 0),
                "step": rec.get("step", 0),
                "total_steps": rec.get("total_steps", 0),
                "prompt": rec.get("prompt", ""),
                "size": rec.get("size", ""),
                "width": rec.get("width"),
                "height": rec.get("height"),
                "seconds": rec.get("seconds"),
                "video_frames": rec.get("video_frames"),
                "fps": rec.get("fps", 24),
                "has_audio": True,
                "output_format": rec.get("output_format", "mp4"),
                "mime_type": rec.get("mime_type", "video/mp4"),
                "created_at": rec["created_at"],
                "completed_at": rec.get("completed_at"),
                "content_url": f"/v1/videos/{rec['id']}/content",
                "error": rec.get("error"),
            }
            if rec.get("b64_json"):
                out["b64_json"] = rec["b64_json"]
            return out

        out = {
            "id": rec["id"],
            "object": "image.task",
            "model": rec["model"],
            "status": rec["status"],
            "stage": rec.get("stage", rec["status"]),
            "stage_detail": rec.get("stage_detail", ""),
            "progress": rec.get("progress", 0),
            "step": rec.get("step", 0),
            "total_steps": rec.get("total_steps", 0),
            "width": rec.get("width", 1024),
            "height": rec.get("height", 1024),
            "output_format": rec.get("output_format", "png"),
            "created": rec["created_at"],
            "created_at": rec["created_at"],
            "completed_at": rec.get("completed_at"),
            "content_url": f"/v1/images/tasks/{rec['id']}/content",
            "error": rec.get("error"),
        }
        if rec.get("result") is not None:
            res = rec["result"]
            out["data"] = res.get("data", [])
            if res.get("width"):
                out["width"] = res["width"]
            if res.get("height"):
                out["height"] = res["height"]
            if res.get("output_format"):
                out["output_format"] = res["output_format"]
        return out

    async def _wait_for_upstream_ready(
        self, rec: dict[str, Any], *, client_ip: str
    ) -> tuple[str, str] | None:
        mgr = self._job_manager(rec)
        if mgr.state == RuntimeState.RUNNING and mgr.upstream_url:
            rec["_bound_upstream_url"] = mgr.upstream_url
            rec["_bound_upstream_key"] = mgr.upstream_api_key or ""
            return mgr.upstream_url, mgr.upstream_api_key or ""

        wake_task = asyncio.create_task(mgr.ensure_running_for_request(trigger_ip=client_ip))
        try:
            while not wake_task.done():
                rec["stage"] = mgr.state.value.lower()
                rec["stage_detail"] = self._stage_detail_from_manager(mgr)
                mgr.touch_activity()
                try:
                    await asyncio.wait_for(asyncio.shield(wake_task), timeout=1.0)
                except asyncio.TimeoutError:
                    continue
            ready = await wake_task
        except asyncio.CancelledError:
            if not wake_task.done():
                wake_task.cancel()
            raise
        except Exception as exc:
            rec["status"] = "failed"
            rec["stage"] = "failed"
            rec["status_code"] = 503
            rec["completed_at"] = int(time.time())
            rec["error"] = {"message": f"GPU 实例唤醒失败: {exc}", "type": "service_unavailable"}
            return None

        if not ready or not mgr.upstream_url:
            rec["status"] = "failed"
            rec["stage"] = "failed"
            rec["status_code"] = 503
            rec["completed_at"] = int(time.time())
            rec["error"] = {
                "message": mgr.last_error or f"Colab 模型服务当前处于 {mgr.state.value} 状态，未能就绪。",
                "type": "service_unavailable",
            }
            return None

        rec["_bound_upstream_url"] = mgr.upstream_url
        rec["_bound_upstream_key"] = mgr.upstream_api_key or ""
        return mgr.upstream_url, mgr.upstream_api_key or ""

    def submit_video_job(
        self,
        *,
        raw_body: bytes,
        content_type: str,
        model: str,
        http_client: httpx.AsyncClient,
        client_ip: str,
        include_b64: bool = False,
        force_sync_upstream: bool = False,
    ) -> dict[str, Any]:
        """Enqueue a video generation job and advance it asynchronously in background."""
        mgr = self._target_manager()
        job_id = f"vid_{secrets.token_hex(10)}"
        now = int(time.time())
        is_running = mgr.state == RuntimeState.RUNNING and bool(mgr.upstream_url)
        prompt_preview = ""
        if content_type and "json" in content_type.lower() and raw_body:
            try:
                obj = json.loads(raw_body)
                if isinstance(obj, dict):
                    prompt_preview = str(obj.get("prompt") or "")[:300]
            except Exception:
                pass

        rec: dict[str, Any] = {
            "id": job_id,
            "kind": "video",
            "_slot_id": mgr.slot_id,
            "model": model or (mgr.active_model_alias or "minimax-h3-uncensored"),
            "status": "queued",
            "stage": "queued" if is_running else mgr.state.value.lower(),
            "stage_detail": "正在提交至 MiniMax-H3 视频队列..." if is_running else self._stage_detail_from_manager(mgr),
            "progress": 0,
            "step": 0,
            "total_steps": 0,
            "prompt": prompt_preview,
            "size": "",
            "width": None,
            "height": None,
            "seconds": None,
            "video_frames": None,
            "fps": 24,
            "output_format": "mp4",
            "mime_type": "video/mp4",
            "created_at": now,
            "completed_at": None,
            "error": None,
            "status_code": 200,
            "b64_json": None,
            "_raw_body": raw_body,
            "_content_type": content_type or "application/json",
            "_include_b64": include_b64,
            "_force_sync_upstream": force_sync_upstream,
            "_remote_id": None,
            "_bound_upstream_url": mgr.upstream_url or "",
            "_bound_upstream_key": mgr.upstream_api_key or "",
            "_done_event": asyncio.Event(),
        }
        mgr.touch_activity()
        self._jobs[job_id] = rec
        self._prune_jobs()
        self._track_task(self._drive_video_job(job_id, http_client, client_ip))
        return self._public_job_view(rec)

    async def _drive_video_job(
        self, job_id: str, http_client: httpx.AsyncClient, client_ip: str
    ) -> None:
        rec = self._jobs.get(job_id)
        if rec is None:
            return
        mgr = self._job_manager(rec)
        done_ev: asyncio.Event = rec["_done_event"]
        try:
            ready_pair = await self._wait_for_upstream_ready(rec, client_ip=client_ip)
            if ready_pair is None:
                return
            up_url, up_key = ready_pair
            raw_body: bytes = rec.get("_raw_body") or b""
            ct = str(rec.get("_content_type") or "application/json")
            # Release caller upload buffer immediately once forwarded
            rec["_raw_body"] = b""

            if rec.get("_force_sync_upstream") and "json" in ct.lower() and raw_body:
                try:
                    parsed = json.loads(raw_body)
                    if isinstance(parsed, dict):
                        parsed.pop("sync", None)
                        parsed.pop("wait", None)
                        raw_body = json.dumps(parsed).encode("utf-8")
                except Exception:
                    pass

            rec["stage"] = "submitting"
            rec["stage_detail"] = "正在提交任务至远端 MiniMax-H3 节点..."
            headers = {
                "Authorization": f"Bearer {up_key}",
                "Content-Type": ct,
                "Accept-Encoding": "identity",
                "User-Agent": "Mozilla/5.0 (compatible; ColabController/1.0)",
            }
            sub_r = await http_client.post(f"{up_url}/v1/videos", headers=headers, content=raw_body, timeout=45.0)
            if sub_r.status_code != 200:
                rec["status"] = "failed"
                rec["stage"] = "failed"
                rec["status_code"] = sub_r.status_code
                rec["completed_at"] = int(time.time())
                rec["error"] = _extract_error_obj(sub_r, f"Upstream returned HTTP {sub_r.status_code}")
                return

            sub_data = sub_r.json()
            remote_id = str(sub_data.get("id") or "")
            if not remote_id:
                rec["status"] = "failed"
                rec["stage"] = "failed"
                rec["status_code"] = 502
                rec["completed_at"] = int(time.time())
                rec["error"] = {"message": "Upstream did not return a video job id", "type": "bad_gateway"}
                return

            rec["_remote_id"] = remote_id
            for k in ("prompt", "size", "width", "height", "seconds", "video_frames", "fps", "output_format", "mime_type", "total_steps", "step"):
                if sub_data.get(k) is not None:
                    rec[k] = sub_data[k]
            rec["status"] = str(sub_data.get("status") or "queued")
            rec["stage"] = str(sub_data.get("stage") or rec["status"])
            rec["progress"] = int(sub_data.get("progress") or 0)
            rec["stage_detail"] = f"已入队 ({rec['stage']})"

            deadline = time.monotonic() + _MAX_MEDIA_JOB_SEC
            transient_errors = 0
            while time.monotonic() < deadline:
                if rec["status"] in ("completed", "failed", "cancelled"):
                    break
                await asyncio.sleep(1.8)
                mgr.touch_activity()
                try:
                    poll_r = await http_client.get(
                        f"{up_url}/v1/videos/{remote_id}",
                        headers={"Authorization": f"Bearer {up_key}", "Accept-Encoding": "identity"},
                        timeout=15.0,
                    )
                except Exception as exc:
                    transient_errors += 1
                    if transient_errors >= 8:
                        rec["status"] = "failed"
                        rec["stage"] = "failed"
                        rec["status_code"] = 502
                        rec["completed_at"] = int(time.time())
                        rec["error"] = {"message": f"轮询远端视频任务连接中断: {exc}", "type": "bad_gateway"}
                        return
                    continue

                if poll_r.status_code >= 500:
                    transient_errors += 1
                    if transient_errors >= 8:
                        rec["status"] = "failed"
                        rec["stage"] = "failed"
                        rec["status_code"] = poll_r.status_code
                        rec["completed_at"] = int(time.time())
                        rec["error"] = _extract_error_obj(poll_r, "Upstream status query failed")
                        return
                    continue
                transient_errors = 0

                if poll_r.status_code != 200:
                    rec["status"] = "failed"
                    rec["stage"] = "failed"
                    rec["status_code"] = poll_r.status_code
                    rec["completed_at"] = int(time.time())
                    rec["error"] = _extract_error_obj(poll_r, f"Upstream query HTTP {poll_r.status_code}")
                    return

                st_obj = poll_r.json()
                for k in ("status", "stage", "progress", "step", "total_steps", "output_format", "mime_type", "fps", "video_frames", "error"):
                    if st_obj.get(k) is not None:
                        rec[k] = st_obj[k]
                rec["stage_detail"] = f"远端生成中 ({rec['stage']} {rec['progress']}%)"
                if rec["status"] == "completed":
                    rec["progress"] = 100
                    rec["stage"] = "completed"
                    rec["stage_detail"] = "有声视频生成完成"
                    rec["completed_at"] = int(time.time())
                    if rec.get("_include_b64"):
                        dl_r = await http_client.get(
                            f"{up_url}/v1/videos/{remote_id}/content",
                            headers={"Authorization": f"Bearer {up_key}"},
                            timeout=60.0,
                        )
                        if dl_r.status_code == 200:
                            rec["b64_json"] = base64.b64encode(dl_r.content).decode("ascii")
                    return
                if rec["status"] in ("failed", "cancelled"):
                    rec["status_code"] = 500
                    rec["completed_at"] = int(time.time())
                    rec["stage_detail"] = f"任务{rec['status']}"
                    return

            if rec["status"] not in ("completed", "failed", "cancelled"):
                rec["status"] = "failed"
                rec["stage"] = "timeout"
                rec["status_code"] = 504
                rec["completed_at"] = int(time.time())
                rec["error"] = {"message": "Video generation exceeded maximum timeout", "type": "timeout"}
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            rec["status"] = "failed"
            rec["stage"] = "failed"
            rec["status_code"] = 502
            rec["completed_at"] = int(time.time())
            rec["error"] = {"message": f"视频后台任务异常: {exc}", "type": "server_error"}
        finally:
            rec["_raw_body"] = b""
            done_ev.set()

    async def get_video_job(self, http_client: httpx.AsyncClient, video_id: str) -> tuple[int, dict[str, Any]]:
        rec = self._jobs.get(video_id)
        if rec is not None:
            return 200, self._public_job_view(rec)

        mgr = self._target_manager()
        if mgr.state != RuntimeState.RUNNING or not mgr.upstream_url:
            return 404, {"error": {"message": f"Video job {video_id} not found", "type": "invalid_request_error"}}

        up_url = mgr.upstream_url
        up_key = mgr.upstream_api_key or ""
        try:
            r = await http_client.get(
                f"{up_url}/v1/videos/{video_id}",
                headers={"Authorization": f"Bearer {up_key}", "Accept-Encoding": "identity"},
                timeout=15.0,
            )
            return r.status_code, r.json()
        except Exception as exc:
            return 502, {"error": {"message": f"Upstream query failed: {exc}", "type": "bad_gateway"}}

    def resolve_video_content(self, video_id: str) -> tuple[str | None, str, str, int, str, ColabManager]:
        """Return (upstream_url, upstream_key, remote_video_id, error_status, error_msg, slot_manager)."""
        rec = self._jobs.get(video_id)
        if rec is not None:
            mgr = self._job_manager(rec)
            if rec.get("status") != "completed" or not rec.get("_remote_id"):
                return None, "", "", 409, f"Video job {video_id} is {rec.get('status', 'queued')}, content not ready yet", mgr
            up_url = str(rec.get("_bound_upstream_url") or mgr.upstream_url or "")
            up_key = str(rec.get("_bound_upstream_key") or mgr.upstream_api_key or "")
            if not up_url:
                return None, "", "", 503, "Upstream video storage unavailable", mgr
            return up_url, up_key, str(rec["_remote_id"]), 200, "", mgr

        mgr = self._target_manager()
        if mgr.state != RuntimeState.RUNNING or not mgr.upstream_url:
            return None, "", "", 404, f"Video {video_id} not found", mgr
        return mgr.upstream_url, mgr.upstream_api_key or "", video_id, 200, "", mgr

    def submit_image_job(
        self,
        *,
        raw_body: bytes,
        content_type: str,
        model: str,
        is_edit: bool,
        http_client: httpx.AsyncClient,
        client_ip: str,
    ) -> dict[str, Any]:
        """Enqueue an image generation/edit job and advance it asynchronously in background."""
        mgr = self._target_manager()
        job_id = f"img_{secrets.token_hex(10)}"
        now = int(time.time())
        is_running = mgr.state == RuntimeState.RUNNING and bool(mgr.upstream_url)
        rec: dict[str, Any] = {
            "id": job_id,
            "kind": "image",
            "_slot_id": mgr.slot_id,
            "model": model or "minimax-h3-image",
            "status": "queued",
            "stage": "queued" if is_running else mgr.state.value.lower(),
            "stage_detail": "正在提交至 H3-Image 图像队列..." if is_running else self._stage_detail_from_manager(mgr),
            "progress": 0,
            "step": 0,
            "total_steps": 6,
            "width": 1024,
            "height": 1024,
            "output_format": "png",
            "created_at": now,
            "completed_at": None,
            "result": None,
            "error": None,
            "status_code": 200,
            "_raw_body": raw_body,
            "_content_type": content_type or "application/json",
            "_is_edit": is_edit,
            "_remote_id": None,
            "_bound_upstream_url": mgr.upstream_url or "",
            "_bound_upstream_key": mgr.upstream_api_key or "",
            "_done_event": asyncio.Event(),
        }
        mgr.touch_activity()
        self._jobs[job_id] = rec
        self._prune_jobs()
        self._track_task(self._drive_image_job(job_id, http_client, client_ip))
        return self._public_job_view(rec)

    def _cache_image_result(self, job_id: str, rec: dict[str, Any], payload: dict[str, Any]) -> None:
        rec["result"] = payload
        rec["status"] = "completed"
        rec["stage"] = "completed"
        rec["stage_detail"] = "图像生成完成"
        rec["progress"] = 100
        rec["completed_at"] = int(time.time())
        if payload.get("width"):
            rec["width"] = payload["width"]
        if payload.get("height"):
            rec["height"] = payload["height"]
        fmt = str(payload.get("output_format") or rec.get("output_format") or "png").lower()
        rec["output_format"] = fmt
        imgs = payload.get("data") or []
        if isinstance(imgs, list) and imgs and isinstance(imgs[0], dict) and imgs[0].get("b64_json"):
            try:
                raw_img = base64.b64decode(imgs[0]["b64_json"])
                mime = f"image/{'jpeg' if fmt in ('jpg', 'jpeg') else fmt}"
                self._img_bytes[job_id] = (raw_img, mime)
                self._prune_jobs()
            except Exception:
                pass

    async def _drive_image_job(
        self, job_id: str, http_client: httpx.AsyncClient, client_ip: str
    ) -> None:
        rec = self._jobs.get(job_id)
        if rec is None:
            return
        mgr = self._job_manager(rec)
        done_ev: asyncio.Event = rec["_done_event"]
        try:
            ready_pair = await self._wait_for_upstream_ready(rec, client_ip=client_ip)
            if ready_pair is None:
                return
            up_url, up_key = ready_pair
            raw_body: bytes = rec.get("_raw_body") or b""
            ct = str(rec.get("_content_type") or "application/json")
            is_edit = bool(rec.get("_is_edit"))
            rec["_raw_body"] = b""

            rec["stage"] = "submitting"
            rec["stage_detail"] = "正在提交至远端 H3-Image 引擎..."
            headers = {
                "Authorization": f"Bearer {up_key}",
                "Content-Type": ct,
                "Accept-Encoding": "identity",
                "User-Agent": "Mozilla/5.0 (compatible; ColabController/1.0)",
            }
            mode_qs = "edit" if is_edit else "generate"
            sub_r = await http_client.post(
                f"{up_url}/v1/images/jobs?mode={mode_qs}",
                headers=headers,
                content=raw_body,
                timeout=45.0,
            )

            # Fallback for older remote gateway versions lacking /v1/images/jobs
            if sub_r.status_code == 404:
                legacy_ep = "/v1/images/edits" if is_edit else "/v1/images/generations"
                rec["status"] = "in_progress"
                rec["stage"] = "generating"
                rec["stage_detail"] = "正在等待远端图像出图..."
                leg_r = await http_client.post(f"{up_url}{legacy_ep}", headers=headers, content=raw_body, timeout=600.0)
                if leg_r.status_code != 200:
                    rec["status"] = "failed"
                    rec["stage"] = "failed"
                    rec["status_code"] = leg_r.status_code
                    rec["completed_at"] = int(time.time())
                    rec["error"] = _extract_error_obj(leg_r, f"Upstream HTTP {leg_r.status_code}")
                    return
                self._cache_image_result(job_id, rec, leg_r.json())
                return

            if sub_r.status_code not in (200, 202):
                rec["status"] = "failed"
                rec["stage"] = "failed"
                rec["status_code"] = sub_r.status_code
                rec["completed_at"] = int(time.time())
                rec["error"] = _extract_error_obj(sub_r, f"Upstream HTTP {sub_r.status_code}")
                return

            sub_data = sub_r.json()
            remote_id = str(sub_data.get("id") or "")
            if not remote_id:
                rec["status"] = "failed"
                rec["stage"] = "failed"
                rec["status_code"] = 502
                rec["completed_at"] = int(time.time())
                rec["error"] = {"message": "Upstream did not return image job id", "type": "bad_gateway"}
                return

            rec["_remote_id"] = remote_id
            for k in ("status", "stage", "progress", "step", "total_steps", "width", "height", "output_format"):
                if sub_data.get(k) is not None:
                    rec[k] = sub_data[k]
            if sub_data.get("status") == "completed" and sub_data.get("data"):
                final_payload = {
                    "created": sub_data.get("created") or int(time.time()),
                    "output_format": sub_data.get("output_format") or rec["output_format"],
                    "width": sub_data.get("width") or rec["width"],
                    "height": sub_data.get("height") or rec["height"],
                    "data": sub_data.get("data") or [],
                }
                self._cache_image_result(job_id, rec, final_payload)
                return
            rec["stage_detail"] = f"已入队 ({rec['stage']})"

            deadline = time.monotonic() + _MAX_MEDIA_JOB_SEC
            transient_errors = 0
            while time.monotonic() < deadline:
                if rec["status"] in ("completed", "failed", "cancelled"):
                    break
                await asyncio.sleep(1.5)
                mgr.touch_activity()
                try:
                    poll_r = await http_client.get(
                        f"{up_url}/v1/images/jobs/{remote_id}",
                        headers={"Authorization": f"Bearer {up_key}", "Accept-Encoding": "identity"},
                        timeout=15.0,
                    )
                except Exception as exc:
                    transient_errors += 1
                    if transient_errors >= 8:
                        rec["status"] = "failed"
                        rec["stage"] = "failed"
                        rec["status_code"] = 502
                        rec["completed_at"] = int(time.time())
                        rec["error"] = {"message": f"轮询远端图像任务连接中断: {exc}", "type": "bad_gateway"}
                        return
                    continue

                if poll_r.status_code >= 500:
                    transient_errors += 1
                    if transient_errors >= 8:
                        rec["status"] = "failed"
                        rec["stage"] = "failed"
                        rec["status_code"] = poll_r.status_code
                        rec["completed_at"] = int(time.time())
                        rec["error"] = _extract_error_obj(poll_r, "Upstream image query failed")
                        return
                    continue
                transient_errors = 0

                if poll_r.status_code != 200:
                    rec["status"] = "failed"
                    rec["stage"] = "failed"
                    rec["status_code"] = poll_r.status_code
                    rec["completed_at"] = int(time.time())
                    rec["error"] = _extract_error_obj(poll_r, f"Upstream query HTTP {poll_r.status_code}")
                    return

                st_obj = poll_r.json()
                for k in ("status", "stage", "progress", "step", "total_steps", "width", "height", "output_format", "error"):
                    if st_obj.get(k) is not None:
                        rec[k] = st_obj[k]
                rec["stage_detail"] = f"远端出图中 ({rec['stage']} {rec['progress']}%)"
                if st_obj.get("status") == "completed":
                    final_payload = {
                        "created": st_obj.get("created") or int(time.time()),
                        "output_format": st_obj.get("output_format") or rec["output_format"],
                        "width": st_obj.get("width") or rec["width"],
                        "height": st_obj.get("height") or rec["height"],
                        "data": st_obj.get("data") or [],
                    }
                    self._cache_image_result(job_id, rec, final_payload)
                    return
                if st_obj.get("status") in ("failed", "cancelled"):
                    rec["status_code"] = 500
                    rec["completed_at"] = int(time.time())
                    rec["stage_detail"] = f"任务{rec['status']}"
                    return

            if rec["status"] not in ("completed", "failed", "cancelled"):
                rec["status"] = "failed"
                rec["stage"] = "timeout"
                rec["status_code"] = 504
                rec["completed_at"] = int(time.time())
                rec["error"] = {"message": "Image generation exceeded maximum timeout", "type": "timeout"}
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            rec["status"] = "failed"
            rec["stage"] = "failed"
            rec["status_code"] = 502
            rec["completed_at"] = int(time.time())
            rec["error"] = {"message": f"图像后台任务异常: {exc}", "type": "server_error"}
        finally:
            rec["_raw_body"] = b""
            done_ev.set()

    def get_image_job(self, job_id: str) -> tuple[int, dict[str, Any]]:
        rec = self._jobs.get(job_id)
        if rec is None or rec.get("kind") != "image":
            return 404, {"error": {"message": f"Image task {job_id} not found", "type": "invalid_request_error"}}
        return 200, self._public_job_view(rec)

    def get_image_content(self, job_id: str) -> tuple[int, bytes | None, str, str]:
        rec = self._jobs.get(job_id)
        if rec is None or rec.get("kind") != "image":
            return 404, None, "application/json", f"Image task {job_id} not found"
        if rec.get("status") != "completed":
            return 409, None, "application/json", f"Image task {job_id} is {rec.get('status', 'queued')}"
        cached = self._img_bytes.get(job_id)
        if cached is not None:
            return 200, cached[0], cached[1], ""
        return 404, None, "application/json", "Image bytes evicted from cache"

    async def respond_sync_with_cf_keepalive(
        self,
        *,
        job_id: str,
        request: Request,
        cors_headers: Mapping[str, str],
        subpath: str,
        client_ip: str,
        req_model: str,
        req_bytes: int,
        matched_key_name: str,
    ) -> JSONResponse | StreamingResponse:
        """Keep legacy synchronous endpoints immune to Cloudflare 100s/120s HTTP 524 timeouts.

        Waits up to 8s for fast completion to return plain JSONResponse; otherwise starts an
        immediate StreamingResponse with periodic ASCII space keepalive bytes until completion.
        """
        t_start = time.monotonic()
        rec = self._jobs[job_id]
        mgr = self._job_manager(rec)
        done_ev: asyncio.Event = rec["_done_event"]

        try:
            await asyncio.wait_for(done_ev.wait(), timeout=_SYNC_FAST_RETURN_SEC)
        except asyncio.TimeoutError:
            pass

        if done_ev.is_set():
            dur_ms = (time.monotonic() - t_start) * 1000
            if rec.get("status") == "completed":
                payload = rec.get("result") if rec["kind"] == "image" else self._public_job_view(rec)
                raw_out = json.dumps(payload).encode("utf-8")
                self.audit.log_access(
                    ip=client_ip, method=request.method, path=subpath, model=req_model,
                    stream=False, status_code=200, duration_ms=dur_ms, ttft_ms=dur_ms,
                    req_bytes=req_bytes, resp_bytes=len(raw_out), key_name=matched_key_name,
                )
                return JSONResponse(status_code=200, content=payload, headers=dict(cors_headers))
            err_status = int(rec.get("status_code") or 500)
            err_body = {"error": rec.get("error") or {"message": "Media generation failed", "type": "server_error"}}
            self.audit.log_access(
                ip=client_ip, method=request.method, path=subpath, model=req_model,
                stream=False, status_code=err_status, duration_ms=dur_ms,
                req_bytes=req_bytes, key_name=matched_key_name,
            )
            return JSONResponse(status_code=err_status, content=err_body, headers=dict(cors_headers))

        stream_headers = {
            **dict(cors_headers),
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        }

        async def _space_keepalive_stream() -> AsyncIterator[bytes]:
            yield b" "
            try:
                while not done_ev.is_set():
                    if await request.is_disconnected():
                        self.audit.log_access(
                            ip=client_ip, method=request.method, path=subpath, model=req_model,
                            stream=False, status_code=499, duration_ms=(time.monotonic() - t_start) * 1000,
                            req_bytes=req_bytes, key_name=matched_key_name,
                        )
                        return
                    try:
                        await asyncio.wait_for(done_ev.wait(), timeout=_SYNC_HEARTBEAT_SEC)
                    except asyncio.TimeoutError:
                        mgr.touch_activity()
                        yield b" "
                dur_ms = (time.monotonic() - t_start) * 1000
                if rec.get("status") == "completed":
                    payload = rec.get("result") if rec["kind"] == "image" else self._public_job_view(rec)
                    out_bytes = json.dumps(payload).encode("utf-8")
                    self.audit.log_access(
                        ip=client_ip, method=request.method, path=subpath, model=req_model,
                        stream=False, status_code=200, duration_ms=dur_ms, ttft_ms=dur_ms,
                        req_bytes=req_bytes, resp_bytes=len(out_bytes), key_name=matched_key_name,
                    )
                    yield out_bytes
                else:
                    err_status = int(rec.get("status_code") or 500)
                    err_body = {"error": rec.get("error") or {"message": "Media generation failed", "type": "server_error"}}
                    out_bytes = json.dumps(err_body).encode("utf-8")
                    self.audit.log_access(
                        ip=client_ip, method=request.method, path=subpath, model=req_model,
                        stream=False, status_code=err_status, duration_ms=dur_ms,
                        req_bytes=req_bytes, resp_bytes=len(out_bytes), key_name=matched_key_name,
                    )
                    yield out_bytes
            except asyncio.CancelledError:
                raise

        return StreamingResponse(_space_keepalive_stream(), status_code=200, media_type="application/json", headers=stream_headers)
