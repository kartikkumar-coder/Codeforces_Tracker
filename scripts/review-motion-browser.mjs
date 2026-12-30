// Local browser review. Run npm.cmd run build first. All API traffic uses fixtures.
// Set CHROME_PATH to use a different Chromium executable.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import assert from 'node:assert/strict';

const chromePath = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(existsSync);
if (!chromePath) throw new Error('Set CHROME_PATH to a Chromium executable.');

const base = 'http://127.0.0.1:5189';
const writes = [];
function fixture(req, res, next) {
  if (!req.url?.startsWith('/api/')) return next();
  const path = new URL(req.url, base).pathname;
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'GET') {
    writes.push(req.method + ' ' + path);
    res.statusCode = 405;
    return res.end(JSON.stringify({ success: false }));
  }
  if (path === '/api/auth/me') {
    res.statusCode = 401;
    return res.end(JSON.stringify({ detail: 'Anonymous fixture' }));
  }
  if (path === '/api/general/health') {
    return res.end(JSON.stringify({ status: 'healthy', version: 'fixture', timestamp: 0, uptime_seconds: 0 }));
  }
  const match = path.match(/^\/api\/user\/([^/]+)(?:\/(rating|submissions))?$/);
  let data;
  if (match) {
    const handle = decodeURIComponent(match[1]);
    const count = handle === 'dense' ? 120 : handle === 'irregular' ? 3 : handle === 'single' ? 1 : 0;
    if (match[2] === 'rating') {
      data = Array.from({ length: count }, (_, i) => ({
        contest_id: 1000 + i, contest_name: 'Round ' + i, handle, rank: 10 + i,
        rating_update_time_seconds: 1700000000 + (handle === 'irregular' ? [0, 1, 10][i] : i) * 86400,
        old_rating: handle === 'irregular' ? 1400 + i * 100 : 1000 + i * 5,
        new_rating: handle === 'irregular' ? 1500 + i * 100 : 1500 + i * 5,
      }));
    } else if (match[2] === 'submissions') {
      data = handle === 'empty' ? [] : [0, 1, 2].map((i) => ({
        id: i + 1, contest_id: 2000 + i, creation_time_seconds: 1700000000 + i * 86400,
        relative_time_seconds: 10, problem: { contestId: 2000 + i, index: 'A',
          name: 'Problem ' + i, type: 'PROGRAMMING', rating: 1200 + i * 100, tags: ['math'] },
        author: { handle }, verdict: i === 2 ? 'WRONG_ANSWER' : 'OK',
        programming_language: 'GNU C++17', testset: 'TESTS',
      }));
    } else {
      data = { handle, contribution: 0, ...(count ? { rank: 'specialist',
        rating: 1500, max_rank: 'specialist', max_rating: 1500 } : {}), last_online_time_seconds: 1700000000,
        registration_time_seconds: 1600000000, friend_of_count: 0, avatar: '' };
    }
  } else if (/^\/api\/general\/problems\/\d+\/[A-Z][0-9]*\/statement$/.test(path)) {
    const [, , , , contestId, index] = path.split('/');
    data = { contest_id: Number(contestId), index, name: 'Fixture problem',
      statement_html: '<p>Read two integers.</p>', samples: [{ input: '1 2\n', output: '3\n' }],
      source_url: 'https://codeforces.com/problemset/problem/' + contestId + '/' + index };
  } else if (path === '/api/general/problems') {
    data = { problems: [800, 1000, 1200, 1400, 3400].map((rating, i) => ({
      contestId: 2000 + i, index: 'A', name: 'Problem ' + i, type: 'PROGRAMMING', rating, tags: ['implementation', 'math'],
    })), problemStatistics: [] };
  } else data = [];
  res.end(JSON.stringify({ success: true, data }));
}

