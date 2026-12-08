"""Local-only C100+/rover capture. Motor commands are always time bounded."""

from __future__ import annotations

import re
import subprocess
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.parse import quote
from urllib.request import ProxyHandler, build_opener
from uuid import uuid4
from xml.etree import ElementTree

import imageio_ffmpeg
import serial
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from ....schemas.auth import AuthUserData
from ..dependencies import get_current_user

router = APIRouter(prefix="/rover-capture", tags=["小车实拍"])
BASE = "http://192.168.1.254"
LIMIT = 200 * 1024 * 1024
lock = threading.RLock()
stop_event = threading.Event()
state: dict[str, Any] = {
    "phase": "idle",
    "message": "等待开始",
    "run_id": None,
    "error": None,
    "frames": 0,
}


class CaptureRequest(BaseModel):
    port: str = Field(default="COM8", pattern=r"^COM[1-9][0-9]{0,2}$")


def local(request: Request) -> None:
    if request.app.state.settings.app_profile != "local-demo":
        raise HTTPException(403, "仅支持本地演示环境")


def camera(path: str, timeout: float = 8.0) -> ElementTree.Element:
    with build_opener(ProxyHandler({})).open(BASE + path, timeout=timeout) as response:
        return ElementTree.fromstring(response.read(2 * 1024 * 1024))


def command(cmd: int, param: int | None = None, timeout: float = 8.0) -> ElementTree.Element:
    xml = camera(
        f"/?custom=1&cmd={cmd}" + (f"&par={param}" if param is not None else ""),
        timeout=timeout,
    )
    if xml.findtext("Status") != "0":
        raise RuntimeError(f"相机命令 {cmd} 失败：{xml.findtext('Status')}")
    return xml


def listing() -> dict[str, int]:
    result: dict[str, int] = {}
    for item in camera("/?custom=1&cmd=3015").iter("File"):
        fpath = item.findtext("FPATH")
        if fpath and fpath.lower().endswith(".mp4"):
            result[fpath] = int(item.findtext("SIZE") or 0)
    return result


def storage_free() -> int:
    xml = camera("/?custom=1&cmd=3017")
    raw = xml.findtext("Free")
    if raw is None or not raw.isdigit():
        raise RuntimeError("无法读取相机剩余存储空间")
    return int(raw)


def update(phase: str, message: str, **extra: Any) -> None:
    with lock:
        state.update(phase=phase, message=message, **extra)


def run_capture(port: str, root: Path, run_id: str) -> None:
    recording = False
    car: Any = None
    before: dict[str, int] = {}
    try:
        update("checking", "正在检查相机与小车串口…")
        elapsed = int(command(2016).findtext("Value") or 0)
        if stop_event.wait(2):
            raise RuntimeError("已取消")
        if int(command(2016).findtext("Value") or 0) > elapsed:
            raise RuntimeError("相机已经在录像，请先手动停止")
        if storage_free() < 50 * 1024 * 1024:
            raise RuntimeError("相机存储空间不足 50 MB")
        before = listing()
        car = serial.Serial(port, 9600, timeout=1, write_timeout=1)
        if stop_event.is_set():
            raise RuntimeError("已取消")
        recording = True  # Attempt to stop even if the start response is lost.
        command(2001, 1)
        update("recording", "正在录像，准备小车采集…")
        if stop_event.wait(1):
            raise RuntimeError("已停止采集")
        for step in range(1, 6):
            if stop_event.is_set():
                raise RuntimeError("已停止采集")
            update("recording", f"正在采集：第 {step}/5 次右转 0.7 秒，停留 1 秒")
            try:
                car.write(b"\x04")
                car.flush()
                if stop_event.wait(0.7):
                    raise RuntimeError("已停止采集")
            finally:
                car.write(b"\x00")
                car.flush()
            if stop_event.wait(1):
                raise RuntimeError("已停止采集")
        car.write(b"\x00")
        car.flush()
        car.close()
        car = None
        update("returning", "正在停止录像并传回视频…")
        command(2001, 0)
        recording = False
        found: dict[str, int] = {}
        for _ in range(10):
            found = {p: s for p, s in listing().items() if p not in before and s > 0}
            if len(found) == 1:
                break
            if stop_event.wait(1):
                raise RuntimeError("已取消视频传回，录像可能仍在相机存储卡中")
        if len(found) != 1:
            raise RuntimeError("未找到唯一的新录像，请检查相机存储卡")
        remote, size = next(iter(found.items()))
        match = re.fullmatch(r"A:\\DCIM\\Movie\\([A-Za-z0-9_.-]+\.MP4)", remote, re.IGNORECASE)
        if not match or size > LIMIT:
            raise RuntimeError("视频路径或大小不受支持，录像保留在相机中")
        directory = root / "rover-captures" / run_id
        directory.mkdir(parents=True, exist_ok=False)
        video = directory / "capture.mp4"
        partial = directory / "capture.part"
        try:
            url = BASE + "/DCIM/Movie/" + quote(match.group(1))
            with (
                build_opener(ProxyHandler({})).open(url, timeout=30) as source,
                partial.open("wb") as target,
            ):
                count = 0
                while chunk := source.read(1024 * 1024):
                    if stop_event.is_set():
                        raise RuntimeError("已取消传回，录像仍在相机中")
                    count += len(chunk)
                    if count > LIMIT:
                        raise RuntimeError("视频超过大小限制")
                    target.write(chunk)
            if count != size:
                raise RuntimeError("视频传输不完整")
            partial.replace(video)
        finally:
            partial.unlink(missing_ok=True)
        update("extracting", "视频已传回，正在抽取候选帧…")
        frames = directory / "frames"
        frames.mkdir()
        subprocess.run(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(video),
                "-vf",
                "fps=1",
                "-frames:v",
                "30",
                "-q:v",
                "2",
                str(frames / "frame_%03d.jpg"),
            ],
            check=True,
            timeout=120,
            capture_output=True,
        )
        count = len(list(frames.glob("frame_*.jpg")))
        if not count:
            raise RuntimeError("视频已保存，但没有抽出图像")
        update(
            "complete",
            "采集完成：已保存视频和候选帧。现在展示预制模型（非本次重建）。",
            frames=count,
        )
    except Exception as exc:
        update("error", str(exc), error=str(exc))
    finally:
        if car:
            try:
                car.write(b"\x00")
                car.flush()
            except Exception:
                update(
                    "error",
                    "停止指令发送失败，请立即手动关闭小车电源",
                    error="停止指令发送失败，请立即手动关闭小车电源",
                )
            try:
                car.close()
            except Exception:
                pass
        if recording:
            try:
                command(2001, 0)
            except Exception:
                update(
                    "error",
                    "相机停止录像失败，请手动停止录像",
                    error="相机停止录像失败，请手动停止录像",
                )


