import { Roster } from "../../shared/roster";
import type { Meta, Room } from "../../shared/room";
import { shuffle } from "../../shared/util";
import { PHRASES, WORDS, type Kind } from "./categories";

export const MIN_PLAYERS = 2;
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
export const TIMES = [8, 12, 16];
export const HARD = "KQWXYZ";
export type Abc = "all" | "easy";
export const lettersFor = (a: Abc) => (a === "all" ? LETTERS : LETTERS.filter((l) => !HARD.includes(l))).join("");

export type Mode = "elim" | "pts";
export type KindSel = "all" | Kind;
export type Cfg = { mode: Mode; tm: number; kind: KindSel; abc: Abc; custom: string[] };

export type TpPlayer = {
  u: string;
  n: string;
  /** avatar */ a: number;
  /** pontos totais */ s: number;
  /** presente */ o: number;
  /** ainda na rodada (não eliminado) */ i: number;
  /** na rodada (jogando ou eliminado) */ r: number;
};

export type TpState = {
  v: "lobby" | "play" | "round" | "end";
  hu: string;
  k: number;
  rd: number;
  pl: TpPlayer[];
  cfg: Cfg;
  /** categoria e tipo da rodada: "w" palavra, "f" frase */
  cat: string;
  ck: Kind;
  /** letras da rodada e letras já usadas (strings) */
  lt: string;
  used: string;
  /** de quem é a vez e segundos que faltam */
  turn: string;
  tl: number;
  /** última jogada: quem, letra, número da jogada */
  lu: string;
  ll: string;
  mv: number;
  /** quem contestou a última jogada */
  ct: string[];
  /** mensagem do momento e resultado da rodada */
  lm: string;
  res: string;
};

export const poolFor = (cfg: Cfg): { c: string; k: Kind }[] => {
  const out: { c: string; k: Kind }[] = [];
  if (cfg.kind !== "f") WORDS.forEach((c) => out.push({ c, k: "w" }));
  if (cfg.kind !== "w") PHRASES.forEach((c) => out.push({ c, k: "f" }));
  cfg.custom.forEach((c) => out.push({ c, k: "w" }));
  return out;
};

/** Motor do Tapple: roda só no navegador do anfitrião. */
export class TappleEngine {
  S: TpState;
  cfg: Cfg;
  toast: (m: string) => void = () => {};
  roster: Roster;

  private sc: Record<string, number> = {};
  private inr: Record<string, 1> = {};
  private alive: Record<string, 1> = {};
  private order: string[] = [];
  private cats: { c: string; k: Kind }[] = [];
  private rd = 0;
  private endAt = 0;
  private t1: number | undefined;
  private t4: number | undefined;
  private seen: Record<string, 1> = {};

