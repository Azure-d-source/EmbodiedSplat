<#
.SYNOPSIS
    Build both:
    1) outputs\se-dgs-tier2-patch.zip (~30 KB): code + T4 runner overlay for existing Drive pack
    2) outputs\se-dgs-tier2-t4-core.zip (~300 MB): standalone 15-min T4 pack (4 core scenes + DA3 cache)
#>
param(
    [string]$PreparedRoot = "D:\knowledge-myself\OrbitForge-Snake\kit\data\prepared",
    [string]$PatchZip = "outputs\se-dgs-tier2-patch.zip",
    [string]$CoreZip = "outputs\se-dgs-tier2-t4-core.zip",
    [string[]]$CoreScenes = @("sim_r7", "sim_corner", "coffee_room"),
    [string[]]$SelfCapSplits = @("selfcap_dual_height_28"),
    [switch]$PatchOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Get-Location).Path
$PatchStage = Join-Path $RepoRoot "outputs\_se_dgs_tier2_patch_stage"
$CoreStage = Join-Path $RepoRoot "outputs\_se_dgs_tier2_core_stage"

$CodeFiles = @(
    "src\workers\da3_to_colmap_init.py",
    "src\workers\da3_support_maps.py",
    "src\workers\da3_geometry_losses.py",
    "scripts\train_se_dgs.py",
    "scripts\run_se_dgs_ablation.py",
    "scripts\analyze_se_dgs_results.py",
    "scripts\run_se_dgs_multiseed.py",
    "scripts\setup_cloud_a100.sh",
    "scripts\run_tier2_t4.sh",
    "docs\experiments\se_dgs_multiseed.json"
)

$ReadmeContent = @'
# SE-DGS Tier 2 (v1.5) Colab T4 15-Minute Deployment Guide

## What Is Tested in Tier 2 (v1.5)
- **Tier 1 base**: `lambda_surface = 0.01` (already validated on Pro 6000)
- **Opt A (`--vis-norm-corr`)**: Visibility-normalized corroboration in B1 (`visible_score >= 0.6` and `agree / visible >= 0.55`), keeping strict `conflict_score >= 0.35` veto intact. Doubles `coffee_room` corroboration (`16.7% -> 34.2%`) without weakening conflict rejection.
- **Opt B (`--surface-alpha-thresh 0.90`)**: Masks `edge_aware_depth_normal_loss` to opaque pixels (`alpha >= 0.90`) to eliminate `sim_r7` unobserved top-cap streaking.

## Option 1: Fast Overlay (If `se-dgs-a100-pack.zip` Is Already on Google Drive)
Upload only `se-dgs-tier2-patch.zip` (~30 KB) and run in Colab T4:
```bash
mkdir -p /content/se_dgs && cd /content/se_dgs
unzip -q /content/drive/MyDrive/se-dgs-a100-pack.zip
unzip -oq /content/se-dgs-tier2-patch.zip
bash scripts/run_tier2_t4.sh
```

## Option 2: Standalone Single-Zip Run (Fresh T4 Session)
Upload `se-dgs-tier2-t4-core.zip` and run in Colab T4:
```bash
mkdir -p /content/se_dgs && cd /content/se_dgs
unzip -q /content/se-dgs-tier2-t4-core.zip
bash scripts/run_tier2_t4.sh
```

## Optional Phase 2 (+12-15 min if T4 quota remains)
```bash
PHASE=extra bash scripts/run_tier2_t4.sh
```

## SE-DGS v1.5 Multi-seed Reproduction

Run the fixed sim_r7 / coffee_room G1 vs G5 campaign using seeds 42, 123 and 2026:
```bash
PHASE=multiseed bash scripts/run_tier2_t4.sh
```

Retain the same output root and software/GPU environment to resume completed runs.
Download `outputs_se_dgs_multiseed_feedback_light.tar.gz`, which contains the run
manifest, per-seed metrics and aggregate estimates.

