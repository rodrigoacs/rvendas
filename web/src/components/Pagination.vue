<script setup>
import { computed } from 'vue';

const props = defineProps({ page: Number, perPage: Number, total: Number });
const emit = defineEmits(['go']);
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.perPage)));
</script>

<template>
  <nav v-if="pages > 1" class="actions pagination" aria-label="Páginas">
    <UButton :disabled="page <= 1" @click="emit('go', page - 1)">Anterior</UButton>
    <span class="muted num">Página {{ page }} de {{ pages }} ({{ total }} no total)</span>
    <UButton :disabled="page >= pages" @click="emit('go', page + 1)">Próxima</UButton>
  </nav>
</template>

<style scoped>
.pagination {
  justify-content: flex-end;
}
</style>
