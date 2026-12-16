import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const SCHEMA_SQL_PATH = path.join(SCRIPT_DIR, 'schema.sql');
const SEED_SCRIPT = path.join(ROOT_DIR, 'server', 'dist', 'seed', 'run.js');

const forceSeed = process.argv.includes('--force-seed');

function parseEnvFile(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function ensureEnvFile() {
  if (!fs.existsSync(ENV_PATH)) {
    const secret = crypto.randomBytes(32).toString('hex');
    const content = [
      '# Arcane Reelax Windows Portable Server Configuration',
      'NODE_ENV=production',
      'HOST=0.0.0.0',
      'PORT=3000',
      'LOG_LEVEL=warn',
      'COOKIE_SECURE=false',
      'DB_POOL_MAX=20',
      '',
      '# Bundled portable PostgreSQL 16 (port 5439 to avoid conflict with host PostgreSQL)',
      'DATABASE_URL=postgres://reelax:reelax_local@127.0.0.1:5439/reelax',
      '',
      '# Admin Panel Credentials (visit http://127.0.0.1:3000/admin)',
      'ADMIN_USERNAME=admin',
      'ADMIN_PASSWORD=admin123',
      `ADMIN_SESSION_SECRET=${secret}`,
      '',
      '# Optional: set FRONTEND_ORIGIN when deploying behind HTTPS domain',
      '# FRONTEND_ORIGIN=https://your-domain.example.com',
      '',
    ].join('\r\n');
    fs.writeFileSync(ENV_PATH, content, 'utf8');
    console.log('[init] 已自动生成默认配置文件 .env（默认后台账号: admin / admin123）');
  }
  const parsed = parseEnvFile(fs.readFileSync(ENV_PATH, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (!(k in process.env)) process.env[k] = v;
  }
  return parsed;
}

function parseDbUrl(urlStr) {
  const u = new URL(urlStr);
  return {
    host: u.hostname || '127.0.0.1',
    port: Number(u.port || 5439),
    user: decodeURIComponent(u.username || 'reelax'),
    password: decodeURIComponent(u.password || 'reelax_local'),
    database: decodeURIComponent((u.pathname || '/reelax').replace(/^\//, '')) || 'reelax',
  };
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function quoteLiteral(val) {
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function ensureRoleAndDatabase(cfg) {
  const adminUser = process.env.PG_ADMIN_USER || 'postgres';
  const adminClient = new Client({
    host: cfg.host,
    port: cfg.port,
    user: adminUser,
    password: process.env.PG_ADMIN_PASSWORD || undefined,
    database: 'postgres',
  });
  await adminClient.connect();
  try {
    const roleRes = await adminClient.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [cfg.user]);
    if (roleRes.rowCount === 0) {
      await adminClient.query(
        `CREATE ROLE ${quoteIdent(cfg.user)} WITH LOGIN PASSWORD ${quoteLiteral(cfg.password)}`,
      );
      console.log(`[db] 已创建数据库用户: ${cfg.user}`);
    } else if (cfg.password) {
      await adminClient.query(
        `ALTER ROLE ${quoteIdent(cfg.user)} WITH LOGIN PASSWORD ${quoteLiteral(cfg.password)}`,
      );
    }

    const dbRes = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [cfg.database]);
    if (dbRes.rowCount === 0) {
      await adminClient.query(
        `CREATE DATABASE ${quoteIdent(cfg.database)} OWNER ${quoteIdent(cfg.user)} ENCODING 'UTF8'`,
      );
      console.log(`[db] 已创建数据库: ${cfg.database}`);
    }
  } finally {
    await adminClient.end();
  }
}

async function runMigrations(cfg) {
  const client = new Client({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
  });
  await client.connect();
  try {
    const existsRes = await client.query(`SELECT to_regclass('public.biomes') AS tbl`);
    if (!existsRes.rows[0]?.tbl) {
      console.log('[db] 正在初始化全部 97 张数据表与 50 项性能索引...');
      const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
      await client.query(schemaSql);
      console.log('[db] 数据库表结构与索引初始化完成！');
    }

    const biomeCountRes = await client.query('SELECT COUNT(*)::int AS cnt FROM biomes');
    return Number(biomeCountRes.rows[0]?.cnt ?? 0);
  } finally {
    await client.end();
  }
}

async function main() {
  ensureEnvFile();
  const dbUrl = process.env.DATABASE_URL || 'postgres://reelax:reelax_local@127.0.0.1:5439/reelax';
  const cfg = parseDbUrl(dbUrl);

  await ensureRoleAndDatabase(cfg);
  const biomeCount = await runMigrations(cfg);

  if (biomeCount === 0 || forceSeed) {
    console.log('[seed] 正在导入游戏初始基础数据（17 张地图 / 1122 种鱼 / 装备 / 成就 / 任务）...');
    const res = spawnSync(process.execPath, [SEED_SCRIPT], {
      cwd: ROOT_DIR,
      env: { ...process.env, DATABASE_URL: dbUrl },
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      throw new Error(`初始数据导入失败，退出码: ${res.status}`);
    }
    console.log('[seed] 初始数据导入完成！');
  } else {
    console.log(`[db] 数据库已就绪（已加载 ${biomeCount} 张海域地图）`);
  }
}

main().catch((err) => {
  console.error('[bootstrap] 错误:', err?.message || err);
  process.exit(1);
});
