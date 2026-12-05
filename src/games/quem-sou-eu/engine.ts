import { MAXP } from "../../shared/avatars";
import type { Room } from "../../shared/room";
import { plural, shuffle, clean } from "../../shared/util";
import { lvWords, type Theme } from "./themes";

export type Cfg = { th: string; tm: number; lv: number };

export type Player = {
  u: string;
  n: string;
  /** avatar */ a: number;
  /** pontos */ s: number;
  /** presente */ o: number;
  /** palavra */ w: string;
  /** está na rodada */ i: number;
  /** já acertou */ d: number;
  /** posição do acerto */ r: number;
};

export type GState = {
  v: "lobby" | "play" | "round" | "end";
  hu: string;
  g: string;
  sub: "" | "ask" | "time" | "guess";
  k: number;
  rd: number;
  tl: number;
  pl: Player[];
  cfg: { th: string; tm: number; lv: number };
  sk: string[];
  /** resultado da rodada: [uid, nome, pontos, posição] */
  rr: [string, string, number, number][];
  lf: number;
  lm: string;
  cw: number;
};

type Me = { n: string; c: number; av: number };

/** Motor do jogo, que roda só no navegador do anfitrião. */
export class QSEngine {
  S: GState;
  cfg: Cfg;
  themes: Theme[] = [];
  toast: (m: string) => void = () => {};

  private order: string[] = [];
  private known: Record<string, { n: string; c: number }> = {};
  private sc: Record<string, number> = {};
  private av: Record<string, number> = {};
  private pref: Record<string, number> = {};
  private pool: string[] = [];
  private pi = 0;
  private seen: Record<string, 1> = {};
  private crowd: Record<string, string[]> = {};
  private w: Record<string, string> = {};
  private inr: Record<string, 1> = {};
  private done: Record<string, 1> = {};
  private fin: string[] = [];
  private n = 0;
  private rd = 0;
  private end = 0;
  private t1: number | undefined;
  private t3: number | undefined;
  private t4: number | undefined;

  constructor(
    private room: Room<GState>,
    private getMe: () => Me,
    cfg: Cfg,
  ) {
    this.cfg = cfg;
    this.S = {
      v: "lobby", hu: room.uid, g: "", sub: "", k: 1, rd: 0, tl: 0, pl: [],
      cfg: { th: "", tm: 45, lv: 1 }, sk: [], rr: [], lf: -1, lm: "", cw: 0,
    };
    room.on("act", (a) => this.handleRemote(a));
    room.on("av", (p) => p && p.u && this.setAvatar(String(p.u), p.av));
    room.on("aw", (p) => this.onWords(p));
    room.onPeers = () => this.onSync();
  }

  init() {
    this.S.cfg = this.cfgNow();
    this.pub({});
  }

  dispose() {
    this.clearTimers();
    this.room.onPeers = null;
  }

  private cfgNow() {
    return { th: this.themeName(this.cfg.th), tm: this.cfg.tm, lv: this.cfg.lv };
  }

  themeName(id: string) {
    if (id === "crowd") return "Palavras da galera";
    const t = this.themes.find((x) => x.id === id);
    return t ? t.name : this.themes[0].name;
  }