  constructor(
    private room: Room<TpState>,
    getMe: () => Meta,
    cfg: Cfg,
  ) {
    this.cfg = cfg;
    this.roster = new Roster(room, getMe);
    this.S = {
      v: "lobby", hu: room.uid, k: 1, rd: 0, pl: [], cfg: { ...cfg }, cat: "", ck: "w", lt: lettersFor(cfg.abc), used: "", turn: "", tl: 0,
      lu: "", ll: "", mv: 0, ct: [], lm: "", res: "",
    };
    room.on("act", (a) => this.handleRemote(a));
    room.on("av", (p) => p && p.u && this.setAvatar(String(p.u), p.av));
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

  private cfgNow(): Cfg {
    return { mode: this.cfg.mode, tm: this.cfg.tm, kind: this.cfg.kind, abc: this.cfg.abc, custom: this.cfg.custom.slice(0, 12) };
  }
  private name(u: string) {
    return this.roster.name(u);
  }
  private present() {
    return this.roster.present();
  }

  private pub(patch: Partial<TpState>) {
    Object.assign(this.S, patch);
    const playing = this.S.v === "play";
    this.S.pl = this.roster
      .build((u) => this.sc[u] !== undefined && this.sc[u] !== 0 || !!(this.inr[u] && playing))
      .map((p) => ({
        ...p,
        s: this.sc[p.u] || 0,
        i: this.alive[p.u] ? 1 : 0,
        r: this.inr[p.u] ? 1 : 0,
      }));
    this.room.publish(this.S);
  }

  private clearTimers() {
    clearInterval(this.t1);
    clearTimeout(this.t4);
  }
  private onSync() {
    clearTimeout(this.t4);
    this.t4 = window.setTimeout(() => this.pub({}), 80);
  }

  cfgChanged() {
    if (this.S.v === "lobby") this.pub({ cfg: this.cfgNow() });
  }
  setAvatar(u: string, idx: number) {
    if (this.roster.setAvatar(u, idx)) this.pub({});
  }
  canStart() {
    return this.present().length >= MIN_PLAYERS && poolFor(this.cfg).length >= 5;
  }

  startGame() {
    if (this.present().length < MIN_PLAYERS) return this.toast("Precisa de pelo menos " + MIN_PLAYERS + " jogadores.");
    this.clearTimers();
    this.sc = {};
    this.rd = 0;
    this.cats = [];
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
    const pr = this.present();
    if (pr.length < MIN_PLAYERS) return this.toast("Precisa de pelo menos " + MIN_PLAYERS + " jogadores.");
    this.rd++;
    if (!this.cats.length) this.cats = shuffle(poolFor(this.S.cfg));
    const cat = this.cats.pop() as { c: string; k: Kind };
    this.inr = {};
    this.alive = {};
    pr.forEach((u) => {
      this.inr[u] = 1;
      this.alive[u] = 1;
    });
    this.order = pr.slice();
    const first = pr[(this.rd - 1) % pr.length];
    this.pub({
      v: "play", rd: this.rd, cat: cat.c, ck: cat.k, lt: lettersFor(this.S.cfg.abc), used: "", turn: first, tl: this.S.cfg.tm, lu: "", ll: "", mv: 0,
      ct: [], k: this.S.k + 1, lm: "Rodada " + this.rd + ": " + cat.c + ". Começa " + this.name(first) + "!", res: "",
    });
    this.armTurn();
  }

  private armTurn() {
    clearInterval(this.t1);
    this.endAt = Date.now() + this.S.cfg.tm * 1000;
    this.t1 = window.setInterval(() => {
      if (this.S.v !== "play") return clearInterval(this.t1);
      const t = this.S.turn;
      if (!this.present().includes(t)) return this.lose(t, this.name(t) + " saiu da sala.");
      const left = Math.max(0, Math.ceil((this.endAt - Date.now()) / 1000));
      if (left <= 0) return this.lose(t, this.name(t) + " ficou sem tempo!");
      if (left !== this.S.tl) this.pub({ tl: left });
    }, 250);
  }

  private aliveList() {
    return this.order.filter((u) => this.alive[u]);
  }
  private nextAfter(u: string) {
    const n = this.order.length;
    const at = this.order.indexOf(u);
    for (let i = 1; i <= n; i++) {
      const c = this.order[(at + i) % n];
      if (this.alive[c] && this.present().includes(c)) return c;
    }
    return "";
  }

  /** Jogador diz a palavra e aperta a letra. */
  pick(u: string, L: string) {
    const s = this.S;
    if (s.v !== "play" || s.turn !== u || !s.lt.includes(L) || s.used.includes(L)) return;
    const used = s.used + L;
    const nxt = this.nextAfter(u);
    if (used.length >= s.lt.length || !nxt) {
      this.pub({ used, lu: u, ll: L, mv: s.mv + 1, ct: [], k: s.k + 1 });
      return this.endRound("As letras acabaram!", true);
    }
    this.pub({
      used, lu: u, ll: L, mv: s.mv + 1, ct: [], turn: nxt, tl: s.cfg.tm, k: s.k + 1,
      lm: this.name(u) + " mandou " + L + ".",
    });
    this.armTurn();
  }

  /** Contesta (ou tira a contestação de) a última jogada. */
  doContest(u: string, mv: number) {
    const s = this.S;
    if (s.v !== "play" || mv !== s.mv || !s.lu || u === s.lu || !this.inr[u]) return;
    const ct = s.ct.slice();
    const at = ct.indexOf(u);
    if (at >= 0) ct.splice(at, 1);
    else ct.push(u);
    const others = Object.keys(this.inr).filter((x) => x !== s.lu && this.present().includes(x)).length;
    const need = Math.floor(others / 2) + 1;
    const n = ct.filter((x) => this.present().includes(x)).length;
    if (n >= need && s.lu) {
      this.pub({ ct: [], mv: s.mv + 1, lu: "", ll: "" });
      return this.lose(s.lu, this.name(s.lu) + " foi contestado!");
    }
    this.pub({ ct });
  }

  /** O jogador `u` perdeu (tempo, contestação ou saída). */
  private lose(u: string, msg: string) {
    const s = this.S;
    if (s.v !== "play" || !this.alive[u]) return;
    if (s.cfg.mode === "pts") {
      this.sc[u] = (this.sc[u] || 0) - 1;
      msg += " −1 ponto.";
      if (s.turn === u) {
        const nxt = this.nextAfter(u) || u;
        this.pub({ turn: nxt, tl: s.cfg.tm, k: s.k + 1, lm: msg, ct: [] });
        return this.armTurn();
      }
      return this.pub({ lm: msg, k: s.k + 1 });
    }
    delete this.alive[u];
    const left = this.aliveList().filter((x) => this.present().includes(x));
    if (left.length <= 1) {
      this.pub({ k: s.k + 1 });
      return this.endRound(msg, false);
    }
    if (s.turn === u) {
      const nxt = this.nextAfter(u);
      this.pub({ turn: nxt, tl: s.cfg.tm, k: s.k + 1, lm: msg + " Está fora!", ct: [] });
      return this.armTurn();
    }
    this.pub({ lm: msg + " Está fora!", k: s.k + 1 });
  }

  /** Anfitrião: encerra a rodada agora, sem vencedor. */
  stopNow() {
    if (this.S.v === "play") this.endRound("Rodada encerrada pelo anfitrião.", false, true);
  }

  private endRound(msg: string, lettersOut: boolean, force = false) {
    this.clearTimers();
    const s = this.S;
    let res = msg;
    if (s.cfg.mode === "elim" && !force) {
      const win = this.aliveList().filter((u) => this.present().includes(u));
      const who = lettersOut ? win : win.slice(0, 1);
      who.forEach((u) => (this.sc[u] = (this.sc[u] || 0) + 1));
      if (who.length) res += " " + who.map((u) => this.name(u)).join(", ") + (who.length > 1 ? " ganharam" : " ganhou") + " 1 ponto!";
    }
    this.pub({ v: "round", turn: "", tl: 0, k: this.S.k + 1, lm: "", res });
  }

  finishNow() {
    this.clearTimers();
    this.pub({ v: "end", k: this.S.k + 1, lm: "", turn: "" });
  }
  playAgain() {
    this.clearTimers();
    this.sc = {};
    this.inr = {};
    this.alive = {};
    this.rd = 0;
    this.pub({ v: "lobby", rd: 0, turn: "", used: "", lu: "", ll: "", ct: [], k: this.S.k + 1, lm: "", res: "" });
  }

  handleRemote(a: { t?: string; k?: number; x?: string; u?: string; L?: string; m?: number } | null) {
    if (!a || typeof a !== "object" || !a.x) return;
    if (this.seen[a.x]) return;
    this.seen[a.x] = 1;
    const u = String(a.u || "");
    if (a.t === "ct") this.doContest(u, Number(a.m));
    else if (a.k !== this.S.k) return;
    else if (a.t === "pick") this.pick(u, String(a.L || ""));
  }
}
