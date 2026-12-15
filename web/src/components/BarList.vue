<script setup>
// Ranking em barras horizontais: nome, valor e uma barra proporcional ao maior. Com `pickable`,
// cada linha é um botão que filtra o painel por ela; a linha escolhida fica marcada.
defineProps({
  items: { type: Array, required: true }, // [{ key, label, detail?, value, pickable? }]
  format: { type: Function, required: true },
  selected: { type: [String, Number], default: null },
  pickable: Boolean,
  empty: { type: String, default: 'Nada no período.' },
});
const emit = defineEmits(['pick']);
</script>

<template>
  <p v-if="!items.length" class="muted">{{ empty }}</p>
  <ol v-else class="bars">
    <li v-for="item in items" :key="item.key">
      <component
        :is="pickable && item.pickable !== false ? 'button' : 'div'"
        :type="pickable && item.pickable !== false ? 'button' : undefined"
        class="row"
        :class="{ selected: selected !== null && String(selected) === String(item.key) }"
        :aria-pressed="pickable && item.pickable !== false ? String(selected) === String(item.key) : undefined"
        @click="pickable && item.pickable !== false && emit('pick', item)"
      >
        <span class="label">{{ item.label }}<small v-if="item.detail" class="muted">{{ item.detail }}</small></span>
        <span class="value">{{ format(item.value) }}</span>
        <span class="track" aria-hidden="true"><span class="fill" :style="{ width: `${(item.value / Math.max(...items.map((i) => i.value), 1)) * 100}%` }" /></span>
      </component>
    </li>
  </ol>
</template>

<style scoped>
.bars {
  list-style: none;
  margin: 0;
  padding: 0;
}
.row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px var(--space-2);
  width: 100%;
  min-height: var(--target);
  padding: var(--space-1) var(--space-2);
  margin: 0;
  border: none;
  border-radius: var(--radius-control);
  background: none;
  color: var(--text);
  font: inherit;
  text-align: left;
  white-space: normal; /* o botão global não quebra linha; aqui o nome do produto precisa quebrar */
}
button.row {
  cursor: pointer;
}
button.row:hover {
  background: var(--tint-light);
}
.row.selected {
  background: var(--tint-light);
  box-shadow: inset 0 0 0 2px var(--tint);
}
.label {
  min-width: 0;
  overflow-wrap: anywhere;
}
.label small {
  display: block;
  font-size: 0.8rem;
}
.value {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}
.track {
  grid-column: 1 / -1;
  height: 6px;
  border-radius: 3px;
  background: var(--table-header);
}
.fill {
  display: block;
  height: 100%;
  min-width: 2px;
  border-radius: 3px;
  background: var(--tint);
}
</style>
