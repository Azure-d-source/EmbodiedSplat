[CmdletBinding()]
param(
    [int]$Port = 8000,
    [switch]$WithMockWorker,
    [switch]$GpuWorker,
    [switch]$NoWorker,
    [switch]$RebuildWeb
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Py = Join-Path $RepoRoot ".venv\Scripts\python.exe"

if (!(Test-Path $Py)) {
    throw "未找到虚拟环境 Python：$Py"
}

Push-Location $RepoRoot
$WorkerProc = $null
try {
    if ($RebuildWeb -or !(Test-Path (Join-Path $RepoRoot "src\web\dist\index.html"))) {
        Write-Host "[EmbodiedSplat] 正在构建前端资产..." -ForegroundColor Cyan
        npm --prefix (Join-Path $RepoRoot "src\web") run build
        if ($LASTEXITCODE -ne 0) { throw "前端构建失败" }
    }

    $env:NO_PROXY = "127.0.0.1,localhost"
    $env:no_proxy = "127.0.0.1,localhost"
    $env:EMBODIEDSPLAT_APP_PROFILE = "local-demo"
    $env:EMBODIEDSPLAT_PUBLIC_ORIGIN = "http://127.0.0.1:$Port"
    $env:EMBODIEDSPLAT_DATA_DIR = Join-Path $RepoRoot "data\v2-runtime"

    $ShouldStartWorker = (-not $NoWorker) -or $WithMockWorker -or $GpuWorker
    if ($ShouldStartWorker) {
        $env:EMBODIEDSPLAT_AUTO_START_WORKER = "false"
        $env:EMBODIEDSPLAT_WORKER_API_URL = "http://127.0.0.1:$Port"
        $env:EMBODIEDSPLAT_WORKER_POLL_INTERVAL_SECONDS = "2"
        if ($GpuWorker) {
            Write-Host "[EmbodiedSplat] 自动挂起本机 GPU Pull Worker (rtx-4060-local)..." -ForegroundColor Cyan
            $env:EMBODIEDSPLAT_WORKER_IS_MOCK = "false"
            $env:EMBODIEDSPLAT_WORKER_HAS_GPU = "true"
            $env:EMBODIEDSPLAT_WORKER_VRAM_GB = "8"
            $env:EMBODIEDSPLAT_WORKER_PROFILE_NAME = "rtx-4060-local"
            $env:EMBODIEDSPLAT_WORKER_SUPPORTED_ENGINES = '["brush_3dgs","da3_purify_sim3","da3_pointcloud","embodied_nbv","render_evaluator","mock_pipeline"]'
        } else {
            Write-Host "[EmbodiedSplat] 自动挂起本地 Mock Pull Worker（加 -GpuWorker 可切真实显卡，加 -NoWorker 可禁用）..." -ForegroundColor Cyan
            $env:EMBODIEDSPLAT_WORKER_IS_MOCK = "true"
        }
        $WorkerProc = Start-Process -FilePath $Py -WorkingDirectory $RepoRoot -ArgumentList @("-m", "src.worker_agent") -NoNewWindow -PassThru
    }

    Write-Host "[EmbodiedSplat] 启动本地工作台服务：http://127.0.0.1:$Port/" -ForegroundColor Green
    & $Py -m uvicorn src.backend.main:create_app --factory --host 127.0.0.1 --port $Port
} finally {
    if ($WorkerProc -and !$WorkerProc.HasExited) {
        Write-Host "[EmbodiedSplat] 正在关闭本地 Pull Worker..." -ForegroundColor DarkGray
        Stop-Process -Id $WorkerProc.Id -Force -ErrorAction SilentlyContinue
    }
    Pop-Location
}
