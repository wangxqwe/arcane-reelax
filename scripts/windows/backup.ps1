$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$RootDir = Split-Path -Parent $PSScriptRoot
$PgBin = Join-Path $RootDir "runtime\pgsql\bin"
$PgDumpExe = Join-Path $PgBin "pg_dump.exe"
$PgIsReadyExe = Join-Path $PgBin "pg_isready.exe"
$PgCtlExe = Join-Path $PgBin "pg_ctl.exe"
$PgDataDir = Join-Path $RootDir "data\pgdata"
$BackupDir = Join-Path $RootDir "backups"
$EnvFile = Join-Path $RootDir ".env"

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$PgPort = 5439
$DbUser = "reelax"
$DbPass = "reelax_local"
$DbName = "reelax"

if (Test-Path $EnvFile) {
    foreach ($line in Get-Content $EnvFile -Encoding UTF8) {
        if ($line.Trim() -match '^DATABASE_URL=postgres(?:ql)?://([^:]+):([^@]+)@[^:]+:(\d+)/([^?\s]+)') {
            $DbUser = $Matches[1]
            $DbPass = $Matches[2]
            $PgPort = [int]$Matches[3]
            $DbName = $Matches[4]
        }
    }
}

$StartedByUs = $false
& $PgIsReadyExe -h 127.0.0.1 -p $PgPort -U postgres -q 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "检测到数据库未运行，临时启动 PostgreSQL 执行备份..." -ForegroundColor Yellow
    & $PgCtlExe -D "$PgDataDir" -l (Join-Path $RootDir "logs\postgres.log") -o "-p $PgPort" -w start | Out-Null
    $StartedByUs = $true
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$OutFile = Join-Path $BackupDir "reelax_${Timestamp}.sql"
$env:PGPASSWORD = $DbPass
& $PgDumpExe -h 127.0.0.1 -p $PgPort -U $DbUser -d $DbName --no-owner --no-acl -f "$OutFile"
$DumpCode = $LASTEXITCODE
Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue

if ($StartedByUs) {
    & $PgCtlExe -D "$PgDataDir" -m fast stop | Out-Null
}

if ($DumpCode -ne 0) {
    Write-Host "[错误] 备份失败！" -ForegroundColor Red
    exit 1
}

$SizeMB = [math]::Round((Get-Item $OutFile).Length / 1MB, 2)
Write-Host "备份成功: $OutFile ($SizeMB MB)" -ForegroundColor Green
