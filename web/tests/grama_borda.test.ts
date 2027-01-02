/** A borda do gramado na beira: a grama não é cortada na água e na lama, ela se desfaz em tufos que tombam para fora. */
import { describe, expect, it } from 'vitest';
import { beirada, chaveDoPe, fioNaBorda, fiosSoltos, painelNaBorda } from '../src/sim/grama_borda';
import { aguaComBordaEm, baseJogo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { AVANCO_MAX } from '../src/sim/beira_viva';
import { descreverBacia, ondaAltaEm } from '../src/sim/mapa/hidrografia';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { gradeDaMargem, margemDaGramaNaArea, type MargemDaGrama } from '../src/sim/mapa/margem_grama';
import { gramaNaBorda } from '../src/sim/grama_lote';
import superficieJson from '../../dados/superficie.json';
import { instanciarGrama, prepararCamposGrama } from './apoio/de_uma_vez';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gramaNaSerra, serraEm, serraVazia } from '../src/sim/mapa/serra';
import { alturaChaoGrampeada } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { crescerDaGramaNaArea, gramaDaCena, gramaDesenhada, type CrescerDaGrama } from '../src/sim/mapa/regra_grama';

const SEMENTES = [42, 7, 2024];

describe('a borda do gramado, num meio plano', () => {
  // Gramado em x < 0, lama além; água a partir de x = 0,9.
  const grama = (x: number): boolean => x < 0, seco = (x: number): boolean => x < 0.9, sim = (): boolean => true;

  it('a borda só alcança 1,2 u, cresce até a linha e aponta para fora', () => {
    expect(beirada(grama, -1.25, 3).perto).toBe(0);
    let antes = 0;
    for (const x of [-1, -0.7, -0.4, -0.2, -0.05]) {
      const b = beirada(grama, x, 3);
      expect(b.perto, `x ${x}`).toBeGreaterThan(antes);
      expect(b.dx, `x ${x}`).toBeGreaterThan(0.95);
      antes = b.perto;
    }
  });

  it('longe da linha o painel é o do carpete; nela, são dois menores, desiguais, e todos tombam para fora', () => {
    const largs: number[] = [], altos: number[] = [];
    let tomboNaLinha = 0, tomboAntes = 0;
    for (let i = 0; i < 200; i++) {
      const z = i * 0.37;
      expect(painelNaBorda(grama, seco, -1.5, z, 0.6, 1)).toBeNull();
      const naLinha = painelNaBorda(grama, seco, -0.03, z, 0.6, 1)!, antes = painelNaBorda(grama, seco, -0.6, z, 0.6, 1)!;
      expect(naLinha.length).toBe(2);
      expect(antes.length).toBe(1);
      for (const p of [...naLinha, ...antes]) {
        expect(p.em.dx, 'para fora').toBeGreaterThan(0.6);
        expect(Math.hypot(p.em.dx, p.em.dz)).toBeCloseTo(1, 6);
        expect(p.em.tombo).toBeLessThanOrEqual(1);
        expect(p.em.alto).toBeGreaterThan(0.44);
        expect(p.em.alto).toBeLessThanOrEqual(1);
      }
      // Os dois cobrem o lugar do painel: o primeiro fica, o outro vai para um lado, ao longo da linha.
      expect(Math.abs(naLinha[0].z - z)).toBeLessThan(0.05);
      const ao = Math.abs(naLinha[1].z - naLinha[0].z);
      expect(ao).toBeGreaterThan(0.12);
      expect(ao).toBeLessThan(0.3);
      for (const p of naLinha) { largs.push(p.em.larg); altos.push(p.em.alto); tomboNaLinha += p.em.tombo / 400; expect(p.em.larg).toBeLessThan(0.9); }
      tomboAntes += antes[0].em.tombo / 200;
    }
    expect(tomboNaLinha).toBeGreaterThan(1.8 * tomboAntes);
    expect(Math.max(...largs) - Math.min(...largs)).toBeGreaterThan(0.25);
    expect(Math.max(...altos) - Math.min(...altos)).toBeGreaterThan(0.25);
  });

  it('o painel rente à água recua o pé para a terra', () => {
    const naAgua = (x: number): boolean => x < 0.02;
    for (let i = 0; i < 200; i++) for (const p of painelNaBorda(grama, naAgua, -0.05, i * 0.37, 0.6, 1)!) {
      expect(naAgua(p.x)).toBe(true);
      // Nem a lateral do pé entra na água.
      expect(naAgua(p.x + 0.3 * p.em.larg)).toBe(true);
    }
  });

  it('os fios soltos seguem além da linha, do denso ao ralo, menores e com o pé da cor da terra', () => {
    const faixa = [0, 0, 0, 0];
    let pende = 0, total = 0;
    for (const fios of fiosSoltos(grama, grama, sim, seco, sim, -3, 0, 6, 60)) {
      // Cada planta são 12 triângulos: poucas por tufo, e juntas.
      expect(fios.length).toBeLessThanOrEqual(4);
      for (const p of fios) expect(Math.hypot(p.x - fios[0].x, p.z - fios[0].z)).toBeLessThan(0.19);
    }
    for (const fios of fiosSoltos(grama, grama, sim, seco, sim, -3, 0, 6, 60)) for (const p of fios) {
      expect(seco(p.x)).toBe(true);
      // Nenhum no meio do gramado, onde o carpete basta.
      expect(p.x).toBeGreaterThan(-0.6);
      if (p.x < 0.1) continue;
      faixa[Math.min(3, Math.floor((p.x - 0.1) / 0.2))]++;
      expect(p.em.terra).toBeGreaterThan(0.5);
      expect(p.em.larg).toBeLessThan(1);
      expect(p.em.larg).toBeGreaterThan(0.5);
      expect(p.em.alto).toBeGreaterThan(0.18);
      expect(p.em.alto).toBeLessThan(1);
      expect(p.em.tombo).toBeGreaterThan(0.2);
      expect(p.em.tombo).toBeLessThanOrEqual(1);
      pende += p.em.dx; total++;
    }
    // O tufo abre em leque, mas pende para fora do gramado.
    expect(pende / total).toBeGreaterThan(0.5);
    expect(faixa[0]).toBeGreaterThan(60);
    for (let i = 1; i < 4; i++) expect(faixa[i], `faixa ${i}`).toBeLessThan(faixa[i - 1]);
  });

  it('o fio do semeio só tomba perto da linha, e onde solto não pode nascer não nasce', () => {
    expect(fioNaBorda(grama, -1.3, 2)).toBeNull();
    for (let i = 0; i < 50; i++) expect(fioNaBorda(grama, -0.1, i * 0.37)!.dx).toBeGreaterThan(0.5);
    const pode = (x: number, z: number): boolean => seco(x) && z > 20;
    const fios = [...fiosSoltos(grama, grama, sim, pode, sim, -3, 0, 6, 60)].flat();
    expect(fios.length).toBeGreaterThan(100);
    expect(fios.every((p) => pode(p.x, p.z))).toBe(true);
  });

  it('o mesmo fio nasce em qualquer janela', () => {
    const chaves = (x0: number, z0: number, l: number, a: number): string[] =>
      [...fiosSoltos(grama, grama, sim, seco, sim, x0, z0, l, a)].flat().filter((p) => p.x > -0.5 && p.x < 0.5 && p.z > 4.3 && p.z < 7.7).map((p) => JSON.stringify(p)).sort();
    const inteira = chaves(-4, 0, 8, 16);
    expect(inteira.length).toBeGreaterThan(10);
    expect(chaves(-1, 3, 2, 6)).toEqual(inteira);
  });
});

