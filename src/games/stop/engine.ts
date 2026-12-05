import { Roster } from "../../shared/roster";
import type { Meta, Room } from "../../shared/room";
import { shuffle } from "../../shared/util";
import { LETTERS, MAX_CATS, MIN_CATS } from "./categories";
import { cellKey, norm, scoreRound } from "./score";

export const MIN_PLAYERS = 2;
export const STOP_SECONDS = 10;

export type Cfg = { cats: string[]; tm: number };

export type StPlayer = {
  u: string;
  n: string;
  /** avatar */ a: number;
  /** pontos totais */ s: number;
  /** presente */ o: number;
  /** está na rodada */ i: number;
  /** pontos da rodada */ rp: number;
  /** já preencheu todas as categorias */ f: number;
};

export type StState = {
  v: "lobby" | "play" | "review" | "round" | "end";
  hu: string;
  k: number;
  rd: number;
  /** segundos que faltam na rodada */ tl: number;
  pl: StPlayer[];
  cfg: { cats: string[]; tm: number };
  /** letra e categorias da rodada */
  L: string;
  cats: string[];
  /** quem apertou STOP e segundos que faltam */
  stp: string;
  sl: number;
  /** coletando as respostas finais */
  col: boolean;
  ans: Record<string, string[]>;
  ct: Record<string, string[]>;
  lm: string;
};

export type AnsMsg = { u?: string; rd?: number; a?: unknown; fin?: number };

const cleanAns = (x: unknown, n: number): string[] => {
  const arr = Array.isArray(x) ? x : [];
  return Array.from({ length: n }, (_, i) => String(arr[i] ?? "").replace(/\s+/g, " ").trim().slice(0, 30));
};
const filled = (a: string[]) => a.length > 0 && a.every((x) => norm(x));

/** Motor do Stop: roda só no navegador do anfitrião. */
export class StopEngine {
  S: StState;
  cfg: Cfg;
  toast: (m: string) => void = () => {};
  roster: Roster;

  private sc: Record<string, number> = {};
  private rp: Record<string, number> = {};
  private inr: Record<string, 1> = {};
  private drafts: Record<string, string[]> = {};
  private fins: Record<string, 1> = {};
  private letters: string[] = [];
  private seen: Record<string, 1> = {};
  private rd = 0;
  private endAt = 0;
  private stopAt = 0;
  private t1: number | undefined;
  private t2: number | undefined;
  private t3: number | undefined;
  private t4: number | undefined;

  constructor(
    private room: Room<StState>,
    getMe: () => Meta,
    cfg: Cfg,
  ) {
    this.cfg = cfg;
    this.roster = new Roster(room, getMe);
    this.S = {
      v: "lobby", hu: room.uid, k: 1, rd: 0, tl: 0, pl: [], cfg: { cats: [], tm: 120 }, L: "", cats: [], stp: "", sl: 0,
      col: false, ans: {}, ct: {}, lm: "",
    };
    room.on("act", (a) => this.handleRemote(a));
    room.on("av", (p) => p && p.u && this.setAvatar(String(p.u), p.av));
    room.on("ans", (p) => this.onAns(p));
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
    return { cats: this.cfg.cats.slice(0, MAX_CATS), tm: this.cfg.tm };
  }
  private name(u: string) {
    return this.roster.name(u);
  }
  private present() {
    return this.roster.present();
  }

  private pub(patch: Partial<StState>) {
    Object.assign(this.S, patch);
    const playing = this.S.v === "play" || this.S.v === "review";
    this.S.pl = this.roster
      .build((u) => this.sc[u] > 0 || !!(this.inr[u] && playing))
      .map((p) => ({
        ...p,
        s: this.sc[p.u] || 0,
        i: this.inr[p.u] ? 1 : 0,
        rp: this.rp[p.u] || 0,
        f: this.S.v === "play" && this.drafts[p.u] && filled(this.drafts[p.u]) ? 1 : 0,
      }));
    this.room.publish(this.S);
  }

  private clearTimers() {
    clearInterval(this.t1);
    clearInterval(this.t2);
    clearTimeout(this.t3);
    clearTimeout(this.t4);
  }
  private onSync() {
    clearTimeout(this.t4);
    this.t4 = window.setTimeout(() => this.pub({}), 80);
  }

  /* ---- configuração (lobby) ---- */
  cfgChanged() {
    if (this.S.v === "lobby") this.pub({ cfg: this.cfgNow() });
  }
  setAvatar(u: string, idx: number) {
    if (this.roster.setAvatar(u, idx)) this.pub({});
  }
  canStart() {
    const n = this.cfg.cats.length;
    return this.present().length >= MIN_PLAYERS && n >= MIN_CATS && n <= MAX_CATS;
  }

  /* ---- jogo ---- */
  startGame() {
    if (this.present().length < MIN_PLAYERS) return this.toast("Precisa de pelo menos " + MIN_PLAYERS + " jogadores.");
    if (this.cfg.cats.length < MIN_CATS) return this.toast("Escolha pelo menos " + MIN_CATS + " categorias.");
    this.clearTimers();
    this.sc = {};
    this.rd = 0;
    this.letters = [];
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
    if (!this.letters.length) this.letters = shuffle(LETTERS);
    const L = this.letters.pop() as string;
    this.inr = {};
    this.rp = {};
    this.drafts = {};
    this.fins = {};
    pr.forEach((u) => (this.inr[u] = 1));
    this.pub({
      v: "play", rd: this.rd, L, cats: this.S.cfg.cats.slice(), tl: this.S.cfg.tm, stp: "", sl: 0, col: false,
      ans: {}, ct: {}, k: this.S.k + 1, lm: "Rodada " + this.rd + ": letra " + L + "!",
    });
    this.endAt = Date.now() + this.S.cfg.tm * 1000;
    this.t1 = window.setInterval(() => {
      if (this.S.v !== "play" || this.S.col) {
        clearInterval(this.t1);
        return;
      }
      const left = Math.max(0, Math.ceil((this.endAt - Date.now()) / 1000));
      if (left <= 0) {
        this.collect("O tempo acabou!");
        return;
      }
      if (left !== this.S.tl) this.pub({ tl: left });
    }, 250);
  }