@router.get("/check")
def check(request: Request, actor: AuthUserData = Depends(get_current_user)) -> dict[str, Any]:
    _ = actor
    local(request)
    from serial.tools import list_ports

    ports = [
        {"port": p.device, "description": p.description, "hwid": p.hwid}
        for p in list_ports.comports()
    ]
    try:
        command(2016, timeout=2.5)
        connected, error = True, None
    except Exception:
        connected, error = False, "无法连接 C100+，请确认电脑已连入相机 Wi-Fi (192.168.1.254)"
    return {
        "camera_connected": connected,
        "camera_error": error,
        "ports": ports,
        "serial_error": None,
        "note": "串口列表只表示系统识别到端口，尚未验证小车蓝牙通信。",
    }


@router.get("/status")
def status(request: Request, actor: AuthUserData = Depends(get_current_user)) -> dict[str, Any]:
    _ = actor
    local(request)
    with lock:
        return dict(state)


@router.post("/start")
def start(
    payload: CaptureRequest,
    request: Request,
    actor: AuthUserData = Depends(get_current_user),
) -> dict[str, Any]:
    _ = actor
    local(request)
    with lock:
        if state["phase"] in ("checking", "recording", "returning", "extracting"):
            raise HTTPException(409, "已有采集正在进行")
        stop_event.clear()
        run_id = uuid4().hex
        state.update(
            phase="checking",
            message="正在检查相机与小车串口…",
            run_id=run_id,
            error=None,
            frames=0,
        )
        threading.Thread(
            target=run_capture,
            args=(payload.port, request.app.state.settings.data_dir, run_id),
            daemon=True,
        ).start()
        return dict(state)


@router.post("/stop")
def stop(request: Request, actor: AuthUserData = Depends(get_current_user)) -> dict[str, str]:
    _ = actor
    local(request)
    stop_event.set()
    return {"message": "已请求停止；请观察小车，必要时立即断电"}


@router.get("/video/{run_id}")
def video(
    run_id: str,
    request: Request,
    actor: AuthUserData = Depends(get_current_user),
) -> FileResponse:
    _ = actor
    local(request)
    if not re.fullmatch(r"[0-9a-f]{32}", run_id):
        raise HTTPException(404)
    path: Path = request.app.state.settings.data_dir / "rover-captures" / run_id / "capture.mp4"
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, media_type="video/mp4", filename="capture.mp4")


@router.get("/live")
def live(request: Request, actor: AuthUserData = Depends(get_current_user)) -> StreamingResponse:
    _ = actor
    local(request)

    def stream() -> Iterator[bytes]:
        process = subprocess.Popen(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-hide_banner",
                "-loglevel",
                "error",
                "-rtsp_transport",
                "tcp",
                "-i",
                "rtsp://192.168.1.254/sjcam.mov",
                "-an",
                "-vf",
                "fps=8,scale=640:-2",
                "-f",
                "mpjpeg",
                "-boundary_tag",
                "frame",
                "pipe:1",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            assert process.stdout is not None
            while True:
                chunk = process.stdout.read(4096)
                if not chunk:
                    break
                yield chunk
        finally:
            process.terminate()
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()

    return StreamingResponse(
        stream(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Cache-Control": "no-store"},
    )
