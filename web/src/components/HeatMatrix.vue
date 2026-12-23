<script setup>
// Matriz dia da semana × hora: cada célula é o faturamento daquela hora naquele dia da semana,
// e o tom mais escuro marca onde o movimento se concentra (escala, horário de almoço, promoção).
import { computed } from 'vue';
import { money } from '../composables/format.js';

const props = defineProps({ cells: { type: Array, required: true } }); // [{ day (1-7), hour, revenue, sales }]
const DAYS = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

const hours = computed(() => {
  const all = props.cells.map((c) => c.hour);
  if (!all.length) return [];
  const [min, max] = [Math.min(...all), Math.max(...all)];
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
});
const days = computed(() => [...new Set(props.cells.map((c) => c.day))].sort());
const max = computed(() => Math.max(0, ...props.cells.map((c) => c.revenue)));
const cell = (day, hour) => props.cells.find((c) => c.day === day && c.hour === hour);
// Até 60% do chumbo: o texto escuro continua com contraste acima de 4,5:1 na célula mais forte.
const shade = (c) => (c && max.value ? `color-mix(in srgb, var(--tint) ${Math.round((c.revenue / max.value) * 60)}%, var(--surface))` : 'var(--surface)');
</script>

<template>
  <p v-if="!cells.length" class="muted">Nenhuma venda com hora registrada no período.</p>
  <div v-else class="table-scroll">
    <table class="matrix">
      <thead>
        <tr><th scope="col"><span class="visually-hidden">Dia</span></th><th v-for="h in hours" :key="h" scope="col" class="right">{{ h }}h</th></tr>
      </thead>
      <tbody>
        <tr v-for="d in days" :key="d">
          <th scope="row">{{ DAYS[d] }}</th>
          <td
            v-for="h in hours"
            :key="h"
            class="right num"
            :style="{ background: shade(cell(d, h)) }"
            :title="cell(d, h) ? `${DAYS[d]}, ${h}h: ${money(cell(d, h).revenue)} em ${cell(d, h).sales} vendas` : undefined"
          >{{ cell(d, h) ? compact.format(cell(d, h).revenue) : '' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.matrix th,
.matrix td {
  height: auto;
  padding: var(--space-1) var(--space-2);
  font-size: 0.85rem;
  border: 1px solid var(--surface);
}
.matrix thead th {
  position: static;
}
.matrix tbody th {
  font-weight: 600;
}
.matrix tbody th,
.matrix tbody td {
  color: var(--text);
}
</style>
