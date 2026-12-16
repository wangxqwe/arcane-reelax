$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$RootDir = Split-Path -Parent $PSScriptRoot
$PgCtlExe = Join-Path $RootDir "runtime\pgsql\bin\pg_ctl.exe"
$PgDataDir = Join-Path $RootDir "data\pgdata"
$NodePidFile = Join-Path $RootDir "data\node.pid"
$NodeExe = Join-Path $RootDir "runtime\node\node.exe"

Write-Host "正在停止奥术摸鱼大师服务端..." -ForegroundColor Cyan

if (Test-Path $NodePidFile) {
    $pidVal = (Get-Content $NodePidFile -ErrorAction SilentlyContinue).Trim()
    if ($pidVal -match '^\d+$') {
        Stop-Process -Id ([int]$pidVal) -Force -ErrorAction SilentlyContinue
    }
    Remove-Item $NodePidFile -Force -ErrorAction SilentlyContinue
}

# Also clean up any Node process spawned from this bundle's bundled node.exe
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object {
    $_.ExecutablePath -eq $NodeExe
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

if ((Test-Path $PgCtlExe) -and (Test-Path (Join-Path $PgDataDir "postmaster.pid"))) {
    Write-Host "正在安全关闭内置 PostgreSQL 数据库..." -ForegroundColor Cyan
    & $PgCtlExe -D "$PgDataDir" -m fast stop | Out-Null
}

Write-Host "服务端与数据库已全部安全停止。" -ForegroundColor Green
