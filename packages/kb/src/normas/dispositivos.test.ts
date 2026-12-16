/** Dispositivos citados → IDs (`dispositivos.ts`): inciso com letra, item, faixas, conjunções e desempenho. */
import { describe, expect, test } from "vite-plus/test";
import { analisarDispositivos, dispositivoAntes } from "./dispositivos.ts";
import { raizRepositorio } from "../caminhos.ts";
import { carregarRegistro } from "./registro.ts";
import { resolverCitacao } from "./resolver.ts";
import { normalizarCitacao } from "./texto-citacao.ts";

const registro = carregarRegistro(raizRepositorio());

describe("analisarDispositivos", () => {
  test.each([
    ["art. 9º, inciso IV-A", ["#art9-ivA"]],
    ["art. 9, IV-A", ["#art9-ivA"]],
    ["art. 2º, item 3", ["#art2-item3"]],
    ["art. 4º, inciso I, alínea a, item 1", ["#art4-i-al-a-item1"]],
    ["art. 5º, alíneas a a c", ["#art5-al-a", "#art5-al-b", "#art5-al-c"]],
    ["art. 82 e parágrafo único", ["#art82", "#art82-parunico"]],
    ["art. 5º e § 1º", ["#art5", "#art5-par1"]],
    // sem regressão
    ["art. 28, § 2º", ["#art28-par2"]],
    ["art. 28, parágrafo único", ["#art28-parunico"]],
    ["incisos I-II do art. 3º", ["#art3-i", "#art3-ii"]],
    ["art. 36-A", ["#art36A"]],
  ])("%p", (texto, esperado) => {
    expect(analisarDispositivos(normalizarCitacao(texto))).toEqual(esperado);
  });

  test("inciso com letra na citação completa", () => {
    expect(resolverCitacao("Lei nº 9.394/1996, art. 9º, inciso IV-A", registro).dispositivoId).toBe("#art9-ivA");
  });
});

/**
 * O menor tempo de `vezes` execuções de uma função pura, em ms. O tempo dela é o menor; o que passa
 * disso é a máquina (o coletor de lixo, outro processo), e o mínimo tira esse ruído da medida.
 */
function menorTempo(fazer: () => void, vezes = 5): number {
  let menor = Number.POSITIVE_INFINITY;
  for (let i = 0; i < vezes; i += 1) {
    // oxlint-disable-next-line simplifica-if/no-wall-clock-in-tests -- mede o tempo da regra pura, sem Effect
    const inicio = performance.now();
    fazer();
    // oxlint-disable-next-line simplifica-if/no-wall-clock-in-tests -- mede o tempo da regra pura, sem Effect
    menor = Math.min(menor, performance.now() - inicio);
  }
  return menor;
}

describe("dispositivoAntes em tempo linear", () => {
  // Regressão do retrocesso exponencial de `^(?:token)*$`. Medido em 16/12/2026 (Mac M, Node 26): a
  // varredura linear leva até 0,5 ms em cada caso; o regex antigo, na mesma janela de 160 caracteres,
  // 67 ms com os tokens repetidos e o prefixo grande, 320 ms com 6 `<br>` e 1,3 s com 26 espaços (o
  // tempo quadruplica a cada dois espaços: com os 60 de antes, não terminava, e o teste travava em vez
  // de falhar). O limite de 10 ms fica 20 vezes acima de um lado e quase 7 vezes abaixo do outro, e o
  // menor de cinco tempos não sofre com a máquina carregada. A citação inteira (`resolverCitacao`, que
  // também chama `dispositivoAntes`) leva até 2,5 ms, no prefixo grande; o limite dela é o de antes.
  test.each([
    ["<br> repetido", `Art. 5º${"<br>".repeat(6)}! da Lei nº 9.394/1996`],
    ["espaços", `Art. 5º${" ".repeat(26)}! da Lei nº 9.394/1996`],
    ["tokens repetidos", `${"art. 5, ".repeat(40)}! da Lei nº 9.394/1996`],
    ["prefixo grande", `${"art 1 , ".repeat(2000)}x! da Lei nº 9.394/1996`],
  ])("%s", (_nome, texto) => {
    const prefixo = normalizarCitacao(texto.slice(0, texto.indexOf(" da Lei") + 3));
    expect(menorTempo(() => dispositivoAntes(prefixo))).toBeLessThan(10);
    expect(dispositivoAntes(prefixo)).toBeNull();
    expect(resolverCitacao(texto, registro).id).toBe("br/lei/1996/9394");
    expect(menorTempo(() => resolverCitacao(texto, registro))).toBeLessThan(50);
  });

  test("continua achando a cadeia antes da citação", () => {
    expect(dispositivoAntes(normalizarCitacao("nos termos do inciso III do art. 28 da"))).toBe("inciso iii do art. 28");
  });
});
