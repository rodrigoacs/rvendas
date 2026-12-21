import { computed } from 'vue';

// Atalhos de período no horário da loja, usados nos filtros das listas. Clicar no marcado tira o filtro.
const localDay = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
export const PERIODS = [
  { label: 'Hoje', from: () => localDay(0), to: () => localDay(0) },
  { label: 'Ontem', from: () => localDay(-1), to: () => localDay(-1) },
  { label: '7 dias', from: () => localDay(-6), to: () => localDay(0) },
  { label: 'Mês', from: () => `${localDay(0).slice(0, 8)}01`, to: () => localDay(0) },
];

/** `filters` reativo com from/to. Devolve o atalho marcado, a troca e o nome do período para textos. */
export function usePeriods(filters) {
  const period = computed(() => PERIODS.find((p) => filters.from === p.from() && filters.to === p.to()));
  const pick = (p) => Object.assign(filters, period.value === p ? { from: '', to: '' } : { from: p.from(), to: p.to() });
  const name = computed(() => period.value?.label ?? (filters.from || filters.to ? 'Período escolhido' : 'Todas as datas'));
  return { period, pick, name };
}
