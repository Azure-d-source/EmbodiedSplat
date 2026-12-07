"""Build a truly self-contained, portable SE-DGS showcase & weights package.

Output directory: outputs/SE-DGS_Portable_Demo/
Can be copied to any Windows/macOS/Linux computer and launched with a single click
(START_DEMO.bat / start_demo.sh) — zero Node.js, Vite, or platform UI required.

Includes:
  1. Standalone PlayCanvas SuperSplat WebGL/WebGPU 3DGS Viewer (./supersplat/)
  2. Real trained 3DGS WebGL weights: 11 .sog + 6 .ply scenes (virtual sim, public, rover, self-capture)
  3. 1m Rover interactive demos + B1-initialized .ply assets (./rover_demos/)
  4. SE-DGS v1.0 & v1.5 core algorithm code, model_params.json, and Pro 6000 56-run metrics (./weights/se_dgs/)
  5. Optional full frozen backbone weights DA3-BASE/model.safetensors (516.43 MB) in ./weights/da3_base/
  6. Pro 6000 qualitative & quantitative visual evidence (./evidence/)
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from pathlib import Path
from typing import Any

REPO = Path(r"d:\knowledge-myself\computer_design_competition")
OUT = REPO / "outputs" / "SE-DGS_Portable_Demo"
DA3_SRC = Path(r"D:\SplatForge-Runtime\models\DA3-BASE")


def _sha16(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()[:16]


def _copy_if_exists(src: Path, dst: Path) -> bool:
    if not src.exists():
        return False
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)
    return True


def build_portable_demo(*, include_da3_backbone_in_folder: bool = True) -> dict[str, Any]:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True, exist_ok=True)

    # 1. Copy standalone SuperSplat viewer and patch embed.js for portable relative URLs
    ss_src = REPO / "src" / "web" / "public" / "supersplat"
    ss_dst = OUT / "supersplat"
    shutil.copytree(ss_src, ss_dst)

    embed_js = (ss_dst / "embed.js").read_text(encoding="utf-8")
    old_1 = "const content = new URL(query.get('content') ?? '', location.origin)"
    old_2 = "const isR7Exhibit = content.pathname === '/showcase-media/r7/scene.sog'"
    old_3 = "const isShowcaseMedia = /^\\/(showcase-media|self-capture)\\/.+\\.(sog|ply)$/.test(content.pathname)"
    assert old_1 in embed_js and old_2 in embed_js and old_3 in embed_js, "embed.js markers missing"
    embed_js = embed_js.replace(old_1, "const content = new URL(query.get('content') ?? '', location.href)")
    embed_js = embed_js.replace(old_2, "const isR7Exhibit = content.pathname.endsWith('/scenes/sim_r7/scene.sog')")
    embed_js = embed_js.replace(old_3, "const isShowcaseMedia = /^\\/(scenes|rover_demos|weights)\\/.+\\.(sog|ply)$/.test(content.pathname)")
    (ss_dst / "embed.js").write_text(embed_js, encoding="utf-8")

    ss_html = (ss_dst / "index.html").read_text(encoding="utf-8")
    ss_html = ss_html.replace('<link rel="icon" type="image/png" href="/brand-mark.png" />\n', "")
    ss_html = ss_html.replace('<link rel="icon" type="image/png" href="/brand-mark.png" />\r\n', "")
    (ss_dst / "index.html").write_text(ss_html, encoding="utf-8")

    # 2. Copy REAL trained 3DGS .sog + .ply scene weights
    scenes_meta: list[dict[str, Any]] = []

    showcase_specs = [
        {
            "id": "sim_r7",
            "category": "虚拟仿真 · 精细零件",
            "title": "Sim R7 精细桌面物体环扫",
            "src_dir": REPO / "src/web/public/showcase-media/r7",
            "ply_src": REPO / "data/sim-workbench/full-fit/export_2400.ply",
            "psnr": "25.511 dB (SE-DGS surface=0.01)",
            "depth_mae": "0.0083 m (-21.3% vs G1)",
            "note": "Pro 6000 7,000 步实测 PSNR 反超 G1 (+0.11 dB) 且深度误差降至 8.3 mm。",
        },
        {
            "id": "hybrid_real_to_sim_twin",
            "category": "虚拟仿真 · 虚实孪生",
            "title": "Hybrid Real-to-Sim 数字孪生场景",
            "src_dir": REPO / "src/web/public/applications/assets/hybrid-real-to-sim-twin",
            "ply_src": REPO / "data/application-benchmarks/hybrid-real-to-sim-twin/gs/scene.ply",
            "psnr": "应用标杆场景",
            "depth_mae": "真实虚实融合资产",
            "note": "含标准 WebGL .sog 与完整 3DGS .ply 训练权重。",
        },
        {
            "id": "arm_virtual_inspection",
            "category": "虚拟仿真 · 机械臂",
            "title": "Arm Eye-in-Hand 虚拟巡检场景",
            "src_dir": REPO / "src/web/public/applications/assets/arm-virtual-inspection",
            "ply_src": REPO / "data/application-benchmarks/arm-virtual-inspection/gs/scene.ply",
            "psnr": "应用标杆场景",
            "depth_mae": "真实 3DGS 资产",
            "note": "机械臂末端相机多视角三维重建真三维模型。",
        },
        {
            "id": "coffee_room_dn",
            "category": "公开数据集 · 低重叠室内",
            "title": "Coffee Room 真实室内扫描",
            "src_dir": REPO / "src/web/public/showcase-media/coffee-room-dn",
            "ply_src": None,
            "psnr": "17.743 dB (SSIM 0.6836)",
            "depth_mae": "0.1689 m (退火后优于 G1)",
            "note": "低重叠 16 视角实景室内公开数据集，PSNR/SSIM 优于均匀基线 G1。",
        },
        {
            "id": "koivu_dn",
            "category": "公开数据集 · 户外复杂场景",
            "title": "Koivu 户外高难度场景",
            "src_dir": REPO / "src/web/public/showcase-media/koivu-dn",
            "ply_src": None,
            "psnr": "公开大场景",
            "depth_mae": "已缓存 DA3 先验",
            "note": "含复杂树冠、地面纹理与远近景深的公开三维资产（9.65 MB .sog）。",
        },
        {
            "id": "dl3dv",
            "category": "公开数据集 · DL3DV",
            "title": "DL3DV 室内公开评测场景",
            "src_dir": REPO / "src/web/public/showcase-media/dl3dv",
            "ply_src": None,
            "psnr": "DL3DV 基准",
            "depth_mae": "多视角公开集",
            "note": "DL3DV 标准公开数据集三维高斯重建结果。",
        },
        {
            "id": "rover_confined_corridor",
            "category": "小车实景 · 狭长走廊",
            "title": "Rover 狭长受限走廊巡检",
            "src_dir": REPO / "src/web/public/applications/assets/rover-confined-corridor",
            "ply_src": REPO / "data/application-benchmarks/rover-confined-corridor/gs/scene.ply",
            "psnr": "应用标杆场景",
            "depth_mae": "含真实 .ply/.sog",
            "note": "两轮平衡车在窄走廊强遮挡环境下的三维重建资产。",
        },
        {
            "id": "rover_campus_inspection",
            "category": "小车实景 · 园区",
            "title": "Rover 园区外景巡检",
            "src_dir": REPO / "src/web/public/applications/assets/rover-campus-inspection",
            "ply_src": REPO / "data/application-benchmarks/rover-campus-inspection/gs/scene.ply",
            "psnr": "应用标杆场景",
            "depth_mae": "含真实 .ply/.sog",
            "note": "轮式巡检载具户外采集重建 3DGS 模型。",
        },
        {
            "id": "rover_heritage_museum",
            "category": "小车实景 · 文博展馆",
            "title": "Rover 文博展厅扫描",
            "src_dir": REPO / "src/web/public/applications/assets/rover-heritage-museum",
            "ply_src": REPO / "data/application-benchmarks/rover-heritage-museum/gs/scene.ply",
            "psnr": "应用标杆场景",
            "depth_mae": "含真实 .ply/.sog",
            "note": "展陈室内复杂光影三维重建 3DGS 模型。",
        },
        {
            "id": "self_capture",
            "category": "自采实拍 · YuXBai 平衡车",
            "title": "自采双高度实拍三维场景",
            "src_dir": REPO / "src/web/public/self-capture",
            "ply_src": None,
            "psnr": "21.050 dB (G5) / 21.382 dB (G1)",
            "depth_mae": "双高度配准 52/52 (100%)",
            "note": "自研 YuXBai 平衡车 + SJCAM C100+ 实拍并配准重建。",
        },
    ]

    for spec in showcase_specs:
        sid = spec["id"]
        dst_dir = OUT / "scenes" / sid
        dst_dir.mkdir(parents=True, exist_ok=True)
        src_dir: Path = spec["src_dir"]
        sog_dst = dst_dir / "scene.sog"
        _copy_if_exists(src_dir / "scene.sog", sog_dst)
        _copy_if_exists(src_dir / "manifest.json", dst_dir / "manifest.json")
        _copy_if_exists(src_dir / "poster.webp", dst_dir / "poster.webp")
        ply_rel = None
        ply_mb = None
        if spec["ply_src"] is not None and _copy_if_exists(spec["ply_src"], dst_dir / "scene.ply"):
            ply_rel = f"scenes/{sid}/scene.ply"
            ply_mb = round((dst_dir / "scene.ply").stat().st_size / (1024 * 1024), 2)
        sog_mb = round(sog_dst.stat().st_size / (1024 * 1024), 2) if sog_dst.exists() else None
        scenes_meta.append(
            {
                "id": sid,
                "category": spec["category"],
                "title": spec["title"],
                "sog_url": f"scenes/{sid}/scene.sog",
                "sog_mb": sog_mb,
                "ply_url": ply_rel,
                "ply_mb": ply_mb,
                "psnr": spec["psnr"],
                "depth_mae": spec["depth_mae"],
                "note": spec["note"],
            }
        )

    # 3. Copy both 1m rover demos & their B1-initialized .ply files into rover_demos/
    rd_dst = OUT / "rover_demos"
    (rd_dst / "cube_1m").mkdir(parents=True, exist_ok=True)
    (rd_dst / "radius_360").mkdir(parents=True, exist_ok=True)

    _copy_if_exists(REPO / "outputs/demo_1m_cube/1m_cube_rover_sedgs_demo.html", rd_dst / "cube_1m/index.html")
    _copy_if_exists(REPO / "outputs/demo_1m_cube/demo_1m_cube_sedgs_v15_init.ply", rd_dst / "cube_1m/demo_1m_cube_sedgs_v15_init.ply")
    _copy_if_exists(REPO / "outputs/demo_1m_cube/pipeline_manifest.json", rd_dst / "cube_1m/pipeline_manifest.json")

    _copy_if_exists(REPO / "outputs/demo_1m_radius_360/1m_radius_360_rover_demo.html", rd_dst / "radius_360/index.html")
    _copy_if_exists(REPO / "outputs/demo_1m_radius_360/demo_1m_radius_360_sedgs_v15.ply", rd_dst / "radius_360/demo_1m_radius_360_sedgs_v15.ply")
    _copy_if_exists(REPO / "outputs/demo_1m_radius_360/pipeline_manifest.json", rd_dst / "radius_360/pipeline_manifest.json")

    # 4. Copy real qualitative/quantitative evidence figures
    ev_dst = OUT / "evidence"
    ev_dst.mkdir(parents=True, exist_ok=True)
    for fn in [
        "tier2_t4_optA_vs_optB.png",
        "se_dgs_pro6000_full_synthesis.png",
        "se_gate_sim_corner.png",
        "se_gate_coffee_room.png",
        "se_gate_selfcap_speaker.png",
        "montage_sim_r7.jpg",
        "montage_selfcap28.jpg",
    ]:
        _copy_if_exists(REPO / "src/web/public/lab-data/se-dgs" / fn, ev_dst / fn)

    # 5. Package ACTUAL SE-DGS algorithm modules + JSON weights/hyperparams + Pro 6000 experiment table
    w_sedgs = OUT / "weights" / "se_dgs"
    w_sedgs.mkdir(parents=True, exist_ok=True)
    for src_py in [
        REPO / "src/workers/da3_to_colmap_init.py",
        REPO / "src/workers/da3_support_maps.py",
        REPO / "src/workers/da3_geometry_losses.py",
        REPO / "scripts/train_se_dgs.py",
        REPO / "docs/experiments/se-dgs-pro6000-ablation.md",
        REPO / "docs/SE-DGS_对外演示与模型参数总览.md",
    ]:
        _copy_if_exists(src_py, w_sedgs / src_py.name)

    model_params = {
        "model_name": "SE-DGS (Signed-Evidence Dual-Granularity Gaussian Splatting)",
        "recipe_id": "se-dgs-gsplat-v1",
        "tier1_frozen_config": {
            "steps": 7000,
            "geo_start_step": 100,
            "lambda_metric": 0.20,
            "lambda_ordinal": 0.05,
            "lambda_surface": 0.01,
            "eta_max": 0.70,
            "eta_schedule": "linear ramp 35% -> 70% steps",
            "agree_log_tolerance": 0.03,
            "occlusion_log_tolerance": 0.06,
            "min_parallax_deg": 12.0,
            "max_good_deg": 75.0,
            "photo_sigma": 0.10,
            "min_agree_score": 1.20,
            "max_conflict_score": 0.35,
            "ordinal_strides": [4, 8, 16],
            "min_vram_gb": 16,
        },
        "tier2_v15_extensions": {
            "vis_norm_mode": "auto",
            "auto_corr_floor": 0.25,
            "min_vis_score": 0.60,
            "min_vis_agree_ratio": 0.55,
            "opt_b_surface_alpha_thresh": 0.0,
            "note": "62 runs completed (56 Pro 6000 + 6 T4): Opt A rescues coffee_room Depth MAE (0.1948->0.1734 m) via auto low-overlap trigger; Opt B (alpha>=0.90) falsified (-1.08 dB on sim_corner) and disabled.",
        },
        "trainable_gate_parameters": 0,
        "gate_architecture": "Training-free geometric + photometric reprojection consensus (zero .pt gate weights; deprecated MLP router removed)",
        "pro6000_benchmark_highlights": {
            "sim_corner_8v": {"g1_psnr": 22.204, "sedgs_psnr": 23.658, "g1_depth_mae_m": 0.10911, "sedgs_depth_mae_m": 0.06199},
            "sim_r7_8v": {"g1_psnr": 25.397, "sedgs_psnr": 25.511, "g1_depth_mae_m": 0.01049, "sedgs_depth_mae_m": 0.00826},
            "coffee_room_16v": {"g1_psnr": 17.616, "sedgs_orig_psnr": 17.743, "sedgs_anneal_depth_mae_m": 0.16889, "g1_depth_mae_m": 0.17116},
            "selfcap_dual_height_28": {"g1_psnr": 21.382, "sedgs_orig_psnr": 21.050},
        },
        "scenes_included": scenes_meta,
    }

    # 6. Copy ACTUAL DA3-BASE frozen backbone weights (model.safetensors, 516.43 MB) if requested
    da3_files_info: list[dict[str, Any]] = []
    if include_da3_backbone_in_folder and DA3_SRC.exists():
        da3_dst = OUT / "weights" / "da3_base"
        da3_dst.mkdir(parents=True, exist_ok=True)
        for fn in ["config.json", "model.safetensors", "README.md"]:
            src_f = DA3_SRC / fn
            if src_f.exists():
                dst_f = da3_dst / fn
                shutil.copy2(src_f, dst_f)
                da3_files_info.append(
                    {
                        "file": f"weights/da3_base/{fn}",
                        "bytes": dst_f.stat().st_size,
                        "mb": round(dst_f.stat().st_size / (1024 * 1024), 2),
                        "sha256_prefix": _sha16(dst_f) if dst_f.stat().st_size < 10_000_000 else "(516MB safetensors)",
                    }
                )

    model_params["da3_base_weights_included"] = da3_files_info
    (w_sedgs / "se_dgs_weights_and_params.json").write_text(
        json.dumps(model_params, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (OUT / "manifest.json").write_text(
        json.dumps(model_params, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # 7. Write Zero-Dependency Windows / macOS / Linux Portable Launchers
    ps_server = r"""param([int]$Port = 8765, [switch]$NoBrowser)
