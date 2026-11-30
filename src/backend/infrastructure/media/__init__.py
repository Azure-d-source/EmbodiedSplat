"""Media validation and video frame extraction adapters."""

from .image_validator import ValidatedImage, validate_and_decode_image
from .video_extractor import (
    ExtractedCandidateSpec,
    ExtractedVideoResult,
    FfmpegVideoExtractor,
    VideoExtractorPort,
)

__all__ = [
    "ExtractedCandidateSpec",
    "ExtractedVideoResult",
    "FfmpegVideoExtractor",
    "ValidatedImage",
    "VideoExtractorPort",
    "validate_and_decode_image",
]
