/**
 * Os lugares da montanha a que o TELEPORTE › MONTANHA leva: o pé do paredão
 * gigante, a borda dele, o cume, o começo de uma rampa e, na água, a nascente
 * mais alta, o pé da maior cachoeira, o lago mais alto, os três casos da
 * margem e uma travessia de pedras. Puro na semente.
 */
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { coberturaDaMontanha, coberturaVazia } from './cobertura_montanha';
import { travessiasDaMontanha } from './travessias_montanha';
import { RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { pedrasDaMontanha } from './pedras_montanha';
import { baciasDescritasNaArea } from './hidrografia';
import { aguaFixaEm, baseJogo, giganteDoRelevo, gigantesDoRelevo, granitoDoRelevo, rampasDoRelevo } from './relevo';
import { formacoesDaMontanha } from './formacoes_montanha';

/** Inclinação (graus) da parede, e a maior do chão em que ela fica de pé à vontade. */
const PAREDE = 45;
export const MANSO = 30;
/** Vão (u) de chão andável que ainda é a mesma parede. */
const VAO = 1.5;
/** Quanto (u) o pé fica da parede e a borda, da quina; folga (u) até a pedra que barra; passo e alcance da procura. */
const DO_PE = 5;
const DA_QUINA = 2;
const SEM_PEDRA = 3;
const PASSO = 0.5;
const ALCANCE = 40;
/** O quanto (u por u) o chão atrás dela pode subir sem entrar na frente da câmera. */
const CAMERA_LIVRE = 0.6;
/** Soma (u) do maciço onde a rampa entra nos paredões. */
const SOMA_DA_SUBIDA = 14;
/** Altura (u) do maciço a partir da qual se procura cada caso de margem. */
const SOMA_DA_MARGEM = 6;

export interface LugarDaMontanha {
  nome: 'pe' | 'borda' | 'cume' | 'subida' | 'nascente' | 'cachoeira' | 'lago' | 'margemPedra' | 'margemSuave' | 'margemComum' | 'travessia';
  x: number;
  z: number;
  /** Para onde ela e a câmera olham (unitário, no plano). */
  olhar: readonly [number, number];
}

/** Um ponto da água da montanha e para onde se olha dali: rio abaixo (nascente), rio acima (cachoeira) ou o meio (lago). */
interface PontoDagua { x: number; z: number; olho: readonly [number, number]; nota: number }

/** A nascente mais alta, a maior queda e o lago mais alto dos rios da montanha; o que não existir fica de fora. */
function aguasDaMontanha(semente: number): Partial<Record<'nascente' | 'cachoeira' | 'lago' | 'margemPedra' | 'margemSuave' | 'margemComum' | 'travessia', PontoDagua>> {
  const m = primeiraMontanha(semente), R = RAIO_MACICO, c = coberturaVazia(), out: ReturnType<typeof aguasDaMontanha> = {};
  const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
  const melhor = (nome: keyof typeof out, p: PontoDagua): void => { if (p.nota > (out[nome]?.nota ?? 0)) out[nome] = p; };
  for (const b of baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, semente, baseJogo)) for (const r of b.rios) {
    if (!r.lago) continue;
    const n = r.niveis.length - 1, em = (i: number): readonly [number, number] => [r.pontos[i * 2], r.pontos[i * 2 + 1]];
    if (somaDaMontanha(...em(0), semente) > 0) melhor('nascente', { x: em(0)[0], z: em(0)[1], olho: em(3), nota: r.niveis[0] });
    for (let i = 1, cai = 0; i + 2 < n; i++) {
      // A queda alta desce por segmentos seguidos: soma até o pé.
      cai = r.queda[i] > 0 ? cai + r.queda[i] : 0;
      if (cai > 0) melhor('cachoeira', { x: em(i + 2)[0], z: em(i + 2)[1], olho: em(i), nota: cai });
      if (r.lago[i] === 1) melhor('lago', { x: em(i)[0], z: em(i)[1], olho: em(i), nota: r.niveis[i] });
    }
    // Os três casos da margem: o ponto da linha d'água onde cada um é mais cheio.
    for (let i = 2; i < n - 1; i += 3) {
      const [x, z] = em(i), dx = em(i + 1)[0] - x, dz = em(i + 1)[1] - z, l = Math.hypot(dx, dz) || 1;
      if (somaDaMontanha(x, z, semente) < SOMA_DA_MARGEM) continue;
      for (const e of [1, -1]) {
        let q = 0;
        while (q < 12 && aguaFixaEm(x - (dz / l) * e * q, z + (dx / l) * e * q, semente)) q += 0.5;
        const px = x - (dz / l) * e * (q + 0.6), pz = z + (dx / l) * e * (q + 0.6), g = coberturaDaMontanha(px, pz, semente, chao, c).margem;
        if (!g || g.zona < 0.5) continue;
        const p = { x: px, z: pz, olho: [x, z] as const };
        melhor('margemPedra', { ...p, nota: g.pedra + 0.3 * g.forca });
        melhor('margemSuave', { ...p, nota: g.suave });
        melhor('margemComum', { ...p, nota: g.comum });
      }
    }
  }
  for (const t of travessiasDaMontanha(semente)) {
    const [[ax, az], fim] = t.margens;
    melhor('travessia', { x: ax, z: az, olho: fim, nota: t.pedras.length });
  }
  return out;
}

