/**
 * Os lugares da montanha a que o TELEPORTE › MONTANHA leva: o pé do paredão
 * gigante, a borda dele, o cume, o começo de uma rampa e, na água, a nascente
 * mais alta, o pé da maior cachoeira, o lago mais alto, os três casos da
 * margem e uma travessia de pedras. Puro na semente.
 */
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { coberturaDaMontanha, coberturaVazia } from './cobertura_montanha';
import { travessiasDaMontanha, type Travessia } from './travessias_montanha';
import { RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { pedrasDaMontanha } from './pedras_montanha';
import { baciasDescritasNaArea } from './hidrografia';
import { aguaFixaEm, baseJogo, giganteDoRelevo, rampasDoRelevo } from './relevo';

/** Inclinação (graus) da parede, e a maior do chão em que ela fica de pé à vontade. */
const PAREDE = 45;
const MANSO = 30;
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

/** Os lugares, na ordem em que o botão passa por eles. */
export function lugaresDaMontanha(semente: number): LugarDaMontanha[] {
  const m = primeiraMontanha(semente), g = giganteDoRelevo(semente);
  const graus = (x: number, z: number): number => inclinacaoJogoEm(x, z, semente);
  const serve = (x: number, z: number): boolean => graus(x, z) < MANSO && !aguaFixaEm(x, z, semente)
    && pedrasDaMontanha(Math.floor(x - SEM_PEDRA), Math.floor(z - SEM_PEDRA), Math.ceil(x + SEM_PEDRA), Math.ceil(z + SEM_PEDRA), semente, (a, b) => alturaJogoEm(a, b, semente))
      .every((p) => !p.barra || Math.hypot(p.x - x, p.z - z) > p.escala + 1);
  /** Do meio da parede do gigante no sentido `s` (1: para baixo): o primeiro ponto que serve a `folga` u do fim dela. */
  const daParede = (s: 1 | -1, folga: number): { x: number; z: number } => {
    const em = (u: number): { x: number; z: number } => ({ x: g.x + s * g.c * u, z: g.z + s * g.s * u });
    let fim = 0;
    for (let u = 0; u <= fim + VAO; u += PASSO) if (graus(em(u).x, em(u).z) > PAREDE) fim = u;
    for (let u = fim + folga; u < fim + ALCANCE; u += PASSO) if (serve(em(u).x, em(u).z)) return em(u);
    return em(fim + folga);
  };
  // O começo da rampa: de fora para dentro, o primeiro ponto dela na altura dos paredões.
  const eixo = rampasDoRelevo(semente)[0];
  const subida = [...eixo].reverse().find(([x, z]) => somaDaMontanha(x, z, semente) >= SOMA_DA_SUBIDA && serve(x, z)) ?? eixo[eixo.length - 1];
  const rs = Math.min(RAIO_MACICO, Math.hypot(m.x - subida[0], m.z - subida[1])) || 1;
  // Na água: o chão seco e manso mais perto do ponto, de preferência com ele à vista.
  const naAgua: LugarDaMontanha[] = [];
  for (const [nome, p] of Object.entries(aguasDaMontanha(semente))) {
    let achado: LugarDaMontanha | null = null, livre = false;
    for (let d = 1.5; d < ALCANCE / 2 && !livre; d += PASSO) for (let k = 0; k < 16 && !livre; k++) {
      const a = (k * Math.PI) / 8, x = p.x + d * Math.cos(a), z = p.z + d * Math.sin(a);
      if (!serve(x, z)) continue;
      const l = Math.hypot(p.olho[0] - x, p.olho[1] - z) || 1, ox = (p.olho[0] - x) / l, oz = (p.olho[1] - z) / l;
      // A câmera fica atrás dela: sem encosta no caminho.
      livre = [6, 12, 18, 24].every((q) => alturaJogoEm(x - ox * q, z - oz * q, semente) - alturaJogoEm(x, z, semente) < CAMERA_LIVRE * q);
      if (livre || !achado) achado = { nome: nome as LugarDaMontanha['nome'], x, z, olhar: [ox, oz] };
    }
    if (achado) naAgua.push(achado);
  }
  return [
    { nome: 'pe', ...daParede(1, DO_PE), olhar: [-g.c, -g.s] },
    { nome: 'borda', ...daParede(-1, DA_QUINA), olhar: [g.c, g.s] },
    { nome: 'cume', x: m.x, z: m.z, olhar: [g.c, g.s] },
    { nome: 'subida', x: subida[0], z: subida[1], olhar: [(m.x - subida[0]) / rs, (m.z - subida[1]) / rs] },
    ...naAgua,
  ];
}

/** PT1: a margem da travessia mais perto de `de` que não está em `vistas` (e entra nela; todas vistas, recomeça), de costas para a terra; `null` sem nenhuma. */
export function lugarNaTravessia(semente: number, de: { x: number; z: number }, vistas: Set<string>): { x: number; z: number; olhar: readonly [number, number]; pedras: number } | null {
  const chave = (t: Travessia): string => `${semente},${t.margens[0].join()}`, todas = travessiasDaMontanha(semente);
  if (todas.every((t) => vistas.has(chave(t)))) vistas.clear();
  const longe = (t: Travessia): number => Math.hypot(t.margens[0][0] - de.x, t.margens[0][1] - de.z);
  const t = todas.filter((k) => !vistas.has(chave(k))).sort((a, b) => longe(a) - longe(b))[0];
  if (!t) return null;
  vistas.add(chave(t));
  const [[ax, az], [bx, bz]] = t.margens, l = Math.hypot(bx - ax, bz - az), olhar = [(bx - ax) / l, (bz - az) / l] as const;
  return { x: ax, z: az, olhar, pedras: t.pedras.length };
}
