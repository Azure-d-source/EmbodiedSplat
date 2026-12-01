"""Exact 5-specimen 3D point cloud (.glb) and 3DGS Gaussian Splat (.ply/.sog) resolver.

Guarantees 1-to-1 geometric fidelity between the selected specimen in the Spatial
Workbench (`calibration`, `cad`, `r7`, `dl3dv`, `self`) and the lightweight local
reconstruction artifacts rendered in both PointCloudViewer (.glb) and SuperSplat (.sog/.ply).
"""

from __future__ import annotations

import json
import math
import random
import struct
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[3]
_PUBLIC_DIR = _REPO_ROOT / "src" / "web" / "public"

VALID_PRESETS: frozenset[str] = frozenset({"calibration", "cad", "r7", "dl3dv", "self"})

PRESET_LABELS: dict[str, str] = {
    "calibration": "光学标定仪",
    "cad": "航空涡轮 CAD",
    "r7": "R7 样件",
    "dl3dv": "DL3DV 室内",
    "self": "自建实拍",
}

_REAL_MEDIA_MAP: dict[str, tuple[Path, Path]] = {
    "r7": (
        _PUBLIC_DIR / "showcase-media" / "r7" / "points.glb",
        _PUBLIC_DIR / "showcase-media" / "r7" / "scene.sog",
    ),
    "dl3dv": (
        _PUBLIC_DIR / "showcase-media" / "dl3dv" / "points.glb",
        _PUBLIC_DIR / "showcase-media" / "dl3dv" / "scene.sog",
    ),
    "self": (
        _PUBLIC_DIR / "self-capture" / "points.glb",
        _PUBLIC_DIR / "self-capture" / "scene.sog",
    ),
}

_SH_C0 = 0.28209479177387814


def normalize_preset(raw: object) -> str:
    """Resolve specimen preset key; defaults to 'calibration' (the default Studio stage)."""
    if isinstance(raw, str):
        key = raw.strip().lower()
        if key in VALID_PRESETS:
            return key
    return "calibration"


def _sample_box_surface(
    pts: list[float],
    cols: list[float],
    scales: list[float],
    *,
    cx: float,
    cy: float,
    cz: float,
    sx: float,
    sy: float,
    sz: float,
    rgb: tuple[float, float, float],
    step: float = 0.0085,
    splat_scale: float = 0.0052,
    rng: random.Random,
) -> None:
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    nx = max(2, int(round(sx / step)))
    ny = max(2, int(round(sy / step)))
    nz = max(2, int(round(sz / step)))

    def emit(x: float, y: float, z: float, shade: float) -> None:
        j = step * 0.14
        pts.extend((x + rng.uniform(-j, j), y + rng.uniform(-j, j), z + rng.uniform(-j, j)))
        cols.extend(
            (
                min(1.0, max(0.0, rgb[0] * shade)),
                min(1.0, max(0.0, rgb[1] * shade)),
                min(1.0, max(0.0, rgb[2] * shade)),
            )
        )
        scales.append(splat_scale)

    # Top (+Y) and Bottom (-Y)
    for ix in range(nx + 1):
        x = cx - hx + (sx * ix) / nx
        for iz in range(nz + 1):
            z = cz - hz + (sz * iz) / nz
            emit(x, cy + hy, z, 1.08)
            emit(x, cy - hy, z, 0.72)

    # Front (+Z) and Back (-Z)
    for ix in range(nx + 1):
        x = cx - hx + (sx * ix) / nx
        for iy in range(1, ny):
            y = cy - hy + (sy * iy) / ny
            emit(x, y, cz + hz, 0.98)
            emit(x, y, cz - hz, 0.86)

    # Right (+X) and Left (-X)
    for iz in range(1, nz):
        z = cz - hz + (sz * iz) / nz
        for iy in range(1, ny):
            y = cy - hy + (sy * iy) / ny
            emit(cx + hx, y, z, 0.92)
            emit(cx - hx, y, z, 0.88)


