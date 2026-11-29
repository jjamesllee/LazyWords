import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const dist = resolve('dist');
const manifest = JSON.parse(await readFile(resolve(dist, 'manifest.json'), 'utf8'));
const version = JSON.parse(await readFile('package.json', 'utf8')).version;
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
assert.equal(manifest.version, version);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.match(version, /^0\.\d+\.\d+$/);
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.host_permissions, undefined);
assert.equal(manifest.content_scripts, undefined);
assert.equal(manifest.incognito, 'not_allowed');
assert.equal(manifest.options_ui.open_in_tab, true);
assert.deepEqual(manifest.permissions, ['storage', 'activeTab', 'scripting']);
assert.deepEqual(manifest.optional_permissions, ['tabs']);
assert.deepEqual(manifest.optional_host_permissions, ['https://*/*', 'http://*/*']);

const required = new Set([
  'manifest.json', 'options.html', 'popup.html', 'background.js', 'content.js',
  'CC-BY-SA-4.0.txt', 'LICENSE', 'DICTIONARY-NOTICE.md',
  'ESDB-Copyright.txt', 'WORDFREQ-UPSTREAM-NOTICE.md', 'PRIVACY.md',
  'icons/icon-16.png', 'icons/icon-32.png', 'icons/icon-48.png', 'icons/icon-128.png',
]);
for (const entry of [manifest.options_ui.page, manifest.action.default_popup, manifest.background.service_worker,
  ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)]) {
  assert.ok(required.has(entry), 'Unexpected manifest file: ' + entry);
}

async function files(directory = '') {
  const results = [];
  for (const item of await readdir(resolve(dist, directory), { withFileTypes: true })) {
    const path = directory ? directory + '/' + item.name : item.name;
    if (item.isDirectory() && !directory && (path === 'assets' || path === 'icons')) results.push(...await files(path));
    else {
      assert.ok(item.isFile() && (required.has(path) || /^assets\/[A-Za-z\d_-]+\.(?:js|css)$/.test(path)),
        'Unexpected entry in extension build: ' + path);
      results.push(path);
    }
  }
  return results;
}

const paths = (await files()).sort();
for (const file of required) assert.ok(paths.includes(file), 'Missing required extension file: ' + file);
assert.ok(paths.some(path => /^assets\/options-.+\.js$/.test(path)), 'Missing built options entry.');
assert.ok(paths.some(path => /^assets\/popup-.+\.js$/.test(path)), 'Missing built popup entry.');

// A fixed DOS date, sorted file names and no extra fields make repeated packages byte-identical.
const localEntries = [];
const directoryEntries = [];
let localOffset = 0;
for (const path of paths) {
  const source = await readFile(resolve(dist, path));
  assert.ok(source.length > 0, 'Empty extension file: ' + path);
  const name = Buffer.from(path, 'ascii');
  const data = deflateRawSync(source, { level: 9 });
  const digest = crc32(source);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(33, 12);
  local.writeUInt32LE(digest, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(source.length, 22);
  local.writeUInt16LE(name.length, 26);
  localEntries.push(local, name, data);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  local.copy(central, 6, 4, 28);
  central.writeUInt32LE(localOffset, 42);
  directoryEntries.push(central, name);
  localOffset += local.length + name.length + data.length;
}

const directory = Buffer.concat(directoryEntries);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(paths.length, 8);
end.writeUInt16LE(paths.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(localOffset, 16);
const archive = Buffer.concat([...localEntries, directory, end]);
const output = `release/lazywords-${version}-dev.zip`;
await mkdir('release', { recursive: true });
const staging = output + '.' + randomUUID() + '.tmp';
try {
  await writeFile(staging, archive, { flag: 'wx' });
  await rename(staging, output);
} finally {
  await rm(staging, { force: true });
}
console.log(output + ' · ' + createHash('sha256').update(archive).digest('hex'));
