/**
 * Moeda, números e datas como a interface os escreve (M1.14): sempre pelo `Intl` com `pt-BR`, num
 * lugar só, para que nenhuma tela monte um valor à mão (`toFixed` com vírgula trocada, `toLocaleString`
 * sem língua, data ISO na tela).
 *
 * As datas sem hora (`2026-11-12`, a data da base, de um ato) se leem em UTC, para não voltar um dia
 * no fuso de Brasília; as com hora (quando um arquivo mudou, a última procura de atualização) no fuso
 * do computador.
 */

const LINGUA = "pt-BR";

/** Até 2 casas, ou 3 abaixo de 10 centavos, para que um custo pequeno não vire "US$ 0,00". */
const DOLAR = new Intl.NumberFormat(LINGUA, { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const DOLAR_CENTAVOS = new Intl.NumberFormat(LINGUA, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});

/** `0.0254` → "US$ 0,025"; `1.5` → "US$ 1,50". O espaço depois de "US$" é o rígido do `Intl`. */
export function dolares(valor: number): string {
  return (Math.abs(valor) < 0.1 ? DOLAR_CENTAVOS : DOLAR).format(valor);
}

const DECIMAL_1 = new Intl.NumberFormat(LINGUA, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const INTEIRO = new Intl.NumberFormat(LINGUA, { maximumFractionDigits: 0 });

/** `12345` → "12.345". */
export function inteiro(valor: number): string {
  return INTEIRO.format(valor);
}

/** `1_310_720` bytes → "1,3 MB" (em MiB, como o sistema mostra). */
export function megabytes(bytes: number): string {
  return `${DECIMAL_1.format(bytes / 1_048_576)} MB`;
}

/** O tamanho de um arquivo: "512 B", "12 KB", "1,3 MB". */
export function tamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${inteiro(Math.round(bytes / 1024))} KB`;
  return megabytes(bytes);
}

/** Só o número de MB, para "12,3 de 45,6 MB". */
export function numeroMegabytes(bytes: number): string {
  return DECIMAL_1.format(bytes / 1_048_576);
}

const DATA = new Intl.DateTimeFormat(LINGUA, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const DATA_EXTENSO = new Intl.DateTimeFormat(LINGUA, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const DATA_HORA = new Intl.DateTimeFormat(LINGUA, { dateStyle: "short", timeStyle: "short" });
const HORA = new Intl.DateTimeFormat(LINGUA, { hour: "2-digit", minute: "2-digit" });
const DATA_LOCAL = new Intl.DateTimeFormat(LINGUA, { day: "2-digit", month: "2-digit", year: "numeric" });
const DIA_SEMANA = new Intl.DateTimeFormat(LINGUA, { weekday: "short" });
const DIA_MES = new Intl.DateTimeFormat(LINGUA, { day: "2-digit", month: "2-digit" });

/** A data no começo de um texto ISO (`2026-11-12`, `2026-11-12T03:00:00Z`), em UTC; `null` se não é data. */
function dataIso(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const data = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(data.getTime()) ? null : data;
}

/** `2026-11-12` → "12/11/2026"; o que não é data fica como veio. */
export function dataCurta(iso: string): string {
  const data = dataIso(iso);
  return data === null ? iso : DATA.format(data);
}

/** `2026-11-11` → "11 de novembro de 2026"; o que não é data fica como veio. */
export function dataPorExtenso(iso: string): string {
  const data = dataIso(iso);
  return data === null ? iso : DATA_EXTENSO.format(data);
}

function instante(quando: string | number | Date): Date | null {
  const data = quando instanceof Date ? quando : new Date(quando);
  return Number.isNaN(data.getTime()) ? null : data;
}

/** Um instante (ISO com hora, milissegundos) no fuso do computador: "12/11/2026, 14:05". */
export function dataHora(quando: string | number | Date): string {
  const data = instante(quando);
  return data === null ? String(quando) : DATA_HORA.format(data);
}

/** Só a hora de um instante, no fuso do computador: "14:05". */
export function horaDe(quando: string | number | Date): string {
  const data = instante(quando);
  return data === null ? String(quando) : HORA.format(data);
}

/** Só o dia de um instante, no fuso do computador: "12/11/2026". */
export function diaDe(quando: string | number | Date): string {
  const data = instante(quando);
  return data === null ? String(quando) : DATA_LOCAL.format(data);
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** Quantos dias do calendário local vão da data até `agora` (0 no mesmo dia, 1 na véspera; negativo no futuro). */
export function diasAte(data: Date, agora: Date): number {
  const dia = new Date(data.getFullYear(), data.getMonth(), data.getDate());
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  // Arredondado: a troca do horário de verão faz um dia de 23 ou 25 horas.
  return Math.round((hoje.getTime() - dia.getTime()) / DIA_MS);
}

/**
 * A data curta de um item numa lista por data (a "Seus trabalhos"), no fuso do computador: a hora no
 * mesmo dia (ou no futuro), "ontem", o dia da semana até seis dias antes ("sex."), o dia e o mês no mesmo
 * ano ("12/11") e a data inteira antes dele ("12/11/2025").
 */
export function quandoNaLista(quando: string | number | Date, agora: Date): string {
  const data = instante(quando);
  if (data === null) return String(quando);
  const dias = diasAte(data, agora);
  if (dias <= 0) return HORA.format(data);
  if (dias === 1) return "ontem";
  if (dias < 7) return DIA_SEMANA.format(data);
  return data.getFullYear() === agora.getFullYear() ? DIA_MES.format(data) : DATA_LOCAL.format(data);
}
