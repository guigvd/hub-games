import { MAXP } from "../../shared/avatars";
import { Roster } from "../../shared/roster";
import type { Meta, Room } from "../../shared/room";
import { plural, shuffle } from "../../shared/util";
import { LOC_THEMES } from "./locations";

export const MIN_PLAYERS = 3;
/** Máximo de espiões para n jogadores: sempre minoria (3-4: 1, 5-6: 2, 7-8: 3, 9-10: 4). */
export const maxSpies = (n: number) => Math.max(1, Math.floor((Math.max(n, MIN_PLAYERS) - 1) / 2));

export type Cfg = { th: string; tm: number; sp: number };

export type SPlayer = {
  u: string;
  n: string;
  /** avatar */ a: number;
  /** pontos totais */ s: number;
  /** presente */ o: number;
  /** está na rodada */ i: number;
  /** espião descoberto */ x: number;
  /** pontos desta rodada */ rp: number;
};

export type Result = {
  /** quem venceu: civis, espiões ou ninguém */
  w: "civ" | "spy" | "none";
  why: string;
  loc: string;
  spies: string[];
};

export type SState = {
  v: "lobby" | "play" | "vote" | "round" | "end";
  hu: string;
  k: number;
  rd: number;
  /** segundos que faltam na rodada */ tl: number;
  pl: SPlayer[];
  cfg: { th: string; tm: number; sp: number };
  /** espiões na rodada */ ns: number;
  locs: string[];
  /** quem pergunta, quem responde, quem perguntou antes */
  g: string;
  q: string;
  pg: string;
  /** acusação: acusador, suspeito, votos (1 = sim, 0 = não) */
  ac: string;
  su: string;
  vt: Record<string, number>;
  used: string[];
  res: Result | null;
  lm: string;
};

export type Priv = { rd: number; s: boolean; l: string };

/** Motor do Espião: roda só no navegador do anfitrião. */
export class SpyEngine {
  S: SState;
  cfg: Cfg;
  toast: (m: string) => void = () => {};
  roster: Roster;

  private sc: Record<string, number> = {};
  private rp: Record<string, number> = {};
  private inr: Record<string, 1> = {};
  private spies: Record<string, 1> = {};
  private exposed: Record<string, 1> = {};
  private loc = "";
  private locPool: string[] = [];
  private seen: Record<string, 1> = {};
  private rd = 0;
  private endAt = 0;
  private remain = 0;
  private t1: number | undefined;
  private t3: number | undefined;
  private t4: number | undefined;

  constructor(
    private room: Room<SState>,
    getMe: () => Meta,
    cfg: Cfg,
  ) {
    this.cfg = cfg;
    this.roster = new Roster(room, getMe);
    this.S = {
      v: "lobby", hu: room.uid, k: 1, rd: 0, tl: 0, pl: [], cfg: { th: "", tm: 480, sp: 1 }, ns: 0, locs: [],
      g: "", q: "", pg: "", ac: "", su: "", vt: {}, used: [], res: null, lm: "",
    };
    room.on("act", (a) => this.handleRemote(a));
    room.on("av", (p) => p && p.u && this.setAvatar(String(p.u), p.av));
    room.onPeers = () => this.onSync();
    room.onHello = () => this.sendPriv();
    room.onBeat = () => this.sendPriv();
  }

  init() {
    this.S.cfg = this.cfgNow();
    this.pub({});
  }
  dispose() {
    this.clearTimers();
    this.room.onPeers = null;
    this.room.onHello = null;
    this.room.onBeat = null;
  }

  private theme() {
    return LOC_THEMES.find((t) => t.id === this.cfg.th) || LOC_THEMES[0];
  }
  private cfgNow() {
    return { th: this.theme().name, tm: this.cfg.tm, sp: this.cfg.sp };
  }
  private name(u: string) {
    return this.roster.name(u);
  }
  private present() {
    return this.roster.present();
  }

  /** Mensagem privada: cada jogador só guarda a sua. */
  privFor(u: string): Priv {
    return { rd: this.rd, s: !!this.spies[u], l: this.spies[u] ? "" : this.loc };
  }
  private sendPriv() {
    if (this.S.v === "lobby" || this.S.v === "end") return;
    Object.keys(this.inr).forEach((u) => {
      if (u !== this.room.uid) this.room.send("pv", { u, ...this.privFor(u) });
    });
  }

  private pub(patch: Partial<SState>) {
    Object.assign(this.S, patch);
    this.S.pl = this.roster
      .build((u) => this.sc[u] > 0 || !!(this.inr[u] && (this.S.v === "play" || this.S.v === "vote")))
      .map((p) => ({
        ...p,
        s: this.sc[p.u] || 0,
        i: this.inr[p.u] ? 1 : 0,
        x: this.exposed[p.u] ? 1 : 0,
        rp: this.rp[p.u] || 0,
      }));
    this.room.publish(this.S);
  }

