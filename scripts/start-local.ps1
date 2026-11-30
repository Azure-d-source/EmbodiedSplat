[CmdletBinding()]
param(
    [int]$Port = 8000,
    [switch]$WithMockWorker,
    [switch]$RebuildWeb
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Py = Join-Path $RepoRoot ".venv\Scripts\python.exe"

if (!(Test-Path $Py)) {
    throw "未找到虚拟环境 Python：$Py"
}

if ($RebuildWeb -or !(Test-Path (Join-Path $RepoRoot "src\web\dist\index.html"))) {
    Write-Host "[EmbodiedSplat] 正在构建前端资产..." -ForegroundColor Cyan
    npm --prefix (Join-Path $RepoRoot "src\web") run build
    if ($LASTEXITCODE -ne 0) { throw "前端构建失败" }
}

$env:EMBODIEDSPLAT_APP_PROFILE = "local-demo"
$env:EMBODIEDSPLAT_PUBLIC_ORIGIN = "http://127.0.0.1:$Port"
$env:EMBODIEDSPLAT_DATA_DIR = Join-Path $RepoRoot "data\v2-runtime"

if ($WithMockWorker) {
    Write-Host "[EmbodiedSplat] 正在启动本地 Mock Pull Worker..." -ForegroundColor Cyan
    $env:EMBODIEDSPLAT_WORKER_API_URL = "http://127.0.0.1:$Port"
    $env:EMBODIEDSPLAT_WORKER_IS_MOCK = "true"
    Start-Process -FilePath $Py -WorkingDirectory $RepoRoot -ArgumentList @("-m", "src.worker_agent")
}

Write-Host "[EmbodiedSplat] 启动本地工作台服务：http://127.0.0.1:$Port/" -ForegroundColor Green
& $Py -m uvicorn src.backend.main:create_app --factory --host 127.0.0.1 --port $Port
