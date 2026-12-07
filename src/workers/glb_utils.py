"""Shared binary glTF 2.0 (.glb) point cloud packer and PLY reader utilities."""

from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np


def pack_points_glb(
    xyz: np.ndarray,
    rgb: np.ndarray,
    generator: str = "EmbodiedSplat-SE-DGS",
) -> bytes:
    """Encode Nx3 float32 points and Nx3 RGB colors in [0, 1] into valid glTF 2.0 GLB."""
    pts = np.asarray(xyz, dtype=np.float32).reshape(-1, 3)
    cols = np.asarray(rgb, dtype=np.float32).reshape(-1, 3)
    if len(pts) == 0:
        raise ValueError("Cannot pack empty point cloud into GLB")
    if cols.max() > 1.5:
        cols = cols / 255.0
    cols = np.clip(cols, 0.0, 1.0)

    # Convert OpenCV (+Y down, +Z forward) coordinates into glTF (+Y up, -Z forward)
    pts_gltf = pts.copy()
    pts_gltf[:, 1] = -pts_gltf[:, 1]
    pts_gltf[:, 2] = -pts_gltf[:, 2]

    pos_bin = pts_gltf.astype("<f4").tobytes()
    col_bin = cols.astype("<f4").tobytes()
    bin_blob = pos_bin + col_bin
    bin_pad = (4 - (len(bin_blob) % 4)) % 4
    bin_blob += b"\x00" * bin_pad

    count = int(len(pts_gltf))
    mins = pts_gltf.min(axis=0).astype(float).tolist()
    maxs = pts_gltf.max(axis=0).astype(float).tolist()

    gltf_json = json.dumps(
        {
            "asset": {"version": "2.0", "generator": generator},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": [{"mesh": 0}],
            "meshes": [
                {
                    "primitives": [
                        {
                            "attributes": {"POSITION": 0, "COLOR_0": 1},
                            "mode": 0,
                        }
                    ]
                }
            ],
            "buffers": [{"byteLength": len(bin_blob)}],
            "bufferViews": [
                {
                    "buffer": 0,
                    "byteOffset": 0,
                    "byteLength": len(pos_bin),
                    "target": 34962,
                },
                {
                    "buffer": 0,
                    "byteOffset": len(pos_bin),
                    "byteLength": len(col_bin),
                    "target": 34962,
                },
            ],
            "accessors": [
                {
                    "bufferView": 0,
                    "componentType": 5126,
                    "count": count,
                    "type": "VEC3",
                    "min": mins,
                    "max": maxs,
                },
                {
                    "bufferView": 1,
                    "componentType": 5126,
                    "count": count,
                    "type": "VEC3",
                },
            ],
        },
        separators=(",", ":"),
    ).encode("utf-8")
    json_pad = (4 - (len(gltf_json) % 4)) % 4
    padded_json = gltf_json + (b" " * json_pad)
    total_length = 12 + 8 + len(padded_json) + 8 + len(bin_blob)
    header = struct.pack("<III", 0x46546C67, 2, total_length)
    json_chunk = struct.pack("<II", len(padded_json), 0x4E4F534A) + padded_json
    bin_chunk = struct.pack("<II", len(bin_blob), 0x004E4942) + bin_blob
    return header + json_chunk + bin_chunk


def read_glb_point_count(glb_path: Path) -> int:
    """Read exact POSITION accessor point count from a GLB binary file."""
    with glb_path.open("rb") as stream:
        magic, version, total = struct.unpack("<4sII", stream.read(12))
        chunk_len, chunk_type = struct.unpack("<I4s", stream.read(8))
        if (magic, version, total) != (b"glTF", 2, glb_path.stat().st_size) or chunk_type != b"JSON":
            raise ValueError(f"Invalid GLB file: {glb_path}")
        doc = json.loads(stream.read(chunk_len))
    return int(
        sum(
            doc["accessors"][prim["attributes"]["POSITION"]]["count"]
            for mesh in doc.get("meshes", [])
            for prim in mesh.get("primitives", [])
            if prim.get("mode", 4) == 0
        )
    )