  private clearTimers() {
    clearInterval(this.t1);
    clearTimeout(this.t3);
    clearTimeout(this.t4);
  }
  private onSync() {
    clearTimeout(this.t3);
    this.t3 = window.setTimeout(() => {
      if (this.S.v === "play" || this.S.v === "vote") {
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
  setAvatar(u: string, idx: number) {
    if (this.roster.setAvatar(u, idx)) this.pub({});
  }

  /* ---- jogo ---- */
  private active() {
    return this.present().filter((u) => this.inr[u] && !this.exposed[u]);
  }
  private activeSpies() {
    return this.active().filter((u) => this.spies[u]);
  }
  private nextActive(from: string) {
    const act = this.active();
    if (!act.length) return "";
    const o = this.roster.order;
    const oi = o.indexOf(from);
    for (let i = 1; i <= o.length; i++) {
      const u = o[(oi + i + o.length) % o.length];
      if (act.indexOf(u) >= 0) return u;
    }
    return act[0];
  }

  startGame() {
    if (this.present().length < MIN_PLAYERS) return this.toast("Precisa de pelo menos " + MIN_PLAYERS + " jogadores.");
    this.clearTimers();
    this.sc = {};
    this.rd = 0;
    this.locPool = [];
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
    const locs = this.theme().locs;
    if (!this.locPool.length) this.locPool = shuffle(locs);
    this.loc = this.locPool.pop() as string;
    const ns = Math.max(1, Math.min(this.cfg.sp, maxSpies(pr.length)));
    this.inr = {};
    this.spies = {};
    this.exposed = {};
    this.rp = {};
    pr.forEach((u) => (this.inr[u] = 1));
    shuffle(pr).slice(0, ns).forEach((u) => (this.spies[u] = 1));
    const first = pr[(this.rd - 1) % pr.length];
    this.remain = this.S.cfg.tm * 1000;
    this.pub({
      v: "play", rd: this.rd, ns, locs, tl: this.S.cfg.tm, g: first, q: "", pg: "", ac: "", su: "", vt: {},
      used: [], res: null, k: this.S.k + 1,
      lm: "Rodada " + this.rd + " começou. " + ns + " " + plural(ns, "espião", "espiões") + " no jogo. Quem começa perguntando é " + this.name(first) + ".",
    });
    this.sendPriv();
    this.runClock();
  }

  private runClock() {
    clearInterval(this.t1);
    this.endAt = Date.now() + this.remain;
    this.t1 = window.setInterval(() => {
      if (this.S.v !== "play") {
        clearInterval(this.t1);
        return;
      }
      const ms = this.endAt - Date.now();
      const left = Math.max(0, Math.ceil(ms / 1000));
      if (left <= 0) {
        clearInterval(this.t1);
        this.endRound("spy", "O tempo acabou e os espiões não foram descobertos.");
        return;
      }
      if (left !== this.S.tl) this.pub({ tl: left });
    }, 250);
  }
  private pauseClock() {
    clearInterval(this.t1);
    this.remain = Math.max(0, this.endAt - Date.now());
  }

  /** Volta ao jogo normal (depois de uma votação, por exemplo). */
  private resume(msg: string) {
    let g = this.S.g;
    let q = this.S.q;
    if (!this.active().includes(g)) {
      g = this.nextActive(g);
      q = "";
    } else if (q && !this.active().includes(q)) q = "";
    this.pub({ v: "play", g, q, ac: "", su: "", vt: {}, k: this.S.k + 1, lm: msg, tl: Math.ceil(this.remain / 1000) });
    this.runClock();
  }

  /** Quem pergunta escolhe quem vai responder. */
  doAsk(u: string, target: string) {
    const s = this.S;
    if (s.v !== "play" || u !== s.g || s.q) return;
    if (!this.active().includes(target) || target === u || target === s.pg) return;
    this.pub({ q: target, k: s.k + 1, lm: this.name(u) + " pergunta para " + this.name(target) + "." });
  }
  /** A pergunta foi respondida: quem respondeu passa a perguntar. */
  doAnswered(u: string) {
    const s = this.S;
    if (s.v !== "play" || !s.q || (u !== s.g && u !== s.q)) return;
    this.pub({ pg: s.g, g: s.q, q: "", k: s.k + 1, lm: this.name(s.q) + " respondeu. Agora é a vez de " + this.name(s.q) + " perguntar." });
  }

  doAccuse(u: string, su: string) {
    const s = this.S;
    if (s.v !== "play") return;
    const act = this.active();
    if (!act.includes(u) || !act.includes(su) || su === u || s.used.includes(u)) return;
    this.pauseClock();
    this.pub({
      v: "vote", ac: u, su, vt: { [u]: 1 }, used: [...s.used, u], k: s.k + 1,
      lm: this.name(u) + " acusa " + this.name(su) + " de ser espião!", tl: Math.ceil(this.remain / 1000),
    });
    this.checkVote();
  }
  doVote(u: string, yes: boolean) {
    const s = this.S;
    if (s.v !== "vote" || u === s.su || !this.active().includes(u) || s.vt[u] !== undefined) return;
    this.pub({ vt: { ...s.vt, [u]: yes ? 1 : 0 } });
    this.checkVote();
  }
  private checkVote() {
    const s = this.S;
    if (s.v !== "vote") return;
    const voters = this.active().filter((x) => x !== s.su);
    const need = Math.floor(voters.length / 2) + 1;
    const yes = voters.filter((x) => s.vt[x] === 1).length;
    const no = voters.filter((x) => s.vt[x] === 0).length;
    if (yes >= need) return this.resolveAccusation();
    if (no > voters.length - need) {
      this.resume("A acusação contra " + this.name(s.su) + " não passou. O jogo continua.");
    }
  }
  private resolveAccusation() {
    const s = this.S;
    const su = s.su;
    if (this.spies[su]) {
      this.exposed[su] = 1;
      this.rp[s.ac] = (this.rp[s.ac] || 0) + 1;
      const left = this.activeSpies().length;
      if (!left) return this.endRound("civ", this.name(su) + " era espião! Todos os espiões foram descobertos.");
      this.resume(this.name(su) + " era espião! " + left + " " + plural(left, "espião continua", "espiões continuam") + " no jogo.");
    } else {
      this.endRound("spy", this.name(su) + " era inocente: os espiões venceram.");
    }
  }

  /** O espião tenta adivinhar o local. */
  doGuessLoc(u: string, loc: string) {
    const s = this.S;
    if (s.v !== "play" || !this.spies[u] || this.exposed[u] || !this.active().includes(u)) return;
    if (loc === this.loc) {
      this.rp[u] = (this.rp[u] || 0) + 2;
      return this.endRound("spy", this.name(u) + " descobriu o local: " + this.loc + ".");
    }
    this.exposed[u] = 1;
    const left = this.activeSpies().length;
    if (!left) return this.endRound("civ", this.name(u) + " errou o local (não era " + loc + "). Todos os espiões foram descobertos.");
    this.pauseClock();
    this.resume(this.name(u) + " era espião e errou o local! " + left + " " + plural(left, "espião continua", "espiões continuam") + " no jogo.");
  }

  endRound(w: Result["w"], why: string) {
    this.clearTimers();
    const pr = Object.keys(this.inr);
    if (w === "civ") pr.forEach((u) => !this.spies[u] && (this.rp[u] = (this.rp[u] || 0) + 2));
    if (w === "spy") pr.forEach((u) => this.spies[u] && !this.exposed[u] && (this.rp[u] = (this.rp[u] || 0) + 4));
    pr.forEach((u) => (this.sc[u] = (this.sc[u] || 0) + (this.rp[u] || 0)));
    this.pub({
      v: "round", g: "", q: "", ac: "", su: "", vt: {}, tl: 0, k: this.S.k + 1, lm: "",
      res: { w, why, loc: this.loc, spies: pr.filter((u) => this.spies[u]) },
    });
  }

  private checkPresence() {
    const s = this.S;
    if (s.v !== "play" && s.v !== "vote") return;
    const here = this.present().filter((u) => this.inr[u]);
    if (here.length < MIN_PLAYERS) return this.endRound("none", "Ficou gente de menos na rodada.");
    if (!this.activeSpies().length) return this.endRound("civ", "Os espiões saíram da sala.");
    if (s.v === "vote" && !this.active().includes(s.su)) {
      this.resume("O acusado saiu da sala. A votação foi cancelada.");
    } else if (s.v === "play" && !this.active().includes(s.g)) {
      this.resume(this.name(s.g) + " saiu da sala.");
    } else if (s.v === "play" && s.q && !this.active().includes(s.q)) {
      this.pub({ q: "", k: s.k + 1, lm: this.name(s.q) + " saiu da sala. Escolha outra pessoa." });
    }
  }

  finishNow() {
    this.clearTimers();
    this.pub({ v: "end", g: "", q: "", ac: "", su: "", vt: {}, k: this.S.k + 1, lm: "", res: null });
  }
  playAgain() {
    this.clearTimers();
    this.sc = {};
    this.rp = {};
    this.inr = {};
    this.spies = {};
    this.exposed = {};
    this.rd = 0;
    this.pub({ v: "lobby", rd: 0, g: "", q: "", pg: "", ac: "", su: "", vt: {}, used: [], res: null, k: this.S.k + 1, lm: "" });
  }

  handleRemote(a: { t?: string; k?: number; x?: string; u?: string; z?: string; y?: number } | null) {
    if (!a || typeof a !== "object" || !a.x) return;
    if (this.seen[a.x]) return;
    this.seen[a.x] = 1;
    const u = String(a.u || "");
    const z = String(a.z || "");
    // ações que dependem do momento do jogo só valem se vierem da mesma "fase" (k)
    if (a.t === "vote") {
      if (a.k === this.S.k) this.doVote(u, a.y === 1);
    } else if (a.k !== this.S.k) return;
    else if (a.t === "ask") this.doAsk(u, z);
    else if (a.t === "ans") this.doAnswered(u);
    else if (a.t === "acc") this.doAccuse(u, z);
    else if (a.t === "loc") this.doGuessLoc(u, z);
  }
}

export { MAXP };
