"""Extract and cache verified experimental datasets for paper figures and tables."""

from __future__ import annotations

import csv
import json
import sys
import tarfile
from io import StringIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))

from src.workers.embodied_nbv import (
    ArmKinematics,
    EmbodiedNBVPlanner,
    RoverKinematics,
    evaluate_fixed_sequence,
)

OUT_DIR = Path(__file__).resolve().parent / "data_cache"
ARCHIVE = ROOT / "outputs/outputs_se_dgs_multiseed_feedback_light.tar.gz"


def export_nbv() -> dict:
    arm = ArmKinematics()
    arm_cands = arm.candidates()
    arm_by_key = {(c.azimuth_deg, c.posture): c for c in arm_cands}
    arm_seed = [arm_by_key[(0.0, "low")], arm_by_key[(22.5, "low")]]
    arm_nbv = EmbodiedNBVPlanner(arm).plan_sequence(arm_seed, total_budget=16)

    levels = ("low", "mid", "overhead")
    arm_fixed_poses = [arm_by_key[(i * 22.5, levels[i % 3])] for i in range(16)]
    arm_fixed = evaluate_fixed_sequence(arm, arm_fixed_poses)

    rover = RoverKinematics()
    rover_cands = rover.candidates()
    r_by_key = {(c.azimuth_deg, c.posture): c for c in rover_cands}
    rover_seed = [r_by_key[(0.0, "low")], r_by_key[(22.5, "low")]]
    rover_nbv = EmbodiedNBVPlanner(rover).plan_sequence(rover_seed, total_budget=16)

    rover_low_poses = [r_by_key[(i * 22.5, "low")] for i in range(16)]
    rover_mixed_poses = [
        r_by_key[(i * 22.5, "low" if i % 2 == 0 else "raised")] for i in range(16)
    ]
    rover_low = evaluate_fixed_sequence(rover, rover_low_poses)
    rover_mixed = evaluate_fixed_sequence(rover, rover_mixed_poses)

    bundle = {
        "arm_nbv16": arm_nbv,
        "arm_fixed16": arm_fixed,
        "rover_nbv16": rover_nbv,
        "rover_low16": rover_low,
        "rover_mixed16": rover_mixed,
    }
    (OUT_DIR / "nbv_trajectories.json").write_text(
        json.dumps(bundle, indent=2), encoding="utf-8"
    )
    for k, v in bundle.items():
        print(
            f"[NBV] {k:14s}: recall={v['final_surface_recall']:.4f}, "
            f"badge={v['final_badge_recall']:.4f}, top={v['final_top_recall']:.4f}, "
            f"cost={v['total_motion_cost']:.4f}"
        )
    return bundle


def export_multiseed_details() -> dict:
    details: dict = {"train_logs": {}, "metrics": {}}
    with tarfile.open(ARCHIVE, "r:gz") as tf:
        for scene in ("sim_r7", "coffee_room"):
            details["train_logs"][scene] = {}
            details["metrics"][scene] = {}
            for mode in ("G1_uniform", "G5_se_dgs"):
                details["train_logs"][scene][mode] = {}
                details["metrics"][scene][mode] = {}
                for seed in ("42", "123", "2026"):
                    base = f"outputs_se_dgs_multiseed/{scene}/seed_{seed}/{mode}"
                    log_txt = tf.extractfile(f"{base}/train_log.csv").read().decode("utf-8")
                    rows = list(csv.DictReader(StringIO(log_txt)))
                    details["train_logs"][scene][mode][seed] = rows
                    m = json.loads(tf.extractfile(f"{base}/metrics.json").read())
                    details["metrics"][scene][mode][seed] = m

        # List available eval render frame names for seed 42
        eval_frames = {"sim_r7": [], "coffee_room": []}
        for name in tf.getnames():
            for scene in ("sim_r7", "coffee_room"):
                prefix = f"outputs_se_dgs_multiseed/{scene}/seed_42/G5_se_dgs/eval_renders/pred_"
                if name.startswith(prefix) and name.endswith(".png"):
                    eval_frames[scene].append(name[len(prefix) : -4])
        details["eval_render_frames_seed42"] = {k: sorted(v) for k, v in eval_frames.items()}

    (OUT_DIR / "multiseed_details.json").write_text(
        json.dumps(details, indent=2), encoding="utf-8"
    )

    for scene in ("sim_r7", "coffee_room"):
        print(f"\n=== {scene} available eval_renders (seed 42): {details['eval_render_frames_seed42'][scene]} ===")
        m1 = details["metrics"][scene]["G1_uniform"]["42"]
        m5 = details["metrics"][scene]["G5_se_dgs"]["42"]
        pv1 = {x["name"]: x for x in m1["per_view"]}
        pv5 = {x["name"]: x for x in m5["per_view"]}
        print("  G5 evidence_stats:", m5.get("evidence_stats"))
        print(
            f"  train_seconds (seed42): G1={m1['train_seconds']:.1f}s, G5={m5['train_seconds']:.1f}s, "
            f"ply_MB: G5={m5['ply_bytes']/1e6:.2f}"
        )
        for frame in details["eval_render_frames_seed42"][scene]:
            # Match key in per_view (with or without .png)
            k = frame if frame in pv1 else f"{frame}.png"
            if k in pv1:
                a, b = pv1[k], pv5[k]
                print(
                    f"  {frame:18s}: G1 PSNR={a['psnr_db']:.2f}, G5 PSNR={b['psnr_db']:.2f} "
                    f"({b['psnr_db']-a['psnr_db']:+.2f}) | "
                    f"G1 MAE={a['depth_mae_m']*1000:.2f}mm, G5 MAE={b['depth_mae_m']*1000:.2f}mm "
                    f"({(b['depth_mae_m']-a['depth_mae_m'])*1000:+.2f}mm)"
                )
    return details


def export_asset_footprints() -> dict:
    assets = []
    candidates = [
        ("Sim R7 (24v showcase)", "src/web/public/showcase-media/r7/scene.sog", None),
        ("Self-Capture Cheese (25v)", "src/web/public/self-capture/scene.sog", None),
        ("DL3DV Public Scene", "src/web/public/showcase-media/dl3dv/scene.sog", None),
        ("Coffee Room DN-Splatter", "src/web/public/showcase-media/coffee-room-dn/scene.sog", None),
        ("Koivu DN-Splatter", "src/web/public/showcase-media/koivu-dn/scene.sog", None),
        ("Local RTX 4060 E2E", "outputs/se_dgs_local_e2e_verify/scene.sog", "outputs/se_dgs_local_e2e_verify/scene.ply"),
    ]
    for label, sog_rel, ply_rel in candidates:
        sog_p = ROOT / sog_rel
        ply_p = ROOT / ply_rel if ply_rel else None
        row = {
            "label": label,
            "sog_bytes": sog_p.stat().st_size if sog_p.exists() else None,
            "ply_bytes": ply_p.stat().st_size if (ply_p and ply_p.exists()) else None,
        }
        assets.append(row)
        print(f"[ASSET] {label:28s}: SOG={row['sog_bytes']} B, PLY={row['ply_bytes']} B")
    (OUT_DIR / "asset_footprints.json").write_text(
        json.dumps(assets, indent=2), encoding="utf-8"
    )
    return {"assets": assets}


if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    export_nbv()
    export_multiseed_details()
    export_asset_footprints()
