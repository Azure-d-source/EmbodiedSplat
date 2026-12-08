[CmdletBinding()]
param(
    [int]$Port = 8000,
    [string]$ListenHost = "127.0.0.1",
    [int]$DevPort = 5174,
    [switch]$WithMockWorker,
    [switch]$GpuWorker,
    [switch]$NoWorker,
    [switch]$RebuildWeb,
    [switch]$Dev,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
try {
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    [Console]::OutputEncoding = $OutputEncoding
} catch {}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Py = Join-Path $RepoRoot ".venv\Scripts\python.exe"

if (!(Test-Path $Py)) {
    throw "未找到 Python 虚拟环境：$Py，请先创建 .venv 并安装依赖。"
}

Push-Location $RepoRoot
$WorkerProc = $null
$ViteProc = $null
$BrowserJob = $null

try {
    # 1. 清理占用目标端口的旧进程，避免端口冲突启动失败
    $OldConns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($OldConns) {
        $OldPids = $OldConns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($OldPid in $OldPids) {
            if ($OldPid -and $OldPid -ne $PID) {
                Write-Host "[EmbodiedSplat] 检测到端口 $Port 已被旧进程 (PID=$OldPid) 占用，正在清理..." -ForegroundColor Yellow
                Stop-Process -Id $OldPid -Force -ErrorAction SilentlyContinue
            }
        }
        Start-Sleep -Milliseconds 600
    }

    # 2. 按需构建前端产物（首次运行或指定 -RebuildWeb 时自动构建）
    $DistIndex = Join-Path $RepoRoot "src\web\dist\index.html"
    if ($RebuildWeb -or !(Test-Path $DistIndex)) {
        Write-Host "[EmbodiedSplat] 正在构建前端工作台产物 (src\web\dist)..." -ForegroundColor Cyan
        npm --prefix (Join-Path $RepoRoot "src\web") run build
        if ($LASTEXITCODE -ne 0) { throw "前端构建失败，请检查 Node.js 与 npm 依赖。" }
    }

    # 3. 统一运行时环境变量（绕过本机代理，启用 CUDA/PyCOLMAP/Brush/SOG 本地工具链）
    $env:NO_PROXY = "127.0.0.1,localhost"
    $env:no_proxy = "127.0.0.1,localhost"
    $env:KMP_DUPLICATE_LIB_OK = "TRUE"
    $PyColmapRoot = Join-Path $RepoRoot "data\visual-quality\tools\python-colmap"
    if (Test-Path $PyColmapRoot) {
        if ($env:PYTHONPATH) {
            if ($env:PYTHONPATH -notlike "*$PyColmapRoot*") {
                $env:PYTHONPATH = "$PyColmapRoot;$($env:PYTHONPATH)"
            }
        } else {
            $env:PYTHONPATH = $PyColmapRoot
        }
    }
    $BrushBin = Join-Path $RepoRoot "data\visual-quality\tools\brush-v0.3.0\bundle\brush_app.exe"
    if ((Test-Path $BrushBin) -and -not $env:ORBIT_BRUSH) { $env:ORBIT_BRUSH = $BrushBin }
    $SogCli = Join-Path $RepoRoot "data\visual-quality\tools\splat-transform-3.12.0\node_modules\@playcanvas\splat-transform\bin\cli.mjs"
    if ((Test-Path $SogCli) -and -not $env:ORBIT_SOG_CLI) { $env:ORBIT_SOG_CLI = $SogCli }
    $Da3Dir = Join-Path $RepoRoot "outputs\SE-DGS_Portable_Demo\weights\da3_base"
    if ((Test-Path $Da3Dir) -and -not $env:ORBIT_DA3_MODEL) { $env:ORBIT_DA3_MODEL = $Da3Dir }

    $env:EMBODIEDSPLAT_APP_PROFILE = "local-demo"
    $env:EMBODIEDSPLAT_PUBLIC_ORIGIN = "http://127.0.0.1:$Port"
    $env:EMBODIEDSPLAT_DATA_DIR = Join-Path $RepoRoot "data\v2-runtime"
    $env:EMBODIEDSPLAT_AUTO_START_WORKER = "false"

    # 4. 启动本地 Pull Worker（默认启动真显卡 RTX 4060 SE-DGS + Brush Worker；传 -WithMockWorker 可切无卡回放）
    $ShouldStartWorker = (-not $NoWorker) -or $WithMockWorker -or $GpuWorker
    if ($ShouldStartWorker) {
        $env:EMBODIEDSPLAT_WORKER_API_URL = "http://127.0.0.1:$Port"
        $env:EMBODIEDSPLAT_WORKER_POLL_INTERVAL_SECONDS = "2"
        if ($WithMockWorker -and -not $GpuWorker) {
            Write-Host "[EmbodiedSplat] 启动无卡资产回放 Pull Worker (-WithMockWorker)..." -ForegroundColor Yellow
            $env:EMBODIEDSPLAT_WORKER_IS_MOCK = "true"
        } else {
            Write-Host "[EmbodiedSplat] 启动本机 GPU Pull Worker (RTX 4060 SE-DGS + Brush 真实重建模式)..." -ForegroundColor Cyan
            $env:EMBODIEDSPLAT_WORKER_IS_MOCK = "false"
            $env:EMBODIEDSPLAT_WORKER_HAS_GPU = "true"
            $env:EMBODIEDSPLAT_WORKER_VRAM_GB = "8"
            $env:EMBODIEDSPLAT_WORKER_PROFILE_NAME = "rtx-4060-local"
            $env:EMBODIEDSPLAT_WORKER_SUPPORTED_ENGINES = '["se_dgs_gsplat","brush_3dgs","da3_purify_sim3","da3_pointcloud","embodied_nbv","render_evaluator"]'
        }
        $WorkerProc = Start-Process -FilePath $Py -WorkingDirectory $RepoRoot -ArgumentList @("-m", "src.worker_agent") -NoNewWindow -PassThru
    }

    # 5. 开发模式（可选 -Dev）：同步拉起 Vite 前端热更新服务
    $TargetUrl = "http://127.0.0.1:$Port/"
    if ($Dev) {
        Write-Host "[EmbodiedSplat] 启动前端 Vite 热更新开发服务：http://127.0.0.1:$DevPort/" -ForegroundColor Cyan
        $ViteProc = Start-Process -FilePath "cmd.exe" `
            -WorkingDirectory (Join-Path $RepoRoot "src\web") `
            -ArgumentList @("/c", "npx", "vite", "--host", "127.0.0.1", "--port", "$DevPort") `
            -NoNewWindow -PassThru
        $TargetUrl = "http://127.0.0.1:$DevPort/"
    }

    # 6. 后端就绪后自动弹出默认浏览器
    if (-not $NoBrowser) {
        $ReadyUrl = "http://127.0.0.1:$Port/api/v1/health/ready"
        $BrowserJob = Start-Job -ScriptBlock {
            param($CheckUrl, $OpenUrl)
            $env:NO_PROXY = "127.0.0.1,localhost"
            for ($i = 0; $i -lt 30; $i++) {
                Start-Sleep -Milliseconds 600
                try {
                    $r = Invoke-WebRequest -UseBasicParsing -Uri $CheckUrl -TimeoutSec 2
                    if ($r.StatusCode -eq 200) {
                        Start-Process $OpenUrl
                        break
                    }
                } catch {}
            }
        } -ArgumentList $ReadyUrl, $TargetUrl
    }

    Write-Host ""
    Write-Host "=================================================================" -ForegroundColor Green
    Write-Host "  EmbodiedSplat · 行视棱境平台已启动" -ForegroundColor Green
    Write-Host "  访问地址: $TargetUrl" -ForegroundColor Green
    Write-Host "  空间工作台: http://${ListenHost}:$Port/studio" -ForegroundColor Cyan
    Write-Host "  实证实验台: http://${ListenHost}:$Port/lab" -ForegroundColor Cyan
    Write-Host "  公开展厅:   http://${ListenHost}:$Port/showcase" -ForegroundColor Cyan
    Write-Host "  按 Ctrl+C 或关闭本窗口即可安全停止全部前后端服务" -ForegroundColor DarkGray
    Write-Host "=================================================================" -ForegroundColor Green
    Write-Host ""

    & $Py -m uvicorn src.backend.main:create_app --factory --host $ListenHost --port $Port
} finally {
    if ($BrowserJob) {
        Stop-Job -Job $BrowserJob -ErrorAction SilentlyContinue
        Remove-Job -Job $BrowserJob -Force -ErrorAction SilentlyContinue
    }
    if ($ViteProc -and !$ViteProc.HasExited) {
        Write-Host "[EmbodiedSplat] 正在关闭前端 Vite 开发服务..." -ForegroundColor DarkGray
        Stop-Process -Id $ViteProc.Id -Force -ErrorAction SilentlyContinue
    }
    if ($WorkerProc -and !$WorkerProc.HasExited) {
        Write-Host "[EmbodiedSplat] 正在关闭本地 Pull Worker..." -ForegroundColor DarkGray
        Stop-Process -Id $WorkerProc.Id -Force -ErrorAction SilentlyContinue
    }
    Pop-Location
}
