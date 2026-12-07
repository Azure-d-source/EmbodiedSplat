<#
.SYNOPSIS
    Package complete SE-DGS code, all datasets (including self-captured dual-height splits),
    pre-cached DA3 priors, and post-training analysis/charting pipeline for Cloud A100/5090.
#>
param(
    [string]$PreparedRoot = "D:\knowledge-myself\OrbitForge-Snake\kit\data\prepared",
    [string]$OutputZip = "outputs\se-dgs-a100-pack.zip",
    [string[]]$Scenes = @("sim_r7", "sim_corner", "coffee_room", "koivu"),
    [string[]]$SelfCapSplits = @("selfcap_low_only_28", "selfcap_dual_height_28", "selfcap_dual_height_45")
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Get-Location).Path
$Stage = Join-Path $RepoRoot "outputs\_se_dgs_pack_stage"

if (Test-Path $Stage) { Remove-Item -Recurse -Force $Stage }
New-Item -ItemType Directory -Path $Stage | Out-Null

# 1. Copy minimal SE-DGS code + analysis + one-click cloud runner
foreach ($d in @("src\workers", "scripts")) {
    New-Item -ItemType Directory -Force -Path (Join-Path $Stage $d) | Out-Null
}
New-Item -ItemType File -Force -Path (Join-Path $Stage "src\__init__.py") | Out-Null
New-Item -ItemType File -Force -Path (Join-Path $Stage "src\workers\__init__.py") | Out-Null

foreach ($f in @(
    "src\workers\da3_to_colmap_init.py",
    "src\workers\da3_support_maps.py",
    "src\workers\da3_geometry_losses.py",
    "scripts\train_se_dgs.py",
    "scripts\run_se_dgs_ablation.py",
    "scripts\analyze_se_dgs_results.py",
    "scripts\setup_cloud_a100.sh",
    "scripts\run_all_cloud.sh"
)) {
    Copy-Item (Join-Path $RepoRoot $f) (Join-Path $Stage $f)
}

# Normalize LF line endings on .sh scripts for Linux compatibility
foreach ($sh in @("scripts\setup_cloud_a100.sh", "scripts\run_all_cloud.sh")) {
    $shPath = Join-Path $Stage $sh
    $txt = [System.IO.File]::ReadAllText($shPath) -replace "`r`n", "`n"
    [System.IO.File]::WriteAllText($shPath, $txt, (New-Object System.Text.UTF8Encoding $false))
}

# 2. Copy prepared scenes
$DataDst = Join-Path $Stage "cloud_data"
New-Item -ItemType Directory -Force -Path $DataDst | Out-Null
foreach ($s in $Scenes) {
    $srcScene = Join-Path $PreparedRoot $s
    if (Test-Path $srcScene) {
        Write-Host "[PACK] Copying prepared scene $s ..."
        Copy-Item -Recurse $srcScene (Join-Path $DataDst $s)
    } else {
        Write-Warning "Scene not found: $srcScene"
    }
}

# Copy real Cheese25
$CheeseSrc = Join-Path $RepoRoot "data\real-custom-cheese"
if (Test-Path $CheeseSrc) {
    Write-Host "[PACK] Copying Cheese25 ..."
    $CheeseDst = Join-Path $DataDst "real-custom-cheese"
    New-Item -ItemType Directory -Force -Path $CheeseDst | Out-Null
    foreach ($item in @("colmap_da3_init", "da3_raw", "train_images.txt", "holdout.txt", "dataset_manifest.json")) {
        $p = Join-Path $CheeseSrc $item
        if (Test-Path $p) { Copy-Item -Recurse $p (Join-Path $CheeseDst $item) }
    }
}

# Copy self-captured dual-height splits
$SelfCapRoot = Join-Path $RepoRoot "data\real-custom-dualheight"
foreach ($sp in $SelfCapSplits) {
    $srcSp = Join-Path $SelfCapRoot $sp
    if (Test-Path $srcSp) {
        Write-Host "[PACK] Copying self-captured split $sp ..."
        Copy-Item -Recurse $srcSp (Join-Path $DataDst $sp)
    } else {
        Write-Warning "Self-captured split not found: $srcSp"
    }
}

