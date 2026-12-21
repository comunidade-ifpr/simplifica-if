/**
 * Migração 12: acrescenta `dados_conversao` (JSON ou nulo) em `revisao_ppc_listas_pendencias` para
 * guardar a matriz curricular estruturada e a representação gráfica extraídas na conversão do `.docx`.
 */
import * as TabelasRevisaoPpc from "../../modulos/revisao-ppc/persistencia/tabelas.ts";

export default TabelasRevisaoPpc.adicionarDadosConversaoPpc;
