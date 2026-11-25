import { build } from 'vite';
import { readFile, readdir, writeFile } from 'node:fs/promises';
await build();
// Package the same text bytes from LF and CRLF checkouts.
const documents = (await readdir('dist')).filter(name => /\.(?:html|json|md|txt)$/.test(name));
for (const name of ['LICENSE', ...documents]) {
  const destination = `dist/${name}`;
  const text = await readFile(name === 'LICENSE' ? name : destination, 'utf8');
  await writeFile(destination, text.replace(/\r\n/g, '\n'));
}
for (const name of ['background', 'content']) await build({ configFile: false, build: {
  emptyOutDir: false, target: 'chrome120', lib: { entry: `src/${name}/main.ts`, name: `LazyWords${name}`, formats: ['iife'], fileName: () => `${name}.js` },
} });
