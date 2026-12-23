/**
 * B63: a ÁGUA QUE MUDOU para os bichos da água. Depois de uma cratera ou de um
 * aterro, o rio e o lago do trecho solto (`trechoSolto`) deixam de ser os do
 * mapa: quem manda ali é a água da grade, que escorre por muitos segundos. As
 * consultas do mapa (a borda da lâmina, o junco na água, a margem aberta)
 * continuariam dizendo que o lugar seco é água e que a cratera cheia não é.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { fundoDeCratera, raioSoltura, trechoSolto, type EdicaoRelevo } from './mapa/edicao_relevo';

/** Acima desta profundidade (m) o ponto conta como molhado (a de `habitatEm`). */
export const MOLHADO = 0.03;
/** Até onde (m) e de quanto em quanto a borda é medida na grade de 1 m. */
const BORDA_ATE = 1.5, BORDA_PASSO = 0.25;

/**
 * A distância (m) do ponto para dentro da água da grade, medida em 8 rumos:
 * positiva no molhado (até `BORDA_ATE`), negativa no seco, `-Infinity` sem água perto.
 */
export function bordaDaGrade(prof: (x: number, z: number) => number, x: number, z: number): number {
  const molhado = prof(x, z) > MOLHADO;
  for (let r = BORDA_PASSO; r <= BORDA_ATE; r += BORDA_PASSO) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (prof(x + Math.cos(a) * r, z + Math.sin(a) * r) > MOLHADO !== molhado) return molhado ? r : -r;
    }
  }
  return molhado ? BORDA_ATE : -Infinity;
}

/** Com menos lâmina que isto (m) sobre o chão do ponto não cabe peixe; a borda ali vale a da beira. */
const LAMINA_MIN = 0.08, BEIRA_RASA = 0.1;

/** As consultas do mapa que o relevo editado desmente. */
export interface ConsultasDaAgua {
  prof(x: number, z: number): number;
  borda(x: number, z: number): number;
  /** O pé mais perto entre os que `vale` aceita. */
  junco(x: number, z: number, raio: number, vale?: (p: { x: number; z: number }) => boolean): { x: number; z: number } | null;
  lama(x: number, z: number): number;
  /** A altura visível (m, mundo) do chão ou da água do mapa. */
  altura(x: number, z: number): number;
  /** A altura do chão desenhado, e a da lâmina da grade (`null` no seco). */
  leito(x: number, z: number): number;
  lamina(x: number, z: number): number | null;
  /** Quanto (m) a cheia subiu os rios e os lagos agora. */
  cheia?(): number;
}

/** As mesmas consultas, com a água da grade no trecho solto dos selos; fora dele, as do mapa, intactas. */
export function consultasComSelos(
  m: ConsultasDaAgua, selos: () => readonly EdicaoRelevo[], crateras: () => readonly EdicaoRelevo[],
): Omit<ConsultasDaAgua, 'leito' | 'lamina'> & { aguaMudou(x: number, z: number, raio: number): boolean; aguaFina(x: number, z: number): boolean } {
  const aguaFina = (x: number, z: number): boolean => {
    const y = m.lamina(x, z);
    return y !== null && y - m.leito(x, z) < LAMINA_MIN;
  };
  return {
    aguaFina,
    prof: m.prof,
    cheia: m.cheia,
    borda: (x, z) => {
      if (!trechoSolto(selos(), x, z)) return m.borda(x, z);
      const b = bordaDaGrade(m.prof, x, z);
      // A profundidade é a média da célula: na encosta do aterro o chão do ponto pode furar a lâmina. É beira.
      return b > BEIRA_RASA && aguaFina(x, z) ? BEIRA_RASA : b;
    },
    // A cratera arranca o junco do fundo dela, e o do trecho que secou não é mais lugar de sapo: vale o próximo de pé.
    junco: (x, z, raio) => {
      if (!selos().length) return m.junco(x, z, raio);
      return m.junco(x, z, raio, (p) => !fundoDeCratera(crateras(), p.x, p.z)
        && !(trechoSolto(selos(), p.x, p.z) && bordaDaGrade(m.prof, p.x, p.z) < -1));
    },
    // O fundo da cratera é terra revolvida: a grama não nasce ali.
    lama: (x, z) => {
      const l = m.lama(x, z);
      return l < 0.5 && fundoDeCratera(crateras(), x, z) ? 0.5 : l;
    },
    // A cratera cheia tem a lâmina dela, e o lago que secou já não tem a do mapa.
    altura: (x, z) => {
      if (!trechoSolto(selos(), x, z)) {
        // Na cheia o rio, o lago e a margem alagada estão acima do nível do mapa.
        const y = m.altura(x, z);
        return m.cheia?.() ? Math.max(y, m.lamina(x, z) ?? y) : y;
      }
      const leito = m.leito(x, z);
      return Math.max(leito, m.lamina(x, z) ?? leito);
    },
    aguaMudou: (x, z, raio) => selos().some((e) => (x - e.x) ** 2 + (z - e.z) ** 2 < (raioSoltura(e) + raio) ** 2),
  };
}

/** Até onde (m) fora da célula a água decide o lugar dela (a lama, o junco e o esconderijo procuram a ~4 m). */
const EM_VOLTA = 4;

/**
 * O desenho da água na célula `(i, k)` de `cel` m e em volta, num número: seco,
 * raso ou fundo de metro em metro, e onde a lâmina é fina demais para peixe no
 * ponto `(px, pz)` da célula e nos que a busca do rio lê. Muda quando a água muda; `0` longe de
 * qualquer edição (ali a água do mapa não muda e nada é lido).
 */
export function desenhoDaAgua(
  m: { prof(x: number, z: number): number; aguaMudou?(x: number, z: number, raio: number): boolean; aguaFina?(x: number, z: number): boolean },
  i: number, k: number, cel: number, rasoMax: number, px: number, pz: number,
): number {
  const meio = cel / 2 + EM_VOLTA;
  const cx = (i + 0.5) * cel, cz = (k + 0.5) * cel;
  if (!m.aguaMudou?.(cx, cz, meio * Math.SQRT2)) return 0;
  let h = 17;
  for (let z = Math.floor(cz - meio) + 0.5; z < cz + meio; z++) {
    for (let x = Math.floor(cx - meio) + 0.5; x < cx + meio; x++) {
      const p = m.prof(x, z);
      h = (Math.imul(h, 31) + (p > rasoMax ? 2 : p > MOLHADO ? 1 : 0)) | 0;
    }
  }
  if (m.aguaFina) {
    h = (Math.imul(h, 31) + +m.aguaFina(px, pz)) | 0;
    // De meio em meio metro, como `lugarNoRio`.
    for (let z = k * cel; z <= (k + 1) * cel; z += 0.5) {
      for (let x = i * cel; x <= (i + 1) * cel; x += 0.5) h = (Math.imul(h, 31) + +m.aguaFina(x, z)) | 0;
    }
  }
  return h || 1;
}
