"""Image validation (format, size <= 12 MiB, <= 24M pixels, static JPEG/PNG/WebP)."""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass

from PIL import Image, UnidentifiedImageError

from ...core.errors import DomainError, ErrorCode

MAX_IMAGE_BYTES: int = 12 * 1024 * 1024
MAX_IMAGE_PIXELS: int = 24_000_000
MEDIA_TYPE_EXTENSIONS: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


@dataclass(frozen=True)
class ValidatedImage:
    """Validated image payload and extracted metadata."""

    data: bytes
    sha256: str
    media_type: str
    extension: str
    width: int
    height: int
    size_bytes: int


def validate_and_decode_image(data: bytes) -> ValidatedImage:
    """Validate image bytes and extract media_type, dimensions, and SHA-256."""
    if not data:
        raise DomainError(
            ErrorCode.ASSET_INVALID_IMAGE,
            "上传的图片内容为空。",
            http_status=422,
        )
    if len(data) > MAX_IMAGE_BYTES:
        raise DomainError(
            ErrorCode.ASSET_LIMIT_EXCEEDED,
            "单张照片最大为 12 MiB。",
            http_status=413,
        )

    formats = ("JPEG", "PNG", "WEBP")
    try:
        with Image.open(io.BytesIO(data), formats=formats) as image:
            width, height = image.size
            if width * height > MAX_IMAGE_PIXELS:
                raise DomainError(
                    ErrorCode.ASSET_LIMIT_EXCEEDED,
                    "照片分辨率须在 2400 万像素以内。",
                    http_status=413,
                )
            if getattr(image, "is_animated", False):
                raise DomainError(
                    ErrorCode.ASSET_INVALID_IMAGE,
                    "请上传静态照片（不支持动图）。",
                    http_status=422,
                )
            fmt = image.format or ""
            media_type = Image.MIME.get(fmt, "")
            image.verify()

        with Image.open(io.BytesIO(data), formats=formats) as decoded:
            decoded.load()
    except DomainError:
        raise
    except Image.DecompressionBombError as exc:
        raise DomainError(
            ErrorCode.ASSET_LIMIT_EXCEEDED,
            "照片分辨率须在 2400 万像素以内。",
            http_status=413,
        ) from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise DomainError(
            ErrorCode.ASSET_INVALID_IMAGE,
            "请上传可解码的 JPEG、PNG 或 WebP 静态照片。",
            http_status=422,
        ) from exc

    ext = MEDIA_TYPE_EXTENSIONS.get(media_type)
    if ext is None:
        raise DomainError(
            ErrorCode.ASSET_INVALID_IMAGE,
            "仅支持 JPEG、PNG 或 WebP 格式照片。",
            http_status=422,
        )

    return ValidatedImage(
        data=data,
        sha256=hashlib.sha256(data).hexdigest(),
        media_type=media_type,
        extension=ext,
        width=width,
        height=height,
        size_bytes=len(data),
    )
