// O jogador leva a bola de pelo ao lugar e larga o dedo. Ela deveria beber até encher / pastar enquanto tem fome.
// Mede o que o passeio sozinho (auto_espera_s) faz com isso; controle: o mesmo com o passeio desligado (bloqueio.passeio).
import { abrir, instalar, save, traco } from './ap.mjs';
const [modo, sem = 42, x = 165.1, z = -73.2] = [process.argv[2], ...process.argv.slice(3).map(Number)];
for (const passeio of [true, false]) {
  const n = modo === 'beber' ? { sede: .05, fome: .9 } : { fome: .3, sede: .95 };
  const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-dieta': 'herbivora', 'galapago-vida-v1': save(sem, n, {}, { semente: sem, origemX: Math.floor((x - 40) / 16) * 16, origemZ: Math.floor((z - 40) / 16) * 16, x, z, olharX: 1, olharZ: 0 }) } });
  await instalar(j); await j.ev((p) => { const g = window.__GALAPAGO__; g.pipeline.render = () => {}; if (!p) g.corpo._autonomia = () => { g.corpo.autonomia = 'parado'; }; g.corpo._autoEspera = 5; }, passeio); // 5 s = a pausa que uma rota terminada deixa
  const l = []; let andando = 0; for (let t = 1; t <= 60; t++) { await j.passar(1000, 50); const e = await j.ev(() => { const s = window.S(), c = window.__GALAPAGO__.corpo; return { sede: s.sede, fome: s.fome, g: s.comeu.grama ?? 0, a: c.emDeslocamento(), p: window.P() }; }); if (e.a) andando++; if ([3, 5, 6, 8, 10, 15, 20, 30, 45, 60].includes(t)) l.push(`${t}s: sede ${e.sede} fome ${e.fome} bocados ${e.g}`); if (t === 60) l.push(`foi parar a ${Math.hypot(e.p[0] - x, e.p[1] - z).toFixed(1)} m; andando ${andando}/60 s`); }
  console.log(modo, passeio ? 'JOGO COMO É' : 'CONTROLE sem passeio', '\n  ' + l.join('\n  ')); await j.fechar();
}
process.exit(0);
