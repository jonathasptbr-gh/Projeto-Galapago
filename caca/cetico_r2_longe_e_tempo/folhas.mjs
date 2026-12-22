// Jogo inteiro: o relógio cruza a meia-noite sozinho. Controle: meia-noite no meio do verão.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const base = await servir(), t = [];
const vida = (rel) => ({ 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify({ versao: 1, relogioS: rel, posicao: null, sobrevivencia: { necessidades: { fome: 1, sede: 1, sono: 1, vida: 1 }, ciclo: { idadeDias: 1.2, luas: 0, dia: {}, semana: {}, adulto: {}, pesos: {}, escolhas: [], lembrar: [], mudancas: [], opcoes: [] }, afinidade: 1, recusas: {}, dormindo: false, molhado: 0 } }) });
const le = () => { const g = window.__GALAPAGO__; let p; g.scene.traverse((o) => { if (o.name === 'particulas_folhas') p = o; }); const a = p.geometry.getAttribute('aCor').array, n = p.visible ? p.geometry.drawRange.count : 0; const e = g.tempo.estado(); return { est: e.estacao, pos: +e.posicaoEstacao.toFixed(3), hora: +e.hora.toFixed(2), clima: g.clima?.atual?.tipo ?? '', n, cor: [a[0], a[1], a[2]].map((v) => v.toFixed(2)).join() }; };
for (const [nome, D] of [['controle verão', 42], ['verão>outono', 56], ['outono>inverno', 84]]) {
  const j = await abrir({ base, semente: 7, pref: vida(D * 86400 - 8 / 386 * 86400) });
  await j.passar(7000, 33); let ant = await j.ev(le); t.push({ nome, ...ant });
  for (let k = 0; k < 60; k++) { await j.passar(33, 33); const a = await j.ev(le); if (a.cor !== ant.cor) { t.push({ nome: nome + ' QUADRO DA TROCA', ...a }); } ant = a; }
  await j.passar(5000, 33); t.push({ nome: nome + ' +6s', ...(await j.ev(le)) }); await j.fechar();
}
console.table(t);
process.exit(0);
