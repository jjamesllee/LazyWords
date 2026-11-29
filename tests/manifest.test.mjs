import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('the MV3 extension has no pregranted page access at installation', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.incognito, 'not_allowed');
  for (const key of ['host_permissions', 'content_scripts']) {
    assert.equal(manifest[key], undefined, `${key} must remain optional`);
  }
  assert.deepEqual(manifest.permissions, ['storage', 'activeTab', 'scripting']);
  assert.deepEqual(manifest.optional_permissions, ['tabs']);
  assert.deepEqual(manifest.optional_host_permissions, ['https://*/*', 'http://*/*']);
  assert.deepEqual(manifest.background, { service_worker: 'background.js' });
});

test('manifest and package versions agree; popup source exists', () => {
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.action.default_popup, 'popup.html');
  const popup = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');
  assert.match(popup, /src="\/src\/popup\/main\.tsx"/);
});

test('settings open in a tab and all icon sizes are packaged', () => {
  assert.deepEqual(manifest.options_ui, { page: 'options.html', open_in_tab: true });
  for (const size of [16, 32, 48, 128]) {
    const icon = readFileSync(new URL('../public/' + manifest.icons[size], import.meta.url));
    assert.equal(icon.readUInt32BE(16), size);
    assert.equal(icon.readUInt32BE(20), size);
  }
  assert.match(readFileSync(new URL('../public/PRIVACY.md', import.meta.url), 'utf8'), /LazyWords privacy notice/);
});
