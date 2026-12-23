import { describe, expect, it } from 'vitest';
import { SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { baciaEm } from '../src/sim/mapa/bacia';
import { JUNCO_TERRA } from '../src/sim/mapa/beira_plantas';
import { descreverBacia, esquecerBacias, lagoasDaVarzea, lagoasDoBanhado, ondaAltaEm } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { aguaComBordaEm, aguaFixaEm, baseJogo } from '../src/sim/mapa/relevo';
import { SEMENTE_MAX, sementeDaFracao } from '../src/sim/mapa/semente';
import { origemDoSelo } from '../src/mundo_chunks';

/**
 * S1 — o mundo de qualquer semente é coerente e sempre o mesmo. "Tudo é
 * procedural": cada regra é conferida em várias sementes (fixas, nas pontas da
 * faixa, e sorteadas de forma fixa), procurando o caso pela regra — a bacia do
 * início e as vizinhas —, nunca por uma coordenada. As regras com teste
 * próprio e mais fino (hidrografia, N5, L3) ficam lá; aqui é o piso que
 * qualquer semente digitada na tela de abertura precisa cumprir.
 */
const FIXAS = [0, 1, 7, 42, SEMENTE_MUNDO, SEMENTE_MAX];
/** Sorteio fixo (LCG) dentro da faixa — o mesmo a cada execução. */
const VARIADAS = (() => {
  const out: number[] = [];
  let r = 0x2545f491;
  for (let i = 0; i < 4; i++) {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    out.push(sementeDaFracao(r / 2 ** 32));
  }
  return out;
})();
const SEMENTES = [...FIXAS, ...VARIADAS];

/** A bacia do início e as 8 vizinhas. */
function bacias(s: number) {
  const { gx, gz } = baciaEm(...inicioDoMundo(s), s);
  const out = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push(descreverBacia(gx + dx, gz + dz, s, baseJogo));
  return out;
}

/** Janela do boot: a do selo de início, como no jogo (`nova` gera de novo). */
const janelas = new Map<number, MapaGerado>();
function janelaDoBoot(s: number, nova = false): MapaGerado {
  const [ox, oz] = origemDoSelo(s);
  if (nova) return gerarJanela(ox, oz, s);
  if (!janelas.has(s)) janelas.set(s, gerarJanela(ox, oz, s));
  return janelas.get(s)!;
}

/** Resumo comparável da janela: células, biomas, pesos e relevo contínuo. */
function digital(m: MapaGerado) {
  return {
    semente: m.semente,
    origem: m.origem,
    inicio: m.inicio,
    celulas: m.celulas.join('\n'),
    biomas: m.biomas.map((l) => l.join(',')).join('\n'),
    pesos: Array.from(m.pesos),
    relevo: m.relevo ? Array.from(m.relevo.base) : null,
  };
}

describe('S1 — mundo coerente em qualquer semente', () => {
  it('as sementes do teste são distintas e dentro da faixa', () => {
    expect(new Set(SEMENTES).size).toBe(SEMENTES.length);
    for (const s of SEMENTES) expect(Number.isInteger(s) && s >= 0 && s <= SEMENTE_MAX).toBe(true);
  });

  for (const s of SEMENTES) {
    describe(`semente ${s}`, () => {
      it('nasce sem erro: janela do boot completa, relevo finito, início seco dentro dela', () => {
        const m = janelaDoBoot(s);
        expect(m.semente).toBe(s);
        expect(m.celulas).toHaveLength(m.altura);
        for (const linha of m.celulas) expect(linha).toHaveLength(m.largura);
        expect(m.relevo).toBeDefined();
        for (const h of m.relevo!.base) expect(Number.isFinite(h)).toBe(true);
        const [sx, sz] = inicioDoMundo(s);
        const lx = sx - m.origem[0], lz = sz - m.origem[1];
        expect(lx >= 0 && lx < m.largura && lz >= 0 && lz < m.altura, 'início dentro da janela').toBe(true);
        expect(aguaFixaEm(sx + 0.5, sz + 0.5, s), 'início seco').toBeNull();
      });

      it('mesma semente, mesmo mundo: janela, rios e plantas da beira se repetem', () => {
        const ler = () => {
          const b = bacias(s)[4];
          // Em quadrados de 12 u: nenhum cobre um ladrilho de 16 u, então as
          // plantas saem da conta, não da memória por ladrilho.
          const L = 12, x = b.lagoX + b.raioLago, z = b.lagoZ;
          const plantas = [[-L, -L], [0, -L], [-L, 0], [0, 0]].flatMap(([dx, dz]) =>
            plantasDaBeiraDoRelevo(x + dx, z + dz, x + dx + L, z + dz + L, s));
          return {
            rios: b.rios.map((r) => ({ pontos: Array.from(r.pontos), niveis: Array.from(r.niveis) })),
            plantas: structuredClone(plantas),
          };
        };
        // Quente (as bacias já descritas) contra fria: tudo descrito de novo.
        const janela = digital(janelaDoBoot(s));
        const b1 = bacias(s)[4];
        const quente = ler();
        expect(quente.rios.length).toBeGreaterThan(0);
        expect(quente.plantas.length).toBeGreaterThan(0);
        esquecerBacias();
        expect(digital(janelaDoBoot(s, true))).toEqual(janela);
        expect(bacias(s)[4]).not.toBe(b1);
        expect(ler()).toEqual(quente);
      });

      it('há lago, rios e lagoas; o rio desce sem subir até o lago', () => {
        let rios = 0, lagoas = 0;
        for (const b of bacias(s)) {
          expect(aguaFixaEm(b.lagoX, b.lagoZ, s)?.tipo, `lago da bacia ${b.gx},${b.gz}`).toBe('lago');
          lagoas += lagoasDoBanhado(b, s, baseJogo).length;
          for (const r of b.rios) {
            rios++;
            lagoas += lagoasDaVarzea(r, s, baseJogo).length;
            for (let i = 1; i < r.niveis.length; i++) {
              const x = r.pontos[2 * i], z = r.pontos[2 * i + 1];
              // A regra da hidrografia: o nível nunca sobe — só pode descer com
              // o chão numa baixada e voltar com ele (A8c); na chegada (lago ou
              // junção) assume o do destino.
              const chegada = Math.hypot(x - b.lagoX, z - b.lagoZ) < b.raioLago + 6 ||
                (r.afluente && i > r.niveis.length - 5);
              if (chegada) continue;
              expect(r.niveis[i], `rio da bacia ${b.gx},${b.gz}, ponto ${i}`).toBeLessThanOrEqual(
                Math.max(r.niveis[i - 1], baseJogo(x, z, s) - 0.1) + 1e-8);
            }
            if (!r.afluente) expect(r.niveis.at(-1)).toBe(b.nivelLago);
          }
        }
        expect(rios, 'rios nas 9 bacias').toBeGreaterThan(8);
        expect(lagoas, 'lagoas nas 9 bacias').toBeGreaterThan(0);
      });

      it('junco e taboa só na água ou na borda dela, nunca em terra firme', () => {
        const b = bacias(s)[4];
        const R = 20, x = b.lagoX + b.raioLago, z = b.lagoZ;
        const plantas = plantasDaBeiraDoRelevo(x - R, z - R, x + R, z + R, s)
          .filter((p) => p.tipo === 'junco' || p.tipo === 'taboa');
        expect(plantas.length, 'juncal na margem do lago do início').toBeGreaterThan(20);
        for (const p of plantas) {
          const { agua, borda } = aguaComBordaEm(p.x, p.z, s);
          // R7 (etapa 3): na terra, a borda vai até a crista da ondulação (no mínimo `JUNCO_TERRA`).
          const faixa = Math.max(JUNCO_TERRA, ondaAltaEm(p.x, p.z, s, baseJogo)) + 1e-6;
          const ok = p.naAgua ? agua !== null || -borda <= faixa : agua === null && -borda <= faixa;
          expect(ok, `${p.tipo} em ${p.x.toFixed(2)},${p.z.toFixed(2)} (borda ${borda.toFixed(2)})`).toBe(true);
        }
      });
    });
  }

  it('sementes diferentes dão mundos diferentes', () => {
    const vistos = new Set(SEMENTES.slice(0, 4).map((s) => digital(janelaDoBoot(s)).celulas));
    expect(vistos.size).toBe(4);
  });
});
