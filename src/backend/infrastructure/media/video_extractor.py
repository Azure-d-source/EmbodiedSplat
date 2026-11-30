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
        except FileNotFoundError as exc:
            raise DomainError(
                ErrorCode.VIDEO_FFMPEG_UNAVAILABLE,
                "服务端未安装 FFmpeg，暂无法执行 MP4 抽帧。",
                http_status=503,
            ) from exc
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