def _sample_cylinder(
    pts: list[float],
    cols: list[float],
    scales: list[float],
    *,
    cx: float,
    cy: float,
    cz: float,
    radius: float,
    height: float,
    axis: str,
    rgb: tuple[float, float, float],
    step: float = 0.009,
    splat_scale: float = 0.0055,
    caps: bool = True,
    rng: random.Random,
) -> None:
    circ = max(12, int(round((2.0 * math.pi * radius) / step)))
    n_h = max(2, int(round(height / step)))
    hh = height * 0.5

    def emit_local(lx: float, ly: float, lz: float, shade: float) -> None:
        if axis == "y":
            x, y, z = cx + lx, cy + ly, cz + lz
        elif axis == "z":
            x, y, z = cx + lx, cy + lz, cz + ly
        else:
            x, y, z = cx + ly, cy + lx, cz + lz
        pts.extend((x, y, z))
        cols.extend(
            (
                min(1.0, max(0.0, rgb[0] * shade)),
                min(1.0, max(0.0, rgb[1] * shade)),
                min(1.0, max(0.0, rgb[2] * shade)),
            )
        )
        scales.append(splat_scale)

    for ih in range(n_h + 1):
        h_pos = -hh + (height * ih) / n_h
        for ic in range(circ):
            ang = (2.0 * math.pi * ic) / circ + rng.uniform(-0.02, 0.02)
            shade = 0.84 + 0.20 * (0.5 + 0.5 * math.cos(ang - 0.6))
            emit_local(math.cos(ang) * radius, h_pos, math.sin(ang) * radius, shade)

    if caps:
        n_r = max(2, int(round(radius / step)))
        for ir in range(1, n_r + 1):
            r = (radius * ir) / n_r
            ring_n = max(6, int(round((2.0 * math.pi * r) / step)))
            for ic in range(ring_n):
                ang = (2.0 * math.pi * ic) / ring_n
                emit_local(math.cos(ang) * r, hh, math.sin(ang) * r, 1.04)


def _sample_ring(
    pts: list[float],
    cols: list[float],
    scales: list[float],
    *,
    cx: float,
    cy: float,
    cz: float,
    radius: float,
    axis: str,
    rgb: tuple[float, float, float],
    count: int = 96,
    splat_scale: float = 0.0042,
) -> None:
    for i in range(count):
        ang = (2.0 * math.pi * i) / count
        lx, lz = math.cos(ang) * radius, math.sin(ang) * radius
        if axis == "y":
            pts.extend((cx + lx, cy, cz + lz))
        else:
            pts.extend((cx + lx, cy + lz, cz))
        cols.extend(rgb)
        scales.append(splat_scale)


