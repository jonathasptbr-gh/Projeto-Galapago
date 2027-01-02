/** As provas da regra nova: as medidas de hoje, e o que não pode acontecer (cruzar, subir, morrer no seco, mudar com a ordem). */
import { createHash } from 'node:crypto';
import { PASSO_BACIA, baciaEm } from '../../src/sim/mapa/bacia';
// @ts-expect-error `junta.mjs` a abre só no pacote do ensaio.
import { TIGELA } from '../../src/sim/mapa/montanha';
import { NA_MONTANHA, cruzamentos, esquecer, fimDaRegiao, somaEm, monteEm, regiao, regiaoEm, regioesNaArea, type Trecho } from './regra';

TIGELA.quanto = Number(process.env.TIGELA ?? 1);
const MEIO = 2000, dentro = (x: number, z: number): boolean => Math.abs(x) < MEIO && Math.abs(z) < MEIO;
const pct = (a: number, b: number): number => +((100 * a) / b).toFixed(1);
const q = (v: number[], p: number): number => v[Math.min(v.length - 1, Math.floor(p * v.length))] ?? 0;

/** Sobe do ponto `k` do rio `r` sempre pelo mais largo; devolve o rio em que acaba. */
function sobe(rios: Trecho[], r: number, k: number): number {
  for (;;) {
    let melhor = -1, no = -1;
    rios.forEach((o, i) => { if (o.em === r && o.no <= k && o.no > no) { no = o.no; melhor = i; } });
    if (melhor < 0) return r;
    const juntos = rios.flatMap((o, i) => (o.em === r && o.no === no ? [i] : []));
    const meu = no > 0 ? rios[r].raio[no - 1] : -1; // raio logo acima do encontro
    const largo = juntos.reduce((a, b) => (rios[b].raio.at(-1)! > rios[a].raio.at(-1)! ? b : a));
    if (rios[largo].raio.at(-1)! > meu) { r = largo; k = rios[r].x.length - 1; } else k = no - 1;
  }
}

