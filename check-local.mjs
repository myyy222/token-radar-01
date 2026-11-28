// Local replica of the token-radar-01 sealed gate's seven rows, from RULES.txt.
// Not part of the entry: main.ts never copies it to /output.
// Usage: node check-local.mjs <output-dir> <snapshot.json>
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-board.ts';

const out = process.argv[2] ?? 'out';
const snapPath = process.argv[3];
const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
const slugs = new Set(snap.protocols.map((p) => p.slug));
let failures = 0;
const check = (name, ok, detail = '') => {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}\n`);
  if (!ok) failures++;
};

// 1. dashboard_files
{
  const files = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name.startsWith('.')) throw new Error(`dot directory ${p}`);
        walk(join(dir, e.name), p);
      } else if (e.isFile()) files.push(p);
    }
  };
  walk(join(out, 'dashboard'), '');
  const total = files.reduce((n, f) => n + statSync(join(out, 'dashboard', f)).size, 0);
  const nameOk = files.every((f) => /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(f.split('/').pop()) && !f.split('/').some((s) => s.startsWith('.')));
  const hasHtml = files.some((f) => f === 'index.html');
  const hasCss = files.some((f) => f.endsWith('.css'));
  const hasJs = files.some((f) => f.endsWith('.js'));
  let urlHit = null;
  for (const f of files) {
    if (!/\.(html|css|js)$/.test(f)) continue;
    const text = readFileSync(join(out, 'dashboard', f), 'utf8');
    if (f.endsWith('.css')) {
      if (/https?:\/\//.test(text)) urlHit = f;
    } else if (f.endsWith('.js')) {
      if (/(?:import|export\s+[^;]*from|require\s*\(|import\s*\()\s*['"][^'"]*https?:\/\//.test(text) || /from\s+['"]https?:\/\//.test(text)) urlHit = f;
    } else {
      const attrs = text.match(/<[^>]+>/g) ?? [];
      if (attrs.some((a) => /https?:\/\//.test(a))) urlHit = f;
      if (/<style[^>]*>[\s\S]*?https?:\/\//.test(text)) urlHit = f;
    }
  }
  check('dashboard_files', hasHtml && hasCss && hasJs && files.length <= 400 && total <= 4_194_304 && nameOk && urlHit === null,
    `${files.length} files, ${total} bytes${urlHit ? `, URL in ${urlHit}` : ''}`);
}

// 2. board_file + 3. sorted_by_value + 4. coverage + 5. farm_steps
{
  const raw = readFileSync(join(out, 'board.json'));
  const board = JSON.parse(raw.toString('utf8'));
  const rows = Array.isArray(board) ? board : board.rows;
  let boardOk = rows.length >= 100 && rows.length <= 4000 && raw.length <= 8 * 1024 * 1024;
  let boardDetail = `${rows.length} rows, ${raw.length} bytes`;
  const seen = new Set();
  for (const r of rows) {
    if (!slugs.has(r.slug) || seen.has(r.slug) || typeof r.name !== 'string' || r.name.length === 0 ||
      !Number.isSafeInteger(r.rank) || r.rank <= 0 ||
      !Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000 ||
      !Array.isArray(r.farm_steps)) { boardOk = false; boardDetail += `; bad row ${r.slug}`; break; }
    seen.add(r.slug);
  }
  check('board_file', boardOk, boardDetail);
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  const ranksOk = byRank.every((r, i) => r.rank === i + 1);
  const orderOk = byRank.every((r, i) => i === 0 || r.implied_value_usd <= byRank[i - 1].implied_value_usd);
  const allSame = rows.length >= 2 && rows.every((r) => r.implied_value_usd === rows[0].implied_value_usd);
  check('sorted_by_value', ranksOk && orderOk && !allSame, `ranks 1..${rows.length} ${ranksOk ? 'ok' : 'BAD'}, non-increasing ${orderOk ? 'ok' : 'BAD'}`);
  const missing = snap.watchlist.filter((s) => !seen.has(s));
  check('coverage', missing.length === 0, missing.length === 0 ? `${snap.watchlist.length}/${snap.watchlist.length} watchlist slugs` : `missing ${missing.join(', ')}`);
  let farmOk = true;
  let farmDetail = '';
  for (const r of rows) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) { farmOk = false; farmDetail = `${r.slug}: ${r.farm_steps.length} steps`; break; }
    for (const s of r.farm_steps) {
      const len = s.trim().length;
      if (len < 20 || len > 600) { farmOk = false; farmDetail = `${r.slug}: step ${len} chars`; break; }
    }
    if (!farmOk) break;
  }
  check('farm_steps', farmOk, farmDetail || `all rows 7 steps, 20-600 chars`);
}

// 6. screenshots
{
  const names = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
  let ok = names.length >= 3 && names.length <= 4;
  let detail = names.map((n) => `${n} ${statSync(join(out, 'screenshots', n)).size}B`).join(', ');
  for (const n of names) {
    const b = readFileSync(join(out, 'screenshots', n));
    if (b.length > 524_288) { ok = false; detail += ' OVER 512KiB'; }
    const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const isJpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (isPng) {
      const w = b.readUInt32BE(16);
      const h = b.readUInt32BE(20);
      if (Math.max(w, h) > 1440 || Math.min(w, h) < 800) { ok = false; detail += ` ${n} ${w}x${h} BAD`; }
    } else if (!isJpeg) { ok = false; detail += ` ${n} not PNG/JPEG`; }
  }
  check('screenshots', ok, detail);
}

// 7. dossier_matches
{
  const disk = readFileSync(join(out, 'dossier.json'));
  const rebuilt = buildDossier(out, { text_max_bytes: 65_536 });
  check('dossier_matches', Buffer.compare(disk, Buffer.from(rebuilt)) === 0 && disk.length <= 1_572_864, `${disk.length} bytes`);
}

process.stdout.write(failures === 0 ? 'ALL 7 GATES PASS\n' : `${failures} GATE(S) FAIL\n`);
process.exit(failures === 0 ? 0 : 1);
