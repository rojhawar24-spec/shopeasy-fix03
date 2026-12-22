import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('early CSRF errors render safely without retired AI locals', () => {
  const server=fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  const header=fs.readFileSync(new URL('../views/partials/header.ejs', import.meta.url), 'utf8');
  const initialLocals=server.slice(server.indexOf('app.use((req,res,next)=>{', server.indexOf('Early middleware can reject')), server.indexOf("app.use(checkoutDiagnosticStage('session-authentication'))"));
  assert.doesNotMatch(initialLocals, /\b(?:aiEnabled|aiSearchUsed)\b/, 'retired AI locals must not be required');
  assert.match(initialLocals, /appearance:normalizeAppearance\(\)/, 'early error responses need safe appearance defaults');
  assert.doesNotMatch(header,/\b(?:aiEnabled|aiModeRequested)\b|data-ai-ask|shop-ai-mode/,'all AI disclosures must remain retired');
  assert.doesNotMatch(header, /if\(aiEnabled\)/, 'no unguarded EJS reference may remain');
});
