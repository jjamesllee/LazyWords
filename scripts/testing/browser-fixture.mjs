import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://lazywords.test';
const fixtureDirectory = resolve('tests/fixtures');
const overlay = 'Boolean(document.querySelector(\'html > div[aria-hidden="true"]\'))';
const inputValue = 'document.querySelector("input[type=text]").value';

async function waitFor(read, label, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (value) return value;
    await delay(70);
  }
  throw new Error('Timed out waiting for ' + label);
}

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const contexts = new Map();
  const httpRequests = new Map();
  let nextId = 0;
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Unable to connect to test browser.')), { once: true });
  });
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params, sessionId } = JSON.parse(data);
    if (method === 'Runtime.executionContextCreated') {
      const context = params.context;
      if (context.name === 'LazyWords') contexts.set(sessionId, context.id);
    }
    if (method === 'Runtime.executionContextsCleared') contexts.delete(sessionId);
    if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) {
      httpRequests.set(sessionId, (httpRequests.get(sessionId) ?? 0) + 1);
    }
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    clearTimeout(request.timer);
    if (error) request.reject(new Error(error.message));
    else request.resolve(result);
  });
  socket.addEventListener('close', () => {
    for (const { timer, reject } of pending.values()) {
      clearTimeout(timer);
      reject(new Error('Test browser closed.'));
    }
    pending.clear();
  });

  return {
    async send(method, params = {}, sessionId) {
      await ready;
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(method + ' timed out.'));
        }, 5000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      });
    },
    isolatedContext(sessionId) { return contexts.get(sessionId); },
    httpRequestCount(sessionId) { return httpRequests.get(sessionId) ?? 0; },
    close() { socket.close(); },
  };
}

async function openTarget(browser, url) {
  const { targetId } = await browser.send('Target.createTarget', { url });
  return attach(browser, targetId);
}

async function attach(browser, targetId) {
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  return {
    send,
    isolatedContext: () => browser.isolatedContext(sessionId),
    httpRequestCount: () => browser.httpRequestCount(sessionId),
    async evaluate(expression, contextId) {
      const evaluation = await send('Runtime.evaluate', { expression, contextId, awaitPromise: true, returnByValue: true });
      if (evaluation.exceptionDetails) throw new Error('Fixture evaluation failed.');
      return evaluation.result.value;
    },
  };
}

async function press(tab, key, code, windowsVirtualKeyCode, text, modifiers = 0) {
  await tab.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode, text, modifiers });
  await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
}

async function typePrefix(tab, prefix = 'therm') {
  await tab.send('Page.bringToFront');
  await tab.evaluate('(() => { const field = document.querySelector("input[type=text]"); field.value = ""; field.focus(); })()');
  for (const letter of prefix) {
    const code = letter === ' ' ? 'Space' : 'Key' + letter.toUpperCase();
    await press(tab, letter, code, letter.toUpperCase().charCodeAt(0), letter);
  }
}

function setStorage(worker, values) {
  return worker.evaluate('chrome.storage.local.set(' + JSON.stringify(values) + ')');
}