describe('a borda do lote', () => {
  // Gramado em x < 12, lama além; cada tirada vale numa faixa de 12 u em z, e a última é livre.
  const campos = prepararCamposGrama(Array.from({ length: 48 }, () => ','.repeat(24)));
  const faixa = (n: number) => (_x: number, z: number): boolean => Math.floor(z / 12) === n;
  const lote = (o: Parameters<typeof instanciarGrama>[2] = {}) => instanciarGrama(campos, superficieJson, {
    pertoDaAgua: (x) => (x < 12 ? 1 : 0), acabaPerto: (x) => Math.abs(x - 12) < 3, soltaNaBeira: () => true, ...o,
  });

  it('o solto segue as tiradas do semeio: nenhum na cova nem sob a urze, e ralo no trilho do bebedouro', () => {
    const l = lote({
      recentes: { tira: faixa(0), tufos: [], cartoes: [] }, sobPlanta: faixa(1), gastarNaAgua: (x, z) => (faixa(2)(x, z) ? 1 : 0),
    });
    const n = [0, 0, 0, 0];
    for (let o = 0; o < l.tufos * 16; o += 16) if (l.matrizesTufos[o + 12] > 12.15) n[Math.floor(l.matrizesTufos[o + 14] / 12)]++;
    expect(n[3]).toBeGreaterThan(60);
    expect(n.slice(0, 2)).toEqual([0, 0]);
    expect(n[2]).toBeGreaterThan(0);
    expect(n[2]).toBeLessThan(0.6 * n[3]);
  });

  it('numa ilha em que a margem deixa grama e o semeio não planta, não nasce fio sozinho', () => {
    // Gramado até x = 12 e água depois; a margem ainda deixa grama em duas ilhas, a 0,65 u e a 3 u dele.
    const rio = prepararCamposGrama(Array.from({ length: 48 }, () => ','.repeat(12) + '~'.repeat(12)));
    const l = instanciarGrama(rio, superficieJson, {
      pertoDaAgua: (x) => (x < 12 || (x > 12.65 && x < 13.05) || (x > 15 && x < 15.8) ? 1 : 0), acabaPerto: (x) => x > 9, soltaNaBeira: () => true,
    });
    let perto = 0, naIlha = 0;
    for (let o = 0; o < l.tufos * 16; o += 16) { const x = l.matrizesTufos[o + 12]; if (x > 12.75) naIlha++; else if (x > 12.15) perto++; }
    expect(perto).toBeGreaterThan(60);
    expect(naIlha).toBe(0);
  });

  it('a terra da trilha tem a borda da beira: o painel se desfaz nela e tufos soltos a invadem, e longe dela nada muda', () => {
    const terra = (z: number): boolean => z > 18 && z < 22, fator = (x: number): number => (x < 12 ? 1 : 0);
    const sem = lote(), com = lote({ pertoDaAgua: (x, z) => (terra(z) ? 0 : fator(x)), acabaPerto: (x, z) => Math.abs(x - 12) < 3 || Math.abs(z - 20) < 4 });
    const pes = (m: Float32Array, n: number, f: (x: number, z: number) => boolean): string[] => Array.from({ length: n }, (_, i) => Array.from(m.subarray(i * 16, i * 16 + 16)))
      .filter((p) => f(p[12], p[14])).map(String).sort();
    // Onde a grama não acaba por perto, cerda, painel e solto são os mesmos, um a um.
    const longe = (_x: number, z: number): boolean => z < 15 || z > 25;
    expect(pes(com.matrizesTufos, com.tufos, longe)).toEqual(pes(sem.matrizesTufos, sem.tufos, longe));
    expect(pes(com.matrizesCartoes, com.cartoes, longe)).toEqual(pes(sem.matrizesCartoes, sem.cartoes, longe));
    // Terra adentro: mais ralo quanto mais longe da grama, e o meio fica nu.
    const fundo = (de: number, ate: number): number => pes(com.matrizesTufos, com.tufos, (x, z) => x < 10 && terra(z) && Math.min(z - 18, 22 - z) >= de && Math.min(z - 18, 22 - z) < ate).length;
    expect(fundo(0.1, 0.5)).toBeGreaterThan(20);
    expect(fundo(0.5, 1)).toBeGreaterThan(0);
    expect(fundo(0.5, 1)).toBeLessThan(fundo(0.1, 0.5));
    expect(fundo(1.5, 3)).toBe(0);
    let paineis = 0, tombam = 0;
    for (let o = 0; o < com.cartoes * 16; o += 16) {
      const x = com.matrizesCartoes[o + 12], z = com.matrizesCartoes[o + 14];
      if (x > 8 || Math.min(Math.abs(z - 18), Math.abs(z - 22)) > 0.3) continue;
      paineis++;
      if (com.peNaLama!.has(chaveDoPe(x, z))) tombam++;
    }
    expect(paineis).toBeGreaterThan(5);
    expect(tombam).toBe(paineis);
  });

  it('na divisa o solto é o mesmo com o chunk sozinho e numa região maior', () => {
    const regiao = (x0: number, largura: number, linha: number): string[] => {
      const z0 = 2744, c = prepararCamposGrama(Array.from({ length: 168 }, () => ','.repeat(largura)), { origem: [x0, z0] });
      const l = instanciarGrama(c, superficieJson, { pertoDaAgua: (x) => (x < linha ? 1 : 0), acabaPerto: (x) => Math.abs(x - linha) < 3, soltaNaBeira: () => true, vizinhanca: 4 });
      return Array.from({ length: l.tufos }, (_, i) => [l.matrizesTufos[i * 16 + 12], l.matrizesTufos[i * 16 + 14]])
        .filter(([x, z]) => x >= 14 && x < 30 && z >= 2748 && z < 2908).map(String).sort();
    };
    let fios = 0;
    // O gramado acaba a ~1 u do chunk (de x = 14 a 30): é lá que está o painel da touceira da divisa.
    for (const linha of [13, 13.01, 13.02, 13.03, 13.04, 13.5]) {
      const sozinho = regiao(10, 24, linha);
      fios += sozinho.length;
      expect(sozinho, `linha em ${linha}`).toEqual(regiao(-6, 40, linha));
    }
    expect(fios).toBeGreaterThan(30);
  });

  it('a cerda da borda tomba uma vez só: o que deita a grama da beira não soma', () => {
    const reta = lote(), deitada = lote({ deitarNaAgua: () => 1 });
    expect(deitada.tufos).toBe(reta.tufos);
    let borda = 0, outras = 0;
    for (let o = 0; o < reta.tufos * 16; o += 16) {
      const a = Array.from(reta.matrizesTufos.subarray(o, o + 16)), b = Array.from(deitada.matrizesTufos.subarray(o, o + 16));
      if (reta.peNaLama!.has(chaveDoPe(a[12], a[14]))) { borda++; expect(b).toEqual(a); } else { outras++; expect(b).not.toEqual(a); }
    }
    expect(Math.min(borda, outras)).toBeGreaterThan(100);
  });
});

