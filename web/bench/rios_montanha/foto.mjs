// Fotografa os HTML do ensaio: `node foto.mjs <pasta> <saida> nome...`.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [pasta, saida, ...nomes] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1000 } });
for (const n of nomes) { await p.goto(`file://${pasta}/${n}.html`); await p.screenshot({ path: `${saida}/${n}.png`, fullPage: true }); }
await b.close();