async function startBrowser(executable, work, port, pregrant, report) {
  const extension = resolve(work, 'extension');
  const profile = resolve(work, 'profile');
  await cp(resolve('dist'), extension, { recursive: true });
  const path = resolve(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(manifest.host_permissions, undefined);
  if (pregrant) await writeFile(path, JSON.stringify({ ...manifest, host_permissions: [origin + '/*'] }));
  const launcher = fileURLToPath(new URL('./private-desktop.py', import.meta.url));
  const child = spawn('python', [launcher, String(process.pid), executable, '--headless=new',
    '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--no-proxy-server',
    '--disable-background-timer-throttling', '--host-resolver-rules=MAP lazywords.test 127.0.0.1:' + port,
    '--remote-debugging-port=0', '--user-data-dir=' + profile, '--load-extension=' + extension],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
  let failure;
  child.once('error', error => { failure = error; });
  let browser;
  try {
    const address = await waitFor(async () => {
      if (failure) throw failure;
      if (child.exitCode !== null) throw new Error('Private desktop launcher exited with code ' + child.exitCode);
      return readFile(resolve(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    }, 'private browser startup', 12000);
    const [debugPort, url] = address.trim().split(/\r?\n/);
    browser = connect('ws://127.0.0.1:' + debugPort + url);
    const info = await browser.send('Browser.getVersion');
    const worker = await waitFor(async () => {
      const targets = (await browser.send('Target.getTargets')).targetInfos;
      for (const entry of targets.filter(target => target.type === 'service_worker' && target.url.endsWith('/background.js'))) {
        const candidate = await attach(browser, entry.targetId);
        if (await candidate.evaluate('globalThis.chrome?.runtime?.getManifest().name') === 'LazyWords') return candidate;
      }
    }, 'LazyWords service worker');
    assert.equal(await worker.evaluate('chrome.runtime.getManifest().version'), manifest.version);
    await report(browser, worker, info.product);
  } finally {
    if (browser) {
      await browser.send('Browser.close').catch(() => {});
      browser.close();
    }
    if (child.exitCode === null && child.signalCode === null) {
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(750)]);
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
  }
}

async function verifyLifecycle(browser, worker) {
  const tabs = await Promise.all(['/first', '/second'].map(path => openTarget(browser, origin + path)));
  for (const tab of tabs) {
    await tab.send('Runtime.enable');
    await waitFor(() => tab.evaluate('document.readyState === "complete"'), 'fixture load');
  }
  await tabs[1].evaluate("document.querySelector('input[type=text]').parentElement.style.transform = 'translate(16px, 8px)'");
  const stored = () => worker.evaluate('chrome.scripting.getRegisteredContentScripts()');
  assert.deepEqual(await stored(), []);
  for (const tab of tabs) {
    await typePrefix(tab);
    await delay(120);
    assert.equal(await tab.evaluate(overlay), false);
  }
  async function measureHeap(tab) {
    await tab.send('HeapProfiler.collectGarbage');
    return (await tab.send('Runtime.getHeapUsage')).usedSize;
  }
  const heapBefore = await Promise.all(tabs.map(measureHeap));
  const setSite = (value) => setStorage(worker, { ['site:v1:' + origin]: value });
  await setSite({ enabled: true, paused: false });
  await waitFor(async () => (await stored()).length === 1, 'site registration');
  await delay(900);
  for (const tab of tabs) {
    await tab.evaluate(`(() => {
      const field = document.querySelector('input[type=text]');
      function resizeAfterPrefix() {
        if (field.value !== 'therm') return;
        field.removeEventListener('input', resizeAfterPrefix);
        window.dispatchEvent(new Event('resize'));
      }
      field.addEventListener('input', resizeAfterPrefix);
    })()`);
    await typePrefix(tab);
    // Let native tab activation settle before sending the acceptance key.
    await delay(150);
    try { await waitFor(() => tab.evaluate(overlay), 'completion in already-open tab'); }
    catch (error) {
      const contextId = tab.isolatedContext();
      const field = await tab.evaluate(`(() => {
        const input = document.querySelector('input[type=text]');
        const rect = input.getBoundingClientRect();
        return { typed: input.value === 'therm', focused: document.activeElement === input, visible: document.visibilityState,
          width: rect.width, height: rect.height, viewportWidth: innerWidth, viewportHeight: innerHeight, selection: input.selectionStart };
      })()`);
      const controller = contextId ? await tab.evaluate('typeof globalThis.__lazywordsStart', contextId) : 'no context';
      const authorized = contextId ? await tab.evaluate('chrome.runtime.sendMessage({ type: "lazywords:authorize" })', contextId).catch(() => null) : null;
      console.error(JSON.stringify({ field, controller, authorized }));
      throw error;
    }
    await press(tab, 'Tab', 'Tab', 9);
    assert.equal(await tab.evaluate(inputValue), 'thermodynamics');
    await press(tab, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await tab.evaluate(inputValue), 'therm');
  }
  const heapAfter = await Promise.all(tabs.map(measureHeap));
  await setSite({ enabled: true, paused: true });
  await waitFor(async () => (await stored()).length === 0, 'pause unregistration');
  await typePrefix(tabs[0]);
  await delay(150);
  assert.equal(await tabs[0].evaluate(overlay), false);
  await setSite({ enabled: true, paused: false });
  await waitFor(async () => (await stored()).length === 1, 'resume registration');
  const sample = await openTarget(browser, origin + '/timing');
  await waitFor(() => sample.evaluate('document.readyState === "complete"'), 'timing fixture');
  await delay(800);
  const prefixes = ['therm', 'temp', 'appl', 'aardv', 'experim', 'manuf', 'isent'];
  for (let i = 0; i < 35; i++) {
    await typePrefix(sample, prefixes[i % prefixes.length]);
    await waitFor(() => sample.evaluate(overlay), 'timed completion');
    await press(sample, 'Escape', 'Escape', 27);
  }
  const timing = await sample.evaluate('document.querySelector("output").textContent');
  assert.match(timing, /Timing samples: 35 \| p95: [\d.]+ ms/);
  await sample.send('Network.enable');
  await worker.send('Network.enable');
  const requestsBefore = sample.httpRequestCount() + worker.httpRequestCount();
  const network = { latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
  await sample.send('Network.emulateNetworkConditions', { ...network, offline: true });
  await typePrefix(sample);
  await waitFor(() => sample.evaluate(overlay), 'offline completion');
  await press(sample, 'Tab', 'Tab', 9);
  assert.equal(await sample.evaluate(inputValue), 'thermodynamics');
  assert.equal(sample.httpRequestCount() + worker.httpRequestCount(), requestsBefore);
  await sample.send('Network.emulateNetworkConditions', { ...network, offline: false });
  await setSite({ enabled: false, paused: false });
  await waitFor(async () => (await stored()).length === 0, 'disable unregistration');
  await typePrefix(sample);
  await delay(150);
  assert.equal(await sample.evaluate(overlay), false);
  return { timing, targetHeapDeltaBytes: heapAfter.map((memory, i) => memory - heapBefore[i]) };
}

async function verifyEditorsAndLearning(browser, worker) {
  const writing = await openTarget(browser, origin + '/writing');
  await setStorage(worker, {
    ['site:v1:' + origin]: { enabled: true },
    'setting:v1:persistentLearning': true,
  });
  await waitFor(() => writing.evaluate('document.readyState === "complete"'), 'writing fixture');
  await delay(950);

  const learning = () => worker.evaluate('chrome.storage.local.get("personalization:v1").then(data => data["personalization:v1"])');
  await typePrefix(writing, 'thermal ');
  const saved = await waitFor(async () => {
    const state = await learning();
    return state?.words.thermal?.typed === 1 && state;
  }, 'known word learning');
  await typePrefix(writing, 'thermlq ');
  await delay(200);
  assert.deepEqual(await learning(), saved);

  const chat = await openTarget(browser, origin + '/chat/sample');
  await waitFor(() => chat.evaluate('document.readyState === "complete"'), 'chat fixture');
  await delay(750);
  await typePrefix(chat, 'thermal ');
  await typePrefix(chat);
  await waitFor(() => chat.evaluate(overlay), 'chat completion');
  await press(chat, 'Tab', 'Tab', 9);
  assert.equal(await chat.evaluate(inputValue), 'thermodynamics');
  await delay(200);
  assert.deepEqual(await learning(), saved);

  await setStorage(worker, { ['learning-excluded:v1:' + origin]: true });
  await delay(550);
  await typePrefix(writing, 'thermal ');
  await typePrefix(writing);
  await waitFor(() => writing.evaluate(overlay), 'completion on a learning-excluded origin');
  await press(writing, 'Tab', 'Tab', 9);
  await delay(200);
  assert.deepEqual(await learning(), saved);

  const textArea = 'document.querySelector("textarea")';
  const text = 'sample\n'.repeat(12) + 'ther';
  const setup = `(() => {
    const field = ${textArea};
    field.style.lineHeight = '24px';
    field.value = ${JSON.stringify(text)};
    field.scrollIntoView({ block: 'center' });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollTop = field.scrollHeight;
    return field.scrollTop > 0;
  })()`;
  assert.equal(await writing.evaluate(setup), true);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await waitFor(() => writing.evaluate(overlay), 'completion in a vertically scrolled textarea');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(textArea + '.value'), text + 'modynamics');
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(textArea + '.value'), text + 'm');

  const editor = 'document.querySelector("[aria-label=Draft]")';
  await writing.evaluate(`(() => { const rich = ${editor}; rich.focus(); const node = rich.querySelector("i").firstChild; getSelection().collapse(node, node.length); })()`);
  await press(writing, 'o', 'KeyO', 79, 'o');
  await waitFor(() => writing.evaluate(overlay), 'formatted editor completion');
  const original = await writing.evaluate(editor + '.innerHTML');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(editor + '.querySelector("b").textContent'), 'ther');
  assert.equal(await writing.evaluate(editor + '.querySelector("i").textContent'), 'modynamics');
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(editor + '.innerHTML'), original);
}

