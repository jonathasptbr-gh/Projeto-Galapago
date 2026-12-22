// semente 7; CONTROLE: esconder e voltar sem recarregar; depois recarrega. Mede sob e em volta da criatura.
import { abrir, est, curto } from '../r2_boot_e_volta/apoio.mjs';
const j = await abrir({ semente: 7 });
const perto = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo.pos, s = g.superficie; const X = o.x + c.x / 32, Z = o.y + c.y / 32; let n = 0, t = 0, f = 0; for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) { const q = s.amostrar(X + a, Z + b); t += q.neve; f += s.fatorVelocidade(X + a, Z + b); n++; } return { neveRaio10: +(t / n).toFixed(3), marchaMedia: +(f / n).toFixed(3) }; });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.segundos = (3 * 28 + 6) * 86400; g.tempo.definirVelocidade(20); });
for (let k = 0; k < 8 && (await perto()).neveRaio10 < 0.5; k++) await j.passar(8000, 50);
await j.ev(() => window.__GALAPAGO__.tempo.definirVelocidade(1)); await j.passar(200);
console.log('antes            ', JSON.stringify(await perto()), curto(await est(j)));
await j.ev(() => { let v = 'hidden'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); v = 'visible'; document.dispatchEvent(new Event('visibilitychange')); });
await j.passar(500);
console.log('CONTROLE escondeu', JSON.stringify(await perto()));
await j.recarregar(); await j.passar(500);
console.log('RECARREGOU       ', JSON.stringify(await perto()), curto(await est(j)));
await j.passar(20000, 50); console.log('20 s depois      ', JSON.stringify(await perto()));
process.exit(0);
