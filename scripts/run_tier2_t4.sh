#!/usr/bin/env bash
# SE-DGS Tier 2 (v1.5) Targeted Ablation Runner for Cloud T4 (16 GB VRAM)
# Default PHASE=core runs 6 isolated experiments (~15-18 min on Colab T4).
# PHASE=multiseed runs the frozen sim_r7 / coffee_room v1.5 campaign.
# PHASE=extra keeps the historical selfcap_28 and Opt A+B ablations.
set -euo pipefail

export PYTHONPATH="${PYTHONPATH:-.}"
export PYTORCH_CUDA_ALLOC_CONF="${PYTORCH_CUDA_ALLOC_CONF:-expandable_segments:True}"

PHASE="${PHASE:-core}"
if [ "${PHASE}" = "multiseed" ]; then
  OUT_ROOT="${OUT_ROOT:-outputs_se_dgs_multiseed}"
  CONFIG="docs/experiments/se_dgs_multiseed.json"
  mkdir -p "${OUT_ROOT}"
  exec 9>"${OUT_ROOT}/.multiseed.lock"
  flock -n 9

  SETUP_ARGS=()
  if python3 -c "import gsplat, lpips, scipy, matplotlib" 2>/dev/null; then
    SETUP_ARGS+=(--check-only)
  fi
  bash scripts/setup_cloud_a100.sh "${SETUP_ARGS[@]}" 2>&1 | tee -a "${OUT_ROOT}/cloud_master.log"

  status=0
  python3 -u -m scripts.run_se_dgs_multiseed --config "${CONFIG}" --output-root "${OUT_ROOT}" \
    2>&1 | tee -a "${OUT_ROOT}/cloud_master.log" || status=$?
  python3 -m scripts.analyze_se_dgs_results \
    --results-root "${OUT_ROOT}" --multiseed-config "${CONFIG}"
  tar --exclude='*.ply' --exclude='.multiseed.lock' \
    -czf "${OUT_ROOT}_feedback_light.tar.gz" -C "$(dirname "${OUT_ROOT}")" "$(basename "${OUT_ROOT}")"
  echo "[FEEDBACK] ${OUT_ROOT}_feedback_light.tar.gz"
  exit "${status}"
fi

OUT_ROOT="${OUT_ROOT:-outputs_tier2_t4}"
STEPS="${STEPS:-7000}"

echo "================================================================"
echo "  SE-DGS Tier 2 (v1.5) T4 Runner | PHASE=${PHASE} | STEPS=${STEPS}"
echo "================================================================"

if ! python3 -c "import gsplat" 2>/dev/null; then
  echo "[SETUP] gsplat not found, running scripts/setup_cloud_a100.sh ..."
  bash scripts/setup_cloud_a100.sh
else
  echo "[SETUP] gsplat already installed — skipping pip install."
  nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv
fi

run_one() {
  local scene="$1"
  local train_views="$2"
  local variant="$3"
  local mode="$4"
  local seed="$5"
  shift 5
  local extra_args=("$@")

  local out_dir="${OUT_ROOT}/${scene}/${variant}_s${seed}"
  if [ -f "${out_dir}/metrics.json" ]; then
    echo "[SKIP] Already finished: ${out_dir}/metrics.json"
    return 0
  fi

  local scene_dir="cloud_data/${scene}"
  local da3_raw="da3_cache/${scene}/raw.npz"
  local view_args=()
  if [ "${train_views}" != "all" ]; then
    view_args=(--train-views "${train_views}")
  fi

  echo ""
  echo ">>> [RUN] scene=${scene} | variant=${variant} | mode=${mode} | seed=${seed}"
  python3 scripts/train_se_dgs.py \
    --scene-dir "${scene_dir}" \
    --output-dir "${out_dir}" \
    --mode "${mode}" \
    --da3-raw "${da3_raw}" \
    --steps "${STEPS}" \
    --seed "${seed}" \
    --lambda-metric 0.20 \
    --lambda-ordinal 0.05 \
    --lambda-surface 0.01 \
    --eta-max 0.70 \
    "${view_args[@]}" \
    "${extra_args[@]}"
}