/** As cerdas e os painéis dos chunks em que os rios da semente passam, com a margem de cada um. */
function* naBeira(semente: number): Generator<{ x: number; z: number; alto: number; lado: [number, number]; pe: number; cartao: boolean; m: MargemDaGrama }> {
  for (const r of descreverBacia(0, 0, semente, baseJogo).rios.slice(0, 3)) {
    const i = Math.round((r.pontos.length / 2 - 1) * 0.5), cx = Math.floor(r.pontos[i * 2] / TAMANHO_CHUNK), cz = Math.floor(r.pontos[i * 2 + 1] / TAMANHO_CHUNK);
    const m = margemDaGramaNaArea(cx * 16 - 2, cz * 16 - 2, 20, 20, semente);
    if (!m) continue;
    for (const { lote } of gramaDosChunks([[cx, cz]], semente)) for (const [t, n, cartao] of [[lote.matrizesTufos, lote.tufos, false], [lote.matrizesCartoes, lote.cartoes, true]] as const) {
      for (let o = 0; o < n * 16; o += 16) {
        const x = t[o + 12], z = t[o + 14];
        yield { x, z, alto: Math.hypot(t[o + 4], t[o + 5], t[o + 6]), lado: [t[o + 4], t[o + 6]], pe: lote.peNaLama?.get(chaveDoPe(x, z)) ?? 0, cartao, m };
      }
    }
  }
}

