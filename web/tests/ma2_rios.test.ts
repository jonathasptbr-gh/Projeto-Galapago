import { afterEach, describe, expect, it } from 'vitest';
import { aguaEm, baciasDescritasNaArea, esquecerBacias, type Rio } from '../src/sim/mapa/hidrografia';
import { MONTANHA, RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, alturaProcedural, baseJogo, rampasDoRelevo } from '../src/sim/mapa/relevo';
import { REGRA_RELEVO } from '../src/sim/mundo';
import { naParedeDaQueda } from './apoio/quedas';

/**
 * MA2 (B84): na montanha todo rio só desce e corre no fundo de um vale. Medido
 * na água como o jogo a desenha (`aguaFixaEm`: a mesma lâmina e a mesma
 * corrente), a cada 2 u de cada rio, em dez sementes.
 */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];

afterEach(() => {
  MONTANHA.ligada = false;
  esquecerBacias();
});

/** Os rios que nascem na montanha da semente, com os da mesma bacia. */
function riosDaMontanha(s: number): { r: Rio; rios: Rio[] }[] {
  const m = primeiraMontanha(s), R = RAIO_MACICO;
  return baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)
    .flatMap((b) => b.rios.map((r) => ({ r, rios: b.rios }))).filter(({ r }) => pesoDaMontanha(r.pontos[0], r.pontos[1], s) > 0.9);
}

/** Os rios de uma semente vão em partes, um a um em rodízio: a rocha fria deles custa dezenas de segundos. */
const PARTES = [0, 1, 2, 3];
const vazio = () => ({ pontos: 0, secos: 0, sobe: 0, maiorSubida: 0, contra: 0, umLado: 0, crista: 0, piorCrista: 0, noAr: 0, cortinaNoAr: 0 });

/** O que se vê ao seguir os rios da montanha da semente, da nascente à foz, somado a `r`: os da parte dada. */
function seguirRios(s: number, parte: number, r = vazio()) {
  const m = primeiraMontanha(s), R = RAIO_MACICO;
  const rios = baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo).flatMap((b) => b.rios)
    .filter((rio) => rio.pontos.some((_, i) => i % 2 === 0 && pesoDaMontanha(rio.pontos[i], rio.pontos[i + 1], s) >= 0.5));
  for (const rio of rios.filter((_, i) => i % PARTES.length === parte)) {
    const nf = rio.fino.length / 2 - 1, n = rio.niveis.length - 1;
    let antes = Infinity;
    for (let i = 8; i < nf - 8; i += 4) {
      const x = rio.fino[i * 2], z = rio.fino[i * 2 + 1];
      if (pesoDaMontanha(x, z, s) < 0.5) continue;
      r.pontos++;
      const agua = aguaFixaEm(x, z, s);
      if (!agua) { r.secos++; continue; }
      if (agua.nivel > antes + 0.02) { r.sobe++; r.maiorSubida = Math.max(r.maiorSubida, agua.nivel - antes); }
      antes = agua.nivel;
      const adiante = aguaFixaEm(x + agua.direcao.x * 1.5, z + agua.direcao.y * 1.5, s);
      if (adiante && adiante.nivel > agua.nivel + 0.02) r.contra++;
      // O chão dos dois lados, até 12 u da beira: o mais baixo de cada um.
      const tx = rio.fino[i * 2 + 4] - rio.fino[i * 2 - 4], tz = rio.fino[i * 2 + 5] - rio.fino[i * 2 - 3], l = Math.hypot(tx, tz) || 1;
      const beira = rio.raios[Math.round((i / nf) * n)] * 0.84 + 0.4;
      const lado = (q: number): number => Math.min(...[3, 5, 8, 12].map((d) =>
        alturaProcedural(x - (tz / l) * q * (beira + d), z + (tx / l) * q * (beira + d), s)));
      // Rente à borda de uma cachoeira um lado da medida, meio torta, já pode ser o de baixo: folga própria.
      const k = Math.round((i / nf) * n), cortina = Math.max(rio.queda[k - 1], rio.queda[k], rio.queda[k + 1] ?? 0) > 0.65;
      // B80: o chão seco rente à água (até ~3 u) não fica sob ela.
      for (const q of [1, -1]) for (let d = 0.5; d < beira + 3; d += 0.5) {
        const px = x - (tz / l) * q * d, pz = z + (tx / l) * q * d;
        if (aguaFixaEm(px, pz, s)) continue;
        const h = agua.nivel - alturaProcedural(px, pz, s);
        if (cortina) r.cortinaNoAr = Math.max(r.cortinaNoAr, h - Math.max(rio.queda[k - 1], rio.queda[k], rio.queda[k + 1] ?? 0));
        else if (h > 0.5) { r.noAr++; break; }
      }
      if (cortina) continue;
      const a = agua.nivel - lado(1), c = agua.nivel - lado(-1);
      if (Math.max(a, c) > 0.3) r.umLado++;
      if (Math.min(a, c) > 0.3) r.crista++;
      r.piorCrista = Math.max(r.piorCrista, Math.min(a, c));
    }
  }
  return r;
}

