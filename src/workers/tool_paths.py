"""Shared repo-local binary, library, and checkpoint discovery helpers."""

from __future__ import annotations

import importlib.util
import os
import shutil
import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]


def ensure_runtime_env() -> None:
    """Configure Windows OpenMP guard and bundled PyCOLMAP path idempotently."""
    os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")
    pycolmap_root = _REPO_ROOT / "data" / "visual-quality" / "tools" / "python-colmap"
    if pycolmap_root.is_dir():
        root_str = str(pycolmap_root)
        if root_str not in sys.path:
            sys.path.insert(0, root_str)


def find_brush_executable(explicit: str | Path | None = None) -> Path | None:
    """Locate Brush v0.3.0 executable from explicit path, env, or bundled tools."""
    candidates = [
        Path(explicit) if explicit else None,
        Path(os.environ["ORBIT_BRUSH"]) if os.environ.get("ORBIT_BRUSH") else None,
        _REPO_ROOT / "data" / "visual-quality" / "tools" / "brush-v0.3.0" / "bundle" / "brush_app.exe",
    ]
    for cand in candidates:
        if cand is not None and cand.is_file():
            return cand.resolve()
    return None


def find_splat_transform_cli(explicit: str | Path | None = None) -> Path | None:
    """Locate PlayCanvas splat-transform cli.mjs if Node.js is also present."""
    if not shutil.which("node"):
        return None
    candidates = [
        Path(explicit) if explicit else None,
        Path(os.environ["ORBIT_SOG_CLI"]) if os.environ.get("ORBIT_SOG_CLI") else None,
        (
            _REPO_ROOT
            / "data"
            / "visual-quality"
            / "tools"
            / "splat-transform-3.12.0"
            / "node_modules"
            / "@playcanvas"
            / "splat-transform"
            / "bin"
            / "cli.mjs"
        ),
    ]
    for cand in candidates:
        if cand is not None and cand.is_file():
            return cand.resolve()
    return None


def find_da3_model_dir(explicit: str | Path | None = None) -> Path | None:
    """Locate bundled local DA3-BASE safetensors checkpoint directory."""
    candidates = [
        Path(explicit) if explicit else None,
        Path(os.environ["ORBIT_DA3_MODEL"]) if os.environ.get("ORBIT_DA3_MODEL") else None,
        _REPO_ROOT / "outputs" / "SE-DGS_Portable_Demo" / "weights" / "da3_base",
    ]
    for cand in candidates:
        if cand is not None and (cand / "model.safetensors").is_file():
            return cand.resolve()
    return None


def has_gsplat() -> bool:
    """Return True if the CUDA gsplat extension is importable."""
    return importlib.util.find_spec("gsplat") is not None


def has_depth_anything_3() -> bool:
    """Return True if the depth_anything_3 Python package is importable."""
    return importlib.util.find_spec("depth_anything_3") is not None
