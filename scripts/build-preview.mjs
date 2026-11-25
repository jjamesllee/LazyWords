import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const outDir = resolve('dist-preview');
const previews = [['ui-preview', 'preview.html'], ['editor-preview', 'editors.html']];
await build({ configFile: false, base: '/', build: { outDir, emptyOutDir: true, target: 'chrome120', rollupOptions: {
  input: previews.map(([input]) => resolve(`tests/fixtures/${input}.html`)),
  output: { inlineDynamicImports: false },
} } });
// Bundle each entry alone to inline all modules into one file://-compatible document.
for (const [input, output] of previews) {
  const entry = input === 'ui-preview' ? 'tests/fixtures/ui-preview.tsx' : 'tests/fixtures/editor-preview.ts';
  const bundle = await build({ configFile: false, define: { 'process.env.NODE_ENV': JSON.stringify('production') }, build: { target: 'chrome120', write: false,
    lib: { entry: resolve(entry), name: 'LazyWordsPreview', formats: ['iife'] }, minify: true,
  } });
  const outputs = Array.isArray(bundle) ? bundle.flatMap(item => item.output) : bundle.output;
  const js = outputs.filter(item => item.type === 'chunk').map(item => item.code).join('\n');
  const css = outputs.filter(item => item.type === 'asset' && item.fileName.endsWith('.css')).map(item => String(item.source)).join('\n');
  let html = await readFile(resolve(`tests/fixtures/${input}.html`), 'utf8');
  html = html.replace(/<script\b[^>]*src="[^"]+"[^>]*><\/script>/g, () => `<style>${css}</style><script>${js.replaceAll('</script', '<\\/script')}</script>`);
  await writeFile(resolve(outDir, output), html);
}