describe('MA2: os rios da montanha', () => {
  describe.each(SEMENTES)('semente %i', (s) => {
    const r = vazio();
    it.each(PARTES)('a água só desce, rios da parte %i', (parte) => {
      MONTANHA.ligada = true;
      expect(seguirRios(s, parte, r).maiorSubida).toBeLessThan(0.5);
    });

    it('a água só desce, a corrente vai junto e o rio corre no fundo do vale', () => {
    expect(r.pontos).toBeGreaterThan(800);
    expect(r.secos / r.pontos).toBeLessThan(0.005);
    // Só junto da foz, onde a água de um rio puxa a do outro.
    expect(r.sobe / r.pontos).toBeLessThan(0.003);
    expect(r.maiorSubida).toBeLessThan(0.5);
    expect(r.contra / r.pontos).toBeLessThan(0.004);
    // Antes: 26 a 37% dos trechos com um lado mais baixo que a água, e cristas de até 10 u.
    expect(r.umLado / r.pontos).toBeLessThan(0.08);
    expect(r.crista / r.pontos).toBeLessThan(0.015);
    expect(r.piorCrista).toBeLessThan(1.3);
    expect(r.noAr / r.pontos).toBeLessThan(0.01);
    // O chão ao lado da cortina não fica abaixo do pé dela.
    expect(r.cortinaNoAr).toBeLessThan(0.5);
    });
  });

  it.each(SEMENTES)('semente %i: muitas cachoeiras pequenas, algumas médias e poucos lagos, planos, no alto', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), R = RAIO_MACICO;
    let pequenas = 0, medias = 0, maior = 0, lagos = 0;
    for (const b of baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)) for (const r of b.rios) {
      for (let i = 0, cai = 0; i < r.queda.length; i++) {
        // Espuma só onde a água cai.
        if (r.queda[i] > 0.02) expect(r.niveis[i] - r.niveis[i + 1]).toBeGreaterThan(r.queda[i] - 0.01);
        if (r.queda[i] > 0.65) { cai += r.queda[i]; continue; }
        if (cai >= 6) medias++; else if (cai >= 1) pequenas++;
        maior = Math.max(maior, cai);
        cai = 0;
      }
      if (!r.lago) continue;
      for (let i = 1; i < r.lago.length; i++) {
        if (r.lago[i] === 0 || r.lago[i - 1] > 0) continue;
        lagos++;
        // O lago inteiro num nível só, com água que cobre e chão no fundo dela.
        let f = i, meio = i;
        while (f + 1 < r.lago.length && r.lago[f + 1] > 0) { f++; if (r.raios[f] > r.raios[meio]) meio = f; }
        expect(r.niveis[i] - r.niveis[f]).toBeLessThan(0.01);
        const x = r.pontos[meio * 2], z = r.pontos[meio * 2 + 1], agua = aguaFixaEm(x, z, s);
        expect(agua?.tipo).toBe('lago');
        expect(agua!.nivel - alturaProcedural(x, z, s)).toBeGreaterThan(0.8);
        expect(agua!.nivel - alturaProcedural(x, z, s)).toBeLessThan(2.5);
        // Nem a rocha do paredão fura a lâmina.
        for (let a = 0; a < 16; a++) for (const q of [0.2, 0.45, 0.6]) {
          const d = 0.7 * r.raios[meio] * q;
          expect(alturaProcedural(x + d * Math.cos((a * Math.PI) / 8), z + d * Math.sin((a * Math.PI) / 8), s)).toBeLessThan(r.niveis[meio]);
        }
      }
    }
    expect(pequenas).toBeGreaterThan(30);
    expect(medias).toBeLessThan(8);
    expect(maior).toBeGreaterThan(5);
    expect(maior).toBeLessThan(25);
    expect(lagos).toBeGreaterThan(2);
    expect(lagos).toBeLessThan(13);
  });

  // A margem recortada do lago não fura o leito do rio que ainda corre acima dele: era uma subida de 1,7 u.
  it.each(PARTES)('semente 40: o lago ao lado não puxa a água do rio para baixo, rios da parte %i', (parte) => {
    MONTANHA.ligada = true;
    const r = seguirRios(40, parte);
    expect(r.pontos).toBeGreaterThan(0);
    expect(r.maiorSubida).toBeLessThan(0.5);
  });

  // O vale, a margem erguida e a volta da nascente acabam no chão da encosta, sem parede: havia até 13 u.
  it.each([22, 28, 44, 42])('semente %i: o vale não deixa degrau no chão até 45 u do rio', (s) => {
    MONTANHA.ligada = true;
    const chao = (x: number, z: number): number => aguaEm(x, z, s, baseJogo).chao;
    let degraus = 0, pior = 0;
    for (const { r } of riosDaMontanha(s)) for (let i = 2; i < r.fino.length / 2 - 3; i += 32) {
      const x = r.fino[i * 2], z = r.fino[i * 2 + 1], tx = r.fino[i * 2 + 2] - x, tz = r.fino[i * 2 + 3] - z, l = Math.hypot(tx, tz) || 1;
      if (pesoDaMontanha(x, z, s) < 0.5) continue;
      for (const q of [1, -1]) for (let d = 0.5, a = chao(x, z), solo = baseJogo(x, z, s); d < 45; d += 0.5) {
        const px = x - (tz / l) * q * d, pz = z + (tx / l) * q * d, h = chao(px, pz), b = baseJogo(px, pz, s);
        // O que o rio acrescenta à inclinação que a encosta já tinha.
        const degrau = Math.abs(h - a) - Math.abs(b - solo);
        if (degrau > 1.2 && !aguaFixaEm(px, pz, s) && !naParedeDaQueda(px, pz, s)) { degraus++; pior = Math.max(pior, degrau); }
        a = h;
        solo = b;
      }
    }
    expect(degraus).toBeLessThan(6);
    expect(pior).toBeLessThan(3);
  });

  // A beira do rio, que a trilha não molda, já cortou uma nestas sementes.
  it.each([1, 215, 304].flatMap((s) => PARTES.map((p) => [s, p])))('semente %i, parte %i: as trilhas, também as que cruzam um rio, se andam de ponta a ponta', (s, parte) => {
    MONTANHA.ligada = true;
    const cruzam = rampasDoRelevo(s).filter((eixo) => eixo.some(([x, z]) => aguaFixaEm(x, z, s)));
    expect(cruzam.length).toBeGreaterThan(0);
    for (const pontos of rampasDoRelevo(s).filter((_, i) => i % PARTES.length === parte)) {
      const alturas = new Map<string, number>(), faixa = new Set<string>(), visto = new Set<string>();
      const h = (i: number, j: number): number => {
        const k = `${i},${j}`;
        let v = alturas.get(k);
        if (v === undefined) alturas.set(k, v = alturaProcedural(i / 2, j / 2, s));
        return v;
      };
      // Uma faixa de 8 u de cada lado do eixo, na treliça de 0,5 u do chão.
      for (const [x, z] of pontos) for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) {
        if (Math.hypot(i, j) <= 16) faixa.add(`${Math.floor(x * 2) + i},${Math.floor(z * 2) + j}`);
      }
      const fila: [number, number][] = [];
      const entrar = (i: number, j: number): void => {
        const k = `${i},${j}`;
        if (visto.has(k) || !faixa.has(k)) return;
        const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
        // Os dois triângulos da célula abaixo do que ela sobe a pé.
        if (Math.max(Math.hypot(b - a, d - b), Math.hypot(d - c, c - a)) > 0.5 * Math.tan((REGRA_RELEVO.andarMaxGraus * Math.PI) / 180)) return;
        visto.add(k);
        fila.push([i, j]);
      };
      const junto = ([x, z]: readonly [number, number], f: (i: number, j: number) => void): void => {
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) f(Math.floor(x * 2) + i, Math.floor(z * 2) + j);
      };
      junto(pontos[0], entrar);
      for (let p = fila.pop(); p; p = fila.pop()) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) entrar(p[0] + i, p[1] + j);
      let chega = false;
      junto(pontos[pontos.length - 1], (i, j) => { chega ||= visto.has(`${i},${j}`); });
      expect(chega).toBe(true);
    }
  });

  it('o rio dá voltas (desvia do espigão e da pedra dura) e nasce depois da lombada', () => {
    MONTANHA.ligada = true;
    let volta = 0, lombada = 0;
    const sementes = [1, 2, 3, 42, 99];
    for (const s of sementes) {
      let comprido = 0, reto = 0;
      for (const { r } of riosDaMontanha(s)) {
        const n = r.niveis.length - 1;
        comprido += 2 * n;
        reto += Math.hypot(r.pontos[n * 2] - r.pontos[0], r.pontos[n * 2 + 1] - r.pontos[1]);
        for (let i = 0, menor = Infinity; i <= n; i++) {
          const h = baseJogo(r.pontos[i * 2], r.pontos[i * 2 + 1], s);
          menor = Math.min(menor, h);
          lombada = Math.max(lombada, h - menor);
        }
      }
      volta += comprido / reto / sementes.length;
    }
    expect(volta).toBeGreaterThan(1.12);
    expect(lombada).toBeLessThan(5.5);
  });

  it('dois rios da montanha não correm lado a lado: quem encosta no principal deságua nele', () => {
    MONTANHA.ligada = true;
    const sementes = [23, 27, 43];
    let lado = 0;
    for (const s of sementes) {
      let perto = 0, pontos = 0;
      for (const { r, rios } of riosDaMontanha(s)) for (let i = 1; i < r.niveis.length - 13; i++) {
        pontos++;
        if (rios.some((o) => o !== r && o.niveis.some((_, j) =>
          Math.hypot(o.pontos[j * 2] - r.pontos[i * 2], o.pontos[j * 2 + 1] - r.pontos[i * 2 + 1]) - 0.7 * (o.raios[j] + r.raios[i]) < 6))) perto++;
      }
      lado += perto / pontos / sementes.length;
    }
    expect(lado).toBeLessThan(0.05);
  });

  it('sem MONTANHA nenhum rio tem lago do alto nem cortina', () => {
    for (const s of SEMENTES.slice(0, 3)) {
      const m = primeiraMontanha(s), R = RAIO_MACICO;
      for (const b of baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)) for (const r of b.rios) {
        expect(r.lago).toBeNull();
        expect(Math.max(0, ...r.queda)).toBeLessThan(0.65);
      }
    }
  });
});
