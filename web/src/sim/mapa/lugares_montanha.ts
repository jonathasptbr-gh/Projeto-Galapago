/**
 * Os lugares da montanha a que os testes e o ensaio no navegador levam: o pé do paredão
 * gigante, a borda dele, o cume, o começo de uma rampa e, na água, a nascente
 * mais alta, o pé da maior cachoeira, o lago mais alto, os três casos da
 * margem e uma travessia de pedras. Puro na semente.
 */
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { subidaDaVegetacao } from './cobertura_montanha';
import { margemDaMontanha, type MargemMontanha } from './margem_montanha';
import { riosDaMontanha, travessiasDaMontanha, type Travessia } from './travessias_montanha';
import { chaveDaMontanha, primeiraMontanha, somaDaMontanha, type Macico } from './montanha';
import { caminhosDaMontanha } from './montanha_pedra';
import { pedrasDaMontanha } from './pedras_montanha';
import { pesDasTrilhas } from './trilhas_montanha';
import { LONGE_DO_RELEVO, aguaFixaEm, giganteDoRelevo, rampasDoRelevo } from './relevo';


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
/** Soma (u) do maciço onde o caminho entra na rocha. */
const SOMA_DA_SUBIDA = 14;
/** Altura (u) do maciço a partir da qual se procura cada caso de margem. */
const SOMA_DA_MARGEM = 6;

/** Os nomes dos lugares. */
export const NOMES_DA_MONTANHA = ['pe', 'borda', 'cume', 'subida', 'nascente', 'cachoeira', 'lago', 'margemPedra', 'margemSuave', 'margemComum', 'travessia'] as const;
type LugarDagua = Exclude<(typeof NOMES_DA_MONTANHA)[number], 'pe' | 'borda' | 'cume' | 'subida'>;

export interface LugarDaMontanha {
  nome: (typeof NOMES_DA_MONTANHA)[number];
  x: number;
  z: number;
  /** Para onde ela e a câmera olham (unitário, no plano). */
  olhar: readonly [number, number];
}

/** Um ponto da água da montanha e para onde se olha dali: rio abaixo (nascente), rio acima (cachoeira) ou o meio (lago). */
interface PontoDagua { x: number; z: number; olho: readonly [number, number]; nota: number }

/** A margem lida do morro sem os blocos: fazê-los em cada ponto dos rios levaria uns 20 s. */
function margemSemBlocos(x: number, z: number, semente: number): MargemMontanha {
  const y = (a: number, b: number): number => LONGE_DO_RELEVO.chao(a, b, semente), alto = y(x, z), g = Math.hypot(y(x + 1, z) - y(x - 1, z), y(x, z + 1) - y(x, z - 1)) / 2;
  return margemDaMontanha(x, z, semente, alto, (Math.atan(g) * 180) / Math.PI, 1 - subidaDaVegetacao(alto), { zona: 0, dist: 0, forca: 0, pedra: 0, suave: 0, comum: 0 });
}

