$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$RootDir = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $RootDir "runtime"
$NodeExe = Join-Path $RuntimeDir "node\node.exe"
$PgBin = Join-Path $RuntimeDir "pgsql\bin"
$InitDbExe = Join-Path $PgBin "initdb.exe"
$PgCtlExe = Join-Path $PgBin "pg_ctl.exe"
$PgIsReadyExe = Join-Path $PgBin "pg_isready.exe"
$DataDir = Join-Path $RootDir "data"
$PgDataDir = Join-Path $DataDir "pgdata"
$LogsDir = Join-Path $RootDir "logs"
$PgLogFile = Join-Path $LogsDir "postgres.log"
$ServerLogFile = Join-Path $LogsDir "server.log"
$NodePidFile = Join-Path $DataDir "node.pid"
$EnvFile = Join-Path $RootDir ".env"

function Write-Info($msg) { Write-Host $msg -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host $msg -ForegroundColor Green }
function Write-Warn($msg) { Write-Host $msg -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host $msg -ForegroundColor Red }

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "       奥术摸鱼大师 (Arcane Reelax) Windows 绿色服务端       " -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path $NodeExe)) {
    Write-Err "[错误] 未找到内置 Node.js: $NodeExe"
    Write-Err "请确认已完整解压压缩包，不要在压缩包内直接双击运行。"
    exit 1
}
if (-not (Test-Path $PgCtlExe)) {
    Write-Err "[错误] 未找到内置 PostgreSQL: $PgCtlExe"
    Write-Err "请确认已完整解压压缩包。"
    exit 1
}

New-Item -ItemType Directory -Force -Path $DataDir, $LogsDir | Out-Null

# Read custom port from .env if it already exists
$PgPort = 5439
$AppPort = 3000
$AdminUser = "admin"
$AdminPass = "admin123"
if (Test-Path $EnvFile) {
    foreach ($line in Get-Content $EnvFile -Encoding UTF8) {
        $t = $line.Trim()
        if ($t -match '^PORT=(\d+)$') { $AppPort = [int]$Matches[1] }
        elseif ($t -match '^ADMIN_USERNAME=(.+)$') { $AdminUser = $Matches[1].Trim() }
        elseif ($t -match '^ADMIN_PASSWORD=(.+)$') { $AdminPass = $Matches[1].Trim() }
        elseif ($t -match '^DATABASE_URL=.*:(\d+)/') { $PgPort = [int]$Matches[1] }
    }
}

# Ensure Authenticated Users have write access to data/logs so PostgreSQL's restricted token works even when run as Administrator
try {
    & icacls "$DataDir" /grant "*S-1-5-11:(OI)(CI)F" /T /Q 2>$null | Out-Null
    & icacls "$LogsDir" /grant "*S-1-5-11:(OI)(CI)F" /T /Q 2>$null | Out-Null
} catch {}

$env:PGCLIENTENCODING = "UTF8"
$env:LC_ALL = "C"

# 1. Initialize portable PostgreSQL on first run
if (-not (Test-Path (Join-Path $PgDataDir "PG_VERSION"))) {
    Write-Info "[1/4] 首次启动，正在初始化内置 PostgreSQL 16 数据库..."
    if (Test-Path $PgDataDir) { Remove-Item -Recurse -Force $PgDataDir }
    & $InitDbExe -D "$PgDataDir" -U postgres -E UTF8 --locale=C --auth=trust | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Err "[错误] PostgreSQL 初始化失败！"
        Write-Warn "提示：请尽量将服务端解压到纯英文路径（例如 D:\reelax-server）后再重试。"
        exit 1
    }
    Write-Ok "      PostgreSQL 数据目录初始化完成。"
}

# Apply Windows-optimized PostgreSQL config
$PgAutoConf = Join-Path $PgDataDir "postgresql.auto.conf"
$PgTuning = @"
listen_addresses = '127.0.0.1'
port = $PgPort
max_connections = 100
shared_buffers = '512MB'
effective_cache_size = '2GB'
work_mem = '16MB'
maintenance_work_mem = '128MB'
random_page_cost = 1.1
jit = off
synchronous_commit = off
max_wal_size = '1GB'
checkpoint_completion_target = 0.9
log_timezone = 'Asia/Shanghai'
timezone = 'UTC'
"@
[System.IO.File]::WriteAllText($PgAutoConf, $PgTuning, [System.Text.UTF8Encoding]::new($false))

# 2. Start PostgreSQL if not already running
Write-Info "[2/4] 正在启动内置 PostgreSQL 16 (127.0.0.1:$PgPort)..."
& $PgIsReadyExe -h 127.0.0.1 -p $PgPort -U postgres -q 2>$null
if ($LASTEXITCODE -ne 0) {
    & $PgCtlExe -D "$PgDataDir" -l "$PgLogFile" -o "-p $PgPort" -w start | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Err "[错误] PostgreSQL 启动失败，请查看日志: $PgLogFile"
        if (Test-Path $PgLogFile) { Get-Content $PgLogFile -Tail 20 }
        exit 1
    }
    Write-Ok "      PostgreSQL 启动成功。"
} else {
    Write-Ok "      PostgreSQL 已在运行中。"
}

