"""MP4 frame extraction port and FFmpeg adapter wrapping src.workers.extract_frames."""

from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol
from uuid import uuid4

from PIL import Image

from src.workers import extract_frames as _legacy_extract

from ...core.errors import DomainError, ErrorCode

MAX_VIDEO_BYTES: int = 200 * 1024 * 1024


@dataclass(frozen=True)
class ExtractedCandidateSpec:
    """Single extracted PNG candidate frame produced by a VideoExtractorPort."""

    frame_index: int
    filename: str
    sha256: str
    width: int
    height: int
    size_bytes: int
    data: bytes


@dataclass(frozen=True)
class ExtractedVideoResult:
    """Normalized extraction result returned by VideoExtractorPort."""

    ffmpeg_version: str
    video_sha256: str
    candidates: list[ExtractedCandidateSpec]


class VideoExtractorPort(Protocol):
    """Port abstracting MP4 frame sampling for testability and FFmpeg decoupling."""

    def extract_candidates(
        self,
        *,
        video_path: Path,
        work_dir: Path,
        start_seconds: float,
        duration_seconds: float | None,
        fps: float,
        max_frames: int,
    ) -> ExtractedVideoResult:
        """Sample ordered PNG candidate frames from an MP4 file."""
        ...


class FfmpegVideoExtractor:
    """Production video extractor delegating to src.workers.extract_frames."""

    def __init__(self, ffmpeg_executable: str | None = None) -> None:
        self._ffmpeg = ffmpeg_executable or os.environ.get("SPATIAL_FFMPEG") or "ffmpeg"

    def _extract_with_opencv(
        self,
        *,
        video_path: Path,
        out_dir: Path,
        start_seconds: float,
        duration_seconds: float | None,
        fps: float,
        max_frames: int,
    ) -> ExtractedVideoResult:
        import cv2

        cap = cv2.VideoCapture(str(video_path))
        if not cap.isOpened():
            raise DomainError(
                ErrorCode.VIDEO_INVALID_FORMAT,
                "无法解码该视频文件，请确认其为标准 MP4 (H.264/H.265)。",
                http_status=422,
            )
        try:
            src_fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            if src_fps <= 0:
                src_fps = 30.0
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            step = max(1, int(round(src_fps / max(fps, 0.2))))
            start_idx = max(0, int(round(start_seconds * src_fps)))
            end_idx = (
                int(round((start_seconds + duration_seconds) * src_fps))
                if duration_seconds is not None
                else total_frames
            )
            if end_idx <= 0 or end_idx > total_frames > 0:
                end_idx = total_frames

            out_dir.mkdir(parents=True, exist_ok=True)
            cap.set(cv2.CAP_PROP_POS_FRAMES, start_idx)
            candidates: list[ExtractedCandidateSpec] = []
            frame_idx = start_idx
            while len(candidates) < max_frames and (total_frames <= 0 or frame_idx < end_idx):
                ok, frame_bgr = cap.read()
                if not ok or frame_bgr is None:
                    break
                if (frame_idx - start_idx) % step == 0:
                    # Keep long edge <= 1280 for fast SfM/SE-DGS ingest
                    h, w = frame_bgr.shape[:2]
                    if max(w, h) > 1280:
                        scale = 1280.0 / float(max(w, h))
                        frame_bgr = cv2.resize(
                            frame_bgr,
                            (max(1, round(w * scale)), max(1, round(h * scale))),
                            interpolation=cv2.INTER_AREA,
                        )
                        h, w = frame_bgr.shape[:2]
                    fname = f"frame_{len(candidates) + 1:05d}.png"
                    target = out_dir / fname
                    cv2.imwrite(str(target), frame_bgr)
                    payload = target.read_bytes()
                    candidates.append(
                        ExtractedCandidateSpec(
                            frame_index=len(candidates) + 1,
                            filename=fname,
                            sha256=hashlib.sha256(payload).hexdigest(),
                            width=w,
                            height=h,
                            size_bytes=len(payload),
                            data=payload,
                        )
                    )
                frame_idx += 1

            if not candidates:
                raise DomainError(
                    ErrorCode.VIDEO_INVALID_FORMAT,
                    "视频中未提取到有效图像帧，请检查起始时间与视频时长。",
                    http_status=422,
                )
            return ExtractedVideoResult(
                ffmpeg_version=f"opencv-{cv2.__version__}",
                video_sha256=hashlib.sha256(video_path.read_bytes()).hexdigest(),
                candidates=candidates,
            )
        finally:
            cap.release()

    def extract_candidates(
        self,
        *,
        video_path: Path,
        work_dir: Path,
        start_seconds: float,
        duration_seconds: float | None,
        fps: float,
        max_frames: int,
    ) -> ExtractedVideoResult:
        out_dir = work_dir / f"extract-{uuid4().hex[:12]}"
        try:
            manifest: dict[str, Any] = _legacy_extract.extract_frames(
                video_path,
                out_dir,
                ffmpeg=self._ffmpeg,
                start=start_seconds,
                duration=duration_seconds,
                fps=fps,
                max_frames=max_frames,
                bounded=True,
            )
        except FileNotFoundError:
            return self._extract_with_opencv(
                video_path=video_path,
                out_dir=out_dir,
                start_seconds=start_seconds,
                duration_seconds=duration_seconds,
                fps=fps,
                max_frames=max_frames,
            )
        except ValueError as exc:
            raise DomainError(
                ErrorCode.VIDEO_INVALID_FORMAT,
                f"视频抽帧参数或格式无效：{exc}",
                http_status=422,
            ) from exc

        candidates: list[ExtractedCandidateSpec] = []
        raw_frames = list(manifest.get("frames", []))
        for idx, frame_entry in enumerate(raw_frames, start=1):
            fname = str(frame_entry["filename"])
            frame_path = out_dir / fname
            payload = frame_path.read_bytes()
            with Image.open(frame_path) as img:
                width, height = img.size
            candidates.append(
                ExtractedCandidateSpec(
                    frame_index=idx,
                    filename=fname,
                    sha256=str(
                        frame_entry.get("sha256") or hashlib.sha256(payload).hexdigest()
                    ),
                    width=width,
                    height=height,
                    size_bytes=len(payload),
                    data=payload,
                )
            )
        return ExtractedVideoResult(
            ffmpeg_version=str(manifest.get("ffmpeg_version") or "ffmpeg"),
            video_sha256=str(manifest.get("source_sha256") or ""),
            candidates=candidates,
        )