$Root = (Get-Location).Path
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://127.0.0.1:$Port/")
$Listener.Start()
Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  SE-DGS 独立可移植真三维演示已启动" -ForegroundColor Green
Write-Host "  访问地址: http://127.0.0.1:$Port/" -ForegroundColor Yellow
Write-Host "  关闭此窗口即可停止演示服务" -ForegroundColor Gray
Write-Host "==========================================================" -ForegroundColor Cyan
if (-not $NoBrowser) { Start-Process "http://127.0.0.1:$Port/" }
$Mime = @{
    ".html"="text/html; charset=utf-8"; ".js"="application/javascript; charset=utf-8";
    ".css"="text/css; charset=utf-8"; ".json"="application/json; charset=utf-8";
    ".wasm"="application/wasm"; ".sog"="application/octet-stream"; ".ply"="application/octet-stream";
    ".png"="image/png"; ".jpg"="image/jpeg"; ".jpeg"="image/jpeg"; ".webp"="image/webp";
    ".md"="text/plain; charset=utf-8"; ".py"="text/plain; charset=utf-8"; ".txt"="text/plain; charset=utf-8"
}
try {
    while ($Listener.IsListening) {
        $Ctx = $Listener.GetContext()
        $Rel = [Uri]::UnescapeDataString($Ctx.Request.Url.AbsolutePath.TrimStart('/'))
        if ([string]::IsNullOrWhiteSpace($Rel)) { $Rel = "index.html" }
        $Full = [System.IO.Path]::GetFullPath((Join-Path $Root ($Rel -replace '/', '\')))
        if ($Full.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path $Full -PathType Leaf)) {
            $Ext = [System.IO.Path]::GetExtension($Full).ToLowerInvariant()
            $Ctx.Response.ContentType = if ($Mime.ContainsKey($Ext)) { $Mime[$Ext] } else { "application/octet-stream" }
            $Bytes = [System.IO.File]::ReadAllBytes($Full)
            $Ctx.Response.ContentLength64 = $Bytes.Length
            $Ctx.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
        } else {
            $Ctx.Response.StatusCode = 404
        }
        $Ctx.Response.OutputStream.Close()
    }
} finally { $Listener.Stop() }
"""
    (OUT / "_serve.ps1").write_text(ps_server, encoding="utf-8-sig")

    bat = """@echo off
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  echo Starting Python HTTP server on http://127.0.0.1:8765/ ...
  start "" http://127.0.0.1:8765/
  python -m http.server 8765 --bind 127.0.0.1
  exit /b
)
echo Python not found - launching zero-dependency Windows PowerShell server ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_serve.ps1" -Port 8765
"""
    (OUT / "START_DEMO.bat").write_text(bat.replace("\n", "\r\n"), encoding="ascii")

    sh = """#!/usr/bin/env bash
cd "$(dirname "$0")"
echo "SE-DGS Portable Demo running at http://127.0.0.1:8765/"
(sleep 1 && (xdg-open http://127.0.0.1:8765/ 2>/dev/null || open http://127.0.0.1:8765/ 2>/dev/null || true)) &
python3 -m http.server 8765 --bind 127.0.0.1
"""
    (OUT / "start_demo.sh").write_bytes(sh.encode("utf-8"))

    # 8. Build standalone portal HTML (NO platform chrome, pure portable demo)
    scenes_json = json.dumps(scenes_meta, ensure_ascii=False)
    params_json = json.dumps(model_params, ensure_ascii=False)

    portal_html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SE-DGS 独立可移植真三维演示包 · EmbodiedSplat</title>
  <style>
    :root {{
      --bg: #0b0f17; --card: #121826; --card2: #182032; --line: #273248;
      --ink: #eef2ff; --muted: #94a3b8; --accent: #38bdf8; --good: #2ecc71; --warn: #f59e0b;
    }}
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--ink); }}
    .wrap {{ max-width: 1440px; margin: 0 auto; padding: 14px; display: flex; flex-direction: column; gap: 12px; }}
    .topbar {{ background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }}
    .title {{ font-size: 16px; font-weight: 700; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }}
    .badge {{ font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(56,189,248,0.16); color: var(--accent); border: 1px solid rgba(56,189,248,0.35); }}
    .sub {{ font-size: 12px; color: var(--muted); margin-top: 3px; }}
    .tabs {{ display: flex; gap: 8px; flex-wrap: wrap; }}
    .tab {{ cursor: pointer; border: 1px solid var(--line); background: var(--card2); color: var(--ink); padding: 7px 14px; border-radius: 8px; font-size: 12px; font-weight: 600; }}
    .tab.active {{ background: var(--accent); color: #06131f; border-color: var(--accent); }}
    .main {{ display: grid; grid-template-columns: 310px 1fr; gap: 12px; align-items: stretch; }}
    @media (max-width: 960px) {{ .main {{ grid-template-columns: 1fr; }} }}
    .sidebar {{ background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; max-height: 640px; overflow-y: auto; }}
    .scene-btn {{ text-align: left; cursor: pointer; border: 1px solid var(--line); background: var(--card2); color: var(--ink); border-radius: 9px; padding: 9px 10px; transition: 0.15s; }}
    .scene-btn:hover {{ border-color: var(--accent); }}
    .scene-btn.active {{ border-color: var(--accent); background: rgba(56,189,248,0.12); }}
    .scene-cat {{ font-size: 10px; color: var(--accent); font-weight: 600; letter-spacing: 0.03em; }}
    .scene-name {{ font-size: 13px; font-weight: 600; margin-top: 2px; }}
    .scene-meta {{ font-size: 11px; color: var(--muted); margin-top: 3px; font-family: ui-monospace, monospace; }}
    .stage {{ background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }}
    .stage-head {{ padding: 10px 14px; border-bottom: 1px solid var(--line); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; }}
    iframe.viewer {{ width: 100%; height: 540px; border: 0; background: #0a0e14; display: block; }}
    .stage-foot {{ padding: 10px 14px; border-top: 1px solid var(--line); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--muted); }}
    .grid2 {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }}
    .card {{ background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }}
    .card h3 {{ margin: 0 0 10px; font-size: 14px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 12px; }}
    th, td {{ text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); }}
    th {{ color: var(--muted); font-weight: 600; }}
    .mono {{ font-family: ui-monospace, monospace; }}
    .hide {{ display: none !important; }}
    img.ev {{ width: 100%; border-radius: 8px; border: 1px solid var(--line); display: block; }}
    a.dl {{ color: var(--accent); text-decoration: none; }}
    a.dl:hover {{ text-decoration: underline; }}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <div>
        <div class="title">
          SE-DGS 真三维独立演示包（可移植离线版）
          <span class="badge">SuperSplat WebGL 3DGS + 实测权重与参数</span>
        </div>
        <div class="sub">
          无需安装开发平台或联网 · 内含虚拟仿真/公开实景/小车自采 10 套真实 3DGS 资产、1m 小车专项仿真、模型权重文件与全量 Pro 6000 参数
        </div>
      </div>
      <div class="tabs">
        <button class="tab active" data-tab="webgl">真三维 3DGS 展厅 (WebGL)</button>
        <button class="tab" data-tab="rover">1m 小车巡检 / 360° 仿真</button>
        <button class="tab" data-tab="weights">模型权重与核心参数</button>
        <button class="tab" data-tab="evidence">62 组实验真图 (Pro6000+T4)</button>
      </div>
    </div>

    <!-- TAB 1: Real WebGL 3DGS Showcase -->
    <div id="tab-webgl" class="main">
      <div class="sidebar" id="sceneList"></div>
      <div class="stage">
        <div class="stage-head">
          <div>
            <strong id="curTitle">加载中...</strong>
            <span id="curCat" class="badge" style="margin-left:6px"></span>
          </div>
          <div class="mono" style="font-size:11px; color:var(--muted)" id="curStats"></div>
        </div>
        <iframe id="splatFrame" class="viewer" allowfullscreen></iframe>
        <div class="stage-foot">
          <span id="curNote">左键拖动旋转 · 滚轮缩放 · 右键平移（PlayCanvas SuperSplat 真三维高斯光栅化）</span>
          <span id="curLinks" class="mono"></span>
        </div>
      </div>
    </div>

    <!-- TAB 2: 1m Rover Demos -->
    <div id="tab-rover" class="hide" style="flex-direction:column; gap:10px; display:flex;">
      <div class="card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <strong>YuXBai 平衡车 1m 测试场仿真专项</strong>
          <span class="sub" style="margin-left:8px;">含 Stage-2 B1 净化初始化权重 (.ply) 与实时视锥体遥测</span>
        </div>
        <div class="tabs">
          <button class="tab active" id="btnRoverCube">1m 见方绕场巡航 (8 视角)</button>
          <button class="tab" id="btnRover360">1m 半径圆心原地 360° (12 视角)</button>
          <button class="tab" id="btnRoverCubeWebGL">在 WebGL 查看 1m³ .ply</button>
          <button class="tab" id="btnRover360WebGL">在 WebGL 查看 360° .ply</button>
        </div>
      </div>
      <iframe id="roverFrame" src="./rover_demos/cube_1m/index.html" style="width:100%; height:760px; border:1px solid var(--line); border-radius:12px; background:#0b0f17;"></iframe>
    </div>

    <!-- TAB 3: Weights & Core Parameters -->
    <div id="tab-weights" class="hide">
      <div class="grid2">
        <div class="card">
          <h3>一、包内真实模型权重文件清单（可直接随文件夹拷走）</h3>
          <table>
            <thead><tr><th>权重组件</th><th>本包内相对路径</th><th>规格 / 体量</th></tr></thead>
            <tbody id="weightTableBody"></tbody>
          </table>
        </div>
        <div class="card">
          <h3>二、SE-DGS 核心超参数（Recipe: <span class="mono">se-dgs-gsplat-v1</span>）</h3>
          <table>
            <thead><tr><th>参数项</th><th>数值</th><th>作用说明</th></tr></thead>
            <tbody id="paramTableBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- TAB 4: Pro 6000 + T4 Evidence -->
    <div id="tab-evidence" class="hide">
      <div class="grid2">
        <div class="card"><h3>Colab T4 层级 2 · Opt A 修复与 Opt B 证伪实测对比</h3><img class="ev" src="./evidence/tier2_t4_optA_vs_optB.png" /></div>
        <div class="card"><h3>Pro 6000 56 组消融总览四联图</h3><img class="ev" src="./evidence/se_dgs_pro6000_full_synthesis.png" /></div>
        <div class="card"><h3>sim_corner 强遮挡案例（PSNR +1.45 dB, 深度 MAE -43.2%）</h3><img class="ev" src="./evidence/se_gate_sim_corner.png" /></div>
        <div class="card"><h3>sim_r7 精细零件定性对比</h3><img class="ev" src="./evidence/montage_sim_r7.jpg" /></div>
        <div class="card"><h3>coffee_room 真实低重叠案例</h3><img class="ev" src="./evidence/se_gate_coffee_room.png" /></div>
        <div class="card"><h3>自采双高度 28 视角实拍重建</h3><img class="ev" src="./evidence/montage_selfcap28.jpg" /></div>
      </div>
    </div>
  </div>

  <script>
    const SCENES = {scenes_json};
    const MODEL_INFO = {params_json};

    // Tab switching
    document.querySelectorAll('.topbar .tab').forEach(btn => {{
      btn.addEventListener('click', () => {{
        document.querySelectorAll('.topbar .tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const t = btn.dataset.tab;
        ['webgl', 'rover', 'weights', 'evidence'].forEach(id => {{
          const el = document.getElementById('tab-' + id);
          if (id === t) el.classList.remove('hide');
          else el.classList.add('hide');
        }});
      }});
    }});

    // Rover demo switch
    function setRoverTab(activeBtn, srcUrl) {{
      ['btnRoverCube', 'btnRover360', 'btnRoverCubeWebGL', 'btnRover360WebGL'].forEach(id => {{
        document.getElementById(id).classList.remove('active');
      }});
      activeBtn.classList.add('active');
      document.getElementById('roverFrame').src = srcUrl;
    }}
    document.getElementById('btnRoverCube').addEventListener('click', (e) => setRoverTab(e.target, './rover_demos/cube_1m/index.html'));
    document.getElementById('btnRover360').addEventListener('click', (e) => setRoverTab(e.target, './rover_demos/radius_360/index.html'));
    document.getElementById('btnRoverCubeWebGL').addEventListener('click', (e) => setRoverTab(e.target, './supersplat/index.html?content=' + encodeURIComponent('../rover_demos/cube_1m/demo_1m_cube_sedgs_v15_init.ply') + '&webgl=1'));
    document.getElementById('btnRover360WebGL').addEventListener('click', (e) => setRoverTab(e.target, './supersplat/index.html?content=' + encodeURIComponent('../rover_demos/radius_360/demo_1m_radius_360_sedgs_v15.ply') + '&webgl=1'));

    // Scene selector
    const listEl = document.getElementById('sceneList');
    let curId = null;
    function selectScene(s) {{
      curId = s.id;
      document.getElementById('curTitle').textContent = s.title;
      document.getElementById('curCat').textContent = s.category;
      document.getElementById('curStats').textContent = `${{s.psnr}} | ${{s.depth_mae}}`;
      document.getElementById('curNote').textContent = s.note;
      const dlParts = [`<a class="dl" href="./${{s.sog_url}}" download>下载 .sog (${{s.sog_mb}} MB)</a>`];
      if (s.ply_url) dlParts.push(`<a class="dl" href="./${{s.ply_url}}" download>下载 .ply (${{s.ply_mb}} MB)</a>`);
      document.getElementById('curLinks').innerHTML = dlParts.join(' · ');
      document.getElementById('splatFrame').src = `./supersplat/index.html?content=${{encodeURIComponent('../' + s.sog_url)}}&webgl=1`;
      document.querySelectorAll('.scene-btn').forEach(b => b.classList.toggle('active', b.dataset.id === curId));
    }}

    SCENES.forEach((s, idx) => {{
      const btn = document.createElement('button');
      btn.className = 'scene-btn';
      btn.dataset.id = s.id;
      btn.innerHTML = `
        <div class="scene-cat">${{s.category}}</div>
        <div class="scene-name">${{s.title}}</div>
        <div class="scene-meta">${{s.sog_mb}} MB .sog${{s.ply_mb ? ' + ' + s.ply_mb + ' MB .ply' : ''}}</div>
      `;
      btn.addEventListener('click', () => selectScene(s));
      listEl.appendChild(btn);
      if (idx === 0) selectScene(s);
    }});

    // Populate weights table
    const wb = document.getElementById('weightTableBody');
    const da3Rows = (MODEL_INFO.da3_base_weights_included || []).map(x => [
      'DA3-BASE 深度先验主干权重',
      `<span class="mono">${{x.file}}</span>`,
      `${{x.mb}} MB`
    ]);
    const weightRows = [
      ...da3Rows,
      ['B1 + B2 + C SE-DGS 核心算法与权重参数', '<span class="mono">weights/se_dgs/</span> (da3_support_maps.py, da3_geometry_losses.py, se_dgs_weights_and_params.json)', '0 可训练参数 (Training-Free)'],
      ['10 套已训练 3DGS WebGL 场景权重 (.sog)', '<span class="mono">scenes/*/scene.sog</span>', '0.25 – 9.65 MB / 场景'],
      ['5 套已训练标准 3DGS .ply 场景权重', '<span class="mono">scenes/*/scene.ply</span> (sim_r7, hybrid_twin, arm, rover_*)', '0.10 – 4.19 MB / 场景'],
      ['1m 见方小车 B1 净化初始化权重', '<span class="mono">rover_demos/cube_1m/demo_1m_cube_sedgs_v15_init.ply</span>', '95,041 高斯 (22.48 MB)'],
      ['1m 半径 360° 小车 B1 净化初始化权重', '<span class="mono">rover_demos/radius_360/demo_1m_radius_360_sedgs_v15.ply</span>', '199,018 高斯 (47.07 MB)'],
    ];
    wb.innerHTML = weightRows.map(r => `<tr><td>${{r[0]}}</td><td>${{r[1]}}</td><td class="mono">${{r[2]}}</td></tr>`).join('');

    const pb = document.getElementById('paramTableBody');
    const c1 = MODEL_INFO.tier1_frozen_config;
    const c2 = MODEL_INFO.tier2_v15_extensions;
    const pRows = [
      ['steps / geo_start_step', `${{c1.steps}} / ${{c1.geo_start_step}}`, '总优化步数 / 几何先验介入步'],
      ['lambda_metric', c1.lambda_metric, 'CORROBORATED 对数深度 Huber 监督'],
      ['lambda_ordinal', c1.lambda_ordinal, 'UNCONFIRMED 多步长 (4,8,16) 序数铰链'],
      ['lambda_surface (层级 1 已调优)', c1.lambda_surface, '边缘感知法线平滑（从 0.02 调优为 0.01）'],
      ['eta_max', `${{c1.eta_max}} (${{c1.eta_schedule}})`, 'B2 在线协同退火抑制上限'],
      ['agree / occlusion log_tol', `${{c1.agree_log_tolerance}} / ${{c1.occlusion_log_tolerance}}`, '对数深度一致与冲突判定容差'],
      ['parallax_deg [min, max]', `[${{c1.min_parallax_deg}}°, ${{c1.max_good_deg}}°]`, '饱和视差带通窗口'],
      ['photo_sigma', c1.photo_sigma, '重投影光度一致性温度系数'],
      ['min_agree / max_conflict', `${{c1.min_agree_score}} / ${{c1.max_conflict_score}}`, '证实门槛 / 严格冲突否决线'],
      ['Tier 2 Opt A (vis_norm_mode)', `${{c2.vis_norm_mode}} (floor=${{c2.auto_corr_floor}}, vis≥${{c2.min_vis_score}}, ratio≥${{c2.min_vis_agree_ratio}})`, '低重叠 (<25%) 自动补偿：coffee_room 深度 -11%'],
      ['Tier 2 Opt B (surface_alpha)', `${{c2.opt_b_surface_alpha_thresh}} (已证伪禁用)`, 'T4 实测 0.90 导致前景雾化 (-1.08 dB)，已正式淘汰'],
    ];
    pb.innerHTML = pRows.map(r => `<tr><td class="mono">${{r[0]}}</td><td class="mono">${{r[1]}}</td><td>${{r[2]}}</td></tr>`).join('');
  </script>
</body>
</html>
"""
    (OUT / "index.html").write_text(portal_html, encoding="utf-8")

    readme = """# SE-DGS 独立可移植真三维演示包

本文件夹为**完全独立、零依赖的可移植展示包**，可直接复制给其他人、拷入 U 盘或另一台电脑使用（**不需要**打开主开发平台，不需要安装 Node.js 或 Python）。

## 一、如何运行（另一台电脑上只需 1 秒）
1. 解压整个文件夹到任意目录；
2. 双击 **`START_DEMO.bat`**（macOS / Linux 运行 `bash start_demo.sh`）；
3. 浏览器会自动打开独立展示页面 `http://127.0.0.1:8765/`：
   - **真三维 3DGS 展厅 (WebGL)**：鼠标 360° 拖拽查看 10 套真实 `.sog` 场景（虚拟仿真 `sim_r7`/`hybrid_twin`/`arm` + 公开实景 `coffee_room`/`koivu`/`dl3dv` + 小车巡检 + 自采）；
   - **1m 小车巡检 / 360° 仿真**：内置 `1m 见方绕场` 与 `1m 半径圆心原地 360°` 两个交互演示；
   - **模型权重与核心参数**：列出全部随包打包的模型权重与 `se-dgs-gsplat-v1` 超参数；
   - **Pro 6000 实验真图**：展示 56 组全量消融图表与案例渲染对比。

## 二、目录结构与包内权重清单
- `supersplat/`：独立打包的 PlayCanvas SuperSplat 1.43.3 WebGL 渲染引擎
- `scenes/*/`：10 套实测/公开/仿真场景的 `.sog` 轻量化权重及 5 套标准 `.ply` 权重
- `rover_demos/`：1m 见方绕场与 1m 半径 360° 交互仿真页面 + B1 净化初始化 `.ply` 权重
- `weights/se_dgs/`：SE-DGS 核心算法源码（`da3_support_maps.py`、`da3_geometry_losses.py`、`train_se_dgs.py`）与 `se_dgs_weights_and_params.json` 参数总表
- `weights/da3_base/`：冻结深度底座 `DA3-BASE` 神经网络权重 `model.safetensors`（516.43 MB）与 `config.json`
- `evidence/`：Pro 6000 56 组全量消融四联图与真实定性对比图
"""
    (OUT / "README_PORTABLE.md").write_text(readme, encoding="utf-8")

    # Compute exact folder inventory size
    total_bytes = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    summary = {
        "portable_dir": str(OUT),
        "total_size_mb": round(total_bytes / (1024 * 1024), 2),
        "scenes_count": len(scenes_meta),
        "da3_backbone_files": da3_files_info,
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return summary


if __name__ == "__main__":
    build_portable_demo(include_da3_backbone_in_folder=True)
