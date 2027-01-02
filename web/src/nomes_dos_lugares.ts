import type { BiomaDoTeleporte, LugarDoBioma } from './sim/mapa/lugares_bioma';

/** O que o botão do TELEPORTE › LUGARES diz: o nome do bioma e, na chegada, a parte dele. */
export const NOME_DO_BIOMA: Readonly<Record<BiomaDoTeleporte, string>> = { campo: 'CAMPO', mata: 'MATA', serra: 'SERRA', montanha: 'MONTANHA', cachoeira: 'CACHOEIRA',
  pantano: 'PÂNTANO', rio: 'RIO', corredeira: 'CORREDEIRA', lago: 'LAGO', colina: 'COLINAS', ravina: 'RAVINAS', terra: 'TRILHA DE TERRA' };
const DA_PARTE: Readonly<Record<NonNullable<LugarDoBioma['parte']>, string>> = {
  pe: 'NO PÉ', encosta: 'NA ENCOSTA', trilha: 'NA TRILHA', cume: 'NO CUME',
  betulal: 'DE BÉTULAS', salgueiral: 'DE SALGUEIROS', castanhal: 'DE CASTANHEIROS', carvalhal: 'DE CARVALHOS',
  trilha_da_mata: 'NA MATA', clareira_do_campo: 'NO CAMPO',
};
/** Na mata, a encosta é a dos pinheiros. */
export const nomeDaParte = ({ bioma, parte }: LugarDoBioma): string =>
  !parte ? 'TOQUE DE NOVO PARA OUTRO' : bioma === 'mata' && parte === 'encosta' ? 'DE PINHEIROS' : DA_PARTE[parte];
