/** Màu cho các slide sau slide mở đầu của phong cách "Sáng tạo" — cùng quy tắc với followLook trong opening-creative.js của lõi. */
const lum = (hex: string) => {
  const n = parseInt(hex, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/** colors: màu của kiểu mở đầu, có hoặc không có dấu # */
export function followPalette(colors: Record<string, string | undefined>) {
  const c = (k: string) => (colors[k] || "").replace("#", "");
  const [paper, ink, theme, theme2, soft] = ["paper", "ink", "theme", "theme2", "soft"].map(c);
  const on = (k: string) => contrast(k, paper);
  const text = on(theme) > on(ink) ? theme : ink;
  const accent = [theme2, theme, soft].find((k) => on(k) >= 4.5 && on(text) / on(k) >= 1.2) || soft;
  return { text, ivory: text, accent, response: accent, muted: soft, base: paper };
}