if [ "${PHASE}" = "core" ] || [ "${PHASE}" = "all" ]; then
  echo "=== Phase 1 (Core ~15 min on T4): Single-Factor & Combined v1.5 ==="
  # 1-2. sim_r7 (8v): verify Opt B (alpha >= 0.90) removes top-cap streak + full v1.5
  run_one "sim_r7" "8" "v15_optB"  "G5_se_dgs" "42" --surface-alpha-thresh 0.90
  run_one "sim_r7" "8" "v15_optAB" "G5_se_dgs" "42" --vis-norm-corr --surface-alpha-thresh 0.90

  # 3-4. sim_corner (8v): regression guard on flagship occlusion scene
  run_one "sim_corner" "8" "v15_optA"  "G5_se_dgs" "42" --vis-norm-corr
  run_one "sim_corner" "8" "v15_optAB" "G5_se_dgs" "42" --vis-norm-corr --surface-alpha-thresh 0.90

  # 5-6. coffee_room (16v): verify Opt A fixes low-overlap depth starvation + full v1.5
  run_one "coffee_room" "16" "v15_optA"  "G5_se_dgs" "42" --vis-norm-corr
  run_one "coffee_room" "16" "v15_optAB" "G5_se_dgs" "42" --vis-norm-corr --surface-alpha-thresh 0.90
fi

if [ "${PHASE}" = "extra" ] || [ "${PHASE}" = "all" ]; then
  echo "=== Phase 2 (Extra ~12-15 min on T4): Self-Captured + Multi-Seed ==="
  run_one "selfcap_dual_height_28" "all" "v15_optA"  "G5_se_dgs" "42" --vis-norm-corr
  run_one "selfcap_dual_height_28" "all" "v15_optAB" "G5_se_dgs" "42" --vis-norm-corr --surface-alpha-thresh 0.90

  for s in 123 2026; do
    run_one "sim_corner" "8" "G1_uniform" "G1_uniform" "${s}"
    run_one "sim_corner" "8" "v15_optAB"  "G5_se_dgs"  "${s}" --vis-norm-corr --surface-alpha-thresh 0.90
    run_one "sim_r7"     "8" "G1_uniform" "G1_uniform" "${s}"
    run_one "sim_r7"     "8" "v15_optAB"  "G5_se_dgs"  "${s}" --vis-norm-corr --surface-alpha-thresh 0.90
  done
fi

echo ""
echo "=== Summarizing Tier 2 T4 Results ==="
python3 - "${OUT_ROOT}" <<'PY'
import csv
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
rows = []
for mf in sorted(root.rglob("metrics.json")):
    d = json.loads(mf.read_text(encoding="utf-8"))
    ev = d.get("evidence_stats", {})
    m = d.get("mean", {})
    variant = mf.parent.name
    rows.append({
        "scene": d.get("scene", mf.parent.parent.name),
        "variant": variant,
        "seed": d.get("seed", 42),
        "psnr_db": m.get("psnr_db", ""),
        "ssim": m.get("ssim", ""),
        "lpips": m.get("lpips", ""),
        "depth_mae_m": m.get("depth_mae_m", ""),
        "depth_edge_mae_m": m.get("depth_edge_mae_m", ""),
        "corroborated_pct": ev.get("corroborated_pct", ""),
        "unconfirmed_pct": ev.get("unconfirmed_pct", ""),
        "rejected_pct": ev.get("rejected_pct", ""),
        "num_gaussians": d.get("num_gaussians", ""),
        "train_seconds": d.get("train_seconds", ""),
    })

if not rows:
    print("No metrics.json found.")
    sys.exit(0)

cols = list(rows[0].keys())
csv_path = root / "tier2_summary.csv"
with csv_path.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=cols)
    w.writeheader()
    w.writerows(rows)

print("\t".join(cols))
for r in rows:
    print("\t".join(str(r[c]) for c in cols))
print(f"\nSaved summary CSV to {csv_path}")
PY

echo ""
echo "=== Packing lightweight feedback archive (excluding large .ply) ==="
tar --exclude='*.ply' -czf results_tier2_t4_light.tar.gz "${OUT_ROOT}"
ls -lh results_tier2_t4_light.tar.gz
echo "=== ALL DONE! Download results_tier2_t4_light.tar.gz (or paste TSV above). ==="