/** O chão em que ela fica de pé à vontade: manso, seco e fora das pedras. */
function serve(x: number, z: number, semente: number): boolean {
  return inclinacaoJogoEm(x, z, semente) < MANSO && !aguaFixaEm(x, z, semente)
    && pedrasDaMontanha(Math.floor(x - SEM_PEDRA), Math.floor(z - SEM_PEDRA), Math.ceil(x + SEM_PEDRA), Math.ceil(z + SEM_PEDRA), semente, (a, b) => alturaJogoEm(a, b, semente))
      .every((p) => !p.barra || (p.pes ?? [{ x: p.x, z: p.z, raio: p.escala }]).every((q) => Math.hypot(q.x - x, q.z - z) > q.raio + 1));
}

/** Do meio da parede do gigante `g` no sentido `s` (1: para baixo): o primeiro ponto que serve a `folga` u do fim dela. */
function daParede(g: { x: number; z: number; c: number; s: number }, s: 1 | -1, folga: number, semente: number): { x: number; z: number } {
  const em = (u: number): { x: number; z: number } => ({ x: g.x + s * g.c * u, z: g.z + s * g.s * u });
  let fim = 0;
  for (let u = 0; u <= fim + VAO; u += PASSO) if (inclinacaoJogoEm(em(u).x, em(u).z, semente) > PAREDE) fim = u;
  for (let u = fim + folga; u < fim + ALCANCE; u += PASSO) if (serve(em(u).x, em(u).z, semente)) return em(u);
  return em(fim + folga);
}

/** O chão que serve mais perto de `p`, a `de` u ou mais, de preferência com a câmera livre atrás dela; ela olha para `olho`. */
function pertoDe(p: { x: number; z: number }, olho: readonly [number, number], de: number, semente: number): Pick<LugarDaMontanha, 'x' | 'z' | 'olhar'> | null {
  let achado: ReturnType<typeof pertoDe> = null;
  for (let d = de; d < de + ALCANCE / 2; d += PASSO) for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8, x = p.x + d * Math.cos(a), z = p.z + d * Math.sin(a);
    if (!serve(x, z, semente)) continue;
    const l = Math.hypot(olho[0] - x, olho[1] - z) || 1, ox = (olho[0] - x) / l, oz = (olho[1] - z) / l;
    // A câmera fica atrás dela: sem encosta no caminho.
    const livre = [6, 12, 18, 24].every((q) => alturaJogoEm(x - ox * q, z - oz * q, semente) - alturaJogoEm(x, z, semente) < CAMERA_LIVRE * q);
    if (livre || !achado) achado = { x, z, olhar: [ox, oz] };
    if (livre) return achado;
  }
  return achado;
}

/** Um lugar de onde se vê uma formação (MA4), e a rocha de que ela é. */
export interface LugarDaFormacao extends Pick<LugarDaMontanha, 'x' | 'z' | 'olhar'> {
  nome: 'gigante' | 'pinaculo' | 'arco' | 'laje' | 'saliencia';
  granito: boolean;
}