for (const a of process.argv.slice(2)) {
  const s = Number(a);
  esquecer();
  const t0 = performance.now(), R = regioesNaArea(MEIO, s), ms = performance.now() - t0;
  let n = 0, nM = 0, tn = 0, tM = 0, corteBaixo = 0, comp = 0, compFora = 0, chega = 0, pontos = 0, pontosM = 0, chegaM = 0, sobeNivel = 0, seco = 0, mais = 0, atravessa = 0, direto = 0, semRio = 0;
  let ondeCorte: number[] = [];
  const corteP: number[] = [], comps: number[] = [], compsFora: number[] = [], corte: number[] = [], enche: number[] = [], portas: number[] = [], retas: number[] = [], ateFim: number[] = [];
  const segs: Array<[number, number, number, number, number, number]> = [];
  R.forEach((g, gi) => {
    g.rios.forEach((r, ri) => {
      const id = gi * 1000 + ri;
      tn++; if (r.soma >= NA_MONTANHA) tM++;
      if (dentro(r.x[0], r.z[0])) { n++; if (r.soma >= NA_MONTANHA) nM++; }
      let c = 0;
      for (let k = 1; k < r.x.length; k++) {
        const l = Math.hypot(r.x[k] - r.x[k - 1], r.z[k] - r.z[k - 1]);
        c += l;
        if (r.nivel[k] > r.nivel[k - 1] + 1e-9) sobeNivel++;
        segs.push([r.x[k - 1], r.z[k - 1], r.x[k], r.z[k], id, k]);
        if (!dentro(r.x[k], r.z[k])) continue;
        comp += l; if (!r.deMontanha) compFora += l;
        if (somaEm(r.x[k], r.z[k], s).soma < NA_MONTANHA) { corteP.push(r.chao[k] - r.nivel[k]); if (r.chao[k] - r.nivel[k] > corteBaixo) { corteBaixo = r.chao[k] - r.nivel[k]; ondeCorte = [Math.round(r.x[k]), Math.round(r.z[k])]; } }
        corte.push(r.chao[k] - r.nivel[k]); enche.push(r.nivel[k] - r.chao[k]);
        pontos++; const f = g.rios[sobe(g.rios, ri, k)].soma >= NA_MONTANHA; if (f) chega++;
        if (r.deMontanha) { pontosM++; if (f) chegaM++; }
      }
      (r.deMontanha ? comps : compsFora).push(c);
      if (r.deMontanha) { let t = c, o = r; while (o.em >= 0) { const no = o.no; o = g.rios[o.em]; for (let k = no + 1; k < o.x.length; k++) t += Math.hypot(o.x[k] - o.x[k - 1], o.z[k] - o.z[k - 1]); } ateFim.push(t); }
      const d = r.em < 0 ? g.fim : { x: g.rios[r.em].x[r.no], z: g.rios[r.em].z[r.no] };
      if (Math.hypot(r.x.at(-1)! - d.x, r.z.at(-1)! - d.z) > 0.01) seco++;
      if (r.em >= 0 && g.rios[r.em].deMontanha && !r.deMontanha && r.raio.at(-1)! >= g.rios[r.em].raio[Math.max(0, r.no - 1)]) mais++;
      // O trecho mais comprido que não sai 3 u da própria corda.
      let melhor = 0;
      for (let a = 0, b = 1; b < r.x.length; b++) {
        for (;;) {
          const L = Math.hypot(r.x[b] - r.x[a], r.z[b] - r.z[a]) || 1;
          let reto = true;
          for (let m = a + 1; m < b && reto; m++) reto = Math.abs((r.x[b] - r.x[a]) * (r.z[m] - r.z[a]) - (r.z[b] - r.z[a]) * (r.x[m] - r.x[a])) / L < 3;
          if (reto) { if (L > melhor) melhor = L; break; }
          a++;
        }
      }
      retas.push(melhor);
    });
    // Portas: por quantas divisas de bacia pequena os rios passam.
    const por = new Map<string, number>();
    for (const r of g.rios) for (let k = 1, antes = baciaEm(r.x[0], r.z[0], s); k < r.x.length; k++) {
      const b = baciaEm(r.x[k], r.z[k], s);
      if (b.gx !== antes.gx || b.gz !== antes.gz) for (const o of [antes, b]) por.set(`${o.gx},${o.gz}`, (por.get(`${o.gx},${o.gz}`) ?? 0) + 1);
      antes = b;
    }
    portas.push(...por.values());
    for (const l of g.lagos) if (dentro(l.x, l.z)) { const b = baciaEm(l.x, l.z, s); if (l.tipo === 'atravessa') atravessa++; else if (por.has(`${b.gx},${b.gz}`)) direto++; else semRio++; }
  });
  // Rio que cruza rio: todo par de segmentos de rios diferentes, menos no encontro.
  const cruza = cruzamentos(R.flatMap((g) => g.rios)), onde = cruza.map((c) => `${Math.round(c.x)},${Math.round(c.z)}`), calmas = R.map((g) => +g.calma.toFixed(1));
  // Quanto se anda, de um lugar qualquer, até água corrente.
  const ate: number[] = [];
  for (let z = -MEIO + 50; z < MEIO; z += 100) for (let x = -MEIO + 50; x < MEIO; x += 100) { let d = Infinity; for (let k = 0; k < segs.length; k += 2) d = Math.min(d, (segs[k][0] - x) ** 2 + (segs[k][1] - z) ** 2); ate.push(Math.sqrt(d)); }
  ate.sort((x, y) => x - y);
  // A ordem da visita não muda nada.
  const resumo = (): string => createHash('sha1').update(JSON.stringify(R.map(({ i, j }) => { const { ms: _, ...g } = regiao(i, j, s); return g; }))).digest('hex').slice(0, 10);
  const h1 = resumo();
  esquecer();
  for (const g of [...R].reverse()) { regiaoEm(g.fim.x + 700, g.fim.z - 300, s); regiao(g.i, g.j, s); }
  const igual = h1 === resumo();
  // As montanhas: a mais perto do começo, e o menor vão entre duas.
  let dIni = Infinity, vao = Infinity; const ms_: number[] = R.map((g) => g.ms);
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const m = monteEm(i, j, s); dIni = Math.min(dIni, Math.hypot(m.x, m.z)); for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const o = monteEm(i + di, j + dj, s); vao = Math.min(vao, Math.hypot(o.x - m.x, o.z - m.z)); } }
  const r0 = regiaoEm(0, 0, s), f0 = fimDaRegiao(r0.i, r0.j, s), lagoIni = Math.hypot(f0.x, f0.z) < PASSO_BACIA;
  for (const v of [comps, compsFora, corteP, corte, enche, portas, retas, ateFim, ms_]) v.sort((x, y) => x - y);
  console.log(JSON.stringify({
    s, regioes: R.length, nascentes: n, naMontanha: pct(nM, n), inteiras: [tM, tn, pct(tM, tn)], km: +(comp / 1000).toFixed(1), pctCompFora: pct(compFora, comp), subindoTudo: pct(chega, pontos), subindoDaMontanha: pct(chegaM, pontosM),
    rioMediana: Math.round(q(ateFim, 0.5)), rioMax: Math.round(ateFim.at(-1)!), foraMediana: Math.round(q(compsFora, 0.5)), cruzam: cruza.length, calmas, onde: onde.slice(0, 4), sobeNivel, seco, foraMaisLargo: mais, igual,
    ateAgua: [q(ate, 0.5), q(ate, 0.9), q(ate, 1)].map(Math.round), lagos: { atravessa, direto, semRio }, cortePlanicie: [q(corteP, 0.5), q(corteP, 0.9), q(corteP, 0.99), corteBaixo].map((v) => +v.toFixed(1)), ondeCorte, corte: [q(corte, 0.5), q(corte, 0.9), q(corte, 0.99), q(corte, 1)].map((v) => +v.toFixed(1)), enche: [q(enche, 0.9), q(enche, 0.99), q(enche, 1)].map((v) => +v.toFixed(1)),
    portas: [q(portas, 0.5), q(portas, 0.9), q(portas, 1)], reta: [q(retas, 0.9), q(retas, 1)].map(Math.round), dIni: Math.round(dIni), vao: Math.round(vao), lagoIni, msRegiao: [q(ms_, 0.5), q(ms_, 1)].map(Math.round), ms: Math.round(ms),
  }));
}