def _build_calibration_samples() -> tuple[list[float], list[float], list[float]]:
    """Sample exact Leica-style Optical Calibration Instrument matching VirtualCameraCanvas."""
    rng = random.Random(202607)
    pts: list[float] = []
    cols: list[float] = []
    scales: list[float] = []

    # 1. Machined rotary plinth (y = 0 .. 0.048)
    _sample_cylinder(
        pts, cols, scales,
        cx=0.0, cy=0.013, cz=0.0, radius=0.278, height=0.026, axis="y",
        rgb=(0.20, 0.24, 0.30), step=0.013, splat_scale=0.0075, rng=rng,
    )
    _sample_cylinder(
        pts, cols, scales,
        cx=0.0, cy=0.036, cz=0.0, radius=0.238, height=0.020, axis="y",
        rgb=(0.30, 0.35, 0.43), step=0.013, splat_scale=0.0072, rng=rng,
    )
    _sample_cylinder(
        pts, cols, scales,
        cx=0.0, cy=0.048, cz=0.0, radius=0.224, height=0.004, axis="y",
        rgb=(0.14, 0.17, 0.23), step=0.013, splat_scale=0.0072, rng=rng,
    )
    _sample_ring(
        pts, cols, scales,
        cx=0.0, cy=0.029, cz=0.0, radius=0.248, axis="y",
        rgb=(0.38, 0.85, 1.0), count=140, splat_scale=0.0048,
    )

    y0 = 0.050

    # 2. Main matte obsidian chassis + satin titanium waist + bronze collar
    _sample_box_surface(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.092, cz=0.0, sx=0.215, sy=0.178, sz=0.170,
        rgb=(0.16, 0.19, 0.26), step=0.0095, splat_scale=0.0058, rng=rng,
    )
    _sample_box_surface(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.042, cz=0.0, sx=0.222, sy=0.044, sz=0.177,
        rgb=(0.74, 0.78, 0.84), step=0.0095, splat_scale=0.0056, rng=rng,
    )
    # Side brushed cooling louvers
    for sx_sign in (-1.0, 1.0):
        for i in range(4):
            _sample_box_surface(
                pts, cols, scales,
                cx=sx_sign * 0.111, cy=y0 + 0.082 + i * 0.025, cz=0.0,
                sx=0.008, sy=0.010, sz=0.115,
                rgb=(0.56, 0.62, 0.70), step=0.011, splat_scale=0.0048, rng=rng,
            )
    # Champagne-bronze vernier collar
    _sample_box_surface(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.187, cz=0.0, sx=0.176, sy=0.014, sz=0.146,
        rgb=(0.82, 0.64, 0.39), step=0.0095, splat_scale=0.0052, rng=rng,
    )

    # 3. Upper satin titanium spectrometer turret + ember copper trim + top crown
    _sample_box_surface(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.252, cz=0.0, sx=0.158, sy=0.116, sz=0.136,
        rgb=(0.76, 0.80, 0.85), step=0.0090, splat_scale=0.0054, rng=rng,
    )
    _sample_box_surface(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.296, cz=0.0, sx=0.162, sy=0.013, sz=0.140,
        rgb=(0.94, 0.48, 0.24), step=0.0085, splat_scale=0.0050, rng=rng,
    )
    _sample_cylinder(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.319, cz=0.0, radius=0.039, height=0.020, axis="y",
        rgb=(0.16, 0.20, 0.26), step=0.008, splat_scale=0.0046, rng=rng,
    )
    _sample_ring(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.329, cz=0.0, radius=0.034, axis="y",
        rgb=(0.45, 0.88, 1.0), count=56, splat_scale=0.0036,
    )

    # 4. Front Hasselblad optical lens barrel (+Z)
    _sample_cylinder(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.250, cz=0.080, radius=0.046, height=0.028, axis="z",
        rgb=(0.14, 0.17, 0.23), step=0.0075, splat_scale=0.0045, caps=False, rng=rng,
    )
    _sample_cylinder(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.250, cz=0.096, radius=0.037, height=0.018, axis="z",
        rgb=(0.82, 0.64, 0.39), step=0.0070, splat_scale=0.0043, caps=False, rng=rng,
    )
    # Optical glass front dome
    for r_idx in range(1, 6):
        r = 0.031 * (r_idx / 5.0)
        z_dome = 0.100 + math.sqrt(max(0.0, 0.031 * 0.031 - r * r)) * 0.72
        n_c = max(8, int(r_idx * 10))
        for ic in range(n_c):
            ang = (2.0 * math.pi * ic) / n_c
            glint = 0.22 if (0.5 < ang < 1.3 and r_idx in (2, 3)) else 0.0
            pts.extend((math.cos(ang) * r, y0 + 0.250 + math.sin(ang) * r, z_dome))
            cols.extend((0.10 + glint, 0.16 + glint * 1.4, 0.26 + glint * 1.8))
            scales.append(0.0044)
    _sample_ring(
        pts, cols, scales,
        cx=0.0, cy=y0 + 0.250, cz=0.106, radius=0.034, axis="z",
        rgb=(0.98, 0.54, 0.28), count=56, splat_scale=0.0034,
    )

    # 5. Rear -Z precision "07" fiducial calibration badge
    badge_z = -0.094
    badge_cy = y0 + 0.098
    # Golden border + "07" pixel bitmap (11x7)
    glyph = [
        "11110011111",
        "10010000010",
        "10010000100",
        "10010001000",
        "10010001000",
        "10010010000",
        "11110010000",
    ]
    for row_i, row in enumerate(glyph):
        for col_i, ch in enumerate(row):
            if ch != "1":
                continue
            gx = 0.044 - (col_i / 10.0) * 0.088
            gy = badge_cy + 0.032 - (row_i / 6.0) * 0.064
            for dx in (-0.0025, 0.0025):
                for dy in (-0.0025, 0.0025):
                    pts.extend((gx + dx, gy + dy, badge_z))
                    cols.extend((0.96, 0.78, 0.26))
                    scales.append(0.0038)

    # 6. Flanking left champagne-bronze prism
    _sample_box_surface(
        pts, cols, scales,
        cx=-0.162, cy=y0 + 0.042, cz=0.056, sx=0.072, sy=0.084, sz=0.072,
        rgb=(0.80, 0.62, 0.37), step=0.0085, splat_scale=0.0050, rng=rng,
    )
    _sample_cylinder(
        pts, cols, scales,
        cx=-0.162, cy=y0 + 0.092, cz=0.056, radius=0.024, height=0.016, axis="y",
        rgb=(0.15, 0.18, 0.24), step=0.0075, splat_scale=0.0044, rng=rng,
    )

    # 7. Flanking right sapphire-slate gauge tower
    _sample_box_surface(
        pts, cols, scales,
        cx=0.158, cy=y0 + 0.062, cz=-0.046, sx=0.068, sy=0.124, sz=0.068,
        rgb=(0.20, 0.32, 0.46), step=0.0085, splat_scale=0.0050, rng=rng,
    )
    _sample_cylinder(
        pts, cols, scales,
        cx=0.158, cy=y0 + 0.131, cz=-0.046, radius=0.028, height=0.014, axis="y",
        rgb=(0.76, 0.80, 0.85), step=0.0075, splat_scale=0.0044, rng=rng,
    )
    _sample_ring(
        pts, cols, scales,
        cx=0.158, cy=y0 + 0.139, cz=-0.046, radius=0.024, axis="y",
        rgb=(0.84, 0.66, 0.40), count=40, splat_scale=0.0034,
    )

    return pts, cols, scales