  crowdWords(): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    Object.keys(this.crowd).forEach((u) => {
      this.crowd[u].forEach((w) => {
        const k = w.toLowerCase();
        if (!seen.has(k) && out.length < 100) {
          seen.add(k);
          out.push(w);
        }
      });
    });
    return out;
  }

  buildPool(): string[] {
    const id = this.cfg.th;
    if (id === "crowd") return this.crowdWords();
    const t = this.themes.find((x) => x.id === id) || this.themes[0];
    return lvWords(t, this.cfg.lv);
  }

  /* ---- jogadores ---- */
  private playersNow() {
    const me = this.getMe();
    const seen = new Set<string>();
    const list: { u: string; n: string; c: number; av: number }[] = [];
    this.room.peers.forEach((p) => {
      if (!seen.has(p.u)) {
        seen.add(p.u);
        list.push({ u: p.u, n: p.n, c: p.c, av: p.av });
      }
    });
    if (!seen.has(this.room.uid)) list.unshift({ u: this.room.uid, n: me.n, c: me.c, av: me.av });
    const idx = (u: string) => {
      const i = this.order.indexOf(u);
      return i < 0 ? 999 : i;
    };
    list.sort((a, b) => idx(a.u) - idx(b.u));
    return list.slice(0, MAXP);
  }
  presentList() {
    return this.playersNow().map((p) => p.u);
  }
  private nameOf(u: string) {
    return this.known[u] ? this.known[u].n : "alguém";
  }

  private buildPl(): Player[] {
    const now = this.playersNow();
    const on: Record<string, 1> = {};
    now.forEach((p) => {
      on[p.u] = 1;
      if (this.order.indexOf(p.u) < 0) this.order.push(p.u);
      this.known[p.u] = { n: p.n, c: p.c };
      if (this.pref[p.u] === undefined) this.pref[p.u] = p.av;
    });
    const used: Record<number, 1> = {};
    this.order.forEach((u) => {
      if (!on[u]) return;
      let a = this.pref[u];
      if (!(a >= 0 && a < MAXP) || used[a]) {
        a = -1;
        for (let i = 0; i < MAXP; i++) {
          if (!used[i]) {
            a = i;
            break;
          }
        }
      }
      used[a] = 1;
      this.av[u] = a;
      this.pref[u] = a;
    });
    const list = this.order.filter((u) => on[u] || this.sc[u] > 0 || (this.inr[u] && this.S.v === "play"));
    while (list.length > MAXP) {
      let idx = -1;
      for (let i = list.length - 1; i >= 0; i--) {
        if (!on[list[i]]) {
          idx = i;
          break;
        }
      }
      if (idx < 0) break;
      list.splice(idx, 1);
    }
    return list.map((u) => ({
      u,
      n: this.known[u].n,
      a: this.av[u] === undefined ? -1 : this.av[u],
      s: this.sc[u] || 0,
      o: on[u] ? 1 : 0,
      w: this.w[u] || "",
      i: this.inr[u] ? 1 : 0,
      d: this.done[u] ? 1 : 0,
      r: this.fin.indexOf(u) + 1,
    }));
  }

  private pub(patch: Partial<GState>) {
    Object.assign(this.S, patch);
    this.S.pl = this.buildPl();
    this.S.cw = this.crowdWords().length;
    this.room.publish(this.S);
  }

  private clearTimers() {
    clearInterval(this.t1);
    clearTimeout(this.t3);
    clearTimeout(this.t4);
  }

  /** Chamado quando entra ou sai alguém. */
  private onSync() {
    clearTimeout(this.t3);
    this.t3 = window.setTimeout(() => {
      if (this.S.v === "play") {
        clearTimeout(this.t4);
        this.t4 = window.setTimeout(() => this.checkPresence(), 5000);
      }
      this.pub({});
    }, 80);
  }

  /* ---- configuração (lobby) ---- */
  cfgChanged() {
    if (this.S.v === "lobby") this.pub({ cfg: this.cfgNow() });
  }
  refresh() {
    this.pub({});
  }
  setAvatar(u: string, idx: number) {
    idx = idx | 0;
    if (idx < 0 || idx >= MAXP) return;
    const taken = this.presentList().some((v) => v !== u && this.av[v] === idx);
    if (taken) return;
    this.pref[u] = idx;
    this.pub({});
  }
  setCrowd(u: string, words: string[]) {
    this.crowd[u] = words.slice(0, 8);
    this.pub({});
  }
  private onWords(p: { u?: string; words?: unknown[] } | null) {
    if (!p || !p.u || !Array.isArray(p.words)) return;
    const seen = new Set<string>();
    const out: string[] = [];
    p.words.slice(0, 8).forEach((x) => {
      const w = clean(x);
      const k = w.toLowerCase();
      if (w && !seen.has(k)) {
        seen.add(k);
        out.push(w);
      }
    });
    this.crowd[String(p.u)] = out;
    this.pub({});
  }

  /* ---- jogo ---- */
  private pickWord() {
    if (this.pi >= this.pool.length) {
      this.pool = shuffle(this.pool);
      this.pi = 0;
    }
    return this.pool[this.pi++];
  }
  private activeList() {
    return this.presentList().filter((u) => this.inr[u] && !this.done[u]);
  }
  private nextActive(from: string) {
    const act = this.activeList();
    if (!act.length) return "";
    const n = this.order.length;
    const oi = this.order.indexOf(from);
    for (let i = 1; i <= n; i++) {
      const u = this.order[(oi + i + n) % n];
      if (act.indexOf(u) >= 0) return u;
    }
    return act[0];
  }

  startGame() {
    const pool = this.buildPool();
    if (this.presentList().length < 2) return this.toast("Precisa de pelo menos 2 jogadores.");
    if (pool.length < 8) return this.toast("Esse tema precisa de pelo menos 8 palavras.");
    this.clearTimers();
    this.pool = shuffle(pool);
    this.pi = 0;
    this.sc = {};
    this.rd = 0;
    try {
      void (navigator as any).wakeLock?.request("screen").catch(() => {});
    } catch {
      /* ignora */
    }
    this.S.cfg = this.cfgNow();
    this.startRound();
  }

  startRound() {
    this.clearTimers();
    const pr = this.presentList();
    if (pr.length < 2) return this.toast("Precisa de pelo menos 2 jogadores.");
    this.rd++;
    this.inr = {};
    this.done = {};
    this.fin = [];
    this.w = {};
    this.n = pr.length;
    pr.forEach((u) => {
      this.inr[u] = 1;
      this.w[u] = this.pickWord();
    });
    const first = pr[(this.rd - 1) % pr.length];
    this.pub({
      v: "play", rd: this.rd, g: first, sub: "ask", tl: this.S.cfg.tm, sk: [], rr: [], lf: -1,
      k: this.S.k + 1, lm: "Rodada " + this.rd + " começou. Vez de " + this.nameOf(first) + ".",
    });
    this.startTimer();
  }

  private startTimer() {
    clearInterval(this.t1);
    this.end = Date.now() + this.S.cfg.tm * 1000;
    this.t1 = window.setInterval(() => {
      if (this.S.v !== "play" || this.S.sub !== "ask") {
        clearInterval(this.t1);
        return;
      }
      const left = Math.max(0, Math.ceil((this.end - Date.now()) / 1000));
      if (left <= 0) {
        clearInterval(this.t1);
        this.pub({
          sub: "time", tl: 0, sk: [], k: this.S.k + 1, lf: -1,
          lm: "O tempo de " + this.nameOf(this.S.g) + " acabou.",
        });
        return;
      }
      if (left !== this.S.tl) this.pub({ tl: left });
    }, 250);
  }

  private nextTurn(msg: string, lf: number) {
    const nx = this.nextActive(this.S.g);
    if (!nx || this.activeList().length <= 1) return this.endRound(msg);
    this.pub({
      g: nx, sub: "ask", tl: this.S.cfg.tm, sk: [], k: this.S.k + 1, lf,
      lm: (msg ? msg + " " : "") + "Agora é a vez de " + this.nameOf(nx) + ".",
    });
    this.startTimer();
  }

  endRound(msg?: string) {
    this.clearTimers();
    const rr: GState["rr"] = [];
    const n = this.n;
    this.fin.forEach((u, i) => rr.push([u, this.nameOf(u), Math.max(n - i, 1), i + 1]));
    Object.keys(this.inr).forEach((u) => {
      if (!this.done[u]) rr.push([u, this.nameOf(u), 0, 0]);
    });
    this.pub({ v: "round", sub: "", g: "", tl: 0, sk: [], rr, k: this.S.k + 1, lf: -1, lm: msg || "" });
  }

  doAsked() {
    if (this.S.v !== "play" || this.S.sub === "guess") return;
    this.nextTurn(this.nameOf(this.S.g) + " fez a pergunta.", -1);
  }
  doGuess() {
    if (this.S.v !== "play" || this.S.sub === "guess") return;
    clearInterval(this.t1);
    this.pub({ sub: "guess", sk: [], k: this.S.k + 1, lf: -1, lm: this.nameOf(this.S.g) + " vai dar um palpite!" });
  }
  doHit() {
    if (this.S.v !== "play" || this.S.sub !== "guess") return;
    const g = this.S.g;
    this.fin.push(g);
    this.done[g] = 1;
    const rank = this.fin.length;
    const pts = Math.max(this.n - rank + 1, 1);
    this.sc[g] = (this.sc[g] || 0) + pts;
    this.nextTurn(this.nameOf(g) + " acertou! " + rank + "º lugar, +" + pts + " " + plural(pts, "ponto", "pontos") + ".", 1);
  }
  doMiss() {
    if (this.S.v !== "play" || this.S.sub !== "guess") return;
    this.nextTurn(this.nameOf(this.S.g) + " errou o palpite.", 0);
  }
  doSkip(u: string) {
    if (this.S.v !== "play" || this.S.sub !== "time" || u === this.S.g) return;
    const sk = this.S.sk.slice();
    if (sk.indexOf(u) < 0) sk.push(u);
    const others = this.presentList().filter((x) => x !== this.S.g).length;
    const need = Math.floor(others / 2) + 1;
    if (sk.length >= need) return this.nextTurn("A vez de " + this.nameOf(this.S.g) + " foi pulada.", 0);
    this.pub({ sk });
  }

  private checkPresence() {
    if (this.S.v !== "play") return;
    if (this.activeList().length <= 1) return this.endRound("Ficou gente de menos na rodada.");
    if (this.presentList().indexOf(this.S.g) < 0) this.nextTurn(this.nameOf(this.S.g) + " saiu da sala.", 0);
  }

  finishNow() {
    this.clearTimers();
    this.pub({ v: "end", sub: "", g: "", k: this.S.k + 1, lm: "", lf: -1, rr: [] });
  }
  playAgain() {
    this.clearTimers();
    this.sc = {};
    this.rd = 0;
    this.w = {};
    this.inr = {};
    this.done = {};
    this.fin = [];
    this.pub({ v: "lobby", rd: 0, g: "", sub: "", k: this.S.k + 1, lm: "", lf: -1, rr: [], sk: [] });
  }

  /** Ações dos convidados (e do próprio anfitrião, ver `act`). */
  handleRemote(a: { t?: string; k?: number; x?: string; u?: string } | null) {
    if (!a || typeof a !== "object" || a.k !== this.S.k || !a.x) return;
    if (this.seen[a.x]) return;
    this.seen[a.x] = 1;
    const u = String(a.u || "");
    const g = this.S.g;
    if (a.t === "asked") {
      if (u === g) this.doAsked();
    } else if (a.t === "guess") {
      if (u === g) this.doGuess();
    } else if (a.t === "hit") {
      if (u !== g) this.doHit();
    } else if (a.t === "miss") {
      if (u !== g) this.doMiss();
    } else if (a.t === "skip") this.doSkip(u);
  }
}
