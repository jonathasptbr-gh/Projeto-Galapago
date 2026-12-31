import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  AGRIAO_BOIA,
  AGRIAO_CORRENTE,
  AGRIAO_FUNDO,
  ALCANCE_ARBUSTO,
  ARBUSTO_DE,
  CARTAO_AGRIAO,
  CARTAO_ARBUSTO,
  CARTAO_ARBUSTO_FLOR,
  CARTAO_FOLHAS,
  FOLHAS_CORRENTE,
  FOLHAS_DA_BEIRA,
  MATA_CAMPO,
  MATA_FOLHAS,
  MOITA_ANEIS,
  cartaoPlano,
  cartoesDaBeira,
  ladoDoTufo,
  mataEm,
  tufosDoCartao,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import {
  INCLINA_ALCANCE,
  INCLINA_MAX,
  INCLINA_MIN,
  TRONCO_CURVA,
  inclinacaoDaArvore,
  troncosNaCurva,
  type BordaEm,
} from '../src/sim/mapa/beira_mata';
import { aguaComBordaEm, alturaProcedural, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { comporGiroY, comporInclinado, resumoDaFlora } from '../src/sim/flora_plano';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { comRaizes } from '../src/flora_detalhada';
import { CHAO_MATA, definirFatorChaoMata } from '../src/sim/chao_mata';
import { plantasPerto } from './apoio/margem';

/**
 * R6 — resto da F3 e beira de mata. Semente 42: a mata das capturas
 * (`--lobo 131,190`, rio que corta a floresta) e o campo do `--lobo 360,120`
 * (riacho em campo aberto).
 */
const S = 42;
const RAIO = 40;
const MATA: [number, number] = [131, 190];
const CAMPO: [number, number] = [360, 120];
/** FL1: a regra da R6 é a beira do 1×; a moita a mais tem o teste dela (`chao_mata`). */
const plantas = (area: [number, number]): PlantaBeira[] => plantasPerto(S, area, RAIO).filter((p) => !p.fl1);
const bordaEm: BordaEm = (x, z) => aguaComBordaEm(x, z, S);
const conta = (lista: PlantaBeira[], tipo: string): number => lista.filter((p) => p.tipo === tipo).length;

describe('beira de mata e o resto da flora da margem', () => {
  it('agrião: na água rasa que corre, rente à beira (ou no olho d’água); nada no meio da correnteza', () => {
    let n = 0;
    for (const area of [MATA, CAMPO]) {
      for (const p of plantas(area)) {
        if (p.tipo !== 'agriao') continue;
        n++;
        const { agua, borda } = aguaComBordaEm(p.x, p.z, S);
        expect(p.naAgua).toBe(true);
        expect(agua).not.toBeNull();
        expect(borda).toBeGreaterThan(0);
        expect(p.nivel).toBe(agua!.nivel);
        const mv = margemVivaDoRelevo(p.x, p.z, S);
        if (mv.nascente > 0.35) continue;
        expect(agua!.tipo).toBe('rio');
        expect(agua!.corrente ?? 1).toBeLessThanOrEqual(AGRIAO_CORRENTE);
        expect(agua!.nivel - alturaProcedural(p.x, p.z, S)).toBeLessThanOrEqual(AGRIAO_FUNDO + 1e-6);
      }
    }
    process.stdout.write(`R6 agrião (2 janelas de 80 u): ${n}\n`);
    // B3 (lote L2): só na vaga de 2 × 2 células, sem se cobrir (antes ~40, sobrepostos).
    expect(n).toBeGreaterThan(8);
  });

  it('folhas boiando: rente à beira da água onde a mata chega, quase nada no campo', () => {
    const mata = plantas(MATA), campo = plantas(CAMPO);
    for (const p of [...mata, ...campo]) {
      if (p.tipo !== 'folhas') continue;
      const { agua, borda } = aguaComBordaEm(p.x, p.z, S);
      expect(p.naAgua).toBe(true);
      expect(borda).toBeGreaterThan(0);
      expect(borda).toBeLessThanOrEqual(FOLHAS_DA_BEIRA);
      expect(agua!.corrente ?? 1).toBeLessThanOrEqual(FOLHAS_CORRENTE);
      // A grade do clima é de 2 u: o ponto tem mata perto.
      expect(mataEm(Math.floor(p.x / 2) * 2 + 1, Math.floor(p.z / 2) * 2 + 1, S)).toBeGreaterThanOrEqual(MATA_FOLHAS);
    }
    const nm = conta(mata, 'folhas'), nc = conta(campo, 'folhas');
    process.stdout.write(`R6 folhas boiando: mata ${nm}, campo ${nc}\n`);
    // B3 (lote L2): só na vaga de 2 × 2 células, sem se cobrir (antes ~48).
    expect(nm).toBeGreaterThan(14);
    expect(nm).toBeGreaterThan(5 * nc);
  });

  it('arbustos: uma faixa ao longo do rio no campo aberto, fora da água e longe da mata', () => {
    // Procedural: as janelas de campo são achadas pela regra — a faixa
    // elegível (fora da água, de ARBUSTO_DE a ALCANCE_ARBUSTO da beira, com
    // pouca mata), medida em u² — até juntar ≥ 500 u² de faixa. A conta
    // fixa (> 80 numa janela) dependia de quanto rio caía nela, e o rio da N6
    // mudou de lugar.
    // As janelas se sobrepõem: a faixa e os arbustos contam uma vez por lugar.
    const celulas = new Set<string>();
    const faixaDeCampo = ([cx, cz]: [number, number]): number => {
      let u2 = 0;
      for (let x = cx - RAIO + 0.5; x < cx + RAIO; x += 1) for (let z = cz - RAIO + 0.5; z < cz + RAIO; z += 1) {
        if (celulas.has(`${x},${z}`)) continue;
        celulas.add(`${x},${z}`);
        const { agua, borda } = aguaComBordaEm(x, z, S);
        if (agua || -borda < ARBUSTO_DE || -borda > ALCANCE_ARBUSTO) continue;
        if (mataEm(Math.floor(x / 2) * 2 + 1, Math.floor(z / 2) * 2 + 1, S) > MATA_CAMPO) continue;
        u2++;
      }
      return u2;
    };
    const campos: [number, number][] = [];
    let faixa = 0;
    // Janelas vizinhas de 80 u em volta do campo das capturas, da mais perto à mais longe.
    const grade: [number, number][] = [];
    for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) grade.push([CAMPO[0] + i * 2 * RAIO, CAMPO[1] + k * 2 * RAIO]);
    grade.sort((a, b) => Math.hypot(a[0] - CAMPO[0], a[1] - CAMPO[1]) - Math.hypot(b[0] - CAMPO[0], b[1] - CAMPO[1]));
    for (const area of grade) {
      if (faixa >= 500) break;
      const f = faixaDeCampo(area);
      if (f < 50) continue;
      campos.push(area);
      faixa += f;
    }
    expect(faixa).toBeGreaterThanOrEqual(500);
    const vistos = new Set<string>();
    const mata = plantas(MATA), campo = campos.flatMap((a) => plantas(a)).filter((p) => {
      const k = `${p.tipo},${p.x},${p.z}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
    for (const p of [...mata, ...campo]) {
      if (p.tipo !== 'arbusto') continue;
      const { agua, borda } = aguaComBordaEm(p.x, p.z, S);
      expect(agua).toBeNull();
      expect(-borda).toBeGreaterThanOrEqual(ARBUSTO_DE);
      expect(-borda).toBeLessThanOrEqual(ALCANCE_ARBUSTO);
      expect(mataEm(Math.floor(p.x / 2) * 2 + 1, Math.floor(p.z / 2) * 2 + 1, S)).toBeLessThanOrEqual(MATA_CAMPO);
      const mv = margemVivaDoRelevo(p.x, p.z, S);
      expect(mv.cascalho).toBeLessThanOrEqual(0.2);
    }
    const nm = conta(mata, 'arbusto'), nc = conta(campo, 'arbusto');
    process.stdout.write(`R6 arbustos: campo ${nc} em ${faixa} u² de faixa (${campos.length} janelas), mata ${nm}\n`);
    // A faixa cheia: > 80 arbustos como antes, e agora também pela densidade
    // na faixa elegível (medido 15,6 por 100 u² nas 3 janelas achadas; 14–29
    // por janela): a janela fixa de antes tinha > 80 com uma faixa de tamanho
    // não medido, então o piso da densidade é novo (12), não um afrouxamento.
    expect(nc).toBeGreaterThan(80);
    expect((100 * nc) / faixa).toBeGreaterThan(12);
    expect(nc).toBeGreaterThan(4 * nm);
  });

  it('os cartões: agrião e folhas planos no nível, arbusto em tufos fincados no chão', () => {
    const lista = [...plantas(MATA), ...plantas(CAMPO)].filter((p) => ['agriao', 'folhas', 'arbusto'].includes(p.tipo));
    const cartoes = cartoesDaBeira(lista);
    const arbustos = lista.filter((p) => p.tipo === 'arbusto').length;
    let daMoita = 0;
    for (const c of cartoes) {
      if (c.tipo === CARTAO_AGRIAO || c.tipo === CARTAO_FOLHAS) {
        expect(cartaoPlano(c.tipo)).toBe(true);
        const agua = aguaComBordaEm(c.x, c.z, S).agua;
        // O segundo tapete do agrião pode passar da linha d'água (fica no nível do ponto).
        // (o rio desce ~1 cm entre o ponto e o tapete do lado).
        if (agua) expect(c.nivel - agua.nivel).toBeGreaterThanOrEqual(AGRIAO_BOIA - 0.02);
        expect(c.nivel).toBeGreaterThan(-1e9);
        expect(c.altura).toBe(1);
      } else {
        expect([CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR]).toContain(c.tipo);
        expect(cartaoPlano(c.tipo)).toBe(false);
        expect(Number.isNaN(c.nivel)).toBe(true);
        daMoita++;
        // O tufo inteiro cabe na esfera do balde da grama (`ALTURA_MAX_INSTANCIA` 1,8).
        for (const t of tufosDoCartao(c)) expect(t.altura + ladoDoTufo(c.largura, t.altura) * Math.SQRT1_2).toBeLessThanOrEqual(1.8);
      }
    }
    // R62: dois tufos por cartão.
    expect(daMoita).toBe((arbustos * Object.values(MOITA_ANEIS).reduce((n, a) => n + a.tufos, 0)) / 2);
    expect(cartoesDaBeira(lista)).toEqual(cartoes);
  });

  it('árvore inclinada: só rente à água, pendendo para ela, 8–24°', () => {
    let n = 0, paraAgua = 0;
    for (let x = MATA[0] - RAIO; x < MATA[0] + RAIO; x += 0.9) {
      for (let z = MATA[1] - RAIO; z < MATA[1] + RAIO; z += 0.9) {
        const inc = inclinacaoDaArvore(bordaEm, x, z);
        if (!inc) continue;
        n++;
        const { agua, borda } = bordaEm(x, z);
        expect(agua).toBeNull();
        expect(-borda).toBeLessThanOrEqual(INCLINA_ALCANCE);
        expect(inc.angulo).toBeGreaterThanOrEqual(INCLINA_MIN);
        expect(inc.angulo).toBeLessThanOrEqual(INCLINA_MAX);
        // Para a água: um passo na direção chega mais perto da linha d'água.
        if (bordaEm(x + inc.dx * 0.5, z + inc.dz * 0.5).borda > borda) paraAgua++;
      }
    }
    expect(n).toBeGreaterThan(50);
    // Quase todas: o contorno do lago (N4) tem quinas em que o gradiente da
    // borda não é monótono a 0,5 u.
    expect(paraAgua / n).toBeGreaterThan(0.95);
    // A matriz: sem inclinação é a do giro, bit a bit; com ela o +Y pende para (dx, dz).
    const a = new Float32Array(16), b = new Float32Array(16);
    comporGiroY(a, 0, 1, 2, 3, 0.7, 1.1, 1.2, 1.3);
    comporInclinado(b, 0, 1, 2, 3, 0.7, 0, 0.6, 0.8, 1.1, 1.2, 1.3);
    for (let i = 0; i < 16; i++) expect(b[i]).toBeCloseTo(a[i], 6);
    comporInclinado(b, 0, 0, 0, 0, 0.7, 0.3, 0.6, 0.8, 1, 1, 1);
    expect(b[4]).toBeCloseTo(0.6 * Math.sin(0.3), 5);
    expect(b[5]).toBeCloseTo(Math.cos(0.3), 5);
    expect(b[6]).toBeCloseTo(0.8 * Math.sin(0.3), 5);
  });

  it('troncos caídos: na curva de fora, da beira para dentro do rio; o recorte por chunk é o mesmo', () => {
    const chao = (x: number, z: number): number => alturaProcedural(x, z, S);
    const curva = (x: number, z: number) => margemVivaDoRelevo(x, z, S);
    const [cx, cz] = MATA;
    const x0 = cx - RAIO, z0 = cz - RAIO, x1 = cx + RAIO, z1 = cz + RAIO;
    const todos = troncosNaCurva(x0, z0, x1, z1, S, bordaEm, curva, chao);
    for (const t of todos) {
      const { agua, borda } = bordaEm(t.x, t.z);
      expect(agua).toBeNull();
      expect(-borda).toBeLessThanOrEqual(1.2);
      expect(curva(t.x, t.z).curva).toBeLessThanOrEqual(-TRONCO_CURVA);
      // O tronco (a malha deita ~3,7 u em +X) entra no rio: a 1,5 u da raiz já é rio.
      const ponta = bordaEm(t.x + t.dx * 1.5, t.z + t.dz * 1.5).agua;
      expect(ponta?.tipo).toBe('rio');
    }
    // Quatro chunks somam a janela (cada tronco num chunk só).
    const mx = cx, mz = cz;
    const partes = [
      troncosNaCurva(x0, z0, mx, mz, S, bordaEm, curva, chao),
      troncosNaCurva(mx, z0, x1, mz, S, bordaEm, curva, chao),
      troncosNaCurva(x0, mz, mx, z1, S, bordaEm, curva, chao),
      troncosNaCurva(mx, mz, x1, z1, S, bordaEm, curva, chao),
    ].flat();
    const chave = (t: { x: number; z: number }): string => `${t.x.toFixed(4)},${t.z.toFixed(4)}`;
    expect(partes.map(chave).sort()).toEqual(todos.map(chave).sort());
    process.stdout.write(`R6 troncos caídos na curva de fora (janela de 80 u, mata): ${todos.length}\n`);
    expect(todos.length).toBeGreaterThanOrEqual(3);
  });

  // A janela 96,144 em duas metades de chunks (a flora e a grama de um chunk
  // não dependem dos outros chunks pedidos); o custo é a soma, no caso final.
  const CUSTO: [number, number] = [96, 144];
  const custos = new Map<number, { tri: number; grupos: number; beira: number; chunksBeira: number; floraMs: number }>();
  function custoDaMetade(metade: number): { tri: number; grupos: number; beira: number; chunksBeira: number; floraMs: number } {
    const memo = custos.get(metade);
    if (memo) return memo;
    const asset = comRaizes(JSON.parse(readFileSync('public/data/flora.json', 'utf8')));
    const todos = chunksDaJanela(CUSTO[0], CUSTO[1]);
    const n = Math.ceil(todos.length / 2);
    // FL1: o custo da R6 é o do chão de antes (1×); o 2× e o 3× em `chao_mata`.
    const antes = CHAO_MATA.fator;
    definirFatorChaoMata(1);
    const d = prepararJanela(CUSTO[0], CUSTO[1], S, todos.slice(metade * n, (metade + 1) * n), [], resumoDaFlora(asset as never));
    definirFatorChaoMata(antes);
    let tri = 0, grupos = 0;
    for (const f of d.floras!) {
      tri += f.flora.triangulos;
      grupos += f.flora.grupos.length + (f.flora.pedras ? 1 : 0);
    }
    let beira = 0, chunksBeira = 0;
    for (const { lote } of d.gramaChunks) {
      beira += lote.beira;
      if (lote.beira) chunksBeira++;
    }
    const c = { tri, grupos, beira, chunksBeira, floraMs: d.ms.floraMs ?? 0 };
    custos.set(metade, c);
    return c;
  }

  it.each([0, 1])('custo, metade %i da janela 96,144: a flora e a beira de cada chunk saem do preparo', (metade) => {
    const c = custoDaMetade(metade);
    expect(c.tri).toBeGreaterThan(0);
  });

  it('custo: poucos triângulos e grupos a mais na flora; a beira continua uma malha por chunk', () => {
    const [a, b] = [custoDaMetade(0), custoDaMetade(1)];
    const tri = a.tri + b.tri, grupos = a.grupos + b.grupos, beira = a.beira + b.beira, chunksBeira = a.chunksBeira + b.chunksBeira;
    process.stdout.write(`R6 custo (janela 96,144): flora ${tri} tri, ${grupos} grupos; beira ${beira} cartões em ${chunksBeira} chunks; floraMs ${(a.floraMs + b.floraMs).toFixed(1)}\n`);
    // Base sem a R6 (N4, b181d4f): 795 214 tri, 393 grupos, 3 111 cartões em 14
    // chunks; com a R6, ~796 mil, 393 e ~3 240 em 16. R6b (mata ciliar, só
    // arvoreta; aqui com o flora.json antigo, copas de 784 tri em vez das 196
    // do estilo): 796 518 → ~856 mil tri, 394 → 406 grupos; a beira ~2 400.
    // T1 (porte, troncos caídos e galhos novos, no máximo 2 + 1 versões por
    // chunk): 738 867 → 746 160 tri, 385 → 409 grupos. T2 (salgueiro na
    // frente da faixa ciliar, pereira no lugar do butiá): ~792 mil tri e
    // 415 grupos (o salgueiro é uma espécie a mais nos chunks de beira).
    // R6 das caídas (2026-12-17: a recente com a copa deitada, as raízes
    // novas): 816 830 → ~819 mil tri, 415 → 420 grupos (a recente e a copa
    // deitada são 2 grupos nos poucos chunks que têm uma).
    // FV1: a janela inteira é floresta longa, com o dobro de árvores: ~1 145 mil tri, 315 grupos.
    // Etapa 3: o chão molhado do rio também é mata (~1 280 mil); o miolo da floresta longa já chega a 1 440 mil.
    expect(tri).toBeLessThan(1_340_000);
    expect(grupos).toBeLessThanOrEqual(423);
    expect(beira).toBeLessThan(3600);
    expect(chunksBeira).toBeLessThanOrEqual(25);
  });
});