describe.each(SEMENTES)('a borda do gramado no mundo, semente %i', (semente) => {
  it('o pé fica em terra, a grama da linha tomba para fora e guarda a altura, e os soltos ficam perto dela', () => {
    const borda: number[] = [], dentro: number[] = [];
    let fora = 0, tombam = 0, soltos = 0, mudos = 0, comoAMargem = 0, area!: CrescerDaGrama, passo!: (x: number, z: number) => boolean, m: MargemDaGrama | undefined;
    for (const p of naBeira(semente)) {
      if (m !== p.m) {
        m = p.m;
        const [ox, oz] = [p.x, p.z].map((v) => (Math.floor(v / TAMANHO_CHUNK) - 2) * TAMANHO_CHUNK), mapa = gerarJanela(ox, oz, semente);
        area = crescerDaGramaNaArea(ox, oz, 80, 80, semente);
        passo = gramaDesenhada(mapa, () => area, (x, z) => alturaChaoGrampeada(mapa.relevo!, x, z));
      }
      if (p.pe > 0) expect(aguaComBordaEm(p.x, p.z, semente).borda, `${p.x},${p.z}`).toBeLessThan(0);
      const nasce = (x: number, z: number): boolean => gramaNaBorda(p.m.perto(x, z), x, z), b = beirada(nasce, p.x, p.z);
      // A cor 0,8 no pé é a do fio solto sobre a lama.
      if (Math.abs(p.pe - 0.8) < 1e-6) {
        soltos++;
        const longe = -aguaComBordaEm(p.x, p.z, semente).borda;
        if (longe < AVANCO_MAX) expect(longe - Math.max(0, ondaAltaEm(p.x, p.z, semente, baseJogo)), `sob a crista da onda em ${p.x},${p.z}`).toBeGreaterThan(0);
        if (gramaDaCena(() => area, () => true).semGrama(p.x, p.z) !== gramaNaBorda(p.m.perto(p.x, p.z), p.x, p.z)) comoAMargem++;
        if (!passo(p.x, p.z)) mudos++;
        let perto = false;
        for (let a = 0; a < 24 && !perto; a++) for (const d of [0.2, 0.5, 0.8, 1.1, 1.35]) perto ||= nasce(p.x + d * Math.cos(a * Math.PI / 12), p.z + d * Math.sin(a * Math.PI / 12));
        expect(perto, `solto perdido em ${p.x},${p.z}`).toBe(true);
      } else if (p.pe > 0 && b.perto > 0.5) {
        tombam++;
        if (p.lado[0] * b.dx + p.lado[1] * b.dz > 0) fora++;
        if (!p.cartao && p.m.gastar(p.x, p.z) === 0) borda.push(p.alto);
      } else if (!p.cartao && p.pe === 0 && p.m.perto(p.x, p.z) > 0.95 && p.m.crescer(p.x, p.z) > 1.6) dentro.push(p.alto);
    }
    expect(soltos).toBeGreaterThan(40);
    // O passo neles é o da grama; a flor do cenário segue a margem (salvo rente à linha).
    expect(comoAMargem / soltos).toBeGreaterThan(0.97);
    expect(mudos / soltos).toBeLessThan(0.02);
    expect(tombam).toBeGreaterThan(100);
    expect(fora / tombam).toBeGreaterThan(0.9);
    const meio = (h: number[]): number => h.sort((a, b) => a - b)[h.length >> 1];
    expect(Math.min(borda.length, dentro.length)).toBeGreaterThan(30);
    // A borda não vira um tapete ralo (recusado pelo operador).
    expect(meio(borda) / meio(dentro)).toBeGreaterThan(0.5);
  });

  it('o solto só pode nascer em terra, além da crista da onda, pela conta exata', () => {
    let podem = 0;
    for (const r of descreverBacia(0, 0, semente, baseJogo).rios) for (const f of [0.25, 0.5, 0.75]) {
      const i = Math.round((r.pontos.length / 2 - 1) * f), x0 = Math.floor(r.pontos[i * 2]) - 8, z0 = Math.floor(r.pontos[i * 2 + 1]) - 8, m = margemDaGramaNaArea(x0, z0, 16, 16, semente);
      for (let z = 0.1; m && z < 16; z += 0.37) for (let x = 0.1; x < 16; x += 0.37) {
        const px = x0 + x, pz = z0 + z;
        // Só perto da água, onde a conta pode errar: o resto é caro e não diz nada.
        if (-aguaComBordaEm(px, pz, semente).borda > AVANCO_MAX || !m.solta(px, pz)) continue;
        podem++;
        expect(-aguaComBordaEm(px, pz, semente).borda - Math.max(0, ondaAltaEm(px, pz, semente, baseJogo)), `${px},${pz}`).toBeGreaterThan(0);
      }
    }
    expect(podem).toBeGreaterThan(40);
  });

  it('na rocha não nasce fio solto, e no cascalho e na laje nus o passo não soa a grama', () => {
    const chunks: [number, number][] = descreverBacia(0, 0, semente, baseJogo).rios.slice(0, 4).map((r) => {
      const i = Math.round((r.pontos.length / 2 - 1) * 0.5);
      return [Math.floor(r.pontos[i * 2] / TAMANHO_CHUNK), Math.floor(r.pontos[i * 2 + 1] / TAMANHO_CHUNK)];
    });
    // E três da serra com água, onde quem acaba com a grama é a rocha.
    for (let n = 0, t = 0; n < 3 && t < 6000; t++) {
      const h = (t * 2654435761 + semente) >>> 0, cx = (h % 200) - 100, cz = ((h >>> 10) % 200) - 100;
      if (serraEm(cx * 16 + 8, cz * 16 + 8, semente) <= 0.5 || !gradeDaMargem(cx * 16, cz * 16, 16, 16, semente)?.temBeira()) continue;
      chunks.push([cx, cz]); n++;
    }
    const serra = serraVazia();
    let soltos = 0, naRocha = 0, nus = 0, soam = 0;
    for (const [cx, cz] of chunks) {
      const ox = (cx - 2) * 16, oz = (cz - 2) * 16, mapa = gerarJanela(ox, oz, semente), chao = (x: number, z: number): number => alturaChaoGrampeada(mapa.relevo!, x, z);
      const { lote } = gramaDosChunks([[cx, cz]], semente, undefined, mapa.relevo)[0], area = crescerDaGramaNaArea(ox, oz, 80, 80, semente);
      const passo = gramaDesenhada(mapa, () => area, chao), pes: [number, number][] = [];
      for (const [m, n] of [[lote.matrizesTufos, lote.tufos], [lote.matrizesCartoes, lote.cartoes]] as const) for (let o = 0; o < n * 16; o += 16) {
        const x = m[o + 12], z = m[o + 14];
        pes.push([x, z]);
        if (Math.abs((lote.peNaLama?.get(chaveDoPe(x, z)) ?? 0) - 0.8) > 1e-6) continue;
        soltos++;
        if (gramaNaSerra(x, z, semente, chao, serra) < 0.35) naRocha++;
      }
      for (let z = cz * 16 + 1; z < cz * 16 + 15; z += 0.5) for (let x = cx * 16 + 1; x < cx * 16 + 15; x += 0.5) {
        const borda = aguaComBordaEm(x, z, semente).borda;
        if (borda > -0.03 || borda < -3.5) continue;
        const v = margemVivaDoRelevo(x, z, semente);
        if ((v.cascalho < 0.6 && v.laje < 0.3) || pes.some(([a, b]) => Math.abs(a - x) < 0.55 && Math.hypot(a - x, b - z) < 0.55)) continue;
        nus++;
        if (passo(x, z)) soam++;
      }
    }
    expect(soltos).toBeGreaterThan(200);
    expect(naRocha / soltos).toBeLessThan(0.01);
    expect(nus).toBeGreaterThan(40);
    expect(soam / nus).toBeLessThan(0.05);
  });
});
