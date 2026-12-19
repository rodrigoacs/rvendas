// Contraste WCAG 2.x entre duas cores "#rrggbb". Usado para recusar cor de marca que não dá para ler.

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const toHex = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** O tom mais próximo de `color` que passa `min` contra `background`: escurece (ou clareia) aos poucos. */
export function closestPassing(color, background, min = 4.5) {
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const target = luminance(background) > 0.18 ? 0 : 255; // fundo claro: escurecer; fundo escuro: clarear
  for (let step = 0; step <= 100; step++) {
    const candidate = toHex(rgb.map((c) => c + ((target - c) * step) / 100));
    if (contrastRatio(candidate, background) >= min) return candidate;
  }
  return toHex([target, target, target]);
}
