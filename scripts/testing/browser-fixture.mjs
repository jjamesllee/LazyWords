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
      if (context.name === 'LazyWords') {
        const frames = contexts.get(sessionId) ?? new Map();
        frames.set(context.auxData?.frameId, context.id);
        contexts.set(sessionId, frames);
      }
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
    isolatedContext(sessionId, frameId) {
      const frames = contexts.get(sessionId);
      return frameId ? frames?.get(frameId) : [...(frames?.values() ?? [])].at(-1);
    },
    httpRequestCount(sessionId) { return httpRequests.get(sessionId) ?? 0; },
    close() { socket.close(); },
  };
}

async function openTarget(browser, url) {
  const { targetId } = await browser.send('Target.createTarget', { url });
  const target = await attach(browser, targetId);
  if (url.startsWith(origin + '/')) {
    await target.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
  }
  return target;
}

async function attach(browser, targetId) {
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  return {
    send,
    isolatedContext: frameId => browser.isolatedContext(sessionId, frameId),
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

async function typeText(tab, prefix) {
  for (const letter of prefix) {
    const code = letter === ' ' ? 'Space' : letter === '.' ? 'Period' : 'Key' + letter.toUpperCase();
    const virtualKey = letter === '.' ? 190 : letter.toUpperCase().charCodeAt(0);
    await press(tab, letter, code, virtualKey, letter);
  }
}

async function enableDocsBraille(tab, editorPoint) {
  const findControl = (selector, names, allowMenubar = false) => tab.evaluate(`(() => {
    const names = ${JSON.stringify(names)};
    for (const control of document.querySelectorAll(${JSON.stringify(selector)})) {
      if (!${allowMenubar} && control.closest('#docs-menubar')) continue;
      const label = control.labels?.[0]?.textContent || control.getAttribute('aria-label') || control.textContent;
      if (!names.includes(label.trim())) continue;
      const box = control.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (control.contains(document.elementFromPoint(x, y))) return { x, y, checked: control.checked ?? false };
    }
    return null;
  })()`);
  const click = async ({ x, y }) => {
    await tab.send('Input.dispatchMouseEvent', { x, y, type: 'mousePressed', button: 'left', clickCount: 1 });
    await tab.send('Input.dispatchMouseEvent', { x, y, type: 'mouseReleased', button: 'left', clickCount: 1 });
  };
  await click(await waitFor(() => findControl('#docs-menubar [role=menuitem]', ['Tools'], true), 'Docs Tools menu'));
  await click(await waitFor(() => findControl('[role=menuitem], .goog-menuitem-content', ['Accessibility', 'Accessibility settings']), 'Docs Tools accessibility entry'));
  for (const label of ['Turn on screen reader support', 'Turn on braille support']) {
    const box = await waitFor(() => findControl('[role=dialog] input[type=checkbox]', [label]), label);
    if (!box.checked) await click(box);
    await waitFor(async () => (await findControl('[role=dialog] input[type=checkbox]', [label]))?.checked, label + ' checked');
  }
  await click(await waitFor(() => findControl('[role=dialog] button', ['OK']), 'Docs accessibility confirmation'));
  await click(editorPoint);
}

async function typePrefix(tab, prefix = 'therm') {
  await tab.send('Page.bringToFront');
  await tab.evaluate('(() => { const field = document.querySelector("input[type=text]"); field.value = ""; field.focus(); })()');
  await typeText(tab, prefix);
}

function setStorage(worker, values) {
  return worker.evaluate('chrome.storage.local.set(' + JSON.stringify(values) + ')');
}

async function startBrowser(executable, work, port, pregrant, report, tabMetadata = false, nativeConsent = false) {
  const extension = resolve(work, 'extension');
  const profile = resolve(work, 'profile');
  await cp(resolve('dist'), extension, { recursive: true });
  const path = resolve(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(manifest.host_permissions, undefined);
  if (pregrant) manifest.host_permissions = [pregrant + '/*'];
  if (tabMetadata) {
    manifest.permissions.push('tabs');
    delete manifest.optional_permissions;
  }
  if (pregrant || tabMetadata) await writeFile(path, JSON.stringify(manifest));
  const launcher = fileURLToPath(new URL('./private-desktop.py', import.meta.url));
  const browserMode = nativeConsent
    ? ['--native-consent-fixture', work, '--disable-gpu', '--force-renderer-accessibility']
    : ['--headless=new'];
  const child = spawn('python', [launcher, String(process.pid), executable, ...browserMode,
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
    await report(browser, worker, info.product, work);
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

async function verifyNativeConsent(browser, worker, version, work) {
  const permissions = () => worker.evaluate('chrome.permissions.getAll()');
  const registrations = () => worker.evaluate('chrome.scripting.getRegisteredContentScripts()');
  const writing = await openTarget(browser, origin + '/fields');
  await waitFor(() => writing.evaluate('Boolean(document.querySelector("input[type=text]"))'), 'existing writing tab');
  await writing.send('Page.bringToFront');
  await typePrefix(writing);
  assert.deepEqual((await permissions()).origins ?? [], []);
  assert.equal(await writing.evaluate(overlay), false);
  console.log('Native consent fixture verified no access before requesting.');

  const options = await openTarget(browser, await worker.evaluate('chrome.runtime.getURL("options.html")'));
  await options.send('Page.bringToFront');
  await waitFor(() => options.evaluate('Boolean(document.getElementById("settings-tab-websites"))'), 'Websites tab');
  await options.evaluate('document.getElementById("settings-tab-websites").click()');
  await waitFor(() => options.evaluate('Boolean(document.getElementById("custom-site"))'), 'site field');
  await options.evaluate('document.getElementById("custom-site").focus()');
  await options.send('Input.insertText', { text: origin });
  const point = await options.evaluate(`(() => {
      const button = document.getElementById('custom-site').form.querySelector('button');
      button.scrollIntoView({ block: 'center' });
      const box = button.getBoundingClientRect();
    return {x: box.left + box.width / 2, y: box.top + box.height / 2};
  })()`);
  await options.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
  await options.send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
  await waitFor(async () => {
    const result = await readFile(resolve(work, 'native-consent-result'), 'utf8').catch(() => '');
    if (result.trim()) throw new Error(result.trim());
    return (await readFile(resolve(work, 'native-consent-ready'), 'utf8').catch(() => '')).trim() === 'lazywords.test';
  }, 'native exact-origin permission prompt', 12000).catch(async error => {
    console.error(await readFile(resolve(work, 'native-consent-observed'), 'utf8').catch(() => 'No native controls observed.'));
    throw error;
  });
  assert.deepEqual((await permissions()).origins ?? [], []);
  assert.deepEqual(await registrations(), []);
  console.log('Native consent prompt matched the exact test origin.');
  await writeFile(resolve(work, 'native-consent-approve'), 'approve\n', { flag: 'wx' });
  await waitFor(async () => (await permissions()).origins?.includes(origin + '/*'), 'exact browser grant');
  assert.deepEqual((await permissions()).origins, [origin + '/*']);
  console.log('The browser granted the exact test origin.');
  await waitFor(async () => (await registrations()).some(script => script.matches.length === 1 && script.matches[0] === origin + '/*'), 'authorized content registration');

  await writing.send('Page.bringToFront');
  await typePrefix(writing);
  await waitFor(() => writing.evaluate(overlay), 'suggestion in previously open tab after native approval');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(inputValue), 'thermodynamics');
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(inputValue), 'therm');

  await options.send('Page.bringToFront');
  const disable = `[...document.querySelectorAll('.site')].find(row => row.querySelector('strong')?.textContent === ${JSON.stringify(origin)})?.querySelector('button')`;
  await waitFor(() => options.evaluate(`(${disable})?.textContent === 'Disable'`), 'Disable for the granted origin');
  await options.evaluate(`(${disable}).click()`);
  await waitFor(async () => !(await permissions()).origins?.length && !(await registrations()).length, 'browser revocation and unregistration');
  await writing.send('Page.bringToFront');
  await typePrefix(writing);
  await delay(250);
  assert.equal(await writing.evaluate(overlay), false);
  console.log(version + ' passed native exact-origin approval, open-tab completion and Undo, and revocation.');
}

async function verifyLifecycle(browser, worker) {
  const tabs = await Promise.all(['/first', '/second'].map(path => openTarget(browser, origin + path)));
  for (const tab of tabs) {
    await tab.send('Runtime.enable');
    await waitFor(() => tab.evaluate('document.readyState === "complete" && Boolean(document.querySelector("input[type=text]"))'), 'fixture load');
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
  for (const count of [1, 2, 3]) {
    await setStorage(worker, { 'setting:v1:minimumPrefixLength': count });
    await delay(250);
    await typePrefix(tabs[0], 'tem'.slice(0, count - 1));
    await delay(250);
    assert.equal(await tabs[0].evaluate(overlay), false, 'completion stays hidden below the configured threshold');
    await typeText(tabs[0], 'tem'[count - 1]);
    await waitFor(() => tabs[0].evaluate(overlay), 'website completion at ' + count + ' typed letters');
    if (count === 2) {
      await press(tabs[0], ']', 'BracketRight', 221, undefined, 1);
      await press(tabs[0], 'Tab', 'Tab', 9);
      assert.equal(await tabs[0].evaluate(inputValue), 'team');
      await press(tabs[0], 'z', 'KeyZ', 90, undefined, 2);
      assert.equal(await tabs[0].evaluate(inputValue), 'te');
    }
  }
  await typePrefix(tabs[0], 'ter');
  await waitFor(() => tabs[0].evaluate(overlay), 'frequency-ranked three-letter completion');
  await press(tabs[0], 'Tab', 'Tab', 9);
  assert.equal(await tabs[0].evaluate(inputValue), 'term');
  await press(tabs[0], 'z', 'KeyZ', 90, undefined, 2);
  await typePrefix(tabs[0], 'ter');
  await waitFor(() => tabs[0].evaluate(overlay), 'three-letter editorial alternative');
  await press(tabs[0], '[', 'BracketLeft', 219, undefined, 1);
  await press(tabs[0], 'Tab', 'Tab', 9);
  assert.equal(await tabs[0].evaluate(inputValue), 'terminal');
  await press(tabs[0], 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await tabs[0].evaluate(inputValue), 'ter');
  await typePrefix(tabs[0], '');
  await tabs[0].send('Input.insertText', { text: 'In 2026 I don’t know but I ate an ' });
  await typeText(tabs[0], 'app');
  await waitFor(() => tabs[0].evaluate(overlay), 'contextual completion after a contraction');
  await press(tabs[0], 'Tab', 'Tab', 9);
  assert.equal(await tabs[0].evaluate(inputValue), 'In 2026 I don’t know but I ate an apple');
  await press(tabs[0], 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await tabs[0].evaluate(inputValue), 'In 2026 I don’t know but I ate an app');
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
  await setStorage(worker, {
    ['site:v1:' + origin]: { enabled: true },
    'setting:v1:persistentLearning': true,
  });
  await waitFor(async () => (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).length === 1, 'writing site registration');
  const writing = await openTarget(browser, origin + '/writing');
  await waitFor(() => writing.evaluate('document.readyState === "complete"'), 'writing fixture');
  await delay(950);
  await typePrefix(writing);
  await waitFor(() => writing.evaluate(overlay), 'writing controller readiness');
  await press(writing, 'End', 'End', 35);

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
  const shortDraft = 'sample\n'.repeat(12) + 'ther';
  const longDraft = 'A sample paragraph that should wrap in this narrow textarea.\n'.repeat(240) + 'ther';
  for (const [lineHeight, text] of [['24px', shortDraft], ['normal', shortDraft], ['normal', longDraft]]) {
    const setup = `(() => {
      const field = ${textArea};
      field.style.lineHeight = ${JSON.stringify(lineHeight)};
      field.value = ${JSON.stringify(text)};
      field.scrollIntoView({ block: 'center' });
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollTop = field.scrollHeight;
      return field.scrollTop > 0;
    })()`;
    assert.equal(await writing.evaluate(setup), true);
    await press(writing, 'm', 'KeyM', 77, 'm');
    await waitFor(() => writing.evaluate(overlay), `completion in a scrolled textarea with line-height ${lineHeight} and ${text.length} characters`);
    await press(writing, 'Tab', 'Tab', 9);
    assert.equal(await writing.evaluate(textArea + '.value'), text + 'modynamics');
    await press(writing, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await writing.evaluate(textArea + '.value'), text + 'm');
  }

  const wrappedText = 'café sample sample sample ther';
  await writing.evaluate(`(() => {
    const field = ${textArea};
    field.style.width = '230px';
    field.style.whiteSpace = 'pre-wrap';
    field.style.overflowWrap = 'break-word';
    field.value = ${JSON.stringify(wrappedText)};
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollTop = 0;
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await waitFor(() => writing.evaluate(overlay), 'completion on a wrapped textarea line');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(textArea + '.value'), wrappedText + 'modynamics');
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(textArea + '.value'), wrappedText + 'm');
  assert.equal(await writing.evaluate('document.querySelector("html > span[aria-hidden=true]") === null'), true);
  await writing.evaluate(`(() => {
    const field = ${textArea};
    field.style.width = '110px';
    field.value = 'sample sample ther';
    field.setSelectionRange(field.value.length, field.value.length);
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await delay(180);
  assert.equal(await writing.evaluate(overlay), false, 'A suffix that would wrap must stay hidden.');

  const following = '\nThe next paragraph stays unchanged.';
  await writing.evaluate(`(() => {
    const field = ${textArea};
    field.style.width = '230px';
    field.value = ${JSON.stringify(wrappedText + following)};
    field.setSelectionRange(${wrappedText.length}, ${wrappedText.length});
    field.scrollTop = 0;
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await waitFor(() => writing.evaluate(overlay), 'completion before an existing paragraph');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(textArea + '.value'), wrappedText + 'modynamics' + following);
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(textArea + '.value'), wrappedText + 'm' + following);

  await writing.evaluate(`(() => {
    const field = ${textArea};
    field.value = 'sample sample sample שלום sample ther';
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollTop = 0;
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await delay(180);
  assert.equal(await writing.evaluate(overlay), false, 'Mixed-direction text is outside the wrapped mirror contract.');

  await writing.evaluate(`(() => {
    const field = document.querySelector('input[type=text]');
    field.value = 'ther next words stay unchanged';
    field.scrollIntoView({ block: 'center' });
    field.focus();
    field.setSelectionRange(4, 4);
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await waitFor(() => writing.evaluate(overlay), 'completion before existing words on the same line');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(inputValue), 'thermodynamics next words stay unchanged');
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(inputValue), 'therm next words stay unchanged');

  for (const tag of ['input[type=text]', 'textarea']) {
    const field = `document.querySelector(${JSON.stringify(tag)})`;
    await writing.evaluate(`(() => {
      const editor = ${field};
      editor.value = 'ther. Next sentence';
      editor.scrollIntoView({ block: 'center' });
      editor.focus();
      editor.setSelectionRange(4, 4);
      editor.scrollTop = 0;
    })()`);
    await press(writing, 'm', 'KeyM', 77, 'm');
    await waitFor(() => writing.evaluate(overlay), 'completion before sentence punctuation in ' + tag);
    await press(writing, 'Tab', 'Tab', 9);
    assert.equal(await writing.evaluate(field + '.value'), 'thermodynamics. Next sentence');
    await press(writing, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await writing.evaluate(field + '.value'), 'therm. Next sentence');
  }

  await writing.evaluate(`(() => {
    for (const tag of ['h2', 'blockquote']) {
      const editor = document.createElement(tag);
      editor.contentEditable = 'true';
      editor.innerHTML = '<b>ther</b><i>m</i>';
      document.body.append(editor);
    }
  })()`);
  for (const selector of ['[aria-label=Draft]', 'section[role=textbox]', 'h2[contenteditable]', 'blockquote[contenteditable]']) {
    const editor = `document.querySelector(${JSON.stringify(selector)})`;
    await writing.evaluate(`(() => {
      const rich = ${editor};
      rich.scrollIntoView({ block: 'center' });
      rich.focus();
      const node = rich.querySelector('i').firstChild;
      getSelection().collapse(node, node.length);
    })()`);
    await press(writing, 'o', 'KeyO', 79, 'o');
    await waitFor(() => writing.evaluate(overlay), 'formatted editor completion');
    const original = await writing.evaluate(editor + '.innerHTML');
    await press(writing, 'Tab', 'Tab', 9);
    assert.equal(await writing.evaluate(editor + '.querySelector("b").textContent'), 'ther');
    assert.equal(await writing.evaluate(editor + '.querySelector("i").textContent'), 'modynamics');
    await press(writing, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await writing.evaluate(editor + '.innerHTML'), original);
  }

  const structured = 'document.getElementById("structured-editor-fixture")';
  await writing.evaluate(`(() => {
    const editor = document.createElement('div');
    editor.id = 'structured-editor-fixture';
    editor.contentEditable = 'true';
    editor.innerHTML = '<h2>Title</h2><ol><li>Before</li><li><i>ther</i></li><li>After</li></ol><ul><li>Another list</li></ul><blockquote>Quoted text</blockquote>';
    document.body.prepend(editor);
    const target = editor.querySelector('i');
    target.scrollIntoView({ block: 'center' });
    editor.focus({ preventScroll: true });
    getSelection().collapse(target.firstChild, 4);
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await waitFor(() => writing.evaluate(overlay), 'completion in a formatted list item');
  const originalMarkup = await writing.evaluate(structured + '.innerHTML');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(structured + '.innerHTML'), originalMarkup.replace('<i>therm</i>', '<i>thermodynamics</i>'));
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(structured + '.innerHTML'), originalMarkup);
  await writing.evaluate(`(() => {
    const word = ${structured}.querySelector('i');
    word.textContent = 'ther';
    word.insertAdjacentHTML('afterend', '<b>. Next sentence</b>');
    getSelection().collapse(word.firstChild, 4);
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  await waitFor(() => writing.evaluate(overlay), 'completion before separately formatted punctuation');
  const originalSentence = await writing.evaluate(structured + '.innerHTML');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(structured + '.innerHTML'), originalSentence.replace('<i>therm</i>', '<i>thermodynamics</i>'));
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(structured + '.innerHTML'), originalSentence);

  const scrolledTitle = 'A long description for this small field '.repeat(3) + 'ther';
  await writing.evaluate(`(() => {
    const field = document.querySelector('input[type=text]');
    field.style.width = '165px';
    field.style.font = '16px monospace';
    field.value = ${JSON.stringify(scrolledTitle)};
    field.scrollIntoView({ block: 'center' });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollLeft = field.scrollWidth;
  })()`);
  await press(writing, 'm', 'KeyM', 77, 'm');
  assert.ok(await writing.evaluate("document.querySelector('input[type=text]').scrollLeft > 0"));
  await waitFor(() => writing.evaluate(overlay), 'completion in a horizontally scrolled single-line input');
  await press(writing, 'Tab', 'Tab', 9);
  assert.equal(await writing.evaluate(inputValue), scrolledTitle + 'modynamics');
  await press(writing, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await writing.evaluate(inputValue), scrolledTitle + 'm');
  await writing.evaluate(`document.querySelector('input[type=text]').style.webkitTextSecurity = 'disc'`);
  await typePrefix(writing);
  await delay(180);
  assert.equal(await writing.evaluate(overlay), false, 'A CSS-masked field must remain excluded.');

  await writing.evaluate(`(() => {
    const host = document.createElement('div');
    host.id = 'shadow-editor-fixture';
    const root = host.attachShadow({ mode: 'open' });
    for (const tag of ['input', 'textarea']) {
      const field = document.createElement(tag);
      field.style.cssText = 'display:block;width:400px;font:16px/22px monospace;padding:8px';
      root.append(field);
    }
    document.body.prepend(host);
  })()`);
  for (const tag of ['input', 'textarea']) {
    const field = `document.getElementById('shadow-editor-fixture').shadowRoot.querySelector('${tag}')`;
    await writing.evaluate(`${field}.scrollIntoView({ block: 'center' }); ${field}.focus()`);
    await typeText(writing, 'therm');
    await waitFor(() => writing.evaluate(overlay), 'completion in an open shadow root ' + tag);
    await press(writing, 'Tab', 'Tab', 9);
    assert.equal(await writing.evaluate(field + '.value'), 'thermodynamics');
    await press(writing, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await writing.evaluate(field + '.value'), 'therm');
  }
}

async function verifySameOriginFrames(browser, worker) {
  const key = 'site:v1:' + origin;
  await setStorage(worker, { [key]: { enabled: true }, 'setting:v1:persistentLearning': true });
  await waitFor(async () => (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).some(script => script.allFrames), 'frame registration');
  const tab = await openTarget(browser, origin + '/frame-parent');
  await tab.send('Page.bringToFront');
  await waitFor(() => tab.evaluate('location.pathname === "/frame-parent" && Boolean(document.querySelector("input"))'), 'frame parent');
  const iframe = 'document.getElementById("embedded-draft")';
  await tab.evaluate(`(() => {
    const frame = document.createElement('iframe');
    frame.id = 'embedded-draft';
    frame.style.cssText = 'display:block;width:720px;height:360px;border:0';
    frame.src = ${JSON.stringify(origin + '/frame-editor')};
    document.body.prepend(frame);
  })()`);
  const child = `${iframe}.contentDocument`;
  const field = `${child}.querySelector('input[type=text]')`;
  const childOverlay = `Boolean(${child}.querySelector('html > div[aria-hidden=true]'))`;
  await waitFor(() => tab.evaluate(`Boolean(${field})`), 'frame editor');
  await delay(500);
  await tab.evaluate(`${field}.focus()`);
  await typeText(tab, 'therm');
  await waitFor(() => tab.evaluate(childOverlay), 'same-origin native field completion');
  assert.equal(await tab.evaluate(overlay), false);
  await press(tab, 'Tab', 'Tab', 9);
  assert.equal(await tab.evaluate(`${field}.value`), 'thermodynamics');
  await press(tab, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await tab.evaluate(`${field}.value`), 'therm');

  const rich = `${child}.querySelector('[aria-label=Draft]')`;
  await tab.evaluate(`(() => {
    const editor = ${rich};
    editor.scrollIntoView({ block: 'center' });
    editor.focus();
    const node = editor.querySelector('i').firstChild;
    ${iframe}.contentWindow.getSelection().collapse(node, node.length);
  })()`);
  await press(tab, 'o', 'KeyO', 79, 'o');
  await waitFor(() => tab.evaluate(childOverlay), 'same-origin formatted field completion');
  assert.equal(await tab.evaluate(overlay), false);
  const original = await tab.evaluate(rich + '.innerHTML');
  assert.match(original, /<i>mo<\/i>/);
  await press(tab, 'Tab', 'Tab', 9);
  assert.equal(await tab.evaluate(rich + '.innerHTML'), original.replace('<i>mo</i>', '<i>modynamics</i>'));
  await press(tab, 'z', 'KeyZ', 90, undefined, 2);
  assert.equal(await tab.evaluate(rich + '.innerHTML'), original);
  assert.equal(await worker.evaluate('chrome.storage.local.get("personalization:v1").then(data => data["personalization:v1"])'), undefined);

  await tab.evaluate(`${iframe}.style.opacity = '0'; ${field}.value = ''; ${field}.focus()`);
  await typeText(tab, 'therm');
  await delay(180);
  assert.equal(await tab.evaluate(childOverlay), false, 'Hidden frame must not show suggestions.');
  await tab.evaluate(`${iframe}.style.opacity = '1'; ${field}.value = ''; ${field}.focus()`);
  await typeText(tab, 'therm');
  await waitFor(() => tab.evaluate(childOverlay), 'suggestion after restoring frame visibility');
  await setStorage(worker, { [key]: { enabled: true, paused: true } });
  await waitFor(async () => !await tab.evaluate(childOverlay), 'clear frame overlay when paused');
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
  const optionsTarget = (await targets()).find(target => target.url === urls[1]);
  const options = await attach(browser, optionsTarget.targetId);
  await options.send('Page.bringToFront');
  await waitFor(() => options.evaluate('Boolean(document.getElementById("settings-tab-predictions"))'), 'Predictions tab');
  await options.evaluate('document.getElementById("settings-tab-predictions").click()');
  const input = 'document.getElementById("next-word-practice")';
  const minimum = 'document.querySelector("select[name=prefix]")';
  const demo = 'document.getElementById("demo-prefix")';
  await waitFor(() => options.evaluate(`Boolean(${minimum} && ${demo})`), 'letter threshold settings and practice input');
  assert.deepEqual(await options.evaluate(`Array.from(${minimum}.options, option => option.value)`), ['1', '2', '3']);
  assert.equal(await options.evaluate(`${minimum}.value`), '3');
  for (const count of [1, 2, 3]) {
    await options.evaluate(`${minimum}.value = '${count}'; ${minimum}.form.requestSubmit()`);
    await waitFor(() => worker.evaluate('chrome.storage.local.get("setting:v1:minimumPrefixLength").then(values => values["setting:v1:minimumPrefixLength"] === ' + count + ')'),
      'saved letter threshold ' + count);
    await delay(200);
    await options.evaluate(`${demo}.focus(); ${demo}.select()`);
    await press(options, 'Backspace', 'Backspace', 8);
    for (const [index, letter] of [...'tem'.slice(0, count)].entries()) {
      await typeText(options, letter);
      if (index + 1 < count) {
        await delay(250);
        assert.equal(await options.evaluate('Boolean(document.querySelector(".inline-ghost"))'), false);
      }
    }
    await waitFor(() => options.evaluate('Boolean(document.querySelector(".inline-ghost"))'), 'completion at ' + count + ' typed letters');
  }
  const panel = 'document.getElementById("next-word-practice-panel")';
  assert.equal(await options.evaluate(`Boolean(${input})`), false);
  assert.equal(await options.evaluate('performance.getEntriesByType("resource").some(entry => entry.name.includes("/assets/NextWordPractice-"))'), false);
  await options.evaluate(`${panel}.querySelector('summary').click()`);
  await waitFor(() => options.evaluate(`Boolean(${input})`), 'next-word practice panel');
  const replace = async text => {
    await options.evaluate(`${input}.focus(); ${input}.select()`);
    await press(options, 'Backspace', 'Backspace', 8);
    await options.send('Input.insertText', { text });
  };
  await replace('there are a lot ');
  await waitFor(() => options.evaluate(`${panel}.querySelector('[role=status]').textContent.includes('Corpus suggestion of')`), 'next word before typing any of its letters');
  await replace('It is ');
  await waitFor(() => options.evaluate(`${panel}.querySelector('[role=status]').textContent.includes('Exploratory guesses a,')`), 'clause-start next-word ranking');
  await options.evaluate(`${panel}.querySelector('input[type=checkbox]').click()`);
  for (let index = 0; index < 10; index++) {
    await replace('draft review tomorrow ');
    await options.evaluate(`${panel}.querySelector('button').click()`);
  }
  await replace('draft review ');
  await waitFor(() => options.evaluate(`${panel}.querySelector('[role=status]').textContent.includes('Practice suggestion tomorrow')`), 'practice session learned the repeated example');
  await replace('draft review today ');
  await options.evaluate(`${panel}.querySelector('button').click()`);
  await replace('draft review ');
  assert.equal(await options.evaluate(`${panel}.querySelector('[role=status]').textContent.includes('Practice suggestion')`), false);
  for (let index = 1; index < 8; index++) {
    await replace('draft review today ');
    await options.evaluate(`${panel}.querySelector('button').click()`);
  }
  await replace('draft review ');
  await waitFor(() => options.evaluate(`${panel}.querySelector('[role=status]').textContent.includes('Practice suggestion today')`), 'practice session adapts to the newer examples');
  await options.evaluate(`${panel}.querySelector('input[type=checkbox]').click()`);
  assert.equal(await options.evaluate(`${panel}.querySelector('[role=status]').textContent.includes('Practice suggestion')`), false);
  assert.equal(await worker.evaluate('chrome.storage.local.get("personalization:v1").then(data => data["personalization:v1"])'), undefined);
}

const executable = process.argv[2];
const liveWordCounter = process.argv[3] === '--wordcounter';
const liveRichText = process.argv[3] === '--rich-sandbox';
const liveWritebox = process.argv[3] === '--writebox';
const nextWordPreview = process.argv[3] === '--next-word';
const nativeConsent = process.argv[3] === '--native-consent';
const accessRequest = process.argv[3] === '--access-request';
const frameEditors = ['--plain-frames', '--same-origin-frames'].includes(process.argv[3]);
const docsScreenReader = process.argv[3] === '--docs-screen-reader';
const docsInsertion = process.argv[3] === '--docs-insertion';
const docsContinuous = process.argv[3] === '--docs-continuous';
const docsAutoReload = process.argv[3] === '--docs-auto-reload';
const docsPunctuation = process.argv[3] === '--docs-punctuation';
const docsLayout = process.argv[3] === '--docs-layout';
const docsZoom = process.argv[3] === '--docs-zoom';
const docsMixed = process.argv[3] === '--docs-mixed';
const docsAuto = process.argv[3] === '--docs-auto' || docsAutoReload || docsPunctuation || docsLayout || docsMixed || docsZoom;
const docsAdapter = process.argv[3] === '--docs-adapter' || docsContinuous || docsAuto;
const docsProbe = process.argv[3] === '--docs-probe' || docsScreenReader || docsInsertion || docsAdapter;
if (process.argv[3] && !liveWordCounter && !liveRichText && !liveWritebox && !nextWordPreview && !nativeConsent && !docsProbe && !accessRequest && !frameEditors) throw new Error('Unknown browser fixture mode.');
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
  const wordCounter = 'https://wordcounter.net';
  const richSandbox = 'https://edg2s.github.io';
  const writebox = 'https://write-box.appspot.com';
  const cases = nativeConsent ? [['native-consent', null, verifyNativeConsent]]
    : nextWordPreview ? [['next-word', null, async (browser, worker, version) => {
    await verifySettingsTab(browser, worker);
    console.log(version + ' passed offline next-word practice and session-only learning.');
  }]] : liveWritebox ? [['writebox', writebox, async (browser, worker, version) => {
    await setStorage(worker, { ['site:v1:' + writebox]: { enabled: true } });
    await waitFor(async () => (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).length === 1, 'Writebox registration');
    const tab = await openTarget(browser, writebox);
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.bringToFront');
    await tab.send('Runtime.enable');
    await waitFor(() => tab.isolatedContext(), 'Writebox content script', 20000);
    await waitFor(() => tab.evaluate('document.readyState === "complete"'), 'Writebox page ready', 20000);
    await delay(800);
    for (const [mode, selector] of [['Text', '.tiptap-plain-editor'], ['Visual', '.tiptap-editor']]) {
      const editor = 'document.querySelector(' + JSON.stringify(selector) + ')';
      if (!await tab.evaluate(`Boolean(${editor}?.getClientRects().length)`)) {
        const control = await tab.evaluate(`(() => {
          const item = [...document.querySelectorAll('[title], [role=tab], [role=radio], button, [aria-label]')].find(node =>
            [node.title, node.getAttribute('aria-label'), node.textContent.trim()].some(label =>
              [${JSON.stringify(mode)}, ${JSON.stringify(mode + ' Edit')}].includes(label)) && node.getClientRects().length);
          if (!item) return null;
          const rect = item.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        })()`);
        assert.ok(control, 'Expected visible ' + mode + ' control');
        await tab.send('Input.dispatchMouseEvent', { ...control, type: 'mousePressed', button: 'left', clickCount: 1 });
        await tab.send('Input.dispatchMouseEvent', { ...control, type: 'mouseReleased', button: 'left', clickCount: 1 });
      }
      await waitFor(() => tab.evaluate(`Boolean(${editor}?.getClientRects().length)`), mode + ' editor visible');
      await tab.evaluate(`${editor}.focus()`);
      await typeText(tab, 'tem');
      assert.equal(await tab.evaluate(editor + '.textContent'), 'tem');
      await waitFor(() => tab.evaluate(overlay), mode + ' Writebox suggestion');
      await press(tab, 'Tab', 'Tab', 9);
      assert.match(await tab.evaluate(editor + '.textContent'), /^tem\p{L}+$/u);
      await press(tab, 'z', 'KeyZ', 90, undefined, 2);
      assert.equal(await tab.evaluate(editor + '.textContent'), 'tem');
      for (let count = 0; count < 3; count++) await press(tab, 'Backspace', 'Backspace', 8);
      assert.equal(await tab.evaluate(editor + '.textContent'), '');
      console.log(version + ' passed Writebox ' + mode + ' completion and native Undo.');
    }
  }]] : frameEditors ? [['same-origin-frames', origin, async (browser, worker, version) => {
    await verifySameOriginFrames(browser, worker);
    console.log(version + ' passed same-origin frame completion, Undo, hidden-field exclusion and pause cleanup.');
  }]] : accessRequest ? [['access-request', null, async (browser, worker, version) => {
    const tab = await openTarget(browser, origin + '/access-request');
    await tab.send('Page.bringToFront');
    await waitFor(() => tab.evaluate('document.querySelector("input") !== null'), 'site request fixture');
    const supported = await worker.evaluate('typeof chrome.permissions.addHostAccessRequest === "function" && typeof chrome.permissions.removeHostAccessRequest === "function"');
    const pending = () => worker.evaluate('chrome.storage.session.get("site-requests:v1:active").then(data => data["site-requests:v1:active"])');
    assert.equal(await pending(), undefined);
    await setStorage(worker, { 'site-requests:v1:enabled': true });
    if (supported) {
      const offered = () => worker.evaluate('chrome.storage.session.get("site-requests:v1:offered").then(data => data["site-requests:v1:offered"])');
      await waitFor(async () => (await offered())?.includes(origin), 'Chrome host-access request');
      assert.equal((await pending()).origin, origin);
    } else {
      await delay(200);
      assert.equal(await pending(), undefined);
    }
    assert.deepEqual((await worker.evaluate('chrome.permissions.getAll()')).origins ?? [], []);
    await typePrefix(tab);
    await delay(150);
    assert.equal(await tab.evaluate(overlay), false);
    await setStorage(worker, { 'site-requests:v1:enabled': false });
    await waitFor(async () => !await pending(), 'site request cancellation');
    console.log(version + (supported ? ' registered and canceled a browser-native access request without granting it.' : ' lacks the automatic request API and kept manual authorization.'));
  }]] : docsProbe ? [['docs', docsAdapter ? 'https://docs.google.com' : null, async (browser, worker, version) => {
    const address = new URL(process.env.LAZYWORDS_DEV_DOC);
    assert.equal(address.origin, 'https://docs.google.com');
    assert.match(address.pathname, /^\/document\/d\/[A-Za-z0-9_-]+\/edit$/);
    const tab = await openTarget(browser, 'about:blank');
    await tab.send('Page.bringToFront');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 960, deviceScaleFactor: 1, mobile: false });
    const navigation = await tab.send('Page.navigate', { url: address.href });
    assert.equal(navigation.errorText, undefined, 'Google Docs navigation failed.');
    await waitFor(() => tab.evaluate('location.protocol === "https:" && document.readyState === "complete"'), 'Google Docs navigation', 20000);
    await waitFor(() => tab.evaluate('document.querySelectorAll(\'[role="treeitem"]\').length >= 6'), 'Google Docs tab list', 20000);
    const state = await tab.evaluate(`(() => {
      const items = [...document.querySelectorAll('[role="treeitem"], [role="tab"], [aria-label="Tab 6"], [title="Tab 6"]')];
      const matches = items.filter(item => item.getAttribute('aria-label') === 'Tab 6' || item.getAttribute('title') === 'Tab 6' || item.textContent.trim() === 'Tab 6');
      return { editorOrigin: location.origin === 'https://docs.google.com', signedInRedirect: location.origin === 'https://accounts.google.com',
        treeItems: items.length, targetTab: matches.map(item => [item.tagName, item.getAttribute('role'), item.getAttribute('aria-selected'), item.getAttribute('aria-current')]),
        tabListControl: Boolean(document.querySelector('[aria-label="Show tabs & outlines"], [aria-label="Show document tabs"]')) };
    })()`);
    console.log(version, state);
    assert.equal(state.editorOrigin, true);
    assert.equal(state.targetTab.length, 1, 'Expected exactly one Tab 6 tree item.');
    const selected = await tab.evaluate(`(() => {
      const item = [...document.querySelectorAll('[role="treeitem"]')].find(item => item.getAttribute('aria-label') === 'Tab 6' || item.getAttribute('title') === 'Tab 6' || item.textContent.trim() === 'Tab 6');
      if (!item) return false;
      item.click();
      return true;
    })()`);
    assert.equal(selected, true);
    await waitFor(() => tab.evaluate('new URL(location.href).searchParams.has("tab")'), 'Tab 6 navigation');
    const editor = await tab.evaluate(`(() => {
      const rows = [...document.querySelectorAll('[role="treeitem"]')];
      const item = rows.find(item => item.getAttribute('aria-label') === 'Tab 6' || item.getAttribute('title') === 'Tab 6' || item.textContent.trim() === 'Tab 6');
      const controls = [...document.querySelectorAll('input,textarea,[contenteditable]')];
      return { targetExists: Boolean(item), targetState: item ? [item.className, item.getAttribute('aria-selected'), item.getAttribute('aria-current')] : [],
        otherTabActive: rows.some(row => row !== item && (row.getAttribute('aria-selected') === 'true' || row.getAttribute('aria-current') === 'true')),
        visibleCanvases: [...document.querySelectorAll('canvas')].filter(canvas => canvas.getBoundingClientRect().width > 0).length,
        editableControls: controls.filter(control => control.isContentEditable || control instanceof HTMLTextAreaElement).length,
        editToolbar: Boolean(document.querySelector('[aria-label="Editing"], [title="Editing"]')),
        inputFrames: [...document.querySelectorAll('iframe')].filter(frame => frame.classList.contains('docs-texteventtarget-iframe')).map(frame => {
          const box = frame.getBoundingClientRect();
          return { width: box.width, height: box.height, visible: getComputedStyle(frame).visibility === 'visible',
            hasEditable: Boolean(frame.contentDocument?.querySelector('[contenteditable="true"]')) };
        }) };
    })()`);
    console.log(editor);
    assert.equal(editor.targetState[1], 'true', 'Tab 6 must be the selected document tab.');
    assert.equal(editor.otherTabActive, false);
    if (docsZoom) {
      const currentAddress = await tab.evaluate('location.href');
      const zoom = await worker.evaluate(`(async () => {
        const matches = (await chrome.tabs.query({})).filter(tab => tab.url === ${JSON.stringify(currentAddress)});
        if (matches.length !== 1) return null;
        await chrome.tabs.setZoom(matches[0].id, 1.25);
        return chrome.tabs.getZoom(matches[0].id);
      })()`);
      assert.equal(zoom, 1.25, 'Expected the browser tab to use 125% zoom.');
    }
    const point = await waitFor(() => tab.evaluate(`(() => {
      for (const canvas of document.querySelectorAll('canvas')) {
        const box = canvas.getBoundingClientRect();
        const left = Math.max(0, box.left), top = Math.max(0, box.top);
        const width = Math.min(innerWidth, box.right) - left, height = Math.min(innerHeight, box.bottom) - top;
        if (width < 200 || height < 200) continue;
        const x = Math.round(left + width / 3), y = Math.round(top + height / 3);
        if (document.elementFromPoint(x, y)?.closest('.kix-appview-editor')) return { x, y };
      }
      return null;
    })()`), 'visible Tab 6 editor surface');
    assert.ok(point, 'No visible Tab 6 canvas point.');
    await tab.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
    await tab.send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
    const readCaretMetadata = `(() => {
      const item = document.querySelector('[role="treeitem"][aria-selected="true"]');
      const frame = document.querySelector('iframe.docs-texteventtarget-iframe');
      const selection = frame?.contentDocument?.getSelection();
      const caretNodes = [...document.querySelectorAll('.kix-cursor-caret')].filter(node => node.getBoundingClientRect().height > 0);
      const localCarets = caretNodes.length > 1 ? caretNodes.filter(node => getComputedStyle(node).borderColor === 'rgb(0, 0, 0)') : caretNodes;
      const caret = localCarets.length === 1 ? localCarets[0] : undefined;
      const undo = document.querySelector('#undo, [role="button"][aria-label^="Undo"], [role="button"][data-tooltip^="Undo"]');
      const menuItems = [...document.querySelectorAll('#docs-menubar [role="menuitem"]')];
      const menu = menuItems.find(item => item.textContent.trim() === 'Accessibility');
      return { selectedTab6: Boolean(item && (item.getAttribute('aria-label') === 'Tab 6' || item.textContent.trim() === 'Tab 6')),
        accessibilityMenuVisible: Boolean(menu?.getClientRects().length),
        toolsMenuVisible: menuItems.some(item => item.textContent.trim() === 'Tools' && item.getClientRects().length),
        viewerIndicator: [...document.querySelectorAll('button, [role="button"]')].some(control => /^(View only|Request edit access)$/.test((control.getAttribute('aria-label') || control.textContent).trim()) && control.getClientRects().length),
        inputFrameFocused: Boolean(frame && document.activeElement === frame), frameSelectionCollapsed: selection?.isCollapsed,
        frameSelectionHasTextAnchor: selection?.anchorNode?.nodeType === Node.TEXT_NODE,
        overlayCaretVisible: Boolean(caret), caretX: caret?.getBoundingClientRect().left, caretY: caret?.getBoundingClientRect().top,
        caretHeight: caret?.getBoundingClientRect().height,
        writableBridge: frame?.contentDocument?.activeElement?.isContentEditable === true,
        undoControl: undo ? { ariaDisabled: undo.getAttribute('aria-disabled'), disabled: undo.hasAttribute('disabled'),
          visible: Boolean(undo.getClientRects().length), disabledClass: [...undo.classList].some(name => name.endsWith('-disabled')) } : null };
    })()`;
    const baseline = await tab.evaluate(readCaretMetadata);
    console.log({ baseline });
    if (docsAdapter) {
      assert.ok(baseline.selectedTab6 && baseline.inputFrameFocused && baseline.writableBridge);
      const prepareAutomaticCaret = async editorPoint => {
        await enableDocsBraille(tab, editorPoint);
        // Navigate to the end before activating the extension, only to prepare scratch space.
        await press(tab, 'End', 'End', 35, undefined, 2);
        await delay(250);
        const initialCaret = await tab.evaluate(readCaretMetadata);
        assert.ok(initialCaret.selectedTab6 && initialCaret.inputFrameFocused);
        if (!initialCaret.frameSelectionHasTextAnchor) {
          const moved = state => state.selectedTab6 && state.inputFrameFocused && state.overlayCaretVisible
            && (state.caretX !== initialCaret.caretX || state.caretY !== initialCaret.caretY);
          assert.ok(initialCaret.overlayCaretVisible, 'Scratch caret required before preflight typing.');
          try {
            await typeText(tab, 'x');
            await waitFor(async () => {
              const state = await tab.evaluate(readCaretMetadata);
              return moved(state) && state.frameSelectionHasTextAnchor;
            }, 'Braille text caret after typing in the scratch editor');
          } finally {
            if (moved(await tab.evaluate(readCaretMetadata))) {
              await press(tab, 'z', 'KeyZ', 90, undefined, 2);
              await waitFor(async () => {
                const state = await tab.evaluate(readCaretMetadata);
                return state.selectedTab6 && state.inputFrameFocused
                  && state.caretX === initialCaret.caretX && state.caretY === initialCaret.caretY;
              }, 'Undo restored the original Docs scratch caret');
            }
          }
        }
        return initialCaret;
      };
      let automaticInitial = docsAuto ? await prepareAutomaticCaret(point) : null;
      const currentAddress = new URL(await tab.evaluate('location.href'));
      assert.equal(currentAddress.origin, address.origin);
      assert.ok(currentAddress.pathname.includes(`/d/${address.pathname.split('/')[3]}/edit`));
      await tab.send('Runtime.enable');
      const { frameTree: { frame: { id: topFrameId } } } = await tab.send('Page.getFrameTree');
      assert.equal(tab.isolatedContext(topFrameId), undefined, 'Docs preview starts off.');
      await setStorage(worker, { 'docs-preview:v1:enabled': true, 'site:v1:https://docs.google.com': { enabled: true, paused: false } });
      try {
        await waitFor(async () => {
          const contextId = tab.isolatedContext(topFrameId);
          return contextId && await tab.evaluate('window === top && typeof globalThis.__lazywordsStart === "function"', contextId);
        }, 'installed Docs controller');
      } catch (error) {
        const contextId = tab.isolatedContext(topFrameId);
        console.error({ registered: (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).length,
          context: contextId && await tab.evaluate('({ topFrame: window === top, runtime: Boolean(chrome.runtime?.id), controller: typeof globalThis.__lazywordsStart })', contextId).catch(() => null) });
        throw error;
      }
      if (docsContinuous || docsAutoReload) {
        const previousContext = tab.isolatedContext(topFrameId);
        const { frameTree: { frame: beforeReload } } = await tab.send('Page.getFrameTree');
        await tab.send('Page.reload');
        await waitFor(async () => {
          const current = await tab.send('Page.getFrameTree').catch(() => null);
          const frame = current?.frameTree.frame;
          if (!frame || frame.loaderId === beforeReload.loaderId) return false;
          const contextId = tab.isolatedContext(frame.id);
          return contextId && tab.evaluate('window === top && typeof globalThis.__lazywordsStart === "function"', contextId).catch(() => false);
        }, 'Docs preview on reload', 20000).catch(async error => {
          const [page, registrations, targets] = await Promise.allSettled([
            tab.send('Page.getFrameTree'),
            worker.evaluate('chrome.scripting.getRegisteredContentScripts().then(entries => entries.length)'),
            tab.send('Page.getNavigationHistory'),
          ]);
          console.error({
            reloaded: page.status === 'fulfilled' ? page.value.frameTree.frame.loaderId !== beforeReload.loaderId : null,
            registrationCount: registrations.status === 'fulfilled' ? registrations.value : null,
            navigationEntries: targets.status === 'fulfilled' ? targets.value.entries.length : null,
            previousContext,
            currentContext: tab.isolatedContext() ?? null,
          });
          throw error;
        });
        await waitFor(async () => (await tab.evaluate(readCaretMetadata)).selectedTab6, 'scratch Tab 6 after reload', 15000);
        const focusPoint = automaticInitial ? { x: automaticInitial.caretX + 35, y: automaticInitial.caretY + automaticInitial.caretHeight / 2 } : point;
        await waitFor(() => tab.evaluate(`Boolean(document.elementFromPoint(${focusPoint.x}, ${focusPoint.y})?.closest('.kix-appview-editor'))`), 'scratch editor visible after reload');
        await tab.send('Input.dispatchMouseEvent', { ...focusPoint, type: 'mousePressed', button: 'left', clickCount: 1 });
        await tab.send('Input.dispatchMouseEvent', { ...focusPoint, type: 'mouseReleased', button: 'left', clickCount: 1 });
        await waitFor(async () => (await tab.evaluate(readCaretMetadata)).inputFrameFocused, 'Docs input focus after reload');
        if (automaticInitial) {
          const reopened = await tab.evaluate(readCaretMetadata);
          console.log({ settingsAfterReload: reopened.accessibilityMenuVisible, textCaretAfterReload: reopened.frameSelectionHasTextAnchor });
          if (!reopened.frameSelectionHasTextAnchor) {
            automaticInitial = await prepareAutomaticCaret(focusPoint);
            console.log('Re-established the Docs accessibility caret after reload.');
          } else {
            assert.ok(reopened.selectedTab6 && reopened.frameSelectionHasTextAnchor
              && reopened.caretX === automaticInitial.caretX && reopened.caretY === automaticInitial.caretY,
            'The accessible scratch caret must remain at the original position after a reload.');
          }
        }
      }
      await delay(350);
      if (process.env.LAZYWORDS_DOCS_BOLD === '1') await press(tab, 'b', 'KeyB', 66, undefined, 2);
      const initial = automaticInitial ?? await (async () => {
        await press(tab, 'End', 'End', 35, undefined, 2);
        await delay(250);
        return tab.evaluate(readCaretMetadata);
      })();
      const same = (a, b) => a.caretX === b.caretX && a.caretY === b.caretY;
      const capture = async (stage, end) => {
        if (process.env.LAZYWORDS_DOCS_CAPTURE !== '1') return;
        assert.ok(end.caretY === initial.caretY && end.caretX > initial.caretX, 'Expected one scratch line.');
        const clip = { x: initial.caretX + 1, y: initial.caretY, width: end.caretX - initial.caretX - 1, height: initial.caretHeight, scale: 2 };
        const { data } = await tab.send('Page.captureScreenshot', { clip, captureBeyondViewport: false });
        await writeFile(resolve(`.docs-scratch-${stage}.png`), Buffer.from(data, 'base64'));
      };
      try {
        if (docsAuto) {
          const boundary = (left, right) => tab.evaluate(`(() => {
            const frame = document.querySelector('iframe.docs-texteventtarget-iframe');
            const s = frame?.contentDocument?.getSelection();
            if (!(s?.isCollapsed && s.anchorNode?.nodeType === Node.TEXT_NODE)) return false;
            const anchor = s.anchorNode;
            const start = Math.max(0, s.anchorOffset - ${left.length});
            let actual = anchor.substringData(start, s.anchorOffset - start);
            let run = anchor.parentElement;
            if (${docsMixed} && run?.tagName === 'SPAN' && run.parentElement?.tagName === 'P') {
              for (let i = 0; actual.length < ${left.length} && i < 24; i++) {
                run = run.previousElementSibling;
                if (run?.tagName !== 'SPAN' || run.childNodes.length !== 1 || run.firstChild?.nodeType !== 3) break;
                const node = run.firstChild;
                const size = Math.min(node.length, ${left.length} - actual.length);
                actual = node.substringData(node.length - size, size) + actual;
              }
            }
            return actual === ${JSON.stringify(left)}
              && s.anchorNode.substringData(s.anchorOffset, ${right.length}) === ${JSON.stringify(right)};
          })()`);
          if (docsLayout || docsMixed || docsZoom) {
            const boldState = `document.querySelector('#boldButton, [role=button][aria-label^="Bold"]')?.getAttribute('aria-pressed')`;
            const before = await tab.evaluate(boldState);
            assert.ok(before === 'true' || before === 'false', 'Docs must expose the Bold control.');
            if (before === 'true') await press(tab, 'b', 'KeyB', 66, undefined, 2);
            await typeText(tab, ' sample'.repeat(27) + (docsMixed ? ' ther' : ' '));
            await press(tab, 'b', 'KeyB', 66, undefined, 2);
            await waitFor(async () => await tab.evaluate(boldState) === 'true', 'Docs bold formatting for the prefix');
            await typeText(tab, docsMixed ? 'm' : 'therm');
            const wrapped = await tab.evaluate(readCaretMetadata);
            assert.ok(wrapped.selectedTab6 && wrapped.inputFrameFocused && wrapped.caretY > initial.caretY,
              'The scratch word must be on a visually wrapped line.');
            await waitFor(() => tab.evaluate(overlay), 'automatic Docs suggestion for a wrapped bold prefix');
            if (docsZoom) {
              const { root } = await tab.send('DOM.getDocument', { depth: 0 });
              const { nodeId } = await tab.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'html > div[aria-hidden="true"]' });
              const { node } = await tab.send('DOM.describeNode', { nodeId, depth: 1, pierce: true });
              const { nodeIds: [shadow] } = await tab.send('DOM.pushNodesByBackendIdsToFrontend', {
                backendNodeIds: [node.shadowRoots[0].backendNodeId],
              });
              const panel = await tab.send('DOM.querySelector', { nodeId: shadow, selector: '.lw-flyout' });
              const { attributes } = await tab.send('DOM.getAttributes', panel);
              const style = attributes[attributes.indexOf('style') + 1];
              const left = Number(/left:\s*([\d.]+)px/.exec(style)?.[1]);
              const top = Number(/top:\s*([\d.]+)px/.exec(style)?.[1]);
              const width = Number(/width:\s*([\d.]+)px/.exec(style)?.[1]);
              const viewportWidth = await tab.evaluate('innerWidth');
              const expectedLeft = Math.max(8, Math.min(wrapped.caretX, viewportWidth - width - 8));
              assert.ok(Math.abs(top - (wrapped.caretY + wrapped.caretHeight + 4)) <= 1,
                'The flyout must appear immediately below the zoomed caret.');
              assert.ok(Math.abs(left - expectedLeft) <= 1, 'The flyout must align horizontally within the zoomed viewport.');
            }
            await press(tab, 'Tab', 'Tab', 9);
            await waitFor(() => boundary('thermodynamics', ''), 'exact suffix on a wrapped line');
            for (let index = 0; index < 'odynamics'.length; index++) {
              await press(tab, 'ArrowLeft', 'ArrowLeft', 37, undefined, 8);
            }
            await waitFor(async () => await tab.evaluate(boldState) === 'true', 'only the inserted suffix retains bold');
            await press(tab, 'ArrowRight', 'ArrowRight', 39);
            await press(tab, 'z', 'KeyZ', 90, undefined, 2);
            await waitFor(() => boundary('therm', ''), 'native Undo on the wrapped line');
            console.log(version + ' passed wrapped ' + (docsMixed ? 'mixed-format' : 'bold') + ' Docs completion, bold suffix retention and Undo' + (docsZoom ? ' at 125% browser zoom.' : '.'));
          } else {
            await typeText(tab, ' therm');
            await waitFor(() => tab.evaluate(overlay), 'automatic Docs suggestion at the end of a draft');
            await press(tab, 'Tab', 'Tab', 9);
            await waitFor(() => boundary('thermodynamics', ''), 'exact Docs suffix at the end of a draft');
            await press(tab, 'z', 'KeyZ', 90, undefined, 2);
            await waitFor(() => boundary('therm', ''), 'exact Docs Undo at the end of a draft');
            const trailing = docsPunctuation ? '. right' : ' right';
            await typeText(tab, ' th' + trailing);
            await press(tab, 'ArrowLeft', 'ArrowLeft', 37, undefined, 2);
            await press(tab, 'ArrowLeft', 'ArrowLeft', 37);
            if (docsPunctuation) await press(tab, 'ArrowLeft', 'ArrowLeft', 37);
            await waitFor(() => boundary('th', trailing), 'scratch boundary before following text');
            await typeText(tab, 'erm');
            await waitFor(() => tab.evaluate(overlay), 'automatic Docs suggestion without activation key');
            assert.equal(await boundary('therm', trailing), true);
          await capture('auto-prefix', await tab.evaluate(readCaretMetadata));
            await press(tab, 'Tab', 'Tab', 9);
            await waitFor(() => boundary('thermodynamics', trailing), 'exact Docs suffix with right-hand text preserved');
          await capture('auto-accepted', await tab.evaluate(readCaretMetadata));
            await press(tab, 'z', 'KeyZ', 90, undefined, 2);
            await waitFor(() => boundary('therm', trailing), 'exact Docs Undo with right-hand text preserved');
          await capture('auto-undone', await tab.evaluate(readCaretMetadata));
            await press(tab, 'ArrowLeft', 'ArrowLeft', 37);
            await typeText(tab, 'm');
            await waitFor(() => boundary('therm', 'm' + trailing), 'scratch mid-word caret');
            await delay(150);
            assert.equal(await tab.evaluate(overlay), false, 'A non-boundary inside an existing word must not show suggestions.');
            console.log(version + ' passed automatic Docs suggestions, exact insertion, right-hand text preservation and Undo.');
          }
          } else {
          await typeText(tab, ' therm');
          await waitFor(() => tab.evaluate(overlay), 'Docs adapter suggestion');
          const prefix = await tab.evaluate(readCaretMetadata);
          assert.ok(prefix.selectedTab6 && prefix.inputFrameFocused && !same(initial, prefix));
          await capture('prefix', prefix);
          await press(tab, 'Tab', 'Tab', 9);
          const accepted = await waitFor(async () => {
            const state = await tab.evaluate(readCaretMetadata);
            return state.selectedTab6 && state.inputFrameFocused && !same(state, prefix) && state;
          }, 'Docs adapter suffix insertion');
          await capture('accepted', accepted);
          if (docsContinuous) {
            await typeText(tab, ' tempq');
            await press(tab, 'Backspace', 'Backspace', 8);
            await waitFor(() => tab.evaluate(overlay), 'Docs completion after an in-word Backspace');
            const secondPrefix = await tab.evaluate(readCaretMetadata);
            assert.ok(secondPrefix.selectedTab6 && secondPrefix.inputFrameFocused && !same(accepted, secondPrefix));
            await press(tab, 'Tab', 'Tab', 9);
            const secondAccepted = await waitFor(async () => {
              const state = await tab.evaluate(readCaretMetadata);
              return state.selectedTab6 && state.inputFrameFocused && !same(state, secondPrefix) && state;
            }, 'Docs second suffix insertion');
            await capture('continuous', secondAccepted);
            await press(tab, 'z', 'KeyZ', 90, undefined, 2);
            await waitFor(async () => same(await tab.evaluate(readCaretMetadata), secondPrefix), 'Docs Undo for second suffix');
            await capture('continuous-undo', secondPrefix);
            console.log(version + ' passed consecutive completions, Backspace and Undo in the Docs preview.');
          } else {
            await press(tab, 'z', 'KeyZ', 90, undefined, 2);
            await waitFor(async () => same(await tab.evaluate(readCaretMetadata), prefix), 'Docs adapter native Undo');
            await capture('undone', prefix);
            assert.ok(!same(accepted, prefix));
            console.log(version + ' passed the installed Docs preview flyout, Tab acceptance and native Undo.');
            const docsSite = 'site:v1:https://docs.google.com';
            const preview = 'docs-preview:v1:enabled';
            const registrationCount = () => worker.evaluate('chrome.scripting.getRegisteredContentScripts().then(entries => entries.length)');
            const typeCandidate = async () => {
              await press(tab, 'End', 'End', 35, undefined, 2);
              const before = await tab.evaluate(readCaretMetadata);
              assert.ok(before.selectedTab6 && before.inputFrameFocused && before.overlayCaretVisible);
              await typeText(tab, ' therm');
              await waitFor(async () => {
                const after = await tab.evaluate(readCaretMetadata);
                return after.selectedTab6 && after.inputFrameFocused && after.overlayCaretVisible && !same(after, before);
              }, 'trusted typing in the scratch editor');
            };
            await typeCandidate();
            await waitFor(() => tab.evaluate(overlay), 'live Docs suggestion before pause');
            await setStorage(worker, { [docsSite]: { enabled: true, paused: true } });
            await waitFor(async () => await registrationCount() === 0 && !await tab.evaluate(overlay), 'Docs pause clears a visible suggestion');
            await typeCandidate();
            await delay(250);
            assert.equal(await tab.evaluate(overlay), false, 'Typing while paused must not show suggestions.');
            await setStorage(worker, { [docsSite]: { enabled: true, paused: false } });
            await waitFor(async () => await registrationCount() === 1, 'Docs registration after resume');
            await delay(600);
            await typeCandidate();
            await waitFor(() => tab.evaluate(overlay), 'live Docs suggestion after resume');
            await setStorage(worker, { [preview]: false });
            await waitFor(async () => await registrationCount() === 0 && !await tab.evaluate(overlay), 'Docs opt-out clears a visible suggestion');
            await typeCandidate();
            await delay(250);
            assert.equal(await tab.evaluate(overlay), false, 'Typing after opting out must not show suggestions.');
            console.log(version + ' passed live Docs pause, resume and preview opt-out.');
          }
        }
      } finally {
        if (docsAuto) await press(tab, 'End', 'End', 35, undefined, 2);
        for (let count = 0; count < 16; count++) {
          const state = await tab.evaluate(readCaretMetadata);
          if (!state.selectedTab6 || !state.inputFrameFocused || same(state, initial)) break;
          await press(tab, 'z', 'KeyZ', 90, undefined, 2);
          await delay(200);
        }
        assert.ok(same(await tab.evaluate(readCaretMetadata), initial), 'Scratch adapter cleanup did not restore the initial caret.');
      }
      await setStorage(worker, { 'docs-preview:v1:enabled': false });
      await waitFor(async () => (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).length === 0, 'Docs preview unregistration');
      assert.equal(await tab.evaluate(overlay), false);
    }
    if (docsScreenReader) {
      assert.ok(baseline.selectedTab6 && baseline.inputFrameFocused, 'Tab 6 must still own editing focus.');
      if (!baseline.accessibilityMenuVisible) await press(tab, 'z', 'KeyZ', 90, undefined, 3);
      const screenReader = await waitFor(async () => {
        const metadata = await tab.evaluate(readCaretMetadata);
        return metadata.accessibilityMenuVisible && metadata.selectedTab6 && metadata;
      }, 'Google Docs accessibility menu');
      console.log({ screenReader });
    }
    if (docsInsertion) {
      assert.ok(baseline.selectedTab6 && baseline.inputFrameFocused && baseline.writableBridge);
      await press(tab, 'End', 'End', 35, undefined, 2);
      await delay(300);
      const before = await tab.evaluate(readCaretMetadata);
      assert.ok(before.selectedTab6 && before.inputFrameFocused && before.overlayCaretVisible);
      const hasMoved = state => state.caretX !== before.caretX || state.caretY !== before.caretY;
      const returned = await tab.evaluate(`(() => {
        const frame = document.querySelector('iframe.docs-texteventtarget-iframe');
        if (document.activeElement !== frame || !frame?.contentDocument?.activeElement?.isContentEditable) return false;
        return frame.contentDocument.execCommand('insertText', false, 'z');
      })()`);
      await delay(350);
      const inserted = await tab.evaluate(readCaretMetadata);
      assert.ok(inserted.selectedTab6 && inserted.inputFrameFocused);
      let undoRestoredCaret = false;
      if (hasMoved(inserted)) {
        await press(tab, 'z', 'KeyZ', 90, undefined, 2);
        await delay(350);
        undoRestoredCaret = !hasMoved(await tab.evaluate(readCaretMetadata));
        assert.ok(undoRestoredCaret, 'Undo did not return to the baseline caret.');
      }
      console.log({ commandReturned: returned, documentCaretMoved: hasMoved(inserted), undoRestoredCaret });
      await tab.evaluate(`(() => {
        const frame = document.querySelector('iframe.docs-texteventtarget-iframe');
        globalThis.lazywordsProbeEvents = [];
        for (const type of ['keydown', 'beforeinput', 'input']) frame.contentDocument.addEventListener(type, event => {
          if (globalThis.lazywordsProbeEvents.length < 12) globalThis.lazywordsProbeEvents.push([type, event.isTrusted, event.inputType ?? null]);
        }, { capture: true });
      })()`);
      await press(tab, 'z', 'KeyZ', 90, 'z');
      await delay(350);
      const keyboard = await tab.evaluate(readCaretMetadata);
      assert.ok(keyboard.selectedTab6 && keyboard.inputFrameFocused);
      const events = await tab.evaluate('globalThis.lazywordsProbeEvents');
      if (hasMoved(keyboard)) {
        await press(tab, 'z', 'KeyZ', 90, undefined, 2);
        await delay(350);
        assert.ok(!hasMoved(await tab.evaluate(readCaretMetadata)), 'Keyboard Undo did not return to the baseline caret.');
      }
      console.log({ keyboardMovedCaret: hasMoved(keyboard), inputEvents: events });

      let pastePrevented;
      try {
        await typeText(tab, 'therm');
        await delay(350);
        const prefix = await tab.evaluate(readCaretMetadata);
        assert.ok(prefix.selectedTab6 && prefix.inputFrameFocused && hasMoved(prefix), 'Trusted typing must reach the scratch document.');
        pastePrevented = await tab.evaluate(`(() => {
          const frame = document.querySelector('iframe.docs-texteventtarget-iframe');
          const target = frame?.contentDocument?.activeElement;
          if (document.activeElement !== frame || !target?.isContentEditable) return false;
          const data = new frame.contentWindow.DataTransfer();
          data.setData('text/plain', 'odynamics');
          return !target.dispatchEvent(new frame.contentWindow.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        })()`);
        await delay(350);
        const pasted = await tab.evaluate(readCaretMetadata);
        assert.ok(pasted.selectedTab6 && pasted.inputFrameFocused && !pasted.frameSelectionHasTextAnchor);
        assert.ok(pasted.caretX !== prefix.caretX || pasted.caretY !== prefix.caretY, 'The suffix did not move the document caret.');
        await press(tab, 'z', 'KeyZ', 90, undefined, 2);
        await delay(350);
        const undone = await tab.evaluate(readCaretMetadata);
        assert.ok(undone.caretX === prefix.caretX && undone.caretY === prefix.caretY, 'Paste Undo did not restore the prefix caret.');
      } finally {
        for (let count = 0; count < 6; count++) {
          const current = await tab.evaluate(readCaretMetadata);
          if (!current.selectedTab6 || !current.inputFrameFocused || !hasMoved(current)) break;
          await press(tab, 'z', 'KeyZ', 90, undefined, 2);
          await delay(200);
        }
      }
      assert.ok(!hasMoved(await tab.evaluate(readCaretMetadata)), 'Scratch cleanup did not restore the baseline caret.');
      console.log({ pastePrevented, suffixMovedCaret: true, undoRestoredPrefixCaret: true, restoredInitialCaret: true });
    }
  }]] : liveWordCounter ? [['wordcounter', wordCounter, async (browser, worker, version) => {
    await setStorage(worker, { ['site:v1:' + wordCounter]: { enabled: true, paused: false } });
    await waitFor(async () => (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).length === 1, 'WordCounter registration');
    const tab = await openTarget(browser, wordCounter);
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.bringToFront');
    await tab.send('Runtime.enable');
    const contextId = await waitFor(() => tab.isolatedContext(), 'WordCounter content script', 20000);
    await waitFor(() => tab.evaluate('typeof globalThis.__lazywordsStart === "function"', contextId), 'WordCounter controller');
    const field = 'document.querySelector("textarea#box")';
    await waitFor(() => tab.evaluate(`location.origin === ${JSON.stringify(wordCounter)} && ${field}?.clientWidth > 0`), 'WordCounter writing field', 20000);
    await delay(500);
    assert.equal(await tab.evaluate(`${field}.value`), '', 'Expected a blank editor in the disposable profile.');
    await tab.evaluate(`(() => {
      const trace = window.lazywordsFixtureTrace = [];
      const record = (type, target) => {
        if (trace.length === 40) trace.shift();
        trace.push([Math.round(performance.now()), type, target === ${field}, document.activeElement === ${field}]);
      };
      for (const type of ['input', 'blur', 'visibilitychange', 'scroll', 'selectionchange']) {
        document.addEventListener(type, event => record(type === 'input' ? type + ':' + event.inputType : type, event.target), true);
      }
      window.addEventListener('resize', event => record('resize', event.target));
      window.addEventListener('pageshow', event => record('pageshow:' + event.persisted, event.target));
      const overlayNode = node => node instanceof HTMLDivElement && node.getAttribute('aria-hidden') === 'true';
      new MutationObserver(records => {
        for (const recordChange of records) {
          if ([...recordChange.addedNodes].some(overlayNode)) record('show');
          if ([...recordChange.removedNodes].some(overlayNode)) record('hide');
        }
      }).observe(document.documentElement, {childList: true});
    })()`);
    await tab.evaluate(`${field}.focus()`);
    assert.equal(await tab.evaluate(`document.activeElement === ${field}`), true);
    await typeText(tab, 'therm');
    assert.equal(await tab.evaluate(`${field}.value`), 'therm');
    try { await waitFor(() => tab.evaluate(overlay), 'WordCounter suggestion'); }
    catch (error) {
      console.error(await tab.evaluate('window.lazywordsFixtureTrace'));
      console.error({ authorized: await tab.evaluate('chrome.runtime.sendMessage({ type: "lazywords:authorize" })', contextId) });
      console.error(await tab.evaluate(`(() => {
        const field = ${field};
        const style = getComputedStyle(field);
        return { focused: document.activeElement === field, caretAtEnd: field.selectionEnd === field.value.length,
          visibility: document.visibilityState, box: field.getBoundingClientRect().toJSON(),
          viewport: [innerWidth, innerHeight], zoom: style.zoom, align: style.textAlign,
          direction: style.direction, transform: style.transform, indent: style.textIndent,
          lineHeight: style.lineHeight, scroll: [field.scrollLeft, field.scrollTop],
          spelling: field.getAttribute('autocomplete'), labelCount: field.labels.length };
      })()`));
      throw error;
    }
    await press(tab, 'Tab', 'Tab', 9);
    assert.equal(await tab.evaluate(`${field}.value`), 'thermodynamics');
    await press(tab, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await tab.evaluate(`${field}.value`), 'therm');
    await tab.evaluate(`(() => {
      const editor = ${field};
      editor.value = 'ther. The next sentence stays.';
      editor.setSelectionRange(4, 4);
    })()`);
    await press(tab, 'm', 'KeyM', 77, 'm');
    assert.deepEqual(await tab.evaluate(`[${field}.value, ${field}.selectionStart, ${field}.selectionEnd]`),
      ['therm. The next sentence stays.', 5, 5], 'WordCounter must preserve the interior caret after typing.');
    await waitFor(() => tab.evaluate(overlay), 'WordCounter suggestion before existing punctuation').catch(async error => {
      console.error(await tab.evaluate('window.lazywordsFixtureTrace'));
      throw error;
    });
    await press(tab, 'Tab', 'Tab', 9);
    assert.equal(await tab.evaluate(`${field}.value`), 'thermodynamics. The next sentence stays.');
    await press(tab, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await tab.evaluate(`${field}.value`), 'therm. The next sentence stays.');
    console.log(version + ' passed WordCounter draft-end and interior completion, surrounding-text preservation and native Undo.');
  }]] : liveRichText ? [['rich-sandbox', richSandbox, async (browser, worker, version) => {
    await setStorage(worker, { ['site:v1:' + richSandbox]: { enabled: true, paused: false } });
    await waitFor(async () => (await worker.evaluate('chrome.scripting.getRegisteredContentScripts()')).length === 1, 'rich sandbox registration');
    const tab = await openTarget(browser, richSandbox + '/content-editable-sandbox/');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.bringToFront');
    const editor = 'document.querySelector("div.ce[contenteditable=true]")';
    const markup = '<p>Draft <b>ther</b><i>m</i>.</p>';
    await tab.send('Runtime.enable');
    await waitFor(() => tab.isolatedContext(), 'rich sandbox content script', 20000);
    await waitFor(() => tab.evaluate(`location.origin === ${JSON.stringify(richSandbox)} && document.readyState === 'complete' && ${editor}?.clientWidth > 0`), 'live sandbox editor', 20000);
    await tab.evaluate(`(() => {
      const source = document.querySelector('textarea.html');
      source.value = ${JSON.stringify(markup)};
      source.dispatchEvent(new InputEvent('input', { bubbles: true }));
      const editable = ${editor};
      const italic = editable.querySelector('i');
      editable.scrollIntoView({ block: 'center' });
      editable.focus();
      getSelection().collapse(italic.firstChild, 1);
    })()`);
    await press(tab, 'o', 'KeyO', 79, 'o');
    const prefix = markup.replace('<i>m</i>', '<i>mo</i>');
    assert.equal(await tab.evaluate(editor + '.innerHTML'), prefix);
    await waitFor(() => tab.evaluate(overlay), 'live sandbox suggestion');
    await press(tab, 'Tab', 'Tab', 9);
    assert.equal(await tab.evaluate(editor + '.innerHTML'), prefix.replace('<i>mo</i>', '<i>modynamics</i>'));
    await press(tab, 'z', 'KeyZ', 90, undefined, 2);
    assert.equal(await tab.evaluate(editor + '.innerHTML'), prefix);
    console.log(version + ' passed live rich sandbox completion, markup preservation and native Undo.');
  }]] : [
    ['clean', null, async (browser, worker, version) => {
      const permissions = await worker.evaluate('chrome.permissions.getAll()');
      assert.deepEqual(permissions.origins ?? [], []);
      await verifySettingsTab(browser, worker);
      console.log(version + ' unmodified startup has no host access. Settings reused one tab in its browser window.');
    }],
    ['scoped', origin, async (browser, worker, version) => {
      const measurements = await verifyLifecycle(browser, worker);
      console.log(version + ' two pre-opened fixture tabs passed enable, resize, acceptance, undo, pause, resume and disable, including a translated field.');
      console.log(version + ' completed offline with no HTTP activity from the observed tab and worker. ' + JSON.stringify(measurements));
      await verifyEditorsAndLearning(browser, worker);
      console.log(version + ' passed wrapped and in-draft completion, formatted and shadow-input undo, and protected-field exclusions.');
    }],
  ];
  const failures = [];
  for (const [name, pregrant, report] of cases) {
    try { await startBrowser(resolve(executable), resolve(work, name), port, pregrant, report, accessRequest, nativeConsent); }
    catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, 'One or more private browser fixtures failed.');
} finally {
  server.close();
  await rm(work, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
}
