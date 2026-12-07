#!/usr/bin/env bash
set -euo pipefail

# One-click Cloud A100 / RTX 5090 Runner:
#   1. Environment setup & CUDA smoke check
#   2. Full 7-group SE-DGS ablation across all packaged scenes (including self-captured!)
#   3. Automated post-training analysis report + 300-DPI matplotlib charts + qualitative montages
#   4. Compact downloadable feedback bundle (logs, reports, charts, metrics, eval renders, PLYs)

STEPS="${STEPS:-7000}"
SEED="${SEED:-42}"
OUT_ROOT="${OUT_ROOT:-results_round1}"
SCENES="${SCENES:-sim_r7:8 sim_corner:8 coffee_room:16 koivu:16 real-custom-cheese selfcap_low_only_28 selfcap_dual_height_28}"

mkdir -p "${OUT_ROOT}"
MASTER_LOG="${OUT_ROOT}/cloud_master.log"

echo "=== [SE-DGS Cloud Pipeline] Logging to ${MASTER_LOG} ==="
echo "=== Scenes: ${SCENES} | Steps: ${STEPS} | Seed: ${SEED} ==="

bash scripts/setup_cloud_a100.sh 2>&1 | tee "${MASTER_LOG}"

echo "=== Launching 7-Group SE-DGS Ablations ===" | tee -a "${MASTER_LOG}"
# shellcheck disable=SC2086
PYTHONPATH=. python3 -u -m scripts.run_se_dgs_ablation \
  --data-root cloud_data \
  --output-root "${OUT_ROOT}" \
  --da3-cache-root da3_cache \
  --scenes ${SCENES} \
  --steps "${STEPS}" \
  --seed "${SEED}" 2>&1 | tee -a "${MASTER_LOG}"

echo "=== Packing Feedback Bundle (reports + charts + logs + metrics + eval_renders) ===" | tee -a "${MASTER_LOG}"
tar -czf "${OUT_ROOT}_feedback_light.tar.gz" \
  "${OUT_ROOT}/cloud_master.log" \
  "${OUT_ROOT}/ablation_summary.md" \
  "${OUT_ROOT}/ablation_summary.csv" \
  "${OUT_ROOT}/ablation_summary.json" \
  "${OUT_ROOT}/report" \
  $(find "${OUT_ROOT}" -maxdepth 3 \( -name "metrics.json" -o -name "train_log.csv" -o -name "eval_renders" -o -name "se_gate_visuals" \) 2>/dev/null)

echo "=== Packing Key PLY Models (G0_rgb, G1_uniform, G5_se_dgs) for Web Viewer / SOG ===" | tee -a "${MASTER_LOG}"
tar -czf "${OUT_ROOT}_key_plys.tar.gz" \
  $(find "${OUT_ROOT}" -path "*/G0_rgb/model.ply" -o -path "*/G1_uniform/model.ply" -o -path "*/G5_se_dgs/model.ply" 2>/dev/null)

echo "================================================================"
echo "[ALL DONE] Download these 2 files back to your PC:"
ls -lh "${OUT_ROOT}_feedback_light.tar.gz" "${OUT_ROOT}_key_plys.tar.gz"
echo "Read summary immediately: cat ${OUT_ROOT}/report/analysis_report.md"
echo "================================================================"
