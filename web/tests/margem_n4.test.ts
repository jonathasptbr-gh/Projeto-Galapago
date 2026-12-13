import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, hidroEm, type Bacia } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';

/**
 * N4 — lago pelo relevo e delta na foz. A beira do lago é a curva de nível do
 * terreno em volta (braço no vale, ponta no espigão, raso largo no lado
 * manso), não mais um disco; cada rio que chega deposita um delta que avança
 * no lago, com o canal atravessando e, nos rios largos, a barra de foz.
 */
const BACIAS: Array<[number, number, number]> = [];
for (const s of [42, 7]) for (let gz = -2; gz <= 2; gz++) for (let gx = -2; gx <= 2; gx++) BACIAS.push([s, gx, gz]);

const lagos = (): Array<[number, Bacia]> =>
  BACIAS.map(([s, gx, gz]) => [s, descreverBacia(gx, gz, s, baseJogo)] as [number, Bacia]).filter(([, b]) => !b.pantano);

/** Raio da beira do lago na direção `a`: anda do centro até a água acabar (só água de lago). */
function beiraNaDirecao(s: number, b: Bacia, a: number): number {
  let r = 0.3 * b.raioLago;
  while (r < 2 * b.raioLago && aguaEm(b.lagoX + r * Math.cos(a), b.lagoZ + r * Math.sin(a), s, baseJogo).agua?.tipo === 'lago') r += 0.1;
  return r;
}

function correlacao(xs: number[], ys: number[]): number {
  const mx = xs.reduce((p, v) => p + v, 0) / xs.length, my = ys.reduce((p, v) => p + v, 0) / ys.length;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy || 1);
}

