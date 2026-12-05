import { MAXP } from "./avatars";
import type { Meta, Room } from "./room";

/**
 * Lista de jogadores da sala: ordem de entrada, nomes e avatares (sem repetir).
 * Roda no navegador do anfitrião.
 */
export class Roster {
  order: string[] = [];
  known: Record<string, { n: string; c: number }> = {};
  av: Record<string, number> = {};
  pref: Record<string, number> = {};

  constructor(
    private room: Room<any>,
    private getMe: () => Meta,
  ) {}

  /** Quem está na sala agora (no máximo MAXP), na ordem de entrada. */
  now() {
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
  present() {
    return this.now().map((p) => p.u);
  }
  name(u: string) {
    return this.known[u] ? this.known[u].n : "alguém";
  }

  /** Jogadores para mostrar: quem está presente mais quem `keep` mandar manter. */
  build(keep: (u: string) => boolean) {
    const now = this.now();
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
    const list = this.order.filter((u) => on[u] || keep(u));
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
      o: on[u] ? 1 : 0,
    }));
  }

  /** Troca o avatar de alguém, se ninguém presente já estiver com ele. */
  setAvatar(u: string, idx: number): boolean {
    idx = idx | 0;
    if (idx < 0 || idx >= MAXP) return false;
    if (this.present().some((v) => v !== u && this.av[v] === idx)) return false;
    this.pref[u] = idx;
    return true;
  }
}
