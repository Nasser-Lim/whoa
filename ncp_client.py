"""Media Intelligence API 클라이언트 (표준 라이브러리만 사용).

API 문서: https://api.ncloud-docs.com/docs/maiu-overview
- 신규 에셋 단위 경로(mi-*)만 사용한다. Deprecated 경로는 2027년에 폐기된다.
- 문서의 표와 예시 경로가 다른 API는 두 경로를 차례로 시도한다.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable


class MaiuError(Exception):
    def __init__(self, status: int, code: str, message: str, path: str):
        super().__init__(f"[{status}/{code}] {message} ({path})")
        self.status, self.code, self.message, self.path = status, code, message, path


class MaiuClient:
    BASE = "https://mi.apigw.ntruss.com"

    def __init__(self, access_key: str, secret_key: str, workspace: str,
                 base_url: str = BASE, timeout: int = 60, max_retries: int = 5, log: Callable[[str], None] = print):
        if not access_key or not secret_key:
            raise ValueError("NCP_ACCESS_KEY / NCP_SECRET_KEY 가 비어 있습니다 (config/.env)")
        self.ak, self.sk, self.ws = access_key, secret_key, workspace
        self.base, self.timeout, self.max_retries, self.log = base_url.rstrip("/"), timeout, max_retries, log

    # ---------- 저수준 ----------
    def _signature(self, method: str, uri: str, ts: str) -> str:
        msg = f"{method} {uri}\n{ts}\n{self.ak}"
        return base64.b64encode(hmac.new(self.sk.encode(), msg.encode(), hashlib.sha256).digest()).decode()

    def request(self, method: str, path: str, query: dict | None = None, body: Any = None) -> Any:
        q = {k: v for k, v in (query or {}).items() if v is not None}
        uri = path + ("?" + urllib.parse.urlencode(q, doseq=True) if q else "")
        data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
        for attempt in range(self.max_retries + 1):
            ts = str(int(time.time() * 1000))
            req = urllib.request.Request(self.base + uri, data=data, method=method, headers={
                "x-ncp-apigw-timestamp": ts,
                "x-ncp-iam-access-key": self.ak,
                "x-ncp-apigw-signature-v2": self._signature(method, uri, ts),
                "Content-Type": "application/json",
            })
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as r:
                    payload = json.loads(r.read().decode() or "{}")
            except urllib.error.HTTPError as e:
                text = e.read().decode(errors="replace")
                try:
                    err = json.loads(text)
                    err = err.get("responseError", err)
                except json.JSONDecodeError:
                    err = {"code": str(e.code), "message": text[:300]}
                if e.code in (429, 500, 502, 503, 504) and attempt < self.max_retries:
                    wait = min(60, 2 ** attempt * 2)
                    self.log(f"  재시도 {attempt + 1}/{self.max_retries} ({e.code}) {wait}s 후")
                    time.sleep(wait)
                    continue
                raise MaiuError(e.code, str(err.get("code")), str(err.get("message")), uri) from None
            except urllib.error.URLError:
                if attempt < self.max_retries:
                    time.sleep(2 ** attempt * 2)
                    continue
                raise
            code = str(payload.get("code", "0"))
            if code != "0":
                raise MaiuError(200, code, str(payload.get("message")), uri)
            return payload.get("result", payload)
        raise RuntimeError("unreachable")

    def _try_paths(self, method: str, paths: list[str], **kw) -> Any:
        last: MaiuError | None = None
        for p in paths:
            try:
                return self.request(method, p, **kw)
            except MaiuError as e:
                if e.status != 404:
                    raise
                last = e
        raise last  # type: ignore[misc]

    def poll(self, fn: Callable[[], dict], done: set[str], fail: set[str], key: str = "status",
             interval: int = 20, timeout_min: int = 240, label: str = "") -> dict:
        start = time.time()
        last = None
        while True:
            r = fn()
            st = r.get(key)
            if st != last:
                self.log(f"  {label} 상태: {st} ({int(time.time() - start)}s)")
                last = st
            if st in done:
                return r
            if st in fail:
                raise MaiuError(200, str(st), str(r.get("statusMessage") or r.get("transformStatusMessage") or r.get("uploadResult")), label)
            if time.time() - start > timeout_min * 60:
                raise TimeoutError(f"{label} 대기 시간 초과")
            time.sleep(interval)

    # ---------- 경로 ----------
    @property
    def _w(self) -> str:
        return f"/api/v1/workspaces/{urllib.parse.quote(self.ws)}"

    def _a(self, project_id, asset_id) -> str:
        return f"{self._w}/projects/{project_id}/assets/{asset_id}"

    # ---------- 프로젝트 ----------
    def list_projects(self) -> list[dict]:
        r = self.request("GET", f"{self._w}/projects")
        return r.get("projects", [])

    def ensure_project(self, name: str) -> int:
        for p in self.list_projects():
            if p["name"] == name:
                return int(p["projectId"])
        return int(self.request("POST", f"{self._w}/projects", body={"name": name})["projectId"])

    # ---------- 에셋 ----------
    def import_asset(self, project_id: int, bucket: str, key: str) -> int:
        body = {"bucketName": bucket, "key": key}
        r = self._try_paths("POST", [f"{self._w}/projects/{project_id}/assets/import/object-storage",
                                     f"{self._w}/projects/{project_id}/video-assets/import/object-storage"], body=body)
        return int(r["assetId"])

    def import_status(self, project_id, asset_id) -> dict:
        return self.request("GET", f"{self._a(project_id, asset_id)}/import-status")

    def get_asset(self, project_id, asset_id) -> dict:
        return self.request("GET", self._a(project_id, asset_id))

    def list_assets(self, project_id) -> list[dict]:
        out, page = [], 1
        while True:
            r = self.request("GET", f"{self._w}/projects/{project_id}/assets", query={"pageNum": page, "pageSize": 1000})
            out += r.get("content", [])
            if page >= int(r.get("totalPage") or 1):
                return out
            page += 1

    # ---------- 인덱싱(분석) ----------
    def request_index(self, project_id, asset_id, *, person_count: int, scene_range: str | None = None,
                      min_scene_sec: int | None = None, max_scene_sec: int | None = None,
                      source_language: str = "KO", detect_audio_effects: bool = False,
                      tag_ids: list[int] | None = None) -> dict:
        body: dict[str, Any] = {"analysisPersonCount": person_count, "sourceLanguage": source_language,
                                "detectAudioEffects": detect_audio_effects}
        if min_scene_sec and max_scene_sec:
            body.update(minSceneDurationSec=min_scene_sec, maxSceneDurationSec=max_scene_sec)
        elif scene_range:
            body["sceneRange"] = scene_range
        if tag_ids:
            body["tagIdList"] = tag_ids
        return self.request("POST", f"{self._a(project_id, asset_id)}/index", body=body)

    def index_status(self, project_id, asset_id) -> dict:
        return self.request("GET", f"{self._a(project_id, asset_id)}/index/status")

    def get_index(self, project_id, asset_id, confidence: str = "MEDIUM") -> dict:
        return self.request("GET", f"{self._a(project_id, asset_id)}/index", query={"confidence_level": confidence})

    # ---------- 장면 요약 ----------
    def request_scene_summary(self, project_id, asset_id, locale: str | None = "ko-KR", scenes: list[int] | None = None) -> dict:
        body: dict[str, Any] = {}
        if scenes:
            body["scenes"] = scenes
        elif locale:
            body["locale"] = locale
        return self.request("POST", f"{self._a(project_id, asset_id)}/scene-summary", body=body)

    def scene_summary_status(self, project_id, asset_id) -> dict:
        return self.request("GET", f"{self._a(project_id, asset_id)}/scene-summary/status")

    def get_scene_summary(self, project_id, asset_id) -> dict:
        return self.request("GET", f"{self._a(project_id, asset_id)}/scene-summary")

