// Sapos da margem na cheia: altura do desenho x a lâmina d'água por cima. Uso: node sapo.mjs [semente] [foto]
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const sem = +(process.argv[2] ?? 42), foto = process.argv[3] === 'foto', D = new URL('.', import.meta.url).pathname;
const j = await abrir({ base: await servir(), semente: sem, largura: 300, altura: 420 });
const passar = (ms, dt = 33) => j.ev(([m, d]) => window.__caca.passar(m, d), [ms, dt]);
const tirar = async (n) => { if (!foto) return; await j.ev(async () => { window.__caca.desenho = true; await window.__caca.passar(66, 33); }); await j.page.screenshot({ path: D + n, timeout: 60000 }); await j.ev(() => { window.__caca.desenho = false; }); };
const ler = () => j.ev(() => {
  const g = window.__GALAPAGO__, a = g.agua, o = g.origem, f = g.scene.getObjectByName('microfauna-formas');
  const pose = Object.values(f.geometry.attributes).find((x) => x.isInstancedBufferAttribute && x.itemSize === 4 && x.name !== 'instanceMatrix' && [...x.array.slice(0, 4 * f.count)].filter((_, i) => i % 4 === 0).every((v) => v >= 0 && v <= 3 && Number.isInteger(v)));
  const out = [];
  for (let i = 0; i < f.count; i++) { const e = f.instanceMatrix.array, k = i * 16; const x = e[k + 12], y = e[k + 13], z = e[k + 14];
    const c = Math.floor(z - o.y) * a.largura + Math.floor(x - o.x); const lam = a.agua[c] > 0.015 ? a.chao[c] + a.agua[c] : null;
    out.push({ tipo: pose.getX(i), x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(3), lamina: lam && +lam.toFixed(3), sob: lam === null ? null : +(lam - y).toFixed(3) }); }
  return { cheia: +a.sobeCheia.toFixed(3), bichos: out.filter((b) => b.tipo === 2 || b.tipo === 3) };
});
console.log(await j.ev(async () => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); await window.__caca.passar(500, 33); const b = document.getElementById('testeSapoLama'); b.click(); await window.__caca.passar(4000, 33); return [b.textContent, g.corpo.pos, g.origem]; }));
let r = await ler(); console.log('SECO', r.cheia); console.table(r.bichos.slice(0, 12)); await tirar('sapo_seco.png');
await j.ev(async () => { const g = window.__GALAPAGO__; g.clima.forcar('tempestade'); await window.__caca.passar(1000, 33); g.simularChuva(1, 170); });
await passar(4000); r = await ler(); console.log('CHEIA', r.cheia, '(tipo 2 = sapo, 3 = rato; sob = quanto a água está acima do pé)'); console.table(r.bichos.slice(0, 12)); await tirar('sapo_cheia.png');
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