/** A que distância (u) de cada uma ela para. */
const DA_FORMACAO = { pinaculo: 5, arco: 5, laje: 1.5, saliencia: 5 } as const;
/** Lado (u) do quadrado em volta de cada gigante em que se procuram a laje e a saliência. */
const EM_VOLTA = 72;

/** MA4: um lugar de cada formação, na ordem em que o botão passa: todos os gigantes e, das outras, a `volta`-ésima. */
export function lugaresDasFormacoes(semente: number, volta = 0): LugarDaFormacao[] {
  const gigantes = gigantesDoRelevo(semente), out: LugarDaFormacao[] = [];
  const granito = (x: number, z: number): boolean => granitoDoRelevo(x, z, semente) > 0.5;
  for (const g of gigantes) out.push({ nome: 'gigante', granito: granito(g.x, g.z), ...daParede(g, 1, DO_PE, semente), olhar: [-g.c, -g.s] });
  const g = gigantes[volta % gigantes.length], x0 = Math.floor(g.x - EM_VOLTA / 2), z0 = Math.floor(g.z - EM_VOLTA / 2);
  const pedras = pedrasDaMontanha(x0, z0, x0 + EM_VOLTA, z0 + EM_VOLTA, semente, (a, b) => alturaJogoEm(a, b, semente)).sort((a, b) => b.escala - a.escala);
  for (const nome of ['pinaculo', 'arco', 'laje', 'saliencia'] as const) {
    const todas = nome === 'pinaculo' || nome === 'arco' ? formacoesDaMontanha(semente).filter((f) => f.tipo === nome) : pedras.filter((p) => p.forma === nome);
    for (let i = 0; i < todas.length; i++) {
      const f = todas[(volta + i) % todas.length], de = DA_FORMACAO[nome], nx = Math.sin(f.giro) * de, nz = Math.cos(f.giro) * de;
      // O arco se vê de frente, com o vão aberto: dos dois lados, o que tiver a câmera livre mais perto.
      const ao = nome === 'arco'
        ? [pertoDe({ x: f.x + nx, z: f.z + nz }, [f.x, f.z], 0, semente), pertoDe({ x: f.x - nx, z: f.z - nz }, [f.x, f.z], 0, semente)]
          .filter((l) => l !== null).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0] ?? null
        : pertoDe(f, [f.x, f.z], de, semente);
      if (!ao) continue;
      out.push({ nome, granito: granito(f.x, f.z), ...ao });
      break;
    }
  }
  return out;
}

/** Os lugares, na ordem em que o botão passa por eles. */
export function lugaresDaMontanha(semente: number): LugarDaMontanha[] {
  const m = primeiraMontanha(semente), g = giganteDoRelevo(semente);
  // O começo da rampa: de fora para dentro, o primeiro ponto dela na altura dos paredões.
  const eixo = rampasDoRelevo(semente)[0];
  const subida = [...eixo].reverse().find(([x, z]) => somaDaMontanha(x, z, semente) >= SOMA_DA_SUBIDA && serve(x, z, semente)) ?? eixo[eixo.length - 1];
  const rs = Math.min(RAIO_MACICO, Math.hypot(m.x - subida[0], m.z - subida[1])) || 1;
  // Na água: o chão seco e manso mais perto do ponto, de preferência com ele à vista.
  const naAgua: LugarDaMontanha[] = [];
  for (const [nome, p] of Object.entries(aguasDaMontanha(semente))) {
    const achado = pertoDe(p, p.olho, 1.5, semente);
    if (achado) naAgua.push({ nome: nome as LugarDaMontanha['nome'], ...achado });
  }
  return [
    { nome: 'pe', ...daParede(g, 1, DO_PE, semente), olhar: [-g.c, -g.s] },
    { nome: 'borda', ...daParede(g, -1, DA_QUINA, semente), olhar: [g.c, g.s] },
    { nome: 'cume', x: m.x, z: m.z, olhar: [g.c, g.s] },
    { nome: 'subida', x: subida[0], z: subida[1], olhar: [(m.x - subida[0]) / rs, (m.z - subida[1]) / rs] },
    ...naAgua,
  ];
}