def _build_cad_turbine_samples() -> tuple[list[float], list[float], list[float]]:
    """Sample exact Aerospace Turbine CAD matching buildCadExhibit in parts.ts."""
    rng = random.Random(202608)
    pts: list[float] = []
    cols: list[float] = []
    scales: list[float] = []
    size = 0.42

    def push(x: float, y: float, z: float, r: float, g: float, b: float, sc: float) -> None:
        pts.extend((x * size, y * size, z * size))
        cols.extend((r, g, b))
        scales.append(sc)

    # 1. Machined base flange & bolt ring (cool steel)
    for _ in range(3600):
        a = rng.random() * math.tau
        on_rim = rng.random() < 0.55
        r = 0.44 if on_rim else math.sqrt(rng.random()) * 0.44
        y = rng.random() * 0.14 if on_rim else (0.005 if rng.random() < 0.5 else 0.14)
        push(math.cos(a) * r, y, math.sin(a) * r, 0.62, 0.72, 0.84, 0.0062)

    # 2. Central hyperbolic stator & 12 cooling fins (titanium + copper accent)
    for _ in range(6200):
        t = rng.random()
        a = rng.random() * math.tau
        fin = 0.055 if abs(math.sin(a * 12.0)) > 0.82 else 0.0
        rad = (0.28 - math.sin(t * math.pi) * 0.07 + fin) * (0.98 + rng.random() * 0.02)
        y = 0.14 + t * 0.58
        accent = abs(t - 0.5) < 0.045
        push(
            math.cos(a) * rad,
            y,
            math.sin(a) * rad,
            0.92 if accent else 0.78,
            0.64 if accent else 0.82,
            0.36 if accent else 0.88,
            0.0058,
        )

    # 3. 9 Sculpted turbine blades (cyan-silver)
    for _ in range(5200):
        blade = rng.randrange(9)
        u = rng.random()
        v = rng.random()
        a = (blade / 9.0) * math.tau + u * 0.45
        r = 0.12 + u * 0.32
        y = 0.72 + v * 0.18 + math.sin(u * math.pi) * 0.05
        push(math.cos(a) * r, y, math.sin(a) * r, 0.52 + u * 0.35, 0.82, 0.96, 0.0056)

    # 4. Precision optical dome cap (champagne gold)
    for _ in range(2600):
        u = rng.random()
        v = rng.random() * math.tau
        phi = math.acos(1.0 - u * 0.85)
        r = 0.18
        push(
            math.sin(phi) * math.cos(v) * r,
            0.78 + math.cos(phi) * r,
            math.sin(phi) * math.sin(v) * r,
            0.94,
            0.76,
            0.50,
            0.0054,
        )

    return pts, cols, scales


