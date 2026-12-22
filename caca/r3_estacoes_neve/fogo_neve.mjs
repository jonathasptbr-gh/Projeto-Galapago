// Prova: o fogo lê a neve SÓ debaixo dela. Mesma mata coberta de neve, mesma célula-alvo:
// com ela pisando na neve o fogo não pega; com ela num ponto sem neve (água rasa, trilha gasta) pega.
// ESPERADO: o resultado depende da neve na célula que pega fogo, não de onde ela está.
import { inverno } from './base.mjs';
const j = await inverno({ pref: { 'galapago-sobrevivencia': '0' } });
console.log(JSON.stringify(await j.ev(async () => {
  window.PX = 32; const g = G; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); g.clima.forcar('chuva', -5); g.tempo.definirVelocidade(40);
  g.corpo._autonomia = () => {};
  const o0 = g.origem; let c = corredor(8);
  por(c.x, c.z);
  for (let k = 0; k < 90; k++) { await __caca.passar(500, 50); if (g.superficie.amostrar(c.x1, c.z1).neve > .95) break; }
  g.clima.forcar('limpo', -8); g.tempo.definirVelocidade(1); await __caca.passar(3000, 50);
  const o = g.origem; const f = g.fogo; const neve = (x, z) => g.superficie.amostrar(x, z).neve;
  // alvos: células com combustível e neve > 0,9
  const alvos = []; for (let z = 25; z < 55; z++) for (let x = 25; x < 55; x++) { const i = f.indice({ x, y: z }); if (f.combustivel(i) > .5 && f.umidadeBase[i] < .5 && neve(o.x + x + .5, o.y + z + .5) > .9) alvos.push([x, z]); }
  // lugares dela
  const seco = corredor(6, (x, z) => neve(x, z) > .9);
  let raso = null, bd = 1e9; for (let x = o.x + 20; x < o.x + 60; x += .5) for (let z = o.y + 20; z < o.y + 60; z += .5) { const p = g.profundidadeAgua(x, z); const d = Math.hypot(x - o.x - 40, z - o.y - 40); if (p > .02 && p < .3 && neve(x, z) < .1 && d < bd) { bd = d; raso = { x, z }; } }
  const R = [];
  // gasta uma trilha: vai e volta
  const testar = async (nome, prep) => {
    await prep(); await __caca.passar(300, 1000 / 60);
    const x = o.x + g.corpo.pos.x / PX, z = o.y + g.corpo.pos.y / PX;
    // acende pelo caminho do jogo: um impacto de tiro com fogo na célula
    const al = alvos.filter((_, i) => i % Math.ceil(alvos.length / 12) === 0); let pegou = 0, cel = 0;
    const an = g.corpo.drenarImpactos; const fila = al.map(([cx, cz]) => ({ x: (cx + .5) * PX, y: (cz + .5) * PX }));
    let i = 0; g.corpo.drenarImpactos = () => (i < fila.length ? [fila[i++]] : []);
    const antes = new Set(f.ativos()); let picos = 0;
    for (let k = 0; k < 240; k++) { __caca.quadro(1000 / 60); picos = Math.max(picos, f.queimando()); if (k === fila.length + 1) pegou = f.queimando(); if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0)); }
    g.corpo.drenarImpactos = an;
    R.push({ nome, neveSobEla: +neve(x, z).toFixed(2), tiros: fila.length, celulasEmChamasLogoApos: pegou, pico: picos, neveNasQueQueimam: +Math.min(...al.map(([a, b]) => neve(o.x + a + .5, o.y + b + .5))).toFixed(2) });
  };
  await testar('na neve', async () => por(seco.x, seco.z));
  if (raso) await testar('com as patas na agua rasa', async () => por(raso.x, raso.z));
  await testar('na neve de novo', async () => por(seco.x1, seco.z1));
  return { R, seco, raso, nAlvos: alvos.length };
}), null, 1)); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
