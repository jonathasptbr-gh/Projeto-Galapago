/**
 * MALHAS VAZIAS FORA DA LISTA DE DESENHO (L1.3b/L1.7, 2026-12-15).
 *
 * Uma malha com 0 instâncias (ou 0 índices) não pinta nada, mas o three ainda
 * a põe na lista, troca de programa, sobe uniforms e chama o `onBeforeRender`
 * (as poças copiavam o fundo da água em todo quadro sem lago) para só então
 * pular o desenho. Invisível, ela nem entra: o quadro é o mesmo.
 *
 * O preço seria compilar o programa só quando a malha volta (o primeiro fogo,
 * a primeira rota, a primeira poça): o desenho de aquecimento do boot
 * (`aquecer_boot`) mostra toda malha escondida só durante ele.
 */
import { OTIM } from './otim';

/** Visível só com alguma instância (ou sempre, com a chave desligada). */
export function mostrarSeTem(malha: { count: number; visible: boolean }): void {
  malha.visible = malha.count > 0 || !OTIM.esconderVazias;
}
