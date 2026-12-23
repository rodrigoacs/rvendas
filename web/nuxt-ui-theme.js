// O visual do RVendas nos componentes do Nuxt UI: tamanhos, cantos e cores de toda tela saem daqui.
// As cores são os tokens de src/style.css, ligados ao Nuxt UI em src/nuxt-bridge.css.
// Altura mínima de 44px (--target) em botão, campo e opção de lista.

const FOCUS = 'outline-primary outline-offset-2 focus-visible:outline-solid focus-visible:outline-3';
const FIELD = [
  'min-h-(--target) px-2 py-1 text-base/[1.35] text-default outline-primary focus-visible:ring-accented',
  'aria-invalid:ring-2 aria-invalid:ring-error disabled:bg-(--bg) disabled:opacity-100',
  FOCUS,
].join(' ');
// Sem condição, a classe entra por último e vence a do tamanho. fixed: o texto não encolhe no computador.
const always = (slots) => ({ compoundVariants: [{ class: slots }], defaultVariants: { fixed: true } });
const CHOICE_ROOT = 'items-center';
const CHOICE_BASE = `min-h-0 p-0 border-0 size-[1.4rem] shrink-0 justify-center bg-default hover:bg-default cursor-pointer disabled:cursor-not-allowed ${FOCUS}`;
const CHOICE_LABEL = 'mb-0 py-2 flex items-center min-h-(--target) font-normal text-base/[1.35] cursor-pointer';

export default {
  button: {
    slots: { base: 'justify-center border border-transparent font-semibold whitespace-nowrap min-h-(--target) touch-manipulation no-underline disabled:opacity-40 aria-disabled:opacity-40' },
    variants: {
      size: { md: { base: 'px-4 py-0 text-base/[1.35] gap-2' } },
      variant: {
        // Dentro de .segmented: o escolhido em branco, elevado e em negrito (não só a cor).
        segment: 'bg-transparent text-default font-medium rounded-[8px] hover:bg-white/50 aria-pressed:bg-default aria-pressed:font-bold aria-pressed:border-default aria-pressed:shadow-[0_1px_3px_rgb(0_0_0/0.15)]',
        // Dentro de .tab-strip: aba sublinhada.
        tab: 'border-0 border-b-3 rounded-none bg-transparent text-muted px-1 -mb-px hover:text-default aria-pressed:text-default aria-pressed:border-primary',
      },
    },
    compoundVariants: [
      { class: FOCUS },
      { color: 'neutral', variant: 'soft', class: 'text-toned bg-elevated hover:bg-accented hover:text-(--tint-hover) active:bg-accented' },
      { color: 'primary', variant: 'solid', class: 'hover:bg-(--button-bg-hover) active:bg-(--button-bg)' },
      { color: 'finish', variant: 'solid', class: 'hover:bg-(--primary-hover) active:bg-(--primary)' },
      { color: 'error', variant: 'soft', class: 'bg-(--error-bg) hover:bg-(--error-bg) active:bg-(--error-bg) disabled:bg-(--error-bg) hover:brightness-96' },
      { color: 'error', variant: 'ghost', class: 'bg-transparent font-medium hover:bg-(--error-bg) active:bg-(--error-bg)' },
      { color: 'neutral', variant: 'link', class: 'border-0 px-1 bg-transparent font-normal text-[length:inherit] text-(--tint) hover:text-(--tint-hover) active:text-(--tint-hover) hover:bg-transparent active:bg-transparent underline decoration-1 underline-offset-[0.15em]' },
      { color: 'error', variant: 'link', class: 'border-0 px-1 bg-transparent font-normal text-[length:inherit] hover:text-error active:text-error hover:bg-transparent' },
    ],
    // Sem cor nem variante é o botão comum, tingido. O preenchido é color="primary" variant="solid".
    defaultVariants: { color: 'neutral', variant: 'soft' },
  },
  input: {
    compoundVariants: [
      { class: { root: 'w-full', base: FIELD } },
      // xl: o campo grande da contagem e do balcão, lido de longe.
      { size: 'xl', class: { base: 'min-h-[56px] text-[1.5rem] tabular-nums' } },
      { leading: true, class: { leading: 'ps-3', base: 'ps-10' } },
    ],
    // O UInput desliga o preenchimento automático por padrão; aqui vale o do navegador, como no campo nativo.
    defaultVariants: { fixed: true, autocomplete: 'on' },
  },
  textarea: { ...always({ root: 'w-full', base: `${FIELD} min-h-18 p-2` }), defaultVariants: { fixed: true, rows: 2 } },
  select: always({
    base: `w-full justify-start border-0 font-normal text-start cursor-pointer hover:bg-default ${FIELD} pe-9`,
    trailingIcon: 'text-toned',
    content: 'max-h-80 rounded-(--radius) shadow-(--shadow) ring-accented',
    group: 'p-0',
    item: 'min-h-(--target) items-center px-4 py-2 text-base/[1.35] cursor-pointer border-b border-default last:border-b-0 data-highlighted:bg-elevated data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-primary data-highlighted:rounded-(--radius)',
    itemLabel: 'whitespace-normal',
  }),
  checkbox: always({ root: CHOICE_ROOT, base: CHOICE_BASE, label: CHOICE_LABEL, icon: 'size-4.5' }),
  radioGroup: always({ fieldset: 'gap-x-6 gap-y-0', legend: 'text-base/[1.35] font-semibold', item: CHOICE_ROOT, base: `${CHOICE_BASE} rounded-full`, label: CHOICE_LABEL }),
  badge: {
    compoundVariants: [
      { class: 'rounded-full px-2 py-0 text-[0.8rem]/normal font-semibold whitespace-nowrap' },
      { color: 'warning', variant: 'soft', class: 'bg-(--yellow-light)' },
      { color: 'success', variant: 'soft', class: 'bg-(--ok-bg)' },
      { color: 'error', variant: 'soft', class: 'bg-(--error-bg)' },
      { color: 'neutral', variant: 'soft', class: 'bg-(--hover)' },
    ],
    defaultVariants: { color: 'neutral', variant: 'soft' },
  },
  alert: {
    slots: { root: 'rounded-(--radius) border border-transparent px-4 py-2 mb-4', description: 'text-base/[1.35] opacity-100' },
    compoundVariants: [
      { color: 'warning', variant: 'subtle', class: { root: 'bg-(--yellow-light) text-default ring-(--yellow-border)' } },
      { color: 'success', variant: 'subtle', class: { root: 'bg-(--ok-bg) ring-success' } },
      { color: 'error', variant: 'subtle', class: { root: 'bg-(--error-bg) ring-error' } },
      { color: 'neutral', variant: 'subtle', class: { root: 'bg-transparent ring-transparent' } },
    ],
    defaultVariants: { color: 'neutral', variant: 'subtle' },
  },
  kbd: {
    compoundVariants: [
      { class: 'shrink-0 h-auto min-w-0 px-[0.45em] py-[0.25em] rounded-[6px] text-[0.765rem]/none font-semibold [font-family:inherit] normal-case opacity-85 [@media(hover:none)]:hidden' },
      { color: 'neutral', variant: 'outline', class: 'bg-transparent text-current ring-current' },
    ],
    defaultVariants: { color: 'neutral', variant: 'outline' },
  },
};
