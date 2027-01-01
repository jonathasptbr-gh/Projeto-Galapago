import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, aproximacao, pitchDaAltura } from '../src/controls';
import {
  EMPURRA_CENA_PERTO,
  FORCA_PERTO,
  NEVOA_PISO_SENO,
  alcanceDaNevoa,
  alivioNevoa,
  empurraCenaComClima,
  nevoaBaixa,
} from '../src/nevoa_perto';
import { ESTILO_PADRAO, feixesDoHorario } from '../src/estilo';
import { smoothstep } from '../src/sim/rng';

/** O piso fixo do divisor antes da névoa de perto (a régua do "antes"). */
const NEVOA_PISO_ANTIGO = 0.2;

/** O caminho da névoa baixa como o shader conta: profundidade na camada / max(piso, seno do pitch). */
function caminho(altura: number, piso: number): number {
  return 1 / Math.max(piso, Math.sin(-pitchDaAltura(altura)));
}

describe('névoa de perto', () => {
  it('na altura de partida nada muda', () => {
    const a = alivioNevoa(aproximacao(ALTURA_CAMERA_MAX));
    expect(a.nevoaHora).toBe(1);
    expect(a.bruma).toBe(1);
    expect(a.empurraCena).toBe(0);
    // O piso fica abaixo do seno da partida: o divisor segue o da câmera, como antes.
    expect(NEVOA_PISO_SENO).toBeLessThan(Math.sin(-pitchDaAltura(ALTURA_CAMERA_MAX)));
    expect(caminho(ALTURA_CAMERA_MAX, NEVOA_PISO_SENO)).toBe(caminho(ALTURA_CAMERA_MAX, NEVOA_PISO_ANTIGO));
  });

  it('a câmera deitada não engrossa a névoa baixa', () => {
    const partida = caminho(ALTURA_CAMERA_MAX, NEVOA_PISO_SENO);
    for (let h = ALTURA_CAMERA_MIN; h <= ALTURA_CAMERA_MAX; h += 0.25) {
      expect(caminho(h, NEVOA_PISO_SENO)).toBeLessThanOrEqual(partida * 1.0002);
    }
    // Antes, na mínima, o caminho quase dobrava.
    expect(caminho(ALTURA_CAMERA_MIN, NEVOA_PISO_ANTIGO) / partida).toBeGreaterThan(1.9);
  });

  it('a mesma aproximação seguida devolve o mesmo alívio; outra refaz', () => {
    const a = alivioNevoa(0.25);
    expect(alivioNevoa(0.25)).toBe(a);
    expect(alivioNevoa(0.5)).not.toEqual(a);
    expect(alivioNevoa(0.25)).toEqual(a);
  });

  it('mais perto, menos névoa: monótono na pinça', () => {
    let antes = alivioNevoa(0);
    for (let h = ALTURA_CAMERA_MAX; h >= ALTURA_CAMERA_MIN; h -= 0.5) {
      const agora = alivioNevoa(aproximacao(h));
      expect(agora.nevoaHora).toBeLessThanOrEqual(antes.nevoaHora);
      expect(agora.bruma).toBeLessThanOrEqual(antes.bruma);
      expect(agora.empurraCena).toBeGreaterThanOrEqual(antes.empurraCena);
      antes = agora;
    }
    const min = alivioNevoa(1);
    expect(min.nevoaHora).toBeCloseTo(FORCA_PERTO);
    expect(min.empurraCena).toBeCloseTo(EMPURRA_CENA_PERTO);
  });

  it('a neblina do clima continua de perto: a névoa da cena não empurra com a vista fechada', () => {
    expect(empurraCenaComClima(EMPURRA_CENA_PERTO, 1)).toBe(0);
    expect(empurraCenaComClima(EMPURRA_CENA_PERTO, 0)).toBe(EMPURRA_CENA_PERTO);
  });

  it('a névoa da cena cresce do nada com a névoa no ar: sem ela não muda um tom de cor até o fundo da tela', () => {
    const forca = (ar: number, alem: number, alcance = 57): number => smoothstep(0, alcanceDaNevoa(alcance, ar), alem);
    // A câmera vê até 200 u; a névoa começa 38 a 55 u depois dela.
    for (let alem = 0; alem <= 165; alem += 5) expect(forca(0, alem)).toBeLessThan(1 / 255 / 4);
    expect(alcanceDaNevoa(57, 1)).toBe(57);
    for (const alem of [5, 20, 40]) {
      let antes = forca(0, alem);
      for (let ar = 0.01; ar <= 1.001; ar += 0.01) {
        const agora = forca(Math.min(1, ar), alem);
        expect(agora).toBeGreaterThanOrEqual(antes);
        expect(agora - antes).toBeLessThan(0.035);
        antes = agora;
      }
      expect(antes).toBeCloseTo(smoothstep(0, 57, alem), 9);
    }
    // Perto de onde ela começa, um quarto da névoa no ar dá um quarto da força.
    expect(forca(0.25, 2) / forca(1, 2)).toBeCloseTo(0.25, 1);
  });

  it('a névoa baixa é zero no tempo limpo a qualquer hora; com névoa no ar, a da hora alivia de perto e a da neblina não', () => {
    const a = ESTILO_PADRAO.atmosfera;
    for (const sol of [60, 12, 3, -1, -30]) for (const perto of [0, 0.5, 1]) {
      const hora = feixesDoHorario(sol, a).nevoa;
      for (const neblina of [0.02, 0.05, 0.115]) expect(nevoaBaixa({ ar: 0, banhado: 0, hora, neblina }, perto), `sol a ${sol}`).toBe(0);
    }
    const hora = feixesDoHorario(3, a).nevoa;
    expect(hora).toBe(1);
    expect(nevoaBaixa({ ar: 1, banhado: 0, hora, neblina: 0.25 }, 0)).toBe(1);
    expect(nevoaBaixa({ ar: 1, banhado: 0, hora, neblina: 0.25 }, 1)).toBeCloseTo(FORCA_PERTO);
    expect(nevoaBaixa({ ar: 1, banhado: 0, hora: 0.1, neblina: 0.8 }, 1)).toBe(0.8);
    expect(nevoaBaixa({ ar: 0.5, banhado: 0, hora, neblina: 0 }, 0)).toBe(0.5);
    // No banhado, com o tempo limpo, a dele vale inteira, de perto também.
    for (const perto of [0, 1]) expect(nevoaBaixa({ ar: 0.6, banhado: 0.6, hora: 0.1, neblina: 0.02 }, perto)).toBe(0.6);
  });

  it('o quadro do jogo leva ao céu a lama onde ela está, e ao passe final a névoa que o céu mediu', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/ceu\.lama = superficie && l \? superficie\.lamaEm\(l\.x, l\.y\) : 0;[^]*?ceu\.atualizar\(/);
    expect(main).toMatch(/q\.ar = ceu\.nevoaAgora;\s*q\.nevoa = nevoaBaixa\(\{ ar: q\.ar, banhado: ceu\.nevoaDoBanhado, hora: hora\.nevoa,/);
  });
});
