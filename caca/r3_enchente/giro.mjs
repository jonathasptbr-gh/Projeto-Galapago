// Na cheia, girar a câmera pela barra: o rio que entra na tela tem lâmina? (a fixa está escondida; a da grade é feita aos pedaços, 3 ms por quadro)
// Relógio: o performance.now anda de verdade DENTRO do quadro (senão o orçamento da obra nunca acaba). LENTO = quantas vezes a CPU do aparelho é mais lenta que esta.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const sem = +(process.argv[2] ?? 42), LENTO = +(process.argv[3] ?? 1), foto = process.argv[4], D = new URL('.', import.meta.url).pathname;
const q = process.argv[5] ?? '';
const j = await abrir({ base: await servir(), semente: sem, largura: 300, altura: 560, query: q });
console.log(await j.ev(async (LENTO) => { const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); await c.passar(500, 33); document.getElementById('testeSapoLama').click(); await c.passar(3000, 33);
  const real = Performance.prototype.now.bind(performance); let t0 = real(); const velho = c.quadro; c.quadro = (dt) => { t0 = real(); velho(dt); }; performance.now = () => c.t + (real() - t0) * LENTO;
  return [g.corpo.pos, g.rig.height, g.rig.yaw]; }, LENTO));
const giro = (nome) => j.ev(async (nome) => {
  const g = window.__GALAPAGO__, c = window.__caca, V = g.rig.camera.position.constructor, v = new V();
  let geo = null, tem = new Set(); const L = [];
  const medir = () => { const a = g.agua, o = g.origem, m = g.scene.getObjectByName('pocas_relevo');
    if (m.geometry !== geo) { geo = m.geometry; tem = new Set(); const p = geo.getAttribute('position'); if (p) for (let i = 0; i < p.count; i++) tem.add(Math.floor(p.getZ(i) - o.y) * a.largura + Math.floor(p.getX(i) - o.x)); }
    let ve = 0, falta = 0; g.rig.camera.updateMatrixWorld();
    for (const i of a.rioDeCheia) { const x = i % a.largura, z = Math.floor(i / a.largura); v.set(o.x + x + .5, a.chao[i] + a.agua[i], o.y + z + .5).project(g.rig.camera); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue; ve++; if (!tem.has(i)) falta++; }
    return [ve, falta]; };
  for (let k = 0; k < 10; k++) c.quadro(16.7);
  L.push(medir());
  for (let k = 0; k < 60; k++) { if (k < 45) g.rig.rotatePixels(8); c.quadro(16.7); L.push(medir()); if (k % 8 === 0) await new Promise((r) => setTimeout(r, 0)); }
  const ruins = L.filter((x) => x[1] > 0);
  return { nome, cheia: g.agua.sobeCheia, 'quadros com rio sem água na tela': ruins.length, 'pior: m² de rio sem água / rio à vista': ruins.sort((a, b) => b[1] - a[1])[0]?.slice().reverse().join(' / ') ?? '0', yaw: g.rig.yaw, serie: L.map((x) => x[1]).join(' ') };
}, nome);
const r = [];
r.push(await giro('sem cheia (a lâmina fixa está à vista; não conta)'));
await j.ev(async () => { const g = window.__GALAPAGO__; g.clima.forcar('tempestade'); await window.__caca.passar(1000, 33); g.simularChuva(1, 170); await window.__caca.passar(3000, 33); });
r.push(await giro('cheia, giro 1')); r.push(await giro('cheia, giro 2'));
for (const x of r) console.log(x);
console.log('fixa visível?', await j.ev(() => { let n = []; window.__GALAPAGO__.scene.traverse((o) => { if (o.isMesh && o.material?.name === 'agua_contorno') n.push([o.name, o.material.visible, o.material.opacity]); }); return n.slice(0, 4); }));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
