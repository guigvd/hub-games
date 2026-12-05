export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function shuffle<T>(a: T[]): T[] {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const CODE_CH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function genCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_CH.charAt(Math.floor(Math.random() * CODE_CH.length));
  return s;
}

export const plural = (n: number, a: string, b: string) => (n === 1 ? a : b);

export const clean = (w: unknown) => String(w ?? "").replace(/\s+/g, " ").trim().slice(0, 40);

export function parseWords(t: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  String(t || "")
    .split(/[\n;,]+/)
    .forEach((x) => {
      x = clean(x);
      const k = x.toLowerCase();
      if (x && !seen.has(k) && out.length < 300) {
        seen.add(k);
        out.push(x);
      }
    });
  return out;
}
