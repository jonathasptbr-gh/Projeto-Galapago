/**
 * QUANTO ELA É PERCEBIDA AGORA: a notoriedade do animal, e a camuflagem (`sim/camuflagem`) de quem copia as cores do chão com um
 * toque (`golpe:camufla`). Aqui se lê o chão em volta e se vê o que a desfaz; quem pinta o pelo é o desenho dela (`Ator.tingir`).
 */
import { criarChaoVisto } from '../chao_visto';
import type { Animal } from '../sim/animal';
import { Camuflagem, diferenca, paletaDe, type DadosDaCamuflagem, type Paleta } from '../sim/camuflagem';
import { capimAVista, coresDoChao } from '../sim/cor_do_chao';
import { SUPERFICIE as SUPERFICIE_DO_MUNDO } from '../sim/mundo';
import type { Vec2 } from '../sim/vec';
import type { FaceDaCamuflagem, FatosDoCorpo, Jogo, Ponto, Quadro, Sistema } from './tipos';

/** O chão se compara a cada tanto (s): sob quem anda devagar ele muda aos poucos. */
const LE_A_CADA_S = 0.2;
/** Onde se lê: no meio e em duas voltas, em partes do raio. */
const PONTOS: readonly (readonly [number, number])[] = [[0, 0], ...[0.5, 1].flatMap((r, k) => Array.from({ length: 5 }, (_, i): [number, number] => {
  const a = ((i + k / 2) / 5) * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
}))];
const MEIO: readonly (readonly [number, number])[] = [[0, 0]];
/** O teste: a divisa de dois chãos se procura até esta distância (m), com o outro chão a esta (m) e diferente de verdade (OKLab). */
const DIVISA_ATE_M = 30, DIVISA_M = 4, DIVISA_COR = 0.1, RAIO_DO_TESTE_M = 1;

export function criarCamuflagem(jogo: Pick<Jogo, 'chao' | 'janela' | 'cena' | 'criatura' | 'corte' | 'fogo' | 'tempo'>) {
  const dela = new Camuflagem();
  let animal: Animal | null = null, desdeLido = 0;
  const em = { x: 0, z: 0 };
  const { ler, capimDeAgora } = criarChaoVisto(jogo);
  function chaoEmVolta(raio: number, de: Ponto = em, pontos = PONTOS): Paleta | null {
    const capim = capimDeAgora(), deCapim: boolean[] = [], cores = pontos.flatMap(([x, z]) => {
      const l = ler(de.x + x * raio, de.z + z * raio);
      if (!l) return [];
      const duas = coresDoChao(l, capim);
      for (const _ of duas) deCapim.push(capimAVista(l));
      return duas;
    });
    return cores.length ? paletaDe(cores, deCapim) : null;
  }

  /** Ela anda ali: seco, plano e sem nada no lugar. */
  function livre(x: number, z: number): boolean {
    const { chao, janela: { mundo } } = jogo;
    if (!chao.dentro(x, z) || chao.fundura(x, z) > 0) return false;
    const c = mundo.celulaDe(chao.px(x, z));
    return mundo.dentro(c) && mundo.caminhoLivre(chao.px(x - 0.5, z), chao.px(x + 0.5, z), SUPERFICIE_DO_MUNDO);
  }
  /** O `n`-ésimo lugar perto de `de` (dos que há, em roda) em que o chão muda de cor logo à frente, e para onde olhar. */
  function divisa(de: Ponto, n: number): { x: number; z: number; olha: Vec2 } | null {
    const achados: { x: number; z: number; olha: Vec2 }[] = [];
    for (let r = 2; r <= DIVISA_ATE_M; r += 2) for (let k = 0; k < r * 2; k++) {
      const a = (k / (r * 2)) * Math.PI * 2, x = de.x + Math.cos(a) * r, z = de.z + Math.sin(a) * r;
      if (achados.some((p) => Math.hypot(p.x - x, p.z - z) < DIVISA_M * 2) || !livre(x, z)) continue;
      // O meio dos dois primeiro: ler tudo em volta, só onde ele já muda.
      const meio = chaoEmVolta(0, { x, z }, MEIO);
      let aqui: Paleta | null = null;
      for (let o = 0; meio && o < 8; o++) {
        const olha = { x: Math.cos((o * Math.PI) / 4), y: Math.sin((o * Math.PI) / 4) }, la = { x: x + olha.x * DIVISA_M, z: z + olha.y * DIVISA_M };
        const la0 = chaoEmVolta(0, la, MEIO);
        if (!la0 || diferenca(meio, la0) < DIVISA_COR || !livre(la.x, la.z) || !livre((x + la.x) / 2, (z + la.z) / 2)) continue;
        const outro = chaoEmVolta(RAIO_DO_TESTE_M, la);
        aqui ??= chaoEmVolta(RAIO_DO_TESTE_M, { x, z });
        if (!aqui || !outro || diferenca(aqui, outro) < DIVISA_COR) continue;
        if (achados.length === n) return { x, z, olha };
        achados.push({ x, z, olha });
        break;
      }
    }
    return achados.length ? achados[n % achados.length] : null;
  }

  const dados = (): DadosDaCamuflagem | undefined => jogo.criatura.medidas().camuflagem;
  return {
    // Tudo em metros de mundo, lido a cada uso.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'relê a cada uso', copas: 'não o afeta', lajes: 'relê a cada uso' },
    passo({ dt }: Quadro, { corpo, eventos }: FatosDoCorpo): void {
      const d = dados();
      if (corpo.animal !== animal) {
        animal = corpo.animal;
        dela.zerar();
        jogo.criatura.ator().tingir?.(dela.pelo);
      }
      if (!d) return;
      const mexe = (corpo.correndo() && corpo.emDeslocamento()) || corpo.foraDoChao();
      const copia = eventos.includes('golpe:camufla') && !mexe;
      if (!copia && !dela.tingido && !dela.forca) return;
      jogo.chao.cena(corpo.pos, em);
      desdeLido += dt;
      if (copia || desdeLido >= LE_A_CADA_S) {
        desdeLido = 0;
        const chao = chaoEmVolta(d.raio_m);
        if (chao && copia) dela.copiar(chao);
        else if (chao) dela.comparar(chao, d);
      }
      if (mexe) dela.desfazer();
      dela.passo(dt, d);
      jogo.criatura.ator().tingir?.(dela.pelo);
    },
    notoriedade(): number {
      const { notoriedade } = jogo.criatura.medidas(), d = dados();
      return d ? dela.notoriedade(notoriedade, d) : notoriedade;
    },
    testes: { forca: () => dela.forca, pelo: () => dela.pelo, chao: (de) => chaoEmVolta(RAIO_DO_TESTE_M, de ?? jogo.chao.cena(jogo.criatura.corpo.pos)), divisa },
  } satisfies Sistema & FaceDaCamuflagem & Record<string, unknown>;
}
