export type Theme = {
  id: string;
  name: string;
  words: string[];
  /** índices das palavras fáceis */
  e?: number[];
  /** índices das palavras difíceis (as demais são médias) */
  h?: number[];
  builtin?: boolean;
};

export const LVN: Record<number, string> = { 1: "Fácil", 2: "Normal", 3: "Difícil" };

/** Dificuldade: 1 = fácil, 2 = normal (fácil + médio), 3 = difícil (tudo). Só vale para os temas prontos. */
export function lvWords(t: Theme, lv: number): string[] {
  if (!t.builtin || !t.e || !t.h || lv >= 3) return t.words.slice();
  const easy = new Set(t.e);
  const hard = new Set(t.h);
  return t.words.filter((_, i) => (lv === 1 ? easy.has(i) : !hard.has(i)));
}
