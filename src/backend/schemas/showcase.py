"""Pydantic v2 DTOs for the guest-readable Public Showcase & Benchmark Overview."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ShowcaseItemData(BaseModel):
    """Publicly viewable 3DGS/point-cloud showcase entry."""

    showcase_id: str
    scene_id: str
    creator_id: str = ""
    creator_name: str = ""
    can_delete: bool = False
    title: str
    description: str
    source_kind: str
    category: str
    summary: str
    preview_glb_url: str | None = None
    preview_sog_url: str | None = None
    metrics_summary: dict[str, Any] = Field(default_factory=dict)
    sort_order: int
    updated_at: datetime


class ShowcaseListData(BaseModel):
    """List wrapper for showcase items."""

    items: list[ShowcaseItemData]


class PublishShowcaseRequest(BaseModel):
    """Admin request to publish a scene into the Public Showcase."""

    scene_id: str = Field(min_length=1, max_length=64)
    category: str = Field(default="indoor", min_length=1, max_length=64)
    summary: str = Field(default="", max_length=2000)
    preview_glb_url: str | None = Field(default=None, max_length=512)
    preview_sog_url: str | None = Field(default=None, max_length=512)
    metrics_summary: dict[str, Any] = Field(default_factory=dict)
    sort_order: int = Field(default=100, ge=0, le=10000)


class PublicBenchmarkItem(BaseModel):
    """Public academic benchmark summary row."""

    benchmark_id: str
    scene_name: str
    method_name: str
    recipe_version: str
    carrier_type: str
    psnr_mean: float
    ssim_mean: float
    edge_mae_mean: float
    notes: str
    created_at: datetime


class PublicBenchmarkListData(BaseModel):
    """List wrapper for public academic benchmark summaries."""

    items: list[PublicBenchmarkItem]
