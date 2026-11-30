/**
 * Migração 9: arquivamento dos trabalhos na lista "Seus trabalhos" (`arquivada_em` em `conversas` e, pela
 * função do módulo `revisao-ppc`, em `revisao_ppc_listas_pendencias`). Nulo nos itens ativos.
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as TabelasRevisaoPpc from "../../modulos/revisao-ppc/persistencia/tabelas.ts";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE conversas ADD COLUMN arquivada_em TEXT`;
  yield* TabelasRevisaoPpc.adicionarArquivamento;
});
