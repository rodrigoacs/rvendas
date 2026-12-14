<script setup>
import { computed } from 'vue';

const props = defineProps({ pagina: Number, porPagina: Number, total: Number });
const emit = defineEmits(['ir']);
const paginas = computed(() => Math.max(1, Math.ceil(props.total / props.porPagina)));
</script>

<template>
  <nav v-if="paginas > 1" class="acoes paginacao" aria-label="Páginas">
    <button type="button" :disabled="pagina <= 1" @click="emit('ir', pagina - 1)">Anterior</button>
    <span class="suave numero">Página {{ pagina }} de {{ paginas }} ({{ total }} no total)</span>
    <button type="button" :disabled="pagina >= paginas" @click="emit('ir', pagina + 1)">Próxima</button>
  </nav>
</template>

<style scoped>
.paginacao {
  justify-content: flex-end;
}
</style>
