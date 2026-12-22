// Cetico 7: atravessa a MESMA cratera cheia, com a neve que ficou e com a neve tirada à mão (controle); mede o tempo real da travessia.
import { inverno } from '../r3_estacoes_neve/base.mjs';
const j = await inverno({ semente: +(process.argv[2] ?? 42), pref: { 'galapago-sobrevivencia': '0', 'galapago-hab-cratera': '1' }, largura: 300, altura: 400 });
const c = await j.ev(async () => { window.PX = 32; const g = G; g.corpo._autonomia = () => {}; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 });
  let c = corredor(8); por(c.x, c.z); g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40); for (let k = 0; k < 90; k++) { await __caca.passar(400, 50); if (g.superficie.amostrar(c.x1, c.z1).neve > .95) break; }
  g.clima.forcar('nublado', -8); g.tempo.definirVelocidade(1);
  // beira: ponto seco com água a 2-3 u, olhando para longe dela
  const o = g.origem; let b = null, bd = 1e9; for (let x = o.x + 25; x < o.x + 55; x++) for (let z = o.y + 25; z < o.y + 55; z++) { if (g.profundidadeAgua(x, z) > 0) continue; let da = 9, dir = null; for (let a = 0; a < 16; a++) for (let r = 1; r < 6; r += .5) { const ux = Math.cos(a * Math.PI / 8), uz = Math.sin(a * Math.PI / 8); if (g.profundidadeAgua(x + ux * r, z + uz * r) > .1 && r < da) { da = r; dir = { x: ux, y: uz }; } } const d = Math.hypot(x - o.x - 40, z - o.y - 40); if (da >= 4 && da <= 5 && d < bd && g.superficie.amostrar(x, z).neve > .9) { bd = d; b = { x, z, dir, da }; } }
  por(b.x, b.z); g.corpo.olhar = b.dir; await __caca.passar(500, 1000 / 60); return b; });
const n0 = await j.ev(() => G.edicoesRelevo.length);
await j.toque('touchStart', [[150, 200, 1]]); await j.passar(900); await j.toque('touchEnd', []); await j.passar(20000, 50); // segurar parada = cratera
console.log(JSON.stringify(c), 'crateras', n0, '->', await j.ev(() => G.edicoesRelevo.length));
console.log(JSON.stringify(await j.ev(async (n0) => { const g = G, e = g.edicoesRelevo.at(-1); if (g.edicoesRelevo.length === n0) return 'sem cratera';
  const pts = []; for (let d = -2; d <= 2; d += .5) pts.push([e.x + d, e.z]); const olha = () => pts.map(([x, z]) => `${g.profundidadeAgua(x, z).toFixed(2)}/${g.superficie.amostrar(x, z).neve.toFixed(2)}/${g.corpo.terreno.fatorVelocidade((x - g.origem.x) * PX, (z - g.origem.y) * PX).toFixed(2)}`);
  const r = { 'prof/neve/fator': olha() }; const s = g.superficie, nv = s.neve.slice(), pg = s.pegada.slice();
  const anda = async () => { por(e.x - 1.4, e.z); await __caca.passar(300, 1000 / 60); ir(e.x - 1.4, e.z, e.x + 1.4, e.z); let k = 0; for (; k < 900 && g.corpo.emRota(); k++) { __caca.quadro(1000 / 60); if (k % 20 === 0) await new Promise((r) => setTimeout(r)); } return { s: +(k / 60).toFixed(2), chegou: +(g.origem.x + g.corpo.pos.x / PX - e.x).toFixed(2) }; };
  r.comNeve = await anda(); s.neve.set(nv); s.pegada.set(pg); s.neve.fill(0); r.controleFator = olha(); r.semNeve = await anda(); return r; }, n0), null, 1)); console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