# 3. Copy cached DA3 raw.npz for all scenes
$CacheDst = Join-Path $Stage "da3_cache"
New-Item -ItemType Directory -Force -Path $CacheDst | Out-Null
$LocalCache = Join-Path $RepoRoot "outputs\da3-geometry-fusion-20261203"
foreach ($s in ($Scenes + $SelfCapSplits)) {
    $srcCache = Join-Path $LocalCache $s
    if (Test-Path $srcCache) {
        Write-Host "[PACK] Copying cached DA3 raw.npz for $s ..."
        Copy-Item -Recurse $srcCache (Join-Path $CacheDst $s)
    }
}

# 4. Write cloud README inside zip root
$ReadmeContent = @"
# SE-DGS Cloud A100 / RTX 5090 Training & Feedback Pack

## Contents
- `src/workers/`: SE-Gate B1 (`da3_support_maps.py`), Online Gate B2 + DMOS Loss C (`da3_geometry_losses.py`)
- `scripts/train_se_dgs.py`: Single-scene gsplat trainer + per-step `train_log.csv` + held-out RGB/Depth evaluator + PLY exporter
- `scripts/run_se_dgs_ablation.py`: 7-group ablation runner (resume-safe) + CSV/MD/JSON summaries
- `scripts/analyze_se_dgs_results.py`: Automated post-training scientific delta report + 300-DPI charts + qualitative montages
- `scripts/run_all_cloud.sh`: One-command launcher (setup -> ablations -> analysis/charts -> downloadable tarballs)
- `cloud_data/`: `sim_r7`, `sim_corner`, `coffee_room`, `koivu`, `real-custom-cheese`, `selfcap_low_only_28`, `selfcap_dual_height_28`, `selfcap_dual_height_45`
- `da3_cache/`: Pre-computed DA3-BASE `raw.npz` for ALL scenes (zero HuggingFace downloads required!)

## Quick Start on Linux A100 / 5090
```bash
# Option A: Full one-click run (7 scenes x 7 modes = 49 runs, ~60-90 min on A100)
bash scripts/run_all_cloud.sh

# Option B: Fast priority run first (4 core scenes, ~25-35 min on A100)
SCENES="sim_r7:8 sim_corner:8 coffee_room:16 selfcap_dual_height_28" bash scripts/run_all_cloud.sh

# Option C: Add low-only vs full-45 self-captured comparison afterwards (resumes automatically!)
SCENES="selfcap_low_only_28 selfcap_dual_height_45 koivu:16 real-custom-cheese" bash scripts/run_all_cloud.sh
```

## Outputs to Pull Back
- `results_round1_feedback_light.tar.gz`: Complete logs, `report/analysis_report.md`, all 300-DPI charts (`fig1..fig4`), `train_log.csv`, `metrics.json`, `eval_renders/`, `se_gate_visuals/`
- `results_round1_key_plys.tar.gz`: Standard `.ply` models for `G0_rgb`, `G1_uniform`, `G5_se_dgs` (ready for `.sog` web viewer)
"@
[System.IO.File]::WriteAllText((Join-Path $Stage "README_CLOUD_RUN.md"), ($ReadmeContent -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding $false))

# 5. Compress into zip
$ZipFull = Join-Path $RepoRoot $OutputZip
if (Test-Path $ZipFull) { Remove-Item -Force $ZipFull }
Write-Host "[PACK] Compressing to $ZipFull ..."
Compress-Archive -Path (Join-Path $Stage "*") -DestinationPath $ZipFull -CompressionLevel Optimal
Remove-Item -Recurse -Force $Stage

$sizeMb = [math]::Round((Get-Item $ZipFull).Length / 1MB, 2)
Write-Host "[DONE] Created $ZipFull ($sizeMb MB)"
