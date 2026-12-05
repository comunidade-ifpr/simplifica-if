/**
 * Migração 10: o modelo usado em cada bloco da conferência com IA e em cada pendência julgada pela IA
 * (`modelo` em `revisao_ppc_blocos_ia` e `revisao_ppc_pendencias_vivas`, pela função do módulo `revisao-ppc`).
 * Nulo nos registros anteriores à migração.
 */
import * as TabelasRevisaoPpc from "../../modulos/revisao-ppc/persistencia/tabelas.ts";

export default TabelasRevisaoPpc.adicionarModeloPorBloco;
