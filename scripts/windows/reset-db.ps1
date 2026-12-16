$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$RootDir = Split-Path -Parent $PSScriptRoot
$NodeExe = Join-Path $RootDir "runtime\node\node.exe"
$PgBin = Join-Path $RootDir "runtime\pgsql\bin"
$PgCtlExe = Join-Path $PgBin "pg_ctl.exe"
$PgIsReadyExe = Join-Path $PgBin "pg_isready.exe"
$PgDataDir = Join-Path $RootDir "data\pgdata"

Write-Host ""
Write-Host "[警告] 此操作将清空全部玩家账号与存档，并重建纯净初始数据库！" -ForegroundColor Red
$confirm = Read-Host "确认重置请输入 YES 后回车（其他任意输入取消）"
if ($confirm -ne "YES") {
    Write-Host "已取消重置。" -ForegroundColor Yellow
    exit 0
}

& (Join-Path $PSScriptRoot "stop.ps1")

$PgPort = 5439
$EnvFile = Join-Path $RootDir ".env"
if (Test-Path $EnvFile) {
    foreach ($line in Get-Content $EnvFile -Encoding UTF8) {
        if ($line.Trim() -match '^DATABASE_URL=.*:(\d+)/') { $PgPort = [int]$Matches[1] }
    }
}

& $PgIsReadyExe -h 127.0.0.1 -p $PgPort -U postgres -q 2>$null
if ($LASTEXITCODE -ne 0) {
    & $PgCtlExe -D "$PgDataDir" -l (Join-Path $RootDir "logs\postgres.log") -o "-p $PgPort" -w start | Out-Null
}

& $NodeExe (Join-Path $RootDir "scripts\bootstrap-db.mjs") --force-seed
if ($LASTEXITCODE -ne 0) {
    Write-Host "[错误] 重置数据库失败！" -ForegroundColor Red
    exit 1
}

& $PgCtlExe -D "$PgDataDir" -m fast stop | Out-Null
Write-Host "数据库已成功重置为纯净开新服状态！请双击「一键启动.bat」重新启动。" -ForegroundColor Green
