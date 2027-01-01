import { abrirChromium } from '/home/user/Projeto-Galapago/tools/navegador.mjs';
import { execFileSync } from 'child_process'; import { readFileSync } from 'fs';
const S = '/tmp/claude-0/s/657608367827/scratchpad/banca';
execFileSync('/home/user/Projeto-Galapago/web/node_modules/.pnpm/@esbuild+linux-x64@0.28.2/node_modules/@esbuild/linux-x64/bin/esbuild', [S + '/pagina.ts', '--bundle', '--format=iife', `--outfile=${S}/pagina.js`, '--log-level=warning'], { stdio: 'inherit' });
const b = await abrirChromium(), p = await b.newPage({ viewport: { width: 1152, height: 768 } });
p.on('console', (m) => console.log(m.text().slice(0, 900))); p.on('pageerror', (e) => console.log('ERRO', e.message));
await p.setContent('<body></body>'); await p.addScriptTag({ content: readFileSync(S + '/pagina.js', 'utf8') });
const fs = []; for (let i = 0; i < +(process.argv[2] ?? 4); i++) { const T = Date.now(), e = await p.evaluate((n) => window.anda(n), i ? 5 : 30); const n = `${S}/q${i}.png`; await p.screenshot({ path: n }); fs.push(n); if (!i) console.log('gl', e, Date.now() - T, 'ms'); }
await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', S + '/q%d.png', '-vf', 'scale=900:-1,tile=2x2', '-frames:v', '1', S + '/folha.png']);
