#!/usr/bin/env bash
# Build self-contained Windows x64 portable server zip for Arcane Reelax.
# Usage: bash scripts/build-windows-bundle.sh [output_zip_path]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_ZIP="${1:-$REPO_ROOT/release/arcane-reelax-windows-x64.zip}"
WORK_DIR="${REELAX_WIN_BUILD_DIR:-/tmp/win-build}"
DL_DIR="$WORK_DIR/dl"
STAGE_DIR="$WORK_DIR/stage/arcane-reelax-win64"

NODE_VER="${NODE_VER:-v22.24.0}"
PG_VER="${PG_VER:-16.8-1}"
NODE_ZIP="node-${NODE_VER}-win-x64.zip"
PG_ZIP="postgresql-${PG_VER}-windows-x64-binaries.zip"

mkdir -p "$DL_DIR" "$(dirname "$OUT_ZIP")"

if [ ! -f "$DL_DIR/$NODE_ZIP" ]; then
  echo "[1/6] Downloading Node.js ${NODE_VER} (win-x64)..."
  curl -fL --progress-bar -o "$DL_DIR/${NODE_ZIP}.part" "https://nodejs.org/dist/${NODE_VER}/${NODE_ZIP}"
  mv "$DL_DIR/${NODE_ZIP}.part" "$DL_DIR/$NODE_ZIP"
fi

if [ ! -f "$DL_DIR/$PG_ZIP" ]; then
  echo "[1/6] Downloading PostgreSQL ${PG_VER} (win-x64 binaries)..."
  curl -fL --progress-bar -o "$DL_DIR/${PG_ZIP}.part" "https://get.enterprisedb.com/postgresql/${PG_ZIP}"
  mv "$DL_DIR/${PG_ZIP}.part" "$DL_DIR/$PG_ZIP"
fi

echo "[2/6] Preparing staging directory..."
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/runtime/node" "$STAGE_DIR/runtime/pgsql" "$STAGE_DIR/server" "$STAGE_DIR/web" "$STAGE_DIR/scripts"