/** A nascente mais alta, a maior queda e o lago mais alto dos rios da montanha; o que não existir fica de fora. */
function aguasDaMontanha(semente: number, m: Macico): Partial<Record<Exclude<LugarDagua, 'travessia'>, PontoDagua>> {
  const out: ReturnType<typeof aguasDaMontanha> = {};
  const melhor = (nome: keyof typeof out, p: PontoDagua): void => { if (p.nota > (out[nome]?.nota ?? 0)) out[nome] = p; };
  for (const r of riosDaMontanha(semente, m)) {
    const lago = r.lago!, n = r.niveis.length - 1, em = (i: number): readonly [number, number] => [r.pontos[i * 2], r.pontos[i * 2 + 1]];
    if (somaDaMontanha(...em(0), semente) > 0) melhor('nascente', { x: em(0)[0], z: em(0)[1], olho: em(3), nota: r.niveis[0] });
    for (let i = 1; i + 2 < n; i++) {
      if (r.queda[i] > 0) melhor('cachoeira', { x: em(i + 2)[0], z: em(i + 2)[1], olho: em(i), nota: r.queda[i] });
      if (lago[i] === 1) melhor('lago', { x: em(i)[0], z: em(i)[1], olho: em(i), nota: r.niveis[i] });
    }
    // Os três casos da margem: o ponto da linha d'água onde cada um é mais cheio.
    for (let i = 2; i < n - 1; i += 3) {
      const [x, z] = em(i), dx = em(i + 1)[0] - x, dz = em(i + 1)[1] - z, l = Math.hypot(dx, dz) || 1;
      if (somaDaMontanha(x, z, semente) < SOMA_DA_MARGEM) continue;
      for (const e of [1, -1]) {
        let q = 0;
        while (q < 12 && aguaFixaEm(x - (dz / l) * e * q, z + (dx / l) * e * q, semente)) q += 0.5;
        const px = x - (dz / l) * e * (q + 0.6), pz = z + (dx / l) * e * (q + 0.6), g = margemSemBlocos(px, pz, semente);
        if (g.zona < 0.5) continue;
        const p = { x: px, z: pz, olho: [x, z] as const };
        melhor('margemPedra', { ...p, nota: g.pedra + 0.3 * g.forca });
        melhor('margemSuave', { ...p, nota: g.suave });
        melhor('margemComum', { ...p, nota: g.comum });
      }
    }
  }
  return out;
}
/** As águas da última montanha pedida: cada parada na água quer uma. */
let aguas: { montanha: number; de: ReturnType<typeof aguasDaMontanha> } | null = null;

/** O ponto da água de nome `nome`; a travessia, que lê o chão de todos os rios, só quando pedida. */
function aguaDaMontanha(semente: number, nome: LugarDagua, m: Macico): PontoDagua | undefined {
  if (nome === 'travessia') {
    const t = travessiasDaMontanha(semente, m).reduce<Travessia | null>((a, b) => (b.pedras.length > (a?.pedras.length ?? 0) ? b : a), null);
    return t ? { x: t.margens[0][0], z: t.margens[0][1], olho: t.margens[1], nota: t.pedras.length } : undefined;
  }
  const montanha = chaveDaMontanha(m, semente);
  if (aguas?.montanha !== montanha) aguas = { montanha, de: aguasDaMontanha(semente, m) };
  return aguas.de[nome];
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

/** Um dos lugares da montanha `m`, sem fazer a conta dos outros; `null` se ela não o tem. */
export function lugarDaMontanha(semente: number, nome: LugarDaMontanha['nome'], m = primeiraMontanha(semente)): LugarDaMontanha | null {
  const g = giganteDoRelevo(semente, m);
  if (nome === 'pe') return { nome, ...daParede(g, 1, DO_PE, semente), olhar: [-g.c, -g.s] };
  if (nome === 'borda') return { nome, ...daParede(g, -1, DA_QUINA, semente), olhar: [g.c, g.s] };
  if (nome === 'cume') return { nome, x: m.x, z: m.z, olhar: [g.c, g.s] };
  if (nome !== 'subida') {
    // Na água: o chão seco e manso mais perto do ponto, de preferência com ele à vista.
    const p = aguaDaMontanha(semente, nome, m), achado = p && pertoDe(p, p.olho, 1.5, semente);
    return achado ? { nome, ...achado } : null;
  }
  // O começo da subida: da primeira saída do pé, o ponto de trilha mais perto já na altura da rocha.
  const trilhas = caminhosDaMontanha(semente, LONGE_DO_RELEVO, m), pe = pesDasTrilhas(trilhas, semente)[0] ?? m, daSaida = (p: readonly [number, number]): number => Math.hypot(p[0] - pe.x, p[1] - pe.z);
  const subida = rampasDoRelevo(semente, m).flat().filter(([x, z]) => somaDaMontanha(x, z, semente) >= SOMA_DA_SUBIDA).sort((a, b) => daSaida(a) - daSaida(b)).find(([x, z]) => serve(x, z, semente)) ?? [pe.x, pe.z];
  const rs = Math.min(m.raio, Math.hypot(m.x - subida[0], m.z - subida[1])) || 1;
  return { nome, x: subida[0], z: subida[1], olhar: [(m.x - subida[0]) / rs, (m.z - subida[1]) / rs] };
}
