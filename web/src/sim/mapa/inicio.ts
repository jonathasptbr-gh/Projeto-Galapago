/**
 * Início do mundo (G1 do habitat, 2026-12-03): a margem do lago da bacia que
 * contém a origem `(0, 0)`.
 *
 * Sem mar não há costa onde nascer; o início fica na
 * margem de um lago. A busca percorre a margem do lago terminal da bacia a
 * partir do lado oposto à chegada dos rios (onde a margem é aberta, não uma
 * nesga entre rio e afluente) e aceita a primeira célula baixa, plana (3×3
 * estável), seca e a 6+ células de qualquer rio. Puro e determinístico; é o
 * selo que `mundo_chunks` usa para abrir a primeira janela.
 */

import { SEMENTE_MUNDO, declive, elevacao, nivelDeJogo, pesosBioma, rotuloBioma, umidade } from './campo';
import { pesosHabitat } from './habitat';
import { baciaEm } from './bacia';
import { descreverBacia } from './hidrografia';
import { inclinacaoJogoEm } from './altura_jogo';
import { chaveDoMundo } from './montanha';
import { aguaFixaEm, baseJogo, hidroDoRelevo } from './relevo';

/** A inclinação (graus) até onde o começo é manso: sob ela e a 3 u em volta. */
const MANSO = 12;
const MANSO_EM_VOLTA = 22;

const cache = new Map<number, [number, number]>();
/** O começo já buscado numa visita anterior desta mesma versão (`janela_guardada`). */
export function semearInicio(semente: number, ponto: readonly [number, number]): void {
  cache.set(chaveDoMundo(semente), [ponto[0], ponto[1]]);
}

/** Baixa, plana, campo, mata, margem ou banhado (G2, R4), com os níveis 3×3 estáveis. */
function celulaPlana(x: number, z: number, semente: number, hMax: number): boolean {
  const h = elevacao(x, z, semente);
  if (h > hMax) return false;
  const grad = declive(x, z, semente);
  if (grad > 0.3) return false;
  const bioma = rotuloBioma(pesosHabitat(x, z, h, umidade(x, z, h, semente), undefined, undefined, semente));
  // R4: o banhado do lago (bioma pântano) também serve: desde que todo lago
  // tem banhado no lado baixo e plano, era justo ali que o início caía.
  if (bioma !== 'planicie' && bioma !== 'floresta' && bioma !== 'margem' && bioma !== 'pantano') return false;
  let menor = Infinity;
  let maior = -Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nivel = nivelDeJogo(elevacao(x + dx, z + dz, semente));
      menor = Math.min(menor, nivel);
      maior = Math.max(maior, nivel);
    }
  }
  return maior - menor <= 0.5;
}

/** Seca em 5×5, com o lago como água mais próxima e o rio a 6+ células. */
function margemSeca(x: number, z: number, semente: number): boolean {
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (aguaFixaEm(x + dx + 0.5, z + dz + 0.5, semente)) return false;
    }
  }
  const hidro = hidroDoRelevo(x + 0.5, z + 0.5, semente);
  return hidro.distRio >= 6 && (hidro.tipoAgua === 'lago' || hidro.tipoAgua === 'pantano' || hidro.distAgua >= 6);
}

/**
 * Direções (ângulo a partir do centro do lago) por onde os rios chegam: o
 * ponto de cada rio mais perto do lago, ainda fora da margem. Entre dois rios
 * que se juntam perto do lago fica uma nesga cercada de água; o início vai
 * para o lado oposto, onde a margem é aberta.
 */
function chegadasDosRios(b: ReturnType<typeof descreverBacia>): number[] {
  const out: number[] = [];
  for (const r of b.rios) {
    let melhor = Infinity, ang = NaN;
    for (let i = 0; i < r.niveis.length; i++) {
      const dx = r.pontos[2 * i] - b.lagoX, dz = r.pontos[2 * i + 1] - b.lagoZ;
      const d = Math.hypot(dx, dz);
      if (d >= b.raioLago + 6 && d < melhor) {
        melhor = d;
        ang = Math.atan2(dz, dx);
      }
    }
    if (Number.isFinite(ang)) out.push(ang);
  }
  return out;
}

/**
 * Peso médio de floresta numa janela 80×80 em volta (amostra a cada 8). Mede
 * a mata do CLIMA, sem a umidade da água (G2): a escolha da margem continua a
 * da G1; mudar onde o jogo começa é da G3.
 */