echo "[3/6] Extracting and trimming Windows runtimes..."
rm -rf "$WORK_DIR/tmp-node" "$WORK_DIR/tmp-pg"
unzip -q "$DL_DIR/$NODE_ZIP" -d "$WORK_DIR/tmp-node"
mv "$WORK_DIR/tmp-node/node-${NODE_VER}-win-x64"/* "$STAGE_DIR/runtime/node/"
rm -rf "$WORK_DIR/tmp-node"
# Trim npm docs/man pages inside bundled node (keep node.exe & core libs)
rm -rf "$STAGE_DIR/runtime/node/node_modules/npm/docs" "$STAGE_DIR/runtime/node/node_modules/npm/man"

unzip -q "$DL_DIR/$PG_ZIP" -d "$WORK_DIR/tmp-pg"
mv "$WORK_DIR/tmp-pg/pgsql/bin" "$STAGE_DIR/runtime/pgsql/"
mv "$WORK_DIR/tmp-pg/pgsql/lib" "$STAGE_DIR/runtime/pgsql/"
mv "$WORK_DIR/tmp-pg/pgsql/share" "$STAGE_DIR/runtime/pgsql/"
rm -rf "$WORK_DIR/tmp-pg"
# Remove heavy non-server PostgreSQL extras (keep postgres/initdb/pg_ctl/psql/pg_dump/pg_restore + DLLs)
rm -rf "$STAGE_DIR/runtime/pgsql/bin/pgAdmin"* \
       "$STAGE_DIR/runtime/pgsql/bin/stackbuilder"* \
       "$STAGE_DIR/runtime/pgsql/share/doc" \
       "$STAGE_DIR/runtime/pgsql/share/man" \
       "$STAGE_DIR/runtime/pgsql/lib/pgxs"

echo "[4/6] Copying compiled server, web/dist, and installing production node_modules..."
cp -a "$REPO_ROOT/server/dist" "$STAGE_DIR/server/dist"
cp -a "$REPO_ROOT/server/src/seed/"*.json "$STAGE_DIR/server/dist/seed/"
cp -a "$REPO_ROOT/server/package.json" "$STAGE_DIR/server/package.json"
cp -a "$REPO_ROOT/web/dist" "$STAGE_DIR/web/dist"
find "$STAGE_DIR/web/dist" "$STAGE_DIR/server/dist" -name '._*' -o -name '.DS_Store' | xargs -r rm -f

# Ensure pure-HTTP crypto.randomUUID shim is injected into index.html and admin.html
if [ -f "$REPO_ROOT/bin/patch-insecure-context.py" ]; then
  REELAX_WEB_DIST="$STAGE_DIR/web/dist" REELAX_SHIM_FILE="$REPO_ROOT/bin/insecure-context-shim.html" \
    python3 "$REPO_ROOT/bin/patch-insecure-context.py"
fi

# Install production-only dependencies cleanly (server runtime deps only)
python3 - "$REPO_ROOT/server/package.json" "$STAGE_DIR/package.json" <<'PY'
import json, sys
src = json.load(open(sys.argv[1], encoding="utf-8"))
out = {
    "name": "arcane-reelax-windows-runtime",
    "version": src.get("version", "0.26.1"),
    "private": True,
    "type": "module",
    "dependencies": src.get("dependencies", {}),
}
json.dump(out, open(sys.argv[2], "w", encoding="utf-8"), indent=2)
PY

(cd "$STAGE_DIR" && npm install --omit=dev --no-audit --no-fund --ignore-scripts --os=win32 --cpu=x64)

# Verify argon2 win32-x64 prebuilt native addon exists
if [ ! -f "$STAGE_DIR/node_modules/argon2/prebuilds/win32-x64/argon2.glibc.node" ]; then
  echo "ERROR: Missing argon2 win32-x64 prebuild binary!" >&2
  exit 1
fi
# Verify sharp win32-x64 prebuilt native addon exists
if [ ! -d "$STAGE_DIR/node_modules/@img/sharp-win32-x64" ]; then
  echo "ERROR: Missing @img/sharp-win32-x64 prebuild binary!" >&2
  exit 1
fi
# Trim non-Windows argon2 prebuilds & C source to save space
find "$STAGE_DIR/node_modules/argon2/prebuilds" -mindepth 1 -maxdepth 1 ! -name 'win32-x64' -exec rm -rf {} +

echo "[5/6] Writing Windows scripts (UTF-8 BOM + CRLF) and .bat launchers..."
cp -a "$REPO_ROOT/scripts/windows/bootstrap-db.mjs" "$STAGE_DIR/scripts/bootstrap-db.mjs"
cp -a "$REPO_ROOT/scripts/windows/schema.sql" "$STAGE_DIR/scripts/schema.sql"

python3 - "$REPO_ROOT/scripts/windows" "$STAGE_DIR" <<'PY'
import pathlib, sys

src_dir = pathlib.Path(sys.argv[1])
dst_dir = pathlib.Path(sys.argv[2])

def write_utf8_bom_crlf(src_path, dst_path):
    text = src_path.read_text(encoding="utf-8").replace("\r\n", "\n").replace("\n", "\r\n")
    dst_path.write_bytes(b"\xef\xbb\xbf" + text.encode("utf-8"))

for ps1 in ("start.ps1", "stop.ps1", "backup.ps1", "reset-db.ps1"):
    write_utf8_bom_crlf(src_dir / ps1, dst_dir / "scripts" / ps1)

write_utf8_bom_crlf(src_dir / "README-Windows.txt", dst_dir / "使用说明.txt")

bats = {
    "一键启动.bat": (
        "@echo off\r\n"
        "chcp 65001 >nul\r\n"
        "title Arcane Reelax Server\r\n"
        "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%~dp0scripts\\start.ps1\"\r\n"
        "if errorlevel 1 (\r\n"
        "  echo.\r\n"
        "  pause\r\n"
        ")\r\n"
    ),
    "停止服务.bat": (
        "@echo off\r\n"
        "chcp 65001 >nul\r\n"
        "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%~dp0scripts\\stop.ps1\"\r\n"
        "echo.\r\n"
        "pause\r\n"
    ),
    "备份数据库.bat": (
        "@echo off\r\n"
        "chcp 65001 >nul\r\n"
        "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%~dp0scripts\\backup.ps1\"\r\n"
        "echo.\r\n"
        "pause\r\n"
    ),
    "重置数据库.bat": (
        "@echo off\r\n"
        "chcp 65001 >nul\r\n"
        "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%~dp0scripts\\reset-db.ps1\"\r\n"
        "echo.\r\n"
        "pause\r\n"
    ),
}
for name, content in bats.items():
    (dst_dir / name).write_bytes(content.encode("ascii"))
PY

echo "[6/6] Packaging zip archive with UTF-8 filename flags -> $OUT_ZIP"
rm -f "$OUT_ZIP"
python3 - "$WORK_DIR/stage" "$OUT_ZIP" <<'PY'
import os, pathlib, sys, zipfile

stage_parent = pathlib.Path(sys.argv[1])
out_zip = pathlib.Path(sys.argv[2])
root_folder = stage_parent / "arcane-reelax-win64"

with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for dirpath, dirnames, filenames in os.walk(root_folder):
        dirnames.sort()
        filenames.sort()
        for fn in filenames:
            full = pathlib.Path(dirpath) / fn
            arcname = full.relative_to(stage_parent).as_posix()
            zf.write(full, arcname)
PY
ls -lh "$OUT_ZIP"
echo "DONE: $OUT_ZIP"
