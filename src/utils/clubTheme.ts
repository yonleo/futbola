export type ColorMode = 'dark' | 'light';
export function luminance(hex: string): number {
  const rgb = hex.replace('#', '').match(/.{2}/g)?.map(v => parseInt(v, 16) / 255) ?? [0, 0, 0];
  return rgb.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
}
export function contrast(a: string, b: string): number { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
export async function crestColors(crest?: string): Promise<string[] | undefined> {
  if (!crest || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(crest)) return undefined;
  return new Promise(resolve => {
    const image = new Image();
    image.onerror = () => resolve(undefined);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
        const context = canvas.getContext('2d'); if (!context) { resolve(undefined); return; }
        context.drawImage(image, 0, 0, 32, 32);
        const pixels = context.getImageData(0, 0, 32, 32).data;
        const bins = new Map<string, number>();
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 200) continue;
          const hex = '#' + [pixels[i], pixels[i + 1], pixels[i + 2]].map(v => (Math.round(v / 51) * 51).toString(16).padStart(2, '0')).join('');
          bins.set(hex, (bins.get(hex) ?? 0) + 1);
        }
        const colors = [...bins].sort((a, b) => b[1] - a[1]);
        const primary = colors[0]?.[0];
        resolve(primary ? [primary, colors.find(([color]) => contrast(primary, color) >= 3)?.[0] ?? '#202832'] : undefined);
      } catch { resolve(undefined); }
    };
    image.src = crest;
  });
}
const valid = (value: unknown) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : undefined;
export function clubTheme(club: unknown, mode: ColorMode): Record<string, string> {
  const data = (club ?? {}) as Record<string, unknown>;
  const colors = data.colors as string[] | undefined;
  const primary = valid(data.primaryColor) ?? valid(colors?.[0]) ?? '#e6e9ed';
  const secondary = valid(data.secondaryColor) ?? valid(colors?.[1]) ?? '#202832';
  const surface = mode === 'dark' ? '#1b222a' : '#ffffff';
  return { '--club-primary': primary, '--club-secondary': secondary,
    '--club-on-primary': contrast(primary, '#ffffff') >= contrast(primary, '#111820') ? '#ffffff' : '#111820',
    '--club-accent': contrast(primary, surface) >= 3 ? primary : mode === 'dark' ? '#d9e3ed' : '#384b60',
    '--club-outline': contrast(secondary, primary) >= 3 ? secondary : contrast(primary, '#ffffff') >= 3 ? '#ffffff' : '#17212c' };
}
