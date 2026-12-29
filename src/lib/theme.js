const DARK_INK = '#140F1F';
const LIGHT_INK = '#FFFFFF';

const channel = (hex, offset) => {
  const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex) =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Texto legible sobre el color de acento: tinta oscura en acentos claros, blanca en medios/oscuros.
export const accentInkFor = (hex) => {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return DARK_INK;
  const lum = luminance(hex);
  return contrast(lum, luminance(LIGHT_INK)) >= contrast(lum, luminance(DARK_INK))
    ? LIGHT_INK
    : DARK_INK;
};
