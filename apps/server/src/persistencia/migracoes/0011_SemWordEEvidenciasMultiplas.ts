/**
 * Migração 11: remove a tabela `revisao_ppc_copias_comentadas`, remove as colunas legadas de cópia
 * comentada e acompanhamento de salvamento em `revisao_ppc_listas_pendencias`, e limpa registros antigos
 * do módulo `revisao-ppc` incompatíveis com o contrato de múltiplas evidências.
 */
import * as TabelasRevisaoPpc from "../../modulos/revisao-ppc/persistencia/tabelas.ts";

export default TabelasRevisaoPpc.semWordEEvidenciasMultiplas;
