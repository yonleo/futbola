const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
test('standalone: seleção, 38 rodadas, campeão e tabela em DOM simulado', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../Jogar-Brasfoot.html'), 'utf8');
  const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const handlers = {}, root = { innerHTML: '', addEventListener(k, fn) { handlers[k] = fn; }, querySelector() { return { disabled: true }; }, querySelectorAll() { return []; } };
  vm.runInNewContext(js, { document: { getElementById() { return root; } }, window: { addEventListener() {} }, TextEncoder, structuredClone, setTimeout, console, crypto: require('node:crypto').webcrypto, Blob, URL, confirm: () => true });
  assert(root.innerHTML.includes('Escolha seu clube'));
  const club = root.innerHTML.match(/name="club" value="([^"]+)"/)[1];
  handlers.change({ target: { name: 'club', value: club, dataset: {} } });
  const click = (action, extra = {}) => handlers.click({ target: { closest() { return { dataset: { action, ...extra } }; } } });
  click('start'); assert(root.innerHTML.includes('Escalação'));
  for (let r = 1; r <= 38; r++) click('play');
  assert(root.innerHTML.includes('Campeão:'));
  click('view', { view: 'Tabela' }); assert(root.innerHTML.includes('<h2>Tabela</h2>'));
});
