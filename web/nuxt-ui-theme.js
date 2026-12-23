// O visual do RVendas nos componentes do Nuxt UI: tamanhos, cantos e cores de toda tela saem daqui.
// As cores são os tokens de src/style.css, ligados ao Nuxt UI em src/nuxt-bridge.css.
// Altura de botão, campo e opção de lista: --target (44px no toque, 36px com mouse).

const FOCUS = 'outline-primary outline-offset-2 focus-visible:outline-solid focus-visible:outline-2';
// 16px no celular: abaixo disso o iPhone dá zoom ao tocar no campo.
const TEXT = 'text-base/5 min-[900px]:text-sm/5';
const FIELD = [
  `min-h-(--target) px-3 py-1 ${TEXT} text-highlighted placeholder:text-muted outline-primary focus-visible:ring-accented`,
  'aria-invalid:ring-2 aria-invalid:ring-error disabled:bg-(--bg) disabled:opacity-100',
  FOCUS,
].join(' ');
// Sem condição, a classe entra por último e vence a do tamanho. fixed: o texto não encolhe no computador.
const always = (slots) => ({ compoundVariants: [{ class: slots }], defaultVariants: { fixed: true } });
const CHOICE_ROOT = 'items-center';
const CHOICE_BASE = `min-h-0 p-0 border-0 size-5 min-[900px]:size-4 shrink-0 justify-center bg-default hover:bg-default ring-(--border-strong) cursor-pointer disabled:cursor-not-allowed ${FOCUS}`;
const CHOICE_LABEL = `mb-0 py-1.5 flex items-center min-h-(--target) font-medium text-default ${TEXT} cursor-pointer`;
const LINK = 'border-0 px-1 bg-transparent font-medium text-[length:inherit] hover:bg-transparent active:bg-transparent';

