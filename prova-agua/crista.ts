import { primeiraMontanha } from '@w/sim/mapa/montanha'; import { riosNoVale } from '@t/apoio/rios_no_vale';
for (const s of process.argv.slice(2).map(Number)) { const m = primeiraMontanha(s), R = 620, c = riosNoVale(m.x - R, m.z - R, m.x + R, m.z + R, s, 4, 480, R); console.log(s, c.crista, c.pior.toFixed(2), c.umLado, c.sobe, c.pontos); }
