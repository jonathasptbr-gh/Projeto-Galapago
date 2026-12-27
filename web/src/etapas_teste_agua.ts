/**
 * As etapas do TESTE DA ÁGUA, DO CHÃO E DAS COPAS, que é temporário: saem do jogo com a resposta do operador. Só o roteiro
 * dele as pede; o TESTE DE GPU avulso não as tem. `agua-enxuta` e `agua-lastro` se comparam com `agua-contato`, que zera
 * o mesmo no programa inteiro: a imagem é igual nas três.
 */
import type * as THREE from 'three';
import { aguaEnxuta, chaveDaAgua, comLastro } from './agua_enxuta';
import { aguaMenor, FATORES_DA_AGUA } from './agua_menor';
import { luzAgua } from './agua_relevo_view';
import type { EtapaGpu } from './teste_gpu';
import { comOutroPrograma, contatoZerado, materiaisDe } from './teste_gpu_jogo';

/** A lâmina dos rios e lagos e a das poças e da cheia; as cachoeiras têm outro material. */
const ehLamina = (o: THREE.Object3D): boolean => o.name === 'lago_rio' || o.name === 'pocas_relevo';

/** A água sem os pontos de contato e só com o que está ligado aqui; com `lastro`, engordada até passar do tamanho da inteira. */
function comMenosPrograma(cena: THREE.Object3D, id: string, lastro: boolean): Pick<EtapaGpu, 'aplicar' | 'porQuadro'> {
  const contato = contatoZerado();
  return {
    ...contato,
    aplicar: () => {
      const volta = contato.aplicar();
      const programa = comOutroPrograma(materiaisDe(cena, ehLamina), id, (s) => {
        s.uniforms.uLastro = { value: 0 };
        s.fragmentShader = aguaEnxuta(s.fragmentShader, s.uniforms);
        if (lastro) s.fragmentShader = comLastro(s.fragmentShader);
      }, () => chaveDaAgua(luzAgua));
      return () => {
        programa();
        volta();
      };
    },
  };
}

function trocar<K extends 'doTeste' | 'soTroca'>(chave: K, valor: (typeof aguaMenor)[K]): () => void {
  const antes = aguaMenor[chave];
  aguaMenor[chave] = valor;
  return () => { aguaMenor[chave] = antes; };
}

/** A conta do furo e a do sumiço de perto (`oclusao_view`), do eixo até o último descarte. */
const FURO_DA_COPA = /vec3 oclusaoEixo = [\s\S]*?oclusaoSome \* [\d.]+\)\) discard;/;
/** O fragmento do recorte da copa sem a conta do furo. */
export function semFuro(fragmento: string): string {
  if (!FURO_DA_COPA.test(fragmento)) throw new Error('copa sem furo: não achei a conta');
  return fragmento.replace(FURO_DA_COPA, '');
}
/** Os materiais do recorte das copas (as gêmeas do pré-passe); onde não há pré-passe, nenhum. */
const recorteDasCopas = (cena: THREE.Object3D): Set<THREE.Material> =>
  materiaisDe(cena, (o) => o.visible && o.name.startsWith('prepasse:flora:Folhas_'));

/** Só as que a cena usa: sem água nem copa com pré-passe, a etapa mediria ruído. */
export function etapasDoTesteDaAgua(cena: THREE.Object3D): EtapaGpu[] {
  return [
    ...(materiaisDe(cena, ehLamina).size ? [
      { id: 'agua-enxuta', rotulo: 'água: sem o contato e em programa enxuto', ...comMenosPrograma(cena, 'agua-enxuta', false) },
      { id: 'agua-lastro', rotulo: 'água: a enxuta com lastro (o tamanho da inteira)', ...comMenosPrograma(cena, 'agua-lastro', true) },
    ] : []),
    // Comparadas com a água cheia (`TesteGpuJogo.prepararAgua`), onde o perfil e o MODO aceitam a menor.
    ...(aguaMenor.cabe && materiaisDe(cena, ehLamina).size ? [
      { id: 'agua-2-3', rotulo: 'água: em 2/3 da resolução', aplicar: () => trocar('doTeste', FATORES_DA_AGUA['2/3']) },
      { id: 'agua-1-3', rotulo: 'água: em 1/3 da resolução', aplicar: () => trocar('doTeste', FATORES_DA_AGUA['1/3']) },
      { id: 'agua-troca', rotulo: 'água: a cheia, mais a ida e volta a um alvo de 2/3 vazio', aplicar: () => trocar('soTroca', true) },
    ] : []),
    ...(recorteDasCopas(cena).size ? [{
      id: 'copa-sem-furo',
      rotulo: 'copas: o recorte das folhas sem a conta do furo em volta dela',
      aplicar: () => comOutroPrograma(recorteDasCopas(cena), 'copa-sem-furo', (s) => { s.fragmentShader = semFuro(s.fragmentShader); }),
    }] : []),
  ];
}