  /** Respostas que chegam dos jogadores (rascunhos durante a rodada, finais na coleta). */
  onAns(p: AnsMsg | null) {
    const s = this.S;
    if (!p || !p.u || p.rd !== s.rd || (s.v !== "play")) return;
    const u = String(p.u);
    if (!this.inr[u]) return;
    const before = this.drafts[u] && filled(this.drafts[u]);
    this.drafts[u] = cleanAns(p.a, s.cats.length);
    if (p.fin) this.fins[u] = 1;
    if (s.col && this.present().filter((x) => this.inr[x]).every((x) => this.fins[x])) return this.toReview();
    if (!!before !== filled(this.drafts[u])) this.pub({});
  }

  doStop(u: string, a: unknown) {
    const s = this.S;
    if (s.v !== "play" || s.stp || s.col || !this.inr[u]) return;
    const ans = cleanAns(a, s.cats.length);
    if (!filled(ans)) return;
    this.drafts[u] = ans;
    this.pub({ stp: u, sl: STOP_SECONDS, k: s.k + 1, lm: this.name(u) + " apertou STOP!" });
    this.stopAt = Date.now() + STOP_SECONDS * 1000;
    clearInterval(this.t2);
    this.t2 = window.setInterval(() => {
      if (this.S.v !== "play" || this.S.col) {
        clearInterval(this.t2);
        return;
      }
      const left = Math.max(0, Math.ceil((this.stopAt - Date.now()) / 1000));
      if (left <= 0) {
        this.collect("STOP! Tempo esgotado.");
        return;
      }
      if (left !== this.S.sl) this.pub({ sl: left });
    }, 250);
  }

  /** Anfitrião: para a rodada agora. */
  stopNow() {
    if (this.S.v === "play" && !this.S.col) this.collect("Rodada encerrada pelo anfitrião.");
  }

  private collect(msg: string) {
    clearInterval(this.t1);
    clearInterval(this.t2);
    this.pub({ col: true, tl: 0, sl: 0, k: this.S.k + 1, lm: msg });
    clearTimeout(this.t3);
    this.t3 = window.setTimeout(() => this.toReview(), 2500);
  }

  private toReview() {
    clearTimeout(this.t3);
    if (this.S.v !== "play") return;
    const ans: Record<string, string[]> = {};
    Object.keys(this.inr).forEach((u) => (ans[u] = this.drafts[u] || cleanAns([], this.S.cats.length)));
    this.pub({ v: "review", col: false, ans, ct: {}, k: this.S.k + 1, lm: "Confiram as respostas e contestem o que parecer errado." });
  }

  /** Contesta (ou tira a contestação de) uma resposta. */
  doContest(u: string, key: string) {
    const s = this.S;
    if (s.v !== "review" || !this.inr[u]) return;
    const [ci, au] = key.split("|");
    const i = Number(ci);
    if (!(i >= 0 && i < s.cats.length) || !this.inr[au] || au === u) return;
    if (!norm((s.ans[au] && s.ans[au][i]) || "")) return;
    const cur = (s.ct[key] || []).slice();
    const at = cur.indexOf(u);
    if (at >= 0) cur.splice(at, 1);
    else cur.push(u);
    this.pub({ ct: { ...s.ct, [key]: cur } });
  }

  /** Anfitrião: encerra a conferência e soma os pontos. */
  finishReview() {
    const s = this.S;
    if (s.v !== "review") return;
    const players = Object.keys(this.inr);
    const { pts } = scoreRound({ players, cats: s.cats, letter: s.L, ans: s.ans, ct: s.ct, stp: s.stp });
    players.forEach((u) => {
      this.rp[u] = pts[u] || 0;
      this.sc[u] = (this.sc[u] || 0) + this.rp[u];
    });
    this.pub({ v: "round", k: s.k + 1, lm: "" });
  }

  finishNow() {
    this.clearTimers();
    this.pub({ v: "end", k: this.S.k + 1, lm: "", col: false });
  }
  playAgain() {
    this.clearTimers();
    this.sc = {};
    this.rp = {};
    this.inr = {};
    this.rd = 0;
    this.pub({ v: "lobby", rd: 0, stp: "", sl: 0, col: false, ans: {}, ct: {}, k: this.S.k + 1, lm: "" });
  }

  handleRemote(a: { t?: string; k?: number; x?: string; u?: string; z?: string; a?: unknown } | null) {
    if (!a || typeof a !== "object" || !a.x) return;
    if (this.seen[a.x]) return;
    this.seen[a.x] = 1;
    const u = String(a.u || "");
    if (a.t === "ct") {
      if (a.k === this.S.k || this.S.v === "review") this.doContest(u, String(a.z || ""));
    } else if (a.k !== this.S.k) return;
    else if (a.t === "stop") this.doStop(u, a.a);
  }
}

export { cellKey };
