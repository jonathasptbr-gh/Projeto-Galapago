import { abrir, fim } from '../r3_combate/base.mjs';
// Marca o caçador, depois deita (toque nela). Sem forçar MOTIVO se arg 'natural'. Controle: sem marca.
const [, , sem = '13', marcar = 'sim', bt = 'chamarCarnivoro', motivo = 'fome'] = process.argv; const i = bt === 'chamarHerbivoro' ? 2 : 1, esp = i === 2 ? 'herbivoro' : 'carnivoro';
const j = await abrir({ semente: +sem }); if (motivo === 'fome') await j.ev(() => T.clicar('motivoTeste')); await j.ev(() => T.clicar('baixarFomeSono')); await j.passar(500);
await j.ev((b) => T.clicar(b), bt); await j.passar(200);
if (marcar === 'sim') for (let k = 0; k < 10 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); k++) { await j.tocarBicho(i); await j.passar(400); }
await j.toqueEm(...(await j.ev(() => T.tela(__GALAPAGO__.corpo.pos)))); await j.passar(400);
let p0 = await j.perigo(), mord = 0, golpes = 0, acordada = 0; console.log('marca', await j.ev(() => __GALAPAGO__.corpo.marcaId), 'dormindo', p0.s.dormindo, 'fome', p0.s.fome, 'vida', p0.s.vida);
for (let k = 0; k < 170; k++) { await j.passar(100, 25); const p = await j.perigo(), a = p0.c[esp], b = p.c[esp]; if (!p.s.dormindo) acordada++; if (a && (!b || b.vida < a.vida - 0.01)) { mord++; console.log((k / 10).toFixed(1) + 's mordida dela: dormindo', p.s.dormindo, 'vida dele', a.vida, '->', b?.vida, a.estado, '->', b?.estado, 'fome dela', p.s.fome); } if (p.s.vida < p0.s.vida - 0.02) golpes++; p0 = p; if (!b) break; }
console.log({ mord, golpes, amostrasAcordada: acordada, vidaDela: p0.s.vida, dele: p0.c[esp]?.vida, estado: p0.c[esp]?.estado }); await fim(j);