async function verifySettingsTab(browser, worker) {
  const urls = await worker.evaluate('["popup.html", "options.html"].map(path => chrome.runtime.getURL(path))');
  const tabButton = '[...document.querySelectorAll("button")].find(button => button.textContent === "Website settings")';
  const popup = await openTarget(browser, urls[0]);
  await popup.send('Page.bringToFront');
  await waitFor(() => popup.evaluate('document.readyState === "complete" && Boolean(' + tabButton + ')'), 'popup settings button', 9000);
  const targets = async () => (await browser.send('Target.getTargets')).targetInfos;
  const installedPopup = (await targets()).find(target => target.url === urls[0]);
  assert.ok(installedPopup);
  const windowId = (await browser.send('Browser.getWindowForTarget', { targetId: installedPopup.targetId })).windowId;

  for (let opening = 0; opening < 2; opening++) {
    await popup.send('Page.bringToFront');
    await popup.evaluate(tabButton + '.click()');
    await waitFor(async () => (await targets()).some(target => target.url === urls[1]), 'settings tab');
    await delay(200);
    const settings = (await targets()).filter(target => target.url === urls[1]);
    assert.equal(settings.length, 1);
    assert.equal((await browser.send('Browser.getWindowForTarget', { targetId: settings[0].targetId })).windowId, windowId);
  }
}