# 3. Auto-create .env, DB, migrations & initial game seed
Write-Info "[3/4] 正在检查配置、执行数据库迁移与基础数据校验..."
& $NodeExe (Join-Path $RootDir "scripts\bootstrap-db.mjs")
if ($LASTEXITCODE -ne 0) {
    Write-Err "[错误] 数据库初始化失败。"
    exit 1
}

# Re-read .env in case bootstrap-db just created it
if (Test-Path $EnvFile) {
    foreach ($line in Get-Content $EnvFile -Encoding UTF8) {
        $t = $line.Trim()
        if ($t -match '^PORT=(\d+)$') { $AppPort = [int]$Matches[1] }
        elseif ($t -match '^ADMIN_USERNAME=(.+)$') { $AdminUser = $Matches[1].Trim() }
        elseif ($t -match '^ADMIN_PASSWORD=(.+)$') { $AdminPass = $Matches[1].Trim() }
    }
}

# Check if already running on AppPort
try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$AppPort/api/health" -TimeoutSec 2 -ErrorAction Stop
    if ($health.status -eq "ok") {
        Write-Warn ""
        Write-Warn "检测到服务已在端口 $AppPort 运行中！如需重启，请先双击「停止服务.bat」。"
        Start-Process "http://127.0.0.1:$AppPort"
        exit 0
    }
} catch {}

# 4. Start Node.js game server
Write-Info "[4/4] 正在启动游戏服务端 (端口 $AppPort)..."
$env:NODE_ENV = "production"
$env:NODE_OPTIONS = "--max-old-space-size=1024"

$ServerEntry = Join-Path $RootDir "server\dist\index.js"
$Proc = Start-Process -FilePath $NodeExe `
    -ArgumentList "`"$ServerEntry`"" `
    -WorkingDirectory $RootDir `
    -RedirectStandardOutput $ServerLogFile `
    -RedirectStandardError (Join-Path $LogsDir "server-error.log") `
    -NoNewWindow `
    -PassThru

Set-Content -Path $NodePidFile -Value $Proc.Id -Encoding ASCII

$Ready = $false
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    if ($Proc.HasExited) { break }
    try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:$AppPort/api/health" -TimeoutSec 2 -ErrorAction Stop
        if ($h.status -eq "ok") {
            $Ready = $true
            break
        }
    } catch {}
}

if (-not $Ready) {
    Write-Err "[错误] 游戏服务端启动失败！请检查日志: $ServerLogFile / logs\server-error.log"
    $ErrLog = Join-Path $LogsDir "server-error.log"
    if (Test-Path $ErrLog) { Get-Content $ErrLog -Tail 30 }
    if (Test-Path $ServerLogFile) { Get-Content $ServerLogFile -Tail 20 }
    exit 1
}

# Detect LAN IPv4 address for convenience
$LanIp = ""
try {
    $LanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
        Select-Object -First 1 -ExpandProperty IPAddress)
} catch {}

Write-Host ""
Write-Ok "============================================================"
Write-Ok "  启动成功！奥术摸鱼大师服务端正在运行"
Write-Ok "============================================================"
Write-Host "  本机游戏地址 : http://127.0.0.1:$AppPort" -ForegroundColor White
if ($LanIp) {
    Write-Host "  局域网地址   : http://${LanIp}:$AppPort" -ForegroundColor White
}
Write-Host "  管理后台地址 : http://127.0.0.1:$AppPort/admin" -ForegroundColor White
Write-Host "  管理员账号   : $AdminUser" -ForegroundColor Yellow
Write-Host "  管理员密码   : $AdminPass  (可在 .env 中修改)" -ForegroundColor Yellow
Write-Host "  运行日志目录 : $LogsDir" -ForegroundColor Gray
Write-Ok "============================================================"
Write-Host ""
Write-Host "  提示：保持本窗口运行即可；按 Ctrl+C 或双击「停止服务.bat」可安全关闭服务端与数据库。" -ForegroundColor Gray
Write-Host ""

try { Start-Process "http://127.0.0.1:$AppPort" } catch {}

try {
    Wait-Process -Id $Proc.Id
} finally {
    if (-not $Proc.HasExited) {
        Write-Info "`n正在优雅停止游戏服务端..."
        Stop-Process -Id $Proc.Id -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $NodePidFile) { Remove-Item $NodePidFile -Force -ErrorAction SilentlyContinue }
    Write-Info "正在安全关闭内置 PostgreSQL 数据库..."
    & $PgCtlExe -D "$PgDataDir" -m fast stop 2>$null | Out-Null
    Write-Ok "所有服务已安全关闭。"
}
