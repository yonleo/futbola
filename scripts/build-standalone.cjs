const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
(async () => {
  const result = await esbuild.build({ absWorkingDir: root, entryPoints: ['src/standalone.ts'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false });
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const css = fs.readFileSync(path.join(root, 'src/standalone.css'), 'utf8');
  const license = fs.readFileSync(path.join(root, 'public/dados/LICENSE.txt'), 'utf8').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  fs.writeFileSync(path.join(root, 'Jogar-Brasfoot.html'), `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Brasfoot Local</title><style>${css}</style></head><body><div id="root"></div><details><summary>Licença dos dados</summary><pre>${license}</pre></details><script>${js}</script></body></html>`);
  console.log('Gerado Jogar-Brasfoot.html (sem servidor ou instalação).');
})().catch(e => { console.error(e); process.exitCode = 1; });