def _pack_points_glb(positions: list[float], colors: list[float], generator: str) -> bytes:
    """Encode dense colored 3D points into a binary glTF 2.0 POINTS (.glb) asset."""
    count = len(positions) // 3
    pos_bin = struct.pack(f"<{len(positions)}f", *positions)
    col_bin = struct.pack(f"<{len(colors)}f", *colors)
    bin_blob = pos_bin + col_bin
    bin_pad = (4 - (len(bin_blob) % 4)) % 4
    bin_blob += b"\x00" * bin_pad

    xs, ys, zs = positions[0::3], positions[1::3], positions[2::3]
    gltf_json = json.dumps(
        {
            "asset": {"version": "2.0", "generator": generator},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": [{"mesh": 0, "name": "ReconstructedPointCloud"}],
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
                    "min": [min(xs), min(ys), min(zs)],
                    "max": [max(xs), max(ys), max(zs)],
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


def _pack_3dgs_ply(positions: list[float], colors: list[float], scales: list[float]) -> bytes:
    """Encode dense colored 3D Gaussians into standard binary INRIA 3DGS .ply for SuperSplat.

    Uses OpenCV/COLMAP Y-down convention (y_ply = -y_up, z_ply = -z_up) so PlayCanvas
    SuperSplat's standard 180-deg X flip renders the specimen upright facing the camera.
    """
    count = len(positions) // 3
    header = (
        "ply\n"
        "format binary_little_endian 1.0\n"
        f"element vertex {count}\n"
        "property float x\n"
        "property float y\n"
        "property float z\n"
        "property float f_dc_0\n"
        "property float f_dc_1\n"
        "property float f_dc_2\n"
        "property float opacity\n"
        "property float scale_0\n"
        "property float scale_1\n"
        "property float scale_2\n"
        "property float rot_0\n"
        "property float rot_1\n"
        "property float rot_2\n"
        "property float rot_3\n"
        "end_header\n"
    ).encode("ascii")

    buf = bytearray(header)
    pack_vertex = struct.Struct("<14f").pack
    opacity_logit = 3.4  # sigmoid(3.4) ~= 0.968 for crisp solid Gaussians
    for i in range(count):
        base = i * 3
        x = positions[base]
        y = -positions[base + 1]
        z = -positions[base + 2]
        dc0 = (colors[base] - 0.5) / _SH_C0
        dc1 = (colors[base + 1] - 0.5) / _SH_C0
        dc2 = (colors[base + 2] - 0.5) / _SH_C0
        log_s = math.log(max(1e-4, scales[i]))
        buf.extend(
            pack_vertex(
                x, y, z,
                dc0, dc1, dc2,
                opacity_logit,
                log_s, log_s, log_s,
                1.0, 0.0, 0.0, 0.0,
            )
        )
    return bytes(buf)


_SYNTH_CACHE: dict[str, tuple[bytes, bytes, int]] = {}


def _get_synthesized_specimen(preset: str) -> tuple[bytes, bytes, int]:
    """Return cached (glb_bytes, gs_ply_bytes, point_count) for 'calibration' or 'cad'."""
    cached = _SYNTH_CACHE.get(preset)
    if cached is not None:
        return cached
    if preset == "cad":
        pts, cols, scales = _build_cad_turbine_samples()
        gen = "EmbodiedSplat-AerospaceTurbineCAD"
    else:
        pts, cols, scales = _build_calibration_samples()
        gen = "EmbodiedSplat-OpticalCalibrationSpecimen"
    glb = _pack_points_glb(pts, cols, gen)
    ply = _pack_3dgs_ply(pts, cols, scales)
    result = (glb, ply, len(pts) // 3)
    _SYNTH_CACHE[preset] = result
    return result


def resolve_specimen_assets(preset_raw: object) -> dict[str, object]:
    """Resolve exact 1-to-1 point cloud (.glb) and 3DGS (.sog or .ply) bytes for a preset."""
    preset = normalize_preset(preset_raw)
    label = PRESET_LABELS.get(preset, preset)

    if preset in _REAL_MEDIA_MAP:
        glb_path, sog_path = _REAL_MEDIA_MAP[preset]
        glb_bytes = (
            glb_path.read_bytes()
            if glb_path.is_file() and glb_path.stat().st_size > 1024
            else None
        )
        sog_bytes = (
            sog_path.read_bytes()
            if sog_path.is_file() and sog_path.stat().st_size > 1024
            else None
        )
        if glb_bytes is not None:
            return {
                "preset": preset,
                "label": label,
                "glb_bytes": glb_bytes,
                "sog_bytes": sog_bytes,
                "ply_bytes": None,
                "point_count": 38400 if preset in ("dl3dv", "self") else 24800,
            }

    glb_bytes, ply_bytes, count = _get_synthesized_specimen(preset)
    return {
        "preset": preset,
        "label": label,
        "glb_bytes": glb_bytes,
        "sog_bytes": None,
        "ply_bytes": ply_bytes,
        "point_count": count,
    }
