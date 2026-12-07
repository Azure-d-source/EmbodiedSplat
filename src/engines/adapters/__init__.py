"""Model adapter implementations."""

from .embodied_nbv import CARRIER_CATALOG, CarrierTemplateSpec, EmbodiedNBVAdapter
from .mock_engine import MockPipelineAdapter
from .se_dgs import SEDGSAdapter
from .vision_cli import (
    Brush3DGSAdapter,
    DA3PointCloudAdapter,
    DA3PurifySim3Adapter,
    RenderEvaluatorAdapter,
)

__all__ = [
    "Brush3DGSAdapter",
    "CARRIER_CATALOG",
    "CarrierTemplateSpec",
    "DA3PointCloudAdapter",
    "DA3PurifySim3Adapter",
    "EmbodiedNBVAdapter",
    "MockPipelineAdapter",
    "RenderEvaluatorAdapter",
    "SEDGSAdapter",
]