describe('N4 — lago pelo relevo e delta na foz', () => {
  it('a beira segue a curva de nível: avança no vale, recua no espigão, e não é disco', () => {
    const cors: number[] = [];
    let naoDisco = 0, total = 0;
    for (const [s, b] of lagos()) {
      const rs: number[] = [], anom: number[] = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        // Fora da linha dos rios e dos deltas (lá a beira é a do delta).
        const x = b.lagoX + b.raioLago * Math.cos(a), z = b.lagoZ + b.raioLago * Math.sin(a);
        if (b.rios.some((r) => {
          for (let k = 0; k < r.pontos.length; k += 2) if (Math.hypot(r.pontos[k] - x, r.pontos[k + 1] - z) < 6) return true;
          return false;
        })) continue;
        rs.push(beiraNaDirecao(s, b, a));
        // Vale (> 0) ou espigão (< 0): a média do anel menos o chão, no anel
        // do raio (a grade guardada na bacia é do próprio relevo).
        let soma = 0;
        for (let j = 0; j < 32; j++) soma += baseJogo(b.lagoX + b.raioLago * Math.cos(j * Math.PI / 16), b.lagoZ + b.raioLago * Math.sin(j * Math.PI / 16), s);
        anom.push(soma / 32 - baseJogo(x, z, s));
      }
      if (rs.length < 12) continue;
      total++;
      cors.push(correlacao(anom, rs));
      if (Math.max(...rs) / Math.min(...rs) > 1.3) naoDisco++;
    }
    expect(total).toBeGreaterThan(20);
    cors.sort((p, q) => p - q);
    // Medido (sementes 42 e 7): mediana ~0,8; antes (disco com ruído) ~0.
    expect(cors[Math.floor(cors.length / 2)]).toBeGreaterThan(0.5);
    expect(naoDisco / total).toBeGreaterThan(0.6);
  });

  it('raso largo no lado manso, curto no íngreme', () => {
    const medidas: Array<[number, number]> = [];
    for (const [s, b] of lagos()) {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const rb = beiraNaDirecao(s, b, a);
        const ex = Math.cos(a), ez = Math.sin(a);
        const declive = Math.abs(baseJogo(b.lagoX + (rb + 3) * ex, b.lagoZ + (rb + 3) * ez, s) -
          baseJogo(b.lagoX + (rb + 1) * ex, b.lagoZ + (rb + 1) * ez, s)) / 2;
        // Largura do raso: da beira para dentro até o fundo passar de 0,2 u.
        let w = 0;
        while (w < rb - 0.5) {
          const x = b.lagoX + (rb - w) * ex, z = b.lagoZ + (rb - w) * ez;
          if (b.nivelLago - aguaEm(x, z, s, baseJogo).chao > 0.2) break;
          w += 0.1;
        }
        medidas.push([declive, w]);
      }
    }
    // O relevo em volta dos lagos é manso (declive quase sempre < 0,1): compara
    // o terço mais manso com o terço mais íngreme.
    medidas.sort((p, q) => p[0] - q[0]);
    const terco = Math.floor(medidas.length / 3);
    const media = (m: Array<[number, number]>) => m.reduce((p, v) => p + v[1], 0) / m.length;
    expect(terco).toBeGreaterThan(100);
    expect(media(medidas.slice(0, terco))).toBeGreaterThan(1.3 * media(medidas.slice(-terco)));
  });

  it('o delta avança no lago: terra baixa e encharcada dos lados do canal, que o atravessa até a água', () => {
    let deltas = 0, barras = 0, lados = 0, comTerra = 0;
    for (const [s, b] of lagos()) {
      for (const d of b.deltas) {
        deltas++;
        const ponto = (along: number, lado: number): [number, number] =>
          [d.x + d.ux * along - d.uz * lado, d.z + d.uz * along + d.ux * lado];
        // Os dois lados do canal, no lóbulo: terra de aluvião logo acima do
        // nível (a soleira mais a coroa), com banhado. O canal ainda serpenteia
        // dentro do lóbulo, então cada lado procura um ponto fora dele.
        let ladosDoDelta = 0;
        for (const lado of [-1, 1]) {
          let achou = false;
          // Na metade da frente, a que avança no lago.
          for (const al of [0.3, 0.45, 0.6]) for (const lf of [0.35, 0.5, 0.65]) {
            const [x, z] = ponto(d.comp * al, lado * d.larg * lf);
            const e = aguaEm(x, z, s, baseJogo);
            if (e.agua || e.borda > -1) continue;
            achou = true;
            // (Rente ao canal a margem do rio desce à faixa rasa dele, 3 cm sob a água.)
            expect(e.chao - b.nivelLago, `delta ${s} ${b.gx},${b.gz}`).toBeGreaterThan(-0.03);
            expect(hidroEm(x, z, s, baseJogo).banhado).toBeGreaterThan(0.5);
          }
          if (achou) ladosDoDelta++;
        }
        // Onde o canal serpenteia por um dos lados, a terra fica só no outro;
        // num lóbulo curto o canal largo quase o cobre (conta no total).
        if (ladosDoDelta > 0) comTerra++;
        lados += ladosDoDelta;
        // O canal atravessa o lóbulo com água: a linha do rio da boca até a
        // ponta (a barra de foz, se houver, fica além).
        const r = d.rio;
        for (let k = d.i; k < r.niveis.length; k++) {
          const x = r.pontos[k * 2], z = r.pontos[k * 2 + 1];
          if (Math.hypot(x - d.x, z - d.z) > d.comp) break;
          expect(aguaEm(x, z, s, baseJogo).agua, `canal ${s} ${b.gx},${b.gz} ${k}`).not.toBeNull();
        }
        // Além da ponta (e da barra), a linha do rio chega à água do lago.
        let lago = false;
        for (let k = d.i; k < r.niveis.length && !lago; k++) {
          if (Math.hypot(r.pontos[k * 2] - d.x, r.pontos[k * 2 + 1] - d.z) < d.comp) continue;
          lago = aguaEm(r.pontos[k * 2], r.pontos[k * 2 + 1], s, baseJogo).agua?.tipo === 'lago';
        }
        expect(lago, `lago além do delta ${s} ${b.gx},${b.gz}`).toBe(true);
        if (d.barra) {
          barras++;
          const [bx, bz] = ponto(d.comp * 1.12 + 1.3 * d.meia, 0);
          expect(aguaEm(bx, bz, s, baseJogo).agua, 'barra de foz seca').toBeNull();
        }
      }
    }
    expect(deltas).toBeGreaterThan(15);
    expect(comTerra / deltas).toBeGreaterThan(0.85);
    expect(lados / (2 * deltas)).toBeGreaterThan(0.6);
    expect(barras).toBeGreaterThan(0);
  });

  it('sem cova seca: rente ao lago, a terra fora da água não fica abaixo do nível', () => {
    let pontos = 0;
    for (const [s, b] of lagos()) {
      const R = b.raioLago * 1.8;
      for (let dz = -R; dz <= R; dz += 0.7) for (let dx = -R; dx <= R; dx += 0.7) {
        if (Math.hypot(dx, dz) > R) continue;
        const x = b.lagoX + dx, z = b.lagoZ + dz;
        const e = aguaEm(x, z, s, baseJogo);
        // Longe da água (a margem desce ao lábio dentro de ~0,5 u da beira) e
        // fora do vale dos rios — N5: e da baixada da várzea, que vai até ~10 u
        // do eixo no nível do rio (que pode estar abaixo do lago: -367,8,−99, semente 42).
        if (e.agua || e.borda > -1.5) continue;
        if (b.rios.some((r) => {
          for (let k = 0; k < r.pontos.length; k += 2) if (Math.hypot(r.pontos[k] - x, r.pontos[k + 1] - z) < 12) return true;
          return false;
        })) continue;
        pontos++;
        expect(e.chao, `cova ${s} ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThan(b.nivelLago);
      }
    }
    expect(pontos).toBeGreaterThan(1000);
  });
});
