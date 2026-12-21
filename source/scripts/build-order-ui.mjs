import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile } from 'tailwindcss';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = ts.readConfigFile(root + 'tsconfig.json', ts.sys.readFile);
if (config.error) throw new Error(config.error.messageText);
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, {
  noEmit: false, noEmitOnError: true, outDir: root + 'generated/order-ui'
});
const program = ts.createProgram(parsed.fileNames, parsed.options);
const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCurrentDirectory: () => root, getNewLine: () => '\n', getCanonicalFileName: path => path
}));
const candidates = new Set(), stories = new Set();
for (const file of parsed.fileNames) {
  if (file.endsWith('/demo.tsx')) continue;
  const source = program.getSourceFile(file);
  if (program.emit(source).emitSkipped) throw new Error('Failed to build ' + file);
  for (const token of source.text.match(/es:[\w.\[\]%-]+/g) || []) (file.endsWith('/fashion-video-marquee.tsx') ? stories : candidates).add(token);
}
const compiler = await compile(readFileSync(root + 'styles/order-ui.css', 'utf8'));
const target = root + 'public/css/customer-11d.css';
const marker = '/* Generated order utilities (npm run build:order-ui) */';
const previous = readFileSync(target, 'utf8');
const css = previous.split(marker)[0].trimEnd();
const checkout = previous.indexOf('/* Checkout */', previous.indexOf(marker));
const extra = checkout < 0 ? '' : '\n'+previous.slice(checkout);
writeFileSync(target, css + '\n\n' + marker + '\n' + compiler.build([...candidates])+extra);

const storyCompiler = await compile(readFileSync(root + 'styles/story-ui.css', 'utf8'));
const storyTarget = root + 'public/css/storefront-11c.css';
const storyMarker = '/* Generated story utilities (npm run build:order-ui) */';
const base = readFileSync(storyTarget, 'utf8').split(storyMarker)[0].trimEnd();
writeFileSync(storyTarget, base + '\n\n' + storyMarker + '\n' + storyCompiler.build([...stories]));