const dist = resolve('dist');
if (!existsSync(join(dist, 'index.html'))) throw new Error('Run npm.cmd run build first.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = createServer((req, res) => fixture(req, res, () => {
  const pathname = decodeURIComponent(new URL(req.url, base).pathname);
  let file = resolve(dist, '.' + pathname);
  if (file !== dist && !file.startsWith(dist + sep)) { res.statusCode = 403; return res.end(); }
  if (!existsSync(file) || !statSync(file).isFile()) file = join(dist, 'index.html');
  res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
  res.end(readFileSync(file));
}));
const profile = mkdtempSync(join(tmpdir(), 'cf-motion-chrome-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-extensions', '--remote-debugging-port=0',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const delay = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
async function until(fn, description) {
  for (let i = 0; i < 150; i++) {
    try { const value = await fn(); if (value) return value; } catch { /* startup */ }
    await delay(200);
  }
  throw new Error('Timed out: ' + description);
}

let socket;
try {
  await new Promise((resolveListen, reject) => server.once('error', reject).listen(5189, '127.0.0.1', resolveListen));
  const port = await until(() => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0], 'Chrome debugging port');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => { socket.onopen = resolveOpen; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolveCall, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve: resolveCall, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const key = async (keyName, code, vk) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: vk,
      ...(keyName === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: vk });
  };
  const navigate = async (path) => {
    const previous = await evaluate('performance.timeOrigin');
    await send('Page.navigate', { url: base + path });
    await until(() => evaluate('performance.timeOrigin !== ' + previous + ' && location.pathname === ' + JSON.stringify(path) + ' && document.readyState === "complete"'), path);
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
  await navigate('/');
  await until(() => evaluate('Array.from(document.querySelectorAll("button")).some(b => b.textContent.includes("Explore the learning path without a profile"))'), 'guest entry');
  await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Explore the learning path without a profile")).click()');
  await until(() => evaluate('location.pathname === "/practice" && !!document.querySelector("#learning-topic")'), 'guest learning path');
  await until(() => evaluate('Array.from(document.querySelectorAll("a")).some(a => a.getAttribute("href")?.startsWith("/solve/"))'), 'guest problems');
  await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Mark practiced in this browser")).click()');
  await until(() => evaluate('document.body.innerText.includes("1 distinct problems completed") && document.body.innerText.includes("1 self reported")'), 'guest progress');
  await evaluate('Array.from(document.querySelectorAll("a")).find(a => a.getAttribute("href")?.startsWith("/solve/")).click()');
  await until(() => evaluate('location.pathname.startsWith("/solve/") && document.body.innerText.includes("Fixture problem")'), 'guest solver');
  await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Back to Practice")).click()');
  await until(() => evaluate('location.pathname === "/practice" && document.body.innerText.includes("1 distinct problems completed") && document.body.innerText.includes("1 self reported")'), 'restored guest progress');
  console.log('PASS guest learning, practice record, solver and resume');
  await evaluate('localStorage.setItem("cf-last-handle","empty"); localStorage.setItem("motion","subtle")');
  await navigate('/overview');
  await until(() => evaluate('document.body.innerText.includes("No rated contests yet.")'), 'empty rating');
  assert.equal(await evaluate('document.body.innerText.includes("Rated contests")'), true);
  assert.equal(await evaluate('document.body.innerText.includes("Rank progress appears after your first rated contest.")'), true);
  console.log('PASS empty/unrated profile');

  await evaluate('localStorage.setItem("cf-last-handle","single")');
  await navigate('/overview');
  await until(() => evaluate('document.querySelector(\'[data-chart-id="rating-progress"] .recharts-surface\') !== null'), 'single chart');
  console.log('PASS single-point chart');

  await evaluate('localStorage.setItem("cf-last-handle","irregular")');
  await navigate('/overview');
  await until(() => evaluate('document.querySelectorAll(\'[data-chart-id="rating-progress"] .recharts-reference-dot\').length === 3'), 'irregular rating marks');
  const spacing = await evaluate(`(() => {
    const marks = [...document.querySelectorAll('[data-chart-id="rating-progress"] .recharts-reference-dot')];
    const centers = marks.map(mark => { const b = mark.getBoundingClientRect(); return b.x + b.width / 2; });
    return (centers[1] - centers[0]) / (centers[2] - centers[0]);
  })()`);
  assert.ok(Math.abs(spacing - 0.1) < 0.04, 'elapsed-time spacing: ' + spacing);
  console.log('PASS irregular rating time spacing ' + spacing);

  await evaluate('localStorage.setItem("cf-last-handle","dense")');
  await navigate('/overview');
  await until(() => evaluate('document.querySelector(\'[data-chart-id="rating-progress"] .recharts-surface\') !== null'), 'dense chart');
  for (const width of [1024, 390]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false });
    await until(() => evaluate(`!!document.querySelector(
      '[data-chart-id="rating-progress"] text[font-family="JetBrains Mono Variable, monospace"]'
    )`), 'dense chart ticks');
    await delay(500); // Allow ResponsiveContainer to settle after the viewport changes.
    const layout = await evaluate(`(() => {
      const svg = document.querySelector('[data-chart-id="rating-progress"] .recharts-surface');
      const box = svg.getBoundingClientRect();
      const ticks = [...svg.querySelectorAll('text[font-family="JetBrains Mono Variable, monospace"]')];
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        chartWidth: Math.round(box.width), viewport: window.innerWidth,
        ticks: ticks.length, outside: ticks.filter(t => {
          const b = t.getBoundingClientRect(); return b.left < box.left - 1 || b.right > box.right + 1;
        }).length, labels: svg.querySelectorAll('.recharts-label').length };
    })()`);
    assert.ok(layout.overflow <= 1, JSON.stringify(layout));
    assert.ok(layout.chartWidth > 0 && layout.chartWidth <= layout.viewport, JSON.stringify(layout));
    assert.ok(layout.ticks > 0 && layout.outside === 0 && layout.labels === 0, JSON.stringify(layout));
    console.log('PASS dense chart ' + width + 'px ' + JSON.stringify(layout));
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 844, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'forced-colors', value: 'active' }, { name: 'prefers-reduced-motion', value: 'reduce' },
  ] });
  await evaluate('document.querySelector(\'[data-chart-id="rating-progress"] details summary\').focus()');
  await key('Enter', 'Enter', 13);
  await until(() => evaluate('!!document.querySelector(\'[data-chart-id="rating-progress"] table\')'), 'rating data table');
  const tableLayout = await evaluate(`(() => {
    const table = document.querySelector('[data-chart-id="rating-progress"] table');
    return { rows: table.tBodies[0].rows.length, caption: table.caption.textContent,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      forced: matchMedia('(forced-colors: active)').matches, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
  })()`);
  assert.deepEqual(tableLayout, { rows: 25, caption: 'Rating progress data', overflow: 0, forced: true, reduced: true });
  await evaluate('document.querySelector(\'[data-chart-id="rating-progress"] button:last-child\').focus()');
  await key('Enter', 'Enter', 13);
  await until(() => evaluate('document.querySelector(\'[data-chart-id="rating-progress"] [role="status"]\').textContent.includes("Rows 26–50 of 120")'), 'keyboard table pagination');
  console.log('PASS rating table keyboard pagination, forced colors, reduced motion and 320px ' + JSON.stringify(tableLayout));
  await send('Emulation.setEmulatedMedia', { features: [] });

  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
  await navigate('/problems');
  await until(() => evaluate('!!document.querySelector("th button")'), 'problem table');
  await evaluate('document.querySelector("[role=region][tabindex]").focus()');
  await key('Tab', 'Tab', 9);
  await key('Tab', 'Tab', 9);
  assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Rating');
  const beforeSort = await evaluate('document.activeElement.closest("th").getAttribute("aria-sort")');
  await key('Enter', 'Enter', 13);
  await until(() => evaluate('document.activeElement.closest("th")?.getAttribute("aria-sort") !== ' + JSON.stringify(beforeSort)), 'keyboard sort');
  const afterSort = await evaluate('document.activeElement.closest("th").getAttribute("aria-sort")');
  assert.notEqual(afterSort, beforeSort);
  console.log('PASS keyboard sort ' + beforeSort + ' -> ' + afterSort);

  const navigateInApp = async (page) => {
    await evaluate('window.dispatchEvent(new CustomEvent("cf-tracker:navigate",{detail:' + JSON.stringify(page) + '}))');
  };
  await navigateInApp('practice');
  await until(() => evaluate('!!document.querySelector("#practice-target:not(:disabled)")'), 'Practice target');
  const target = await evaluate('Array.from(document.querySelector("#practice-target").options).find(o => /^\\d+$/.test(o.value))?.value');
  assert.ok(target && /^\d+$/.test(target), 'a selectable rating is available');
  await evaluate('(() => { const e = document.querySelector("#practice-target"); e.closest("details").open = true; e.value = ' + JSON.stringify(target) + '; e.dispatchEvent(new Event("change", {bubbles:true})); })()');
  await until(() => evaluate('document.querySelector("#practice-target")?.value === ' + JSON.stringify(target)), 'selected target');
  await navigateInApp('overview');
  await until(() => evaluate('!document.querySelector("#practice-target")'), 'leave Practice');
  await navigateInApp('practice');
  await until(() => evaluate('document.querySelector("#practice-target")?.value === ' + JSON.stringify(target)), 'restored target');
  console.log('PASS Practice target after navigation');

  await evaluate('localStorage.setItem("motion","off"); location.reload()');
  await until(() => evaluate('document.documentElement.dataset.motion === "off"'), 'manual motion off');
  const motion = await evaluate(`(() => {
    const e = document.createElement('div'); e.className = 'animate-spin stagger-children';
    document.body.append(e); const s = getComputedStyle(e); const result = [s.animationName, s.transitionDuration];
    e.remove(); return result;
  })()`);
  assert.equal(motion[0], 'none');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate('localStorage.setItem("motion","full"); location.reload()');
  await until(() => evaluate('document.documentElement.dataset.motion === "off" && matchMedia("(prefers-reduced-motion: reduce)").matches'), 'OS reduced motion');
  assert.deepEqual(writes, []);
  console.log('PASS manual off and OS reduced motion ' + JSON.stringify(motion));
  console.log('PASS no API writes');
} finally {
  socket?.close();
  chrome.kill();
  await new Promise((resolveClose) => server.close(resolveClose));
  if (profile.startsWith(join(tmpdir(), 'cf-motion-chrome-'))) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome may still be exiting. */ }
  }
}