export default {
  button: {
    slots: { base: 'justify-center border border-transparent font-medium whitespace-nowrap min-h-(--target) touch-manipulation no-underline disabled:opacity-40 aria-disabled:opacity-40' },
    variants: {
      size: { md: { base: 'px-3 py-0 text-sm/5 gap-1.5' } },
      variant: {
        // Dentro de .segmented: botões colados, o escolhido em preto.
        segment: 'rounded-none -ml-px first:ml-0 first:rounded-s-(--radius-control) last:rounded-e-(--radius-control) bg-elevated text-default border-accented hover:bg-accented aria-pressed:bg-(--text) aria-pressed:text-white aria-pressed:border-(--text)',
        // Dentro de .tab-strip: aba sublinhada.
        tab: 'border-0 border-b-2 border-transparent rounded-none bg-transparent text-muted px-3 -mb-px hover:text-highlighted aria-pressed:text-highlighted aria-pressed:font-semibold aria-pressed:border-primary',
      },
    },
    compoundVariants: [
      { class: FOCUS },
      { color: 'neutral', variant: 'soft', class: 'text-default border-accented bg-elevated hover:bg-accented active:bg-accented' },
      { color: 'primary', variant: 'solid', class: 'hover:bg-(--button-bg-hover) active:bg-(--button-bg)' },
      { color: 'finish', variant: 'solid', class: 'hover:bg-(--primary-hover) active:bg-(--primary)' },
      { color: 'error', variant: 'soft', class: 'border-error/25 bg-(--error-bg) hover:bg-(--error-bg) active:bg-(--error-bg) disabled:bg-(--error-bg) hover:brightness-96' },
      { color: 'neutral', variant: 'ghost', class: 'text-default bg-transparent hover:bg-elevated active:bg-elevated' },
      { color: 'error', variant: 'ghost', class: 'bg-transparent hover:bg-(--error-bg) active:bg-(--error-bg)' },
      { color: 'neutral', variant: 'link', class: `${LINK} text-muted hover:text-highlighted active:text-highlighted underline decoration-1 decoration-(--border-strong) underline-offset-4` },
      { color: 'error', variant: 'link', class: `${LINK} hover:text-error active:text-error` },
    ],
    // Sem cor nem variante é o botão comum, cinza com contorno. O preenchido é color="primary" variant="solid".
    defaultVariants: { color: 'neutral', variant: 'soft' },
  },
  input: {
    compoundVariants: [
      { class: { root: 'w-full', base: FIELD, leadingIcon: 'size-5 text-dimmed' } },
      // xl: o campo grande da contagem, lido de longe.
      { size: 'xl', class: { base: 'min-h-[52px] text-[1.25rem] tabular-nums' } },
      { leading: true, class: { leading: 'ps-3', base: 'ps-10' } },
      // O "Escolher arquivo" do navegador como botão comum, centrado na altura do campo.
      { type: 'file', class: { base: 'py-[calc((var(--target)-1.75rem)/2)] ps-1.5 cursor-pointer file:h-7 file:px-3 file:rounded-md file:border file:border-solid file:border-accented file:bg-elevated file:text-default file:cursor-pointer' } },
    ],
    // O UInput desliga o preenchimento automático por padrão; aqui vale o do navegador, como no campo nativo.
    defaultVariants: { fixed: true, autocomplete: 'on' },
  },
  textarea: { ...always({ root: 'w-full', base: `${FIELD} min-h-18 py-2` }), defaultVariants: { fixed: true, rows: 2 } },
  select: always({
    base: `w-full justify-start border-0 font-normal text-start cursor-pointer hover:bg-default ${FIELD} pe-9`,
    trailingIcon: 'size-5 text-dimmed',
    content: 'max-h-80 rounded-(--radius-control) shadow-lg ring-default',
    group: 'p-1',
    item: `min-h-(--target) items-center px-2 py-1.5 ${TEXT} text-default cursor-pointer data-highlighted:text-highlighted data-highlighted:before:bg-elevated data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-primary data-highlighted:rounded-(--radius-control)`,
    itemLabel: 'whitespace-normal',
  }),
  checkbox: always({ root: CHOICE_ROOT, base: `${CHOICE_BASE} rounded-[4px]`, label: CHOICE_LABEL, icon: 'size-3.5' }),
  radioGroup: always({ fieldset: 'gap-x-6 gap-y-0', legend: 'text-sm/5 font-medium', item: CHOICE_ROOT, base: `${CHOICE_BASE} rounded-full`, label: CHOICE_LABEL }),
  badge: {
    compoundVariants: [
      { class: 'rounded-(--radius-control) px-2 py-1 text-xs/4 font-medium whitespace-nowrap' },
      { color: 'warning', variant: 'subtle', class: 'bg-(--yellow-light)' },
      { color: 'success', variant: 'subtle', class: 'bg-(--ok-bg)' },
      { color: 'error', variant: 'subtle', class: 'bg-(--error-bg)' },
    ],
    defaultVariants: { color: 'neutral', variant: 'subtle' },
  },
  alert: {
    slots: { root: 'rounded-(--radius) border border-transparent px-4 py-2 mb-4', description: 'text-sm/6 opacity-100' },
    compoundVariants: [
      { color: 'warning', variant: 'subtle', class: { root: 'bg-(--yellow-light) text-highlighted ring-(--yellow-border)/40' } },
      { color: 'success', variant: 'subtle', class: { root: 'bg-(--ok-bg) ring-success/30' } },
      { color: 'error', variant: 'subtle', class: { root: 'bg-(--error-bg) ring-error/30' } },
      { color: 'neutral', variant: 'subtle', class: { root: 'bg-transparent ring-transparent' } },
    ],
    defaultVariants: { color: 'neutral', variant: 'subtle' },
  },
  kbd: {
    compoundVariants: [
      { class: 'shrink-0 h-auto min-w-0 px-1 py-[3px] rounded-[6px] text-[11px]/none font-medium [font-family:inherit] [@media(hover:none)]:hidden' },
      { color: 'neutral', variant: 'outline', class: 'bg-default text-default ring-accented' },
    ],
    defaultVariants: { color: 'neutral', variant: 'outline' },
  },
};
