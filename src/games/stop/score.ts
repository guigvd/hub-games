/** Regras de pontuação do Stop. Funções puras: o anfitrião e as telas usam as mesmas. */

export const norm = (s: string) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const startsWithLetter = (a: string, letter: string) => {
  const n = norm(a);
  return n.length > 0 && n[0] === letter.toLowerCase();
};

export type CellState = "blank" | "bad" | "ann" | "ok";
export type Cell = { st: CellState; p: number; dup: boolean };

export type ScoreInput = {
  /** jogadores que participaram da rodada */
  players: string[];
  cats: string[];
  letter: string;
  ans: Record<string, string[]>;
  /** contestações: "categoria|autor" -> quem contestou */
  ct: Record<string, string[]>;
  /** quem apertou STOP */
  stp: string;
};

export const cellKey = (ci: number, u: string) => ci + "|" + u;

export function scoreRound(x: ScoreInput): { pts: Record<string, number>; cells: Record<string, Cell>; bonus: boolean } {
  const cells: Record<string, Cell> = {};
  const pts: Record<string, number> = {};
  x.players.forEach((u) => (pts[u] = 0));
  const others = Math.max(x.players.length - 1, 1);
  const need = Math.floor(others / 2) + 1;
  x.cats.forEach((_, ci) => {
    const groups: Record<string, string[]> = {};
    x.players.forEach((u) => {
      const a = (x.ans[u] && x.ans[u][ci]) || "";
      const k = cellKey(ci, u);
      let st: CellState = "ok";
      if (!norm(a)) st = "blank";
      else if (!startsWithLetter(a, x.letter)) st = "bad";
      else if ((x.ct[k] || []).filter((c) => c !== u).length >= need) st = "ann";
      cells[k] = { st, p: 0, dup: false };
      if (st === "ok") (groups[norm(a)] ||= []).push(u);
    });
    Object.keys(groups).forEach((g) => {
      const list = groups[g];
      const dup = list.length > 1;
      list.forEach((u) => {
        const c = cells[cellKey(ci, u)];
        c.dup = dup;
        c.p = dup ? 5 : 10;
        pts[u] += c.p;
      });
    });
  });
  let bonus = false;
  if (x.stp && x.players.includes(x.stp) && x.cats.every((_, ci) => cells[cellKey(ci, x.stp)].st === "ok")) {
    pts[x.stp] += 5;
    bonus = true;
  }
  return { pts, cells, bonus };
}
