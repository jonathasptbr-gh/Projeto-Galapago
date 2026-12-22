// Pelo jogador: vida do save (sede 10 %), no lago; segura o dedo (habilidade CRATERA) e entra no buraco com um traço; solta. Controle: igual, sem cratera.
// ESPERADO: bebe parada nos dois. Depois toca nela (sono 30 %): ESPERADO DORMINDO nos dois.
import { abrir, instalar, save, tocar } from '../r4_vida_real/ap.mjs';
const [sem, x, z, ox, oz] = [42, 161.2, -59.76, -1, 0].map((v, i) => Number(process.argv[2 + i] ?? v));
for (const crat of ['1', '0']) {
  const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-cratera': crat, 'galapago-vida-v1': save(sem, { fome: .9, sede: .1, sono: .3 }, {}, { semente: sem, origemX: Math.floor((x - 40) / 16) * 16, origemZ: Math.floor((z - 40) / 16) * 16, x, z, olharX: ox, olharZ: oz }, 63 * 86400 + 9 * 3600) } });
  await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; }); await j.passar(300, 50);
  await j.toque('touchStart', [[150, 420, 1]]); await j.passar(700, 33); await j.toque('touchEnd', []); await j.passar(300, 33);
  const n = await j.ev(() => window.__GALAPAGO__.edicoesRelevo.length); await j.passar(3000, 50);
  const alvo = await j.ev(([a, b]) => { const g = window.__GALAPAGO__, P = window.P(), e = g.edicoesRelevo[0]; return e ? [e.x, e.z] : [P[0] + a * 2.5, P[1] + b * 2.5]; }, [ox, oz]);
  const sedeAntes = await j.ev(() => window.S().sede);
  for (let v = 0; v < 3; v++) { const [dx, dy, d] = await j.ev((q) => { const P = window.P(), A = window.tela(...P, 0), B = window.tela(...q, 0); return [B[0] - A[0], B[1] - A[1], Math.hypot(P[0] - q[0], P[1] - q[1])]; }, alvo); if (d < .7) break;
    const k = Math.max(.6, 24 / Math.hypot(dx, dy)); await j.toque('touchStart', [[150, 330, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[150 + dx * k * q / 6, 330 + dy * k * q / 6, 1]]); await j.passar(33, 33); } await j.toque('touchEnd', []); for (let q = 0; q < 12; q++) { await j.passar(250, 50); if (!(await j.ev(() => window.__GALAPAGO__.corpo.emRota()))) break; } }
  const o = []; for (let t = 0; t < 5; t++) { o.push(await j.ev(() => `sede ${window.S().sede} prof ${window.__GALAPAGO__.profundidadeAgua(...window.P()).toFixed(2)} "${window.aviso()}"${window.__GALAPAGO__.corpo.emDeslocamento() ? ' anda' : ''}`)); await j.passar(900, 33); }
  await tocar(j, await j.ev(() => window.tela(...window.P(), 0.2))); const q = []; for (let k = 0; k < 4; k++) { q.push(await j.ev(() => `"${window.aviso()}" dormindo ${window.S().dormindo} prof ${window.__GALAPAGO__.profundidadeAgua(...window.P()).toFixed(2)}`)); await j.passar(600, 33); }
  console.log(`cratera ${crat} (selos ${n}), sede ao começar ${sedeAntes}\n  ${o.join('\n  ')}\n  toque nela: ${q.join(' > ')}`, j.erros.slice(0, 2)); await j.fechar();
}
process.exit(0);
