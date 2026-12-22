// Duas crateras no mesmo lugar (aprofundar): árvore na beirada some do desenho e continua barrando?
import { abrir } from './servir.mjs';
const sementes = (process.argv[2] ?? '42').split(',').map(Number);
for (const semente of sementes) {
const j = await abrir({ semente });
const alvos = await j.ev(() => { const g = window.__GALAPAGO__; return g.vegetacao.arvores.filter((a) => a.x - g.origem.x > 20 && a.x - g.origem.x < 60 && a.z - g.origem.y > 20 && a.z - g.origem.y < 60).map((a) => ({ x: a.x, z: a.z, e: a.especie })); });
// tronco a 2,45 u do centro do selo: cada cratera tira 0,09 ali (< 0,12); as duas, 0,18
let provadas = 0;
console.log('chance por par de crateras no mesmo ponto, centro sorteado a até 5 m de uma árvore:', await j.ev(() => { const vs = window.__GALAPAGO__.vegetacao.arvores; let n = 0, N = 20000, c = 0; for (let i = 0; i < N; i++) { const v = vs[Math.floor(Math.random() * vs.length)], an = Math.random() * 6.283, r = 5 * Math.sqrt(Math.random()); const x = v.x + Math.cos(an) * r, z = v.z + Math.sin(an) * r; if (vs.some((w) => { const q = ((w.x - x) ** 2 + (w.z - z) ** 2) / 9; if (q >= 1) return false; const d = 0.8 * (1 - q) ** 2; return d <= 0.12 && 2 * d > 0.12; })) n++; } return (100 * n / N).toFixed(1) + ' %'; }));
for (const a of alvos) {
  if (provadas >= 1) break;
  const cx = a.x - 2.45, cz = a.z;
  await j.por(cx - 3, cz, 1, 0); await j.jogar(100, 50);
  const f = async () => { await j.por(cx - 3, cz, 1, 0); await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); await j.assentar(); };
  const med = () => j.ev((a) => { const g = window.__GALAPAGO__; let desenho = 0; g.scene.traverse((o) => { if (!o.isInstancedMesh || !/^flora:/.test(o.name) || o.userData.tipo !== 'tronco') return; const m = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (Math.hypot(m[i * 16 + 12] - a.x, m[i * 16 + 14] - a.z) < 0.3) desenho++; }); const c = { x: Math.floor(a.x - g.origem.x), y: Math.floor(a.z - g.origem.y) }; return { troncosDesenhados: desenho, naLista: g.vegetacao.arvores.some((v) => Math.hypot(v.x - a.x, v.z - a.z) < 0.05), bloqueio: g.mundo.bloqueio(c, 'chao'), alvo: g.alvos.some((v) => Math.hypot(v.pos.x / 32 + g.origem.x - Math.floor(a.x) - .5, v.pos.y / 32 + g.origem.y - Math.floor(a.z) - .5) < 0.1), selos: g.edicoesRelevo.length }; }, a);
  // ela anda reto por onde o tronco estava, vindo de dentro da cratera
  // de 6 direções, traço reto de 4 m passando pelo tronco: quão perto do centro do tronco ela chega
  const andar = async () => {
    const mins = [];
    for (let d = 0; d < 6; d++) {
      const ux = Math.cos(d * 1.047), uz = Math.sin(d * 1.047);
      await j.ev(() => { window.__GALAPAGO__.corpo.parar?.(); });
      await j.por(a.x - ux * 2, a.z - uz * 2, ux, uz); await j.passar(50);
      await j.ev(([a, ux, uz]) => { const g = window.__GALAPAGO__; const pts = []; for (let k = 0; k <= 10; k++) pts.push({ x: (a.x - ux * (2 - k * 0.4) - g.origem.x) * 32, y: (a.z - uz * (2 - k * 0.4) - g.origem.y) * 32 }); return g.corpo.comandar({ acao: 'mover', alvo: pts.at(-1), pontos: pts }, g.mundo, g.alvos); }, [a, ux, uz]);
      let m = 9;
      for (let k = 0; k < 40; k++) { await j.passar(50); const p = await j.ev(() => { const g = window.__GALAPAGO__; return [g.origem.x + g.corpo.pos.x / 32, g.origem.y + g.corpo.pos.y / 32]; }); m = Math.min(m, Math.hypot(p[0] - a.x, p[1] - a.z)); }
      mins.push(m.toFixed(2));
    }
    return 'chegou a (m) ' + mins.join(' ');
  };
  const m0 = await med(); console.log('  controle, árvore em pé:', await andar()); await f(); const m1 = await med(); await f(); const m2 = await med();
  if (m2.selos !== m0.selos + 2) { console.log('recusada'); continue; }
  provadas++;
  console.log(semente, a, '\n  antes', m0, '\n  1 cratera', m1, '\n  2 crateras', m2);
  console.log('  na sessão  :', await andar(), 'bloqueio', m2.bloqueio);
  { await j.recarregar(); const m3 = await med(); console.log('  recarregado:', await andar(), 'bloqueio', JSON.stringify(m3.bloqueio), 'naLista', m3.naLista); }
}
console.log(j.erros); await j.fechar();
}
process.exit(0);
