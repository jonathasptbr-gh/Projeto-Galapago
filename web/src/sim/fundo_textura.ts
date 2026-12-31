/**
 * O FUNDO DAS TEXTURAS DE RECORTE. O filtro da GPU mistura o texel vazio (alfa
 * 0) ao da beira do desenho, e o mip, a cor do vão inteiro: fundo preto vira
 * contorno escuro em volta de cada folha. Aqui o vazio leva a cor do desenho
 * mais perto; o alfa não muda, e com ele o recorte.
 */

/**
 * Preenche no lugar os texels vazios de um RGBA de largura `largura`, cada
 * célula de `celulaL` × `celulaA` com as cores dela (o vizinho do atlas não
 * vaza). Célula sem desenho nenhum fica como está.
 */
export function preencherFundo(dados: Uint8Array, largura: number, celulaL = largura, celulaA = dados.length / 4 / largura): void {
  const total = dados.length / 4, fila = new Int32Array(total), visto = new Uint8Array(total);
  let fim = 0;
  const pintar = (i: number): void => { visto[i] = 1; fila[fim++] = i; };
  for (let i = 0; i < total; i++) if (dados[i * 4 + 3] > 0) pintar(i);
  for (let f = 0; f < fim; f++) {
    const i = fila[f], x = i % largura, y = (i - x) / largura;
    const levar = (j: number): void => {
      if (visto[j]) return;
      for (let c = 0; c < 3; c++) dados[j * 4 + c] = dados[i * 4 + c];
      pintar(j);
    };
    if (x % celulaL > 0) levar(i - 1);
    if (x % celulaL < celulaL - 1) levar(i + 1);
    if (y % celulaA > 0) levar(i - largura);
    if (y % celulaA < celulaA - 1) levar(i + largura);
  }
}
