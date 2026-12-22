import { describe, expect, it } from 'vitest';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, aproximacao, pitchDaAltura } from '../src/controls';
import {
  EMPURRA_CENA_PERTO,
  FORCA_PERTO,
  NEVOA_PISO_SENO,
  alivioNevoa,
  empurraCenaComClima,
  neblinaClimaDePerto,
} from '../src/nevoa_perto';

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

  it('só o véu fraco do clima alivia; chuva e neblina valem inteiras de perto', () => {
    const resta = alivioNevoa(1).nevoaHora;
    expect(neblinaClimaDePerto(0.1, resta)).toBeCloseTo(0.1 * FORCA_PERTO);
    expect(neblinaClimaDePerto(0.25, resta)).toBe(0.25);
    expect(neblinaClimaDePerto(0.8, resta)).toBe(0.8);
    expect(neblinaClimaDePerto(0.1, 1)).toBe(0.1);
  });
});
