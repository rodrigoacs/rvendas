<script setup>
// Selo só para estado real (status do pedido, falta dado de envio). O texto diz o estado, a cor reforça.
// `status` aceita os próprios valores de status da API; sem cor na lista, o selo é cinza.
const COLORS = {
  open: 'warning', validated: 'warning', missing: 'warning',
  completed: 'success', closed: 'success', applied: 'success',
  canceled: 'error', negative: 'error',
};
defineProps({ status: String });
</script>

<template>
  <UBadge class="badge" :color="COLORS[status] ?? 'neutral'"><slot /></UBadge>
</template>
