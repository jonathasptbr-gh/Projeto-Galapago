// O mesmo do tronco_some, pelo GESTO real (segurar parada, CRATERA ligada): ela a 1,5 m do lado do tronco, virada para ele. ESPERADO: tronco fica. OBTIDO: some.
import { abrir } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
const [semente = 6, qual = 0] = process.argv.slice(2).map(Number);
const j = await abrir({ semente, base: await servir(), pref: { 'galapago-hab-cratera': '1' } }); await j.passar(300);
const f = await j.ev((q) => { const g = __GALAPAGO__, o = g.origem; const l = g.cenaJanela.caidas().filter((f) => [f.x0, f.x1].every((x) => x > o.x + 8 && x < o.x + 72) && [f.z0, f.z1].every((z) => z > o.y + 8 && z < o.y + 72)); const f = l[q], L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), ux = (f.x1 - f.x0) / L, uz = (f.z1 - f.z0) / L; const cx = f.x0 + ux * 2.8, cz = f.z0 + uz * 2.8, c = g.corpo; c.cancelarRota(); c._autoEspera = 1e9; c.pos = { x: (cx - uz * 3 - o.x) * 32, y: (cz + ux * 3 - o.y) * 32 }; c.olhar = { x: uz, y: -ux }; return { ...f, L }; }, qual);
const conta = () => j.ev(([x, z]) => { const g = __GALAPAGO__; return { tronco: g.cenaJanela.caidas().some((v) => Math.hypot(v.x0 - x, v.z0 - z) < .05), crateras: g.edicoesRelevo.map((e) => [e.x, e.z, +(Math.hypot(e.x - x, e.z - z)).toFixed(2)]) }; }, [f.x0, f.z0]);
await j.passar(200); console.log(`semente ${semente}: tronco ${f.tipo} de ${f.L.toFixed(1)} m, pé em ${f.x0.toFixed(1)}/${f.z0.toFixed(1)}`, JSON.stringify(await conta()));
await j.toque('touchStart', [[120, 300, 1]]); for (let k = 0; k < 12; k++) { await new Promise((r) => setTimeout(r, 50)); await j.passar(50); } await j.toque('touchEnd', []);
for (let k = 0; k < 20; k++) { await j.passar(200); await new Promise((r) => setTimeout(r, 40)); }
const d = await conta(); console.log('depois (última coluna: distância do pé ao centro; o fundo sem planta vai a 2,35 m)', JSON.stringify(d)); console.log(`>>> ESPERADO tronco no lugar; OBTIDO ${d.tronco ? 'no lugar' : 'SUMIU'}`, j.erros.slice(0, 2));
await j.fechar(); process.exit(0);
