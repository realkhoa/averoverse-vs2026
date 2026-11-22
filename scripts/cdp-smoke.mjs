#!/usr/bin/env node
/**
 * Headless browser smoke test over the Chrome DevTools Protocol.
 *
 * Why this exists: a 3D scene can typecheck, bundle and still render a black
 * rectangle. This script launches Chrome headless, loads a URL, waits for the
 * render loop to settle, captures a PNG and reports every console error, page
 * exception and failed request.
 *
 * It needs no dependency: Node 22+ ships a global WebSocket and Chrome is
 * already installed on the machine.
 *
 * Usage:
 *   node scripts/cdp-smoke.mjs http://localhost:5173 --out=.artifacts/web.png
 *   CHROME_PATH="/path/to/chrome" node scripts/cdp-smoke.mjs <url>
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA
    ? `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`
    : null,
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].filter((candidate) => typeof candidate === 'string');

function args(argv) {
  const options = { url: null, out: '.artifacts/web.png', wait: 6000, width: 1440, height: 900 };
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--out=')) options.out = arg.slice(6);
    else if (arg.startsWith('--wait=')) options.wait = Number(arg.slice(7));
    else if (arg.startsWith('--width=')) options.width = Number(arg.slice(8));
    else if (arg.startsWith('--height=')) options.height = Number(arg.slice(9));
    else if (!arg.startsWith('--')) options.url = arg;
  }
  return options;
}

function findChrome() {
  const found = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('Chrome/Edge not found; set CHROME_PATH');
  return found;
}

function launchChrome(chrome) {
  const profile = resolve('.artifacts', `chrome-profile-${process.pid}`);
  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      // WebGL without a GPU: SwiftShader is slow but deterministic in CI.
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  const endpoint = new Promise((resolveEndpoint, rejectEndpoint) => {
    const timer = setTimeout(
      () => rejectEndpoint(new Error('Chrome did not expose a CDP endpoint')),
      20000,
    );
    const onData = (chunk) => {
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(String(chunk));
      if (!match) return;
      clearTimeout(timer);
      resolveEndpoint(match[1]);
    };
    child.stderr.on('data', onData);
    child.stdout.on('data', onData);
    child.on('exit', (code) => rejectEndpoint(new Error(`Chrome exited early with ${code}`)));
  });

  return { child, endpoint };
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function main() {
  const options = args(process.argv);
  if (!options.url) throw new Error('usage: node scripts/cdp-smoke.mjs <url> [--out=file.png]');

  const chrome = findChrome();
  const { child, endpoint } = launchChrome(chrome);
  const wsUrl = await endpoint;

  const socket = new WebSocket(wsUrl);
  await new Promise((done, fail) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', fail, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  let sessionId = null;
  let loaded = null;
  const waitForLoad = new Promise((done) => {
    loaded = done;
  });

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);

    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
      return;
    }

    if (message.sessionId !== sessionId) return;

    switch (message.method) {
      case 'Page.loadEventFired':
        loaded?.();
        break;
      case 'Runtime.exceptionThrown':
        pageErrors.push(message.params.exceptionDetails.text ?? 'exception');
        break;
      case 'Runtime.consoleAPICalled': {
        const type = message.params.type;
        if (type !== 'error' && type !== 'warning') break;
        const text = message.params.args
          .map((arg) => arg.value ?? arg.description ?? '')
          .join(' ')
          .trim();
        consoleErrors.push(`${type}: ${text}`);
        break;
      }
      case 'Log.entryAdded': {
        const entry = message.params.entry;
        if (entry.level === 'error') consoleErrors.push(`log: ${entry.text}`);
        break;
      }
      case 'Network.loadingFailed':
        failedRequests.push(`${message.params.type} ${message.params.errorText}`);
        break;
      case 'Network.responseReceived': {
        const { status, url } = message.params.response;
        if (status >= 400) failedRequests.push(`HTTP ${status} ${url}`);
        break;
      }
      default:
        break;
    }
  });

  const send = (method, params = {}, withSession = true) => {
    const id = nextId++;
    socket.send(
      JSON.stringify({ id, method, params, ...(withSession && sessionId ? { sessionId } : {}) }),
    );
    return new Promise((resolveSend, rejectSend) => {
      pending.set(id, { resolve: resolveSend, reject: rejectSend });
    });
  };

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, false);
  const attached = await send('Target.attachToTarget', { targetId, flatten: true }, false);
  sessionId = attached.sessionId;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: options.width,
    height: options.height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await send('Page.navigate', { url: options.url });
  await Promise.race([waitForLoad, sleep(15000)]);
  await sleep(options.wait);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const outPath = resolve(options.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.from(shot.data, 'base64'));

  const report = {
    url: options.url,
    screenshot: outPath,
    pageErrors,
    consoleErrors,
    failedRequests,
  };
  console.log(JSON.stringify(report, null, 2));

  await send('Browser.close', {}, false).catch(() => undefined);
  socket.close();
  child.kill();
  await sleep(200);

  const broken =
    pageErrors.length > 0 || failedRequests.some((entry) => entry.startsWith('HTTP 5'));
  process.exitCode = broken ? 1 : 0;
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: String(error) }));
  process.exitCode = 1;
});
