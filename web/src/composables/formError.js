import { nextTick } from 'vue';

/** Leva ao primeiro campo marcado pela API, ou ao aviso geral: quem salva pelo pé do formulário vê o erro. */
export async function showFormError(form) {
  await nextTick();
  const field = form.querySelector('[aria-invalid="true"]');
  field?.focus({ preventScroll: true });
  (field?.closest('.field') ?? form.querySelector('[role="alert"]'))?.scrollIntoView({ block: 'center' });
}
