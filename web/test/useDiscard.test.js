import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ref } from 'vue';
import { useDiscard } from '../src/composables/useDiscard.js';

test('sem nada digitado fecha direto; digitado, só depois de confirmar', () => {
  const item = ref({ name: '' });
  const draft = useDiscard(item);
  draft.leave();
  assert.equal(item.value, null);

  item.value = { name: '' };
  draft.dialog.onInput();
  assert.equal(draft.dialog.locked, true);
  draft.dialog.onClose();
  assert.equal(draft.asking, true);
  assert.notEqual(item.value, null);
  draft.keep();
  assert.equal(draft.asking, false);
  draft.discard();
  assert.equal(item.value, null);
  assert.equal(draft.dialog.locked, false);
});

test('salvar (item vira null) não pergunta no fechamento do diálogo', () => {
  const item = ref({ name: '' });
  const draft = useDiscard(item);
  draft.dialog.onInput();
  item.value = null;
  draft.dialog.onClose();
  assert.equal(draft.asking, false);
});