## Output to Download
- `results_tier2_t4_light.tar.gz` (contains `tier2_summary.csv`, all `metrics.json`, `train_log.csv`, `eval_renders/` including `sim_r7` top-cap comparison, and `se_gate_visuals/`).
'@

function Copy-CodeToStage([string]$StageDir) {
    if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
    New-Item -ItemType Directory -Path $StageDir | Out-Null
    foreach ($d in @("src\workers", "scripts", "docs\experiments")) {
        New-Item -ItemType Directory -Force -Path (Join-Path $StageDir $d) | Out-Null
    }
    New-Item -ItemType File -Force -Path (Join-Path $StageDir "src\__init__.py") | Out-Null
    New-Item -ItemType File -Force -Path (Join-Path $StageDir "src\workers\__init__.py") | Out-Null
    foreach ($f in $CodeFiles) {
        Copy-Item (Join-Path $RepoRoot $f) (Join-Path $StageDir $f)
    }
    foreach ($sh in @("scripts\setup_cloud_a100.sh", "scripts\run_tier2_t4.sh")) {
        $shPath = Join-Path $StageDir $sh
        $txt = [System.IO.File]::ReadAllText($shPath) -replace "`r`n", "`n"
        [System.IO.File]::WriteAllText($shPath, $txt, (New-Object System.Text.UTF8Encoding $false))
    }
    [System.IO.File]::WriteAllText(
        (Join-Path $StageDir "README_TIER2_T4.md"),
        ($ReadmeContent -replace "`r`n", "`n"),
        (New-Object System.Text.UTF8Encoding $false)
    )
}

# 1. Build lightweight code patch zip
Write-Host "[PACK] Building lightweight patch zip ..."
Copy-CodeToStage $PatchStage
$PatchFull = Join-Path $RepoRoot $PatchZip
if (Test-Path $PatchFull) { Remove-Item -Force $PatchFull }
Compress-Archive -Path (Join-Path $PatchStage "*") -DestinationPath $PatchFull -CompressionLevel Optimal
Remove-Item -Recurse -Force $PatchStage
$patchKb = [math]::Round((Get-Item $PatchFull).Length / 1KB, 1)
Write-Host "[DONE] Created $PatchFull ($patchKb KB)"
if ($PatchOnly) { return }

# 2. Build standalone T4 core zip (code + 4 core scenes + 4 DA3 caches)
Write-Host "[PACK] Building standalone T4 core zip ..."
Copy-CodeToStage $CoreStage

$DataDst = Join-Path $CoreStage "cloud_data"
New-Item -ItemType Directory -Force -Path $DataDst | Out-Null
foreach ($s in $CoreScenes) {
    $srcScene = Join-Path $PreparedRoot $s
    if (Test-Path $srcScene) {
        Write-Host "[PACK] Copying prepared scene $s ..."
        Copy-Item -Recurse $srcScene (Join-Path $DataDst $s)
    } else {
        Write-Warning "Scene not found: $srcScene"
    }
}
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

$CacheDst = Join-Path $CoreStage "da3_cache"
New-Item -ItemType Directory -Force -Path $CacheDst | Out-Null
$LocalCache = Join-Path $RepoRoot "outputs\da3-geometry-fusion-20261203"
foreach ($s in ($CoreScenes + $SelfCapSplits)) {
    $srcCache = Join-Path $LocalCache $s
    if (Test-Path $srcCache) {
        Write-Host "[PACK] Copying cached DA3 raw.npz for $s ..."
        Copy-Item -Recurse $srcCache (Join-Path $CacheDst $s)
    }
}

$CoreFull = Join-Path $RepoRoot $CoreZip
if (Test-Path $CoreFull) { Remove-Item -Force $CoreFull }
Write-Host "[PACK] Compressing standalone T4 bundle to $CoreFull ..."
Compress-Archive -Path (Join-Path $CoreStage "*") -DestinationPath $CoreFull -CompressionLevel Optimal
Remove-Item -Recurse -Force $CoreStage
$coreMb = [math]::Round((Get-Item $CoreFull).Length / 1MB, 2)
Write-Host "[DONE] Created $CoreFull ($coreMb MB)"
