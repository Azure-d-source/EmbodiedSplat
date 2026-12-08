#!/usr/bin/env bash
set -euo pipefail

echo "=== [1/4] Checking GPU & PyTorch ==="
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
python3 -c "import torch; print('PyTorch:', torch.__version__, 'CUDA:', torch.version.cuda, 'Avail:', torch.cuda.is_available())"

echo "=== [2/4] Installing gsplat, analysis and visualization dependencies ==="
if [ "${1:-}" != "--check-only" ]; then
  python3 -m pip install --upgrade pip
  python3 -m pip install gsplat scipy pillow lpips matplotlib
fi

echo "=== [3/4] Checking cached DA3 priors ==="
if [ -d "da3_cache" ]; then
  echo "Found pre-cached DA3 priors in da3_cache/ — no HuggingFace download needed!"
  ls -la da3_cache
fi

echo "=== [4/4] Running gsplat CUDA rasterization smoke test ==="
python3 -c "
import torch
from gsplat import rasterization
device = torch.device('cuda')
means = torch.tensor([[0.0, 0.0, 2.0]], device=device)
quats = torch.tensor([[1.0, 0.0, 0.0, 0.0]], device=device)
scales = torch.tensor([[0.2, 0.2, 0.2]], device=device)
opas = torch.tensor([0.9], device=device)
cols = torch.tensor([[0.5, 0.6, 0.7]], device=device)
viewmats = torch.eye(4, device=device)[None]
Ks = torch.tensor([[[100.0, 0.0, 32.0], [0.0, 100.0, 32.0], [0.0, 0.0, 1.0]]], device=device)
r, a, _ = rasterization(means, quats, scales, opas, cols, viewmats, Ks, 64, 64, render_mode='RGB+ED', packed=False)
print('gsplat RGB+ED smoke OK! render shape:', tuple(r.shape), 'center depth:', float(r[0, 32, 32, 3]))
"

echo "=== Setup complete! Ready to launch SE-DGS ablations ==="
