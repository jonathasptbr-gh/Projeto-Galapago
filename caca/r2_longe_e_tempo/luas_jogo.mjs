// A vida guardada de um adulto com N luas de "corredor": o mesmo traço, a velocidade medida no corpo.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs'; import fs from 'fs';
const base = await servir(); const F = JSON.parse(fs.readFileSync(new URL('../../dados/necessidades.json', import.meta.url))).fases;
const op = (t, id) => ({ chave: `${t}:${id}`, tema: t, ...F.temas[t].opcoes[id] });
let modelo; const linhas = [];
for (const luas of [Number(process.argv[2])]) {
  const ciclo = { idadeDias: luas * 7 + 1, luas, dia: {}, semana: {}, adulto: { correr: 400 }, pesos: {}, escolhas: [], lembrar: [], viuDia: true, viuNoite: false, relatorioAberto: false, opcoes: [],
    mudancas: [op('arquetipo', 'patas_longas'), op('elemento', 'vento'), ...Array(luas - 2).fill(0).map(() => op('desempenho', 'passada'))] };
  const vida = { versao: 1, relogioS: 9 * 86400 + 9 * 3600, posicao: null, sobrevivencia: { necessidades: { fome: 1, sede: 1, sono: 1, vida: 1 }, ciclo, afinidade: 1, recusas: {}, dormindo: false, molhado: 0 } };
  const j = await abrir({ base, semente: 42, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify(vida) } });
  await j.passar(500, 16.7);
  let vmax = 0;
  for (const dir of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
    await j.toque('touchStart', [[120, 240, 1]]);
    for (let k = 1; k < 12; k++) { await j.toque('touchMove', [[120 + dir[0] * k * 9, 240 + dir[1] * k * 14, 1]]); await j.passar(33, 16.7); }
    await j.toque('touchEnd', []);
    vmax = Math.max(vmax, await j.ev(async () => {
      const g = window.__GALAPAGO__; const v = []; let ox = g.origem.x + g.corpo.pos.x / 32, oz = g.origem.y + g.corpo.pos.y / 32;
      for (let q = 0; q < 40; q++) { await window.__caca.passar(100, 1000 / 60); const x = g.origem.x + g.corpo.pos.x / 32, z = g.origem.y + g.corpo.pos.y / 32; v.push(Math.hypot(x - ox, z - oz) / (6 / 60)); ox = x; oz = z; }
      return v.sort((a, b) => b - a)[2];
    }));
  }
  linhas.push({ luas, 'horas reais': +(luas * 7 * 386 / 3600).toFixed(1), 'trote (u/s)': +vmax.toFixed(2), 'fator no corpo': await j.ev(() => +window.__GALAPAGO__.corpo.fatorVelocidade.toFixed(2)), erros: j.erros.length });
  await j.fechar();
}
console.table(linhas); process.exit(0);
