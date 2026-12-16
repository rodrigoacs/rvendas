<script setup>
// Faturamento ao longo do tempo: área de uma cor só, cursor que acha o ponto mais perto do ponteiro
// (ou das setas, com o foco no gráfico) e o valor num balão. A tabela abaixo dá os mesmos números.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  points: { type: Array, required: true }, // [{ period, revenue, sales }]
  granularity: { type: String, required: true }, // day | week | month | year
  label: { type: String, required: true },
});

const HEIGHT = 240;
const PAD = { left: 80, right: 24, top: 16, bottom: 28 };
const box = ref(null);
const width = ref(640);
let observer;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => (width.value = Math.max(280, entry.contentRect.width)));
  observer.observe(box.value);
});
onBeforeUnmount(() => observer?.disconnect());

const compact = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (iso) => new Date(`${iso}T12:00:00`);
const short = {
  day: (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
  week: (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
  month: (d) => d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('. de ', '/').replace(' de ', '/'),
  year: (d) => String(d.getFullYear()),
};
const long = {
  day: (d) => d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'long', year: 'numeric' }),
  week: (d) => `Semana de ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}`,
  month: (d) => d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
  year: (d) => String(d.getFullYear()),
};
const periodShort = (p) => short[props.granularity](date(p));
const periodLong = (p) => long[props.granularity](date(p));

// Teto "redondo" do eixo: 1, 2 ou 5 vezes uma potência de 10.
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}

const plot = computed(() => {
  const n = props.points.length;
  const max = niceMax(Math.max(...props.points.map((p) => p.revenue), 0));
  const innerW = width.value - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (n > 1 ? (i * innerW) / (n - 1) : innerW / 2);
  const y = (v) => PAD.top + innerH - (v / max) * innerH;
  const coords = props.points.map((p, i) => [x(i), y(p.revenue)]);
  const line = coords.map(([cx, cy], i) => `${i ? 'L' : 'M'}${cx.toFixed(1)},${cy.toFixed(1)}`).join('');
  const base = y(0);
  const area = n ? `${line}L${coords.at(-1)[0].toFixed(1)},${base}L${coords[0][0].toFixed(1)},${base}Z` : '';
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ y: y(max * t), label: compact.format(max * t) }));
  // Rótulos do eixo X espaçados para caber: no máximo um a cada ~80px.
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 80))));
  const labels = props.points.map((p, i) => ({ i, x: x(i), text: periodShort(p.period) })).filter(({ i }) => i % every === 0);
  return { coords, line, area, ticks, labels, base, innerW };
});

const active = ref(null);
// A tabela só existe aberta: fechada, o Chrome ainda calcula a largura dela e estoura o celular.
const tableOpen = ref(false);
function nearest(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const n = props.points.length;
  if (!n) return;
  const i = n > 1 ? Math.round(((px - PAD.left) / plot.value.innerW) * (n - 1)) : 0;
  active.value = Math.min(n - 1, Math.max(0, i));
}
function keys(event) {
  const n = props.points.length;
  if (!n) return;
  const step = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[event.key];
  if (step === undefined) return;
  event.preventDefault();
  active.value = Math.min(n - 1, Math.max(0, (active.value ?? n - 1) + step));
}
const tip = computed(() => {
  if (active.value === null || !props.points[active.value]) return null;
  const p = props.points[active.value];
  const [cx, cy] = plot.value.coords[active.value];
  return { p, cx, cy, left: Math.min(Math.max(cx, 90), width.value - 90) };
});
</script>

<template>
  <div ref="box" class="trend">
    <svg
      :width="width"
      :height="HEIGHT"
      role="img"
      :aria-label="`${label}. Use as setas para ver cada período.`"
      tabindex="0"
      @pointermove="nearest"
      @pointerleave="active = null"
      @keydown="keys"
      @focus="active = active ?? points.length - 1"
      @blur="active = null"
    >
      <g class="grid">
        <g v-for="t in plot.ticks" :key="t.y">
          <line :x1="PAD.left" :x2="width - PAD.right" :y1="t.y" :y2="t.y" />
          <text :x="PAD.left - 8" :y="t.y" dy="0.32em" text-anchor="end">{{ t.label }}</text>
        </g>
        <!-- Nas pontas, o rótulo encosta para dentro, para não sair do gráfico. -->
        <text
          v-for="(l, k) in plot.labels"
          :key="l.i"
          :x="l.x"
          :y="HEIGHT - 8"
          :text-anchor="plot.labels.length > 1 && k === plot.labels.length - 1 && l.i === points.length - 1 ? 'end' : k === 0 && l.x - PAD.left < 20 ? 'start' : 'middle'"
        >{{ l.text }}</text>
      </g>
      <path class="area" :d="plot.area" />
      <path class="line" :d="plot.line" />
      <g v-if="tip">
        <line class="cursor" :x1="tip.cx" :x2="tip.cx" :y1="PAD.top" :y2="plot.base" />
        <circle class="dot" :cx="tip.cx" :cy="tip.cy" r="5" />
      </g>
    </svg>
    <div v-if="tip" class="tip" :style="{ left: `${tip.left}px` }" aria-live="polite">
      <strong>{{ full.format(tip.p.revenue) }}</strong>
      <span>{{ periodLong(tip.p.period) }} · {{ tip.p.sales }} vendas</span>
    </div>
    <details class="as-table" @toggle="tableOpen = $event.target.open">
      <summary>Ver em tabela</summary>
      <div v-if="tableOpen" class="table-scroll">
        <table>
          <thead><tr><th>Período</th><th class="right">Faturamento</th><th class="right">Vendas</th></tr></thead>
          <tbody>
            <tr v-for="p in points" :key="p.period">
              <td>{{ periodLong(p.period) }}</td><td class="right">{{ full.format(p.revenue) }}</td><td class="right">{{ p.sales }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<style scoped>
/* Cores pelas variáveis --chart-*: quem põe o gráfico num fundo escuro (a placa) as troca. */
.trend {
  position: relative;
}
svg {
  display: block;
  touch-action: pan-y;
  border-radius: var(--radius-control);
}
.grid line {
  stroke: var(--chart-grid, var(--border-light));
  stroke-width: 1;
}
.grid text {
  fill: var(--chart-text, var(--text-muted));
  font-size: 12px;
}
.area {
  fill: var(--chart-line, var(--tint));
  opacity: 0.12;
}
.line {
  fill: none;
  stroke: var(--chart-line, var(--tint));
  stroke-width: 2;
  stroke-linejoin: round;
}
.cursor {
  stroke: var(--chart-text, var(--text-muted));
  stroke-width: 1;
}
.dot {
  fill: var(--chart-line, var(--tint));
  stroke: var(--chart-ring, var(--surface));
  stroke-width: 2;
}
.tip {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  padding: var(--space-1) var(--space-2);
  background: var(--surface);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-control);
  box-shadow: var(--shadow); /* o balão fica por cima do gráfico */
  pointer-events: none;
  white-space: nowrap;
  font-size: 0.9rem;
}
.tip span {
  color: var(--text-muted);
}
.as-table {
  margin-top: var(--space-2);
}
.as-table summary {
  color: var(--chart-link, var(--tint));
  cursor: pointer;
  padding: var(--space-2) 0; /* alvo de toque de 40px no celular */
}
</style>