function mataEmVolta(x: number, z: number, semente: number): number {
  let soma = 0, n = 0;
  for (let dz = -36; dz <= 36; dz += 8) {
    for (let dx = -36; dx <= 36; dx += 8) {
      const px = x + dx, pz = z + dz;
      const h = elevacao(px, pz, semente);
      soma += pesosBioma(px, pz, h, umidade(px, pz, h, semente), undefined, undefined, semente)[2];
      n++;
    }
  }
  return soma / n;
}

/** O chão do jogo é manso em volta (o nível de jogo não conhece a colina nem o barranco)? */
function chaoManso(x: number, z: number, semente: number): boolean {
  if (inclinacaoJogoEm(x + 0.5, z + 0.5, semente) > MANSO) return false;
  for (let dz = -3; dz <= 3; dz += 1.5) for (let dx = -3; dx <= 3; dx += 1.5) {
    if (inclinacaoJogoEm(x + 0.5 + dx, z + 0.5 + dz, semente) > MANSO_EM_VOLTA) return false;
  }
  return true;
}

/** O melhor lugar da busca em chão manso; se não há nenhum, o de qualquer chão. */
function buscar(semente: number): [number, number] {
  return buscarEm(semente, chaoManso) ?? buscarEm(semente, () => true) ?? [0, 0];
}

function buscarEm(semente: number, manso: typeof chaoManso): [number, number] | null {
  const { gx, gz } = baciaEm(0, 0, semente);
  const b = descreverBacia(gx, gz, semente, baseJogo);
  const chegadas = chegadasDosRios(b);
  const folga = (a: number): number => chegadas.reduce((m, c) => {
    const d = Math.abs(((a - c + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return Math.min(m, d);
  }, Math.PI);
  // Ângulos da margem mais aberta primeiro (empate: ordem fixa).
  const ordem = Array.from({ length: 32 }, (_, k) => k)
    .sort((p, q) => folga((q / 32) * Math.PI * 2) - folga((p / 32) * Math.PI * 2) || p - q);
  const primeira = (k: number, hMax: number): [number, number] | null => {
    const a = (k / 32) * Math.PI * 2;
    for (let r = Math.ceil(b.raioLago) + 3; r <= b.raioLago + 26; r++) {
      const x = Math.round(b.lagoX + r * Math.cos(a));
      const z = Math.round(b.lagoZ + r * Math.sin(a));
      if (celulaPlana(x, z, semente, hMax) && margemSeca(x, z, semente) && manso(x, z, semente)) return [x, z];
    }
    return null;
  };
  // Entre as margens abertas (a 60°+ de qualquer rio), a de mais mata em
  // volta: a primeira janela continua uma mata, não um descampado.
  const abertos = ordem.filter((k) => folga((k / 32) * Math.PI * 2) >= Math.PI / 3);
  for (const hMax of [0.2, 0.32]) {
    let melhor: [number, number] | null = null, nota = -Infinity;
    for (const k of abertos) {
      const c = primeira(k, hMax);
      if (!c) continue;
      const m = mataEmVolta(c[0], c[1], semente);
      if (m > nota + 1e-9) {
        nota = m;
        melhor = c;
      }
    }
    if (melhor) return melhor;
  }
  for (const hMax of [0.2, 0.32]) {
    for (const k of ordem) {
      const c = primeira(k, hMax);
      if (c) return c;
    }
  }
  // Reserva: anel de 8 em 8 células a partir da origem, só baixa e plana.
  for (let raio = 0; raio <= 512; raio += 8) {
    for (let z = -raio; z <= raio; z += 8) {
      for (let x = -raio; x <= raio; x += 8) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== raio) continue;
        if (celulaPlana(x, z, semente, 0.32) && margemSeca(x, z, semente) && manso(x, z, semente)) return [x, z];
      }
    }
  }
  return null;
}

/** Célula de início da semente: margem do lago da bacia da origem. */
export function inicioDoMundo(semente: number = SEMENTE_MUNDO): [number, number] {
  const chave = chaveDoMundo(semente);
  let pos = cache.get(chave);
  if (!pos) {
    pos = buscar(semente);
    if (cache.size > 64) cache.clear();
    cache.set(chave, pos);
  }
  return [pos[0], pos[1]];
}
