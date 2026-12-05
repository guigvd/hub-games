import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { MAXP } from "./avatars";
import { genCode, sleep } from "./util";

/* Chave pública (publishable): pode ficar no código. Nunca coloque a chave secret ou service_role aqui. */
const SB_URL = "https://nlriwldrxmsnbbzicpqy.supabase.co";
const SB_KEY = "sb_publishable_20JPFitCyk8ZDuXJ6vtODQ_FutAnIBY";

let sb: SupabaseClient | null = null;
function getSb(): SupabaseClient {
  /* gancho para testes automáticos (não existe em produção) */
  const mock = (window as unknown as { __SB_MOCK__?: SupabaseClient }).__SB_MOCK__;
  if (mock) return mock;
  if (!sb) {
    sb = createClient(SB_URL, SB_KEY, {
      realtime: { params: { eventsPerSecond: 20 } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return sb;
}

export type Peer = { u: string; n: string; c: number; role: string; av: number };
export type Meta = { n: string; c: number; av: number };

/**
 * Sala em tempo real (Supabase Realtime), reaproveitável por qualquer jogo.
 * O navegador do anfitrião guarda o estado e envia ("st") para todos; os convidados mandam ações ("act").
 */
export class Room<S = unknown> {
  code = "";
  host = false;
  peers: Peer[] = [];
  st: S | null = null;
  conn = true;
  hostGone = false;
  hostSeen = false;
  lastSt = 0;
  onPeers: (() => void) | null = null;
  /** Anfitrião: alguém pediu o estado (entrou agora). */
  onHello: (() => void) | null = null;
  /** Anfitrião: a cada batida (4 s), útil para reenviar mensagens privadas. */
  onBeat: (() => void) | null = null;

  private ch: RealtimeChannel | null = null;
  private ver = 0;
  private ls = new Set<() => void>();
  private handlers: Record<string, (p: any) => void> = {};
  private allHandlers: Record<string, (p: any) => void> = {};
  private hb: number | undefined;
  private gt: number | undefined;
  private connT: number | undefined;

  constructor(
    readonly uid: string,
    private meta: () => Meta,
  ) {}

  /* ---- ligação com o React (useSyncExternalStore) ---- */
  subscribe = (f: () => void) => {
    this.ls.add(f);
    return () => {
      this.ls.delete(f);
    };
  };
  snapshot = () => this.ver;
  private emit() {
    this.ver++;
    this.ls.forEach((f) => f());
  }

  /** Recebe eventos extras dos convidados (ex.: "act", "av", "aw"). */
  on(ev: string, fn: (p: any) => void) {
    this.handlers[ev] = fn;
  }
  /** Recebe mensagens enviadas pelo anfitrião a todos (ex.: "pv", mensagens privadas). */
  listen(ev: string, fn: (p: any) => void) {
    this.allHandlers[ev] = fn;
  }
  send(ev: string, payload: unknown) {
    try {
      void this.ch?.send({ type: "broadcast", event: ev, payload });
    } catch {
      /* ignora */
    }
  }
  /** Anfitrião: guarda e envia o estado para todos. */
  publish(s: S) {
    this.st = JSON.parse(JSON.stringify(s)) as S;
    this.send("st", this.st);
    this.emit();
  }

  private readPeers(ch: RealtimeChannel): Peer[] {
    const out: Peer[] = [];
    let st: Record<string, any[]> = {};
    try {
      st = ch.presenceState() as Record<string, any[]>;
    } catch {
      /* ignora */
    }
    Object.keys(st).forEach((k) => {
      const m = st[k] && st[k][0];
      if (m && m.u) {
        out.push({
          u: String(m.u),
          n: String(m.n || "Jogador").slice(0, 14),
          c: m.c | 0,
          role: m.role || "",
          av: m.av >= 0 && m.av < MAXP ? m.av | 0 : -1,
        });
      }
    });
    return out;
  }

  private setConn(c: boolean) {
    clearTimeout(this.connT);
    if (c) {
      if (!this.conn) {
        this.conn = true;
        if (!this.host) this.send("hello", { u: this.uid });
        this.emit();
      }
    } else {
      this.connT = window.setTimeout(() => {
        this.conn = false;
        this.emit();
      }, 2000);
    }
  }

  private onSync(ch: RealtimeChannel) {
    if (ch !== this.ch) return;
    this.peers = this.readPeers(ch);
    if (this.host) {
      this.onPeers?.();
      this.emit();
      return;
    }
    if (this.hostSeen) {
      const hasHost = this.peers.some((p) => p.role === "host");
      if (hasHost) {
        clearTimeout(this.gt);
        this.gt = undefined;
      } else if (this.gt === undefined && !this.hostGone) {
        this.gt = window.setTimeout(() => {
          this.gt = undefined;
          this.hostGone = true;
          this.emit();
        }, 4500);
      }
    }
    this.emit();
  }

  private open(code: string, role: string): Promise<RealtimeChannel> {
    return new Promise((resolve, reject) => {
      const ch = getSb().channel("qs-" + code.toLowerCase(), {
        config: { broadcast: { self: false }, presence: { key: this.uid } },
      });
      this.ch = ch;
      ch.on("broadcast", { event: "st" }, (m) => {
        if (ch !== this.ch || this.host || !m.payload || typeof m.payload !== "object") return;
        this.st = m.payload as S;
        this.hostSeen = true;
        this.lastSt = Date.now();
        if (this.hostGone) {
          this.hostGone = false;
          clearTimeout(this.gt);
          this.gt = undefined;
        }
        this.emit();
      });
      ch.on("broadcast", { event: "hello" }, () => {
        if (ch === this.ch && this.host) {
          if (this.st) this.send("st", this.st);
          this.onHello?.();
        }
      });
      ch.on("broadcast", { event: "pv" }, (m) => {
        if (ch === this.ch && !this.host) this.allHandlers.pv?.(m.payload);
      });
      for (const ev of ["act", "aw", "av", "ans"]) {
        ch.on("broadcast", { event: ev }, (m) => {
          if (ch === this.ch && this.host) this.handlers[ev]?.(m.payload);
        });
      }
      ch.on("presence", { event: "sync" }, () => this.onSync(ch));
      let done = false;
      const to = window.setTimeout(() => {
        if (!done) {
          done = true;
          reject({ code: "TIMED_OUT" });
        }
      }, 9000);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          const mt = this.meta();
          Promise.resolve(ch.track({ u: this.uid, n: mt.n, c: mt.c, role, av: mt.av })).then(
            () => {
              if (!done) {
                done = true;
                clearTimeout(to);
                resolve(ch);
              }
              this.setConn(true);
            },
            () => {
              if (!done) {
                done = true;
                clearTimeout(to);
                reject({ code: "TRACK" });
              }
            },
          );
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (!done) {
            done = true;
            clearTimeout(to);
            reject({ code: status });
          } else this.setConn(false);
        }
      });
    });
  }

  private async drop() {
    const ch = this.ch;
    this.ch = null;
    if (ch) {
      try {
        await getSb().removeChannel(ch);
      } catch {
        /* ignora */
      }
    }
  }

  private joinErr(e: any) {
    return e && e.code === "TIMED_OUT"
      ? "A conexão demorou demais. Confira a internet e tente de novo."
      : "Não foi possível conectar à sala. Tente de novo.";
  }

  private beats() {
    clearInterval(this.hb);
    this.hb = window.setInterval(() => {
      if (this.host) {
        if (this.st) this.send("st", this.st);
        this.onBeat?.();
      } else if (this.hostSeen && !this.hostGone && Date.now() - this.lastSt > 14000) {
        this.hostGone = true;
        this.emit();
      }
    }, 4000);
  }

  /** Cria a sala. Devolve uma mensagem de erro, ou "" se deu certo. */
  async create(initHost: () => void): Promise<string> {
    this.st = null;
    for (let i = 0; i < 4; i++) {
      const code = genCode();
      let ch: RealtimeChannel;
      try {
        ch = await this.open(code, "host");
      } catch (e) {
        await this.drop();
        return this.joinErr(e);
      }
      await sleep(900);
      const other = this.readPeers(ch).filter((p) => p.role === "host" && p.u !== this.uid).length;
      if (other) {
        await this.drop();
        continue;
      }
      this.code = code;
      this.host = true;
      this.peers = this.readPeers(ch);
      this.hostSeen = true;
      this.lastSt = Date.now();
      this.hostGone = false;
      this.conn = true;
      this.beats();
      initHost();
      this.emit();
      return "";
    }
    return "Não consegui criar a sala. Tente de novo.";
  }

  /** Entra numa sala. `check` pode recusar a entrada (ex.: sala cheia) devolvendo uma mensagem. */
  async join(rawCode: string, check: (st: S) => string): Promise<string> {
    const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 4) return "Digite o código de 4 caracteres.";
    this.st = null;
    this.hostSeen = false;
    let ch: RealtimeChannel;
    try {
      ch = await this.open(code, "");
    } catch (e) {
      await this.drop();
      return this.joinErr(e);
    }
    const t0 = Date.now();
    while (Date.now() - t0 < 5500 && !this.st) {
      this.send("hello", { u: this.uid });
      await sleep(700);
    }
    if (!this.st || ch !== this.ch) {
      await this.drop();
      return "Sala não encontrada. Confira o código.";
    }
    const bad = check(this.st);
    if (bad) {
      await this.drop();
      this.st = null;
      return bad;
    }
    this.code = code;
    this.host = false;
    this.peers = this.readPeers(ch);
    this.hostSeen = true;
    this.lastSt = Date.now();
    this.hostGone = false;
    this.conn = true;
    this.beats();
    this.emit();
    return "";
  }

  async leave() {
    clearTimeout(this.connT);
    clearTimeout(this.gt);
    this.gt = undefined;
    clearInterval(this.hb);
    await this.drop();
    this.code = "";
    this.host = false;
    this.peers = [];
    this.st = null;
    this.conn = true;
    this.hostGone = false;
    this.hostSeen = false;
    this.onPeers = null;
    this.onHello = null;
    this.onBeat = null;
    this.emit();
  }
}