const executable = process.argv[2];
if (process.platform !== 'win32' || !executable) {
  throw new Error('Pass the path to a Chromium test browser executable on Windows.');
}
const fixture = await readFile(resolve(fixtureDirectory, 'fields.html'));
const latency = await readFile(resolve(fixtureDirectory, 'latency.js'));
const server = createServer((request, response) => {
  const isScript = request.url === '/latency.js';
  response.setHeader('content-type', isScript ? 'text/javascript' : 'text/html; charset=utf-8');
  response.end(isScript ? latency : fixture);
});
const root = resolve(tmpdir());
const work = await mkdtemp(resolve(root, 'lazywords-fixture-'));
assert.equal(dirname(resolve(work)), root);
assert.ok(basename(work).startsWith('lazywords-fixture-'));
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  const cases = [
    ['clean', false, async (browser, worker, version) => {
      const permissions = await worker.evaluate('chrome.permissions.getAll()');
      assert.deepEqual(permissions.origins ?? [], []);
      await verifySettingsTab(browser, worker);
      console.log(version + ' unmodified startup has no host access. Settings reused one tab in its browser window.');
    }],
    ['scoped', true, async (browser, worker, version) => {
      const measurements = await verifyLifecycle(browser, worker);
      console.log(version + ' two pre-opened fixture tabs passed enable, resize, acceptance, undo, pause, resume and disable, including a translated field.');
      console.log(version + ' completed offline with no HTTP activity from the observed tab and worker. ' + JSON.stringify(measurements));
      await verifyEditorsAndLearning(browser, worker);
      console.log(version + ' passed scrolled textarea and formatted undo, and blocked learning for unknown typos, chat routes and excluded origins.');
    }],
  ];
  const failures = [];
  for (const [name, pregrant, report] of cases) {
    try { await startBrowser(resolve(executable), resolve(work, name), port, pregrant, report); }
    catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, 'One or more private browser fixtures failed.');
} finally {
  server.close();
  await rm(work, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
}
