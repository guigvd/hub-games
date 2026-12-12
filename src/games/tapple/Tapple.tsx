import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Avatar, MAXP } from "../../shared/avatars";
import { Room } from "../../shared/room";
import { store, UID } from "../../shared/storage";
import { AvatarPanel, CodeBox, PlayersPanel, Toast, TopBar } from "../../shared/ui";
import { plural } from "../../shared/util";
import { MIN_POOL } from "./categories";
import { MIN_PLAYERS, poolFor, TappleEngine, TIMES, type Cfg, type KindSel, type Mode, type TpPlayer, type TpState } from "./engine";
import "../../shared/game.css";
import "./tapple.css";

const MYC = parseInt(UID.slice(0, 2), 36) % MAXP;

function loadCustom(): string[] {
  const c = store.get<string[]>("tapple.custom", []);
  return Array.isArray(c) ? c.filter((x) => typeof x === "string").slice(0, 12) : [];
}
function loadCfg(custom: string[]): Cfg {
  const s = store.get<Partial<Cfg>>("tapple.cfg", {});
  return {
    mode: s.mode === "pts" ? "pts" : "elim",
    tm: TIMES.includes(Number(s.tm)) ? Number(s.tm) : 12,
    kind: s.kind === "w" || s.kind === "f" ? s.kind : "all",
    abc: s.abc === "all" ? "all" : "easy",
    custom,
  };
}
const xid = () => Date.now() + "-" + Math.random().toString(36).slice(2, 7);

export default function Tapple() {
  const [screen, setScreen] = useState<"home" | "game">("home");
  const [name, setName] = useState<string>(() => store.get("name", ""));
  const [av, setAv] = useState<number>(() => {
    const v = store.get<number>("av", -1);
    return v >= 0 && v < MAXP ? v : -1;
  });
  const [custom, setCustom] = useState<string[]>(loadCustom);
  const [cfg, setCfgState] = useState<Cfg>(() => loadCfg(loadCustom()));
  const [codeIn, setCodeIn] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [askEnd, setAskEnd] = useState(false);

  const refs = useRef({ name, av });
  refs.current = { name, av };
  const nick = () => (refs.current.name || "").trim().slice(0, 14) || "Jogador";

  const room = useRef<Room<TpState>>(null as unknown as Room<TpState>);
  if (!room.current) room.current = new Room<TpState>(UID, () => ({ n: nick(), c: MYC, av: refs.current.av }));
  const r = room.current;
  useSyncExternalStore(r.subscribe, r.snapshot);

  const engine = useRef<TappleEngine | null>(null);
  const lock = useRef(0);
  const toastT = useRef<number | undefined>(undefined);
  const toast = (m: string) => {
    setToastMsg(m);
    clearTimeout(toastT.current);
    toastT.current = window.setTimeout(() => setToastMsg(""), 2600);
  };

  useEffect(() => {
    const m = /^#sala-([A-Za-z0-9]{4})$/.exec(location.hash || "");
    if (m) setCodeIn(m[1].toUpperCase());
    return () => {
      engine.current?.dispose();
      void r.leave();
    };
  }, [r]);

  const st = r.st;

  const setCfg = (patch: Partial<Cfg>) => {
    const n = { ...cfg, ...patch };
    setCfgState(n);
    store.set("tapple.cfg", { mode: n.mode, tm: n.tm, kind: n.kind, abc: n.abc });
    const e = engine.current;
    if (e) {
      e.cfg = n;
      e.cfgChanged();
    }
  };
  const setHash = (h: string) => {
    try {
      history.replaceState(null, "", location.pathname + (h ? "#" + h : ""));
    } catch {
      /* ignora */
    }
  };

  const createRoom = async () => {
    setErr("");
    setBusy("Criando a sala…");
    const e = await r.create(() => {
      const eng = new TappleEngine(r, () => ({ n: nick(), c: MYC, av: refs.current.av }), cfg);
      eng.toast = toast;
      engine.current = eng;
      eng.init();
    });
    setBusy("");
    if (e) return setErr(e);
    setScreen("game");
    setHash("sala-" + r.code);
  };
  const joinRoom = async () => {
    setErr("");
    setBusy("Entrando na sala…");
    const e = await r.join(codeIn, (s) => {
      const pl = s.pl || [];
      const mine = pl.some((p) => p.u === UID);
      return !mine && pl.filter((p) => p.o).length >= MAXP ? "Sala cheia: o máximo é " + MAXP + " jogadores." : "";
    });
    setBusy("");
    if (e) return setErr(e);
    setScreen("game");
    setHash("sala-" + r.code);
  };
  const leave = async () => {
    engine.current?.dispose();
    engine.current = null;
    await r.leave();
    setHash("");
    setScreen("home");
    setAskEnd(false);
    setConfirmLeave(false);
    setErr("");
  };

  const pickAvatar = (i: number) => {
    setAv(i);
    store.set("av", i);
    refs.current.av = i;
    if (r.host && engine.current) engine.current.setAvatar(UID, i);
    else r.send("av", { u: UID, av: i });
  };

  const pick = (L: string) => {
    if (lock.current > Date.now() || !st) return;
    lock.current = Date.now() + 300;
    if (r.host && engine.current) engine.current.pick(UID, L);
    else r.send("act", { t: "pick", k: st.k, x: xid(), u: UID, L });
  };
  const contest = () => {
    if (!st) return;
    if (r.host && engine.current) engine.current.doContest(UID, st.mv);
    else r.send("act", { t: "ct", m: st.mv, x: xid(), u: UID });
  };

  if (screen === "home") {
    return (
      <div className="wrap">
        <div className="top">
          <Link className="btn sm ghost" to="/">Todos os jogos</Link>
        </div>
        <section className="hero">
          <h1>Tapple</h1>
          <p className="lead">Uma categoria, 26 letras que somem: diga uma palavra antes que o tempo acabe.</p>
        </section>
        <div className="panel">
          <div><label htmlFor="nm">Seu apelido</label></div>
          <input type="text" id="nm" maxLength={14} autoComplete="nickname" placeholder="Como os amigos te chamam?" value={name}
            onChange={(e) => { setName(e.target.value); store.set("name", e.target.value); }} />
          <button className="btn" onClick={createRoom} disabled={!!busy}>Criar sala</button>
          <div className="join">
            <input type="text" id="cd" className="code-in" maxLength={4} autoCapitalize="characters" autoComplete="off" aria-label="Código da sala"
              placeholder="CÓDIGO" value={codeIn}
              onChange={(e) => setCodeIn(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
              onKeyDown={(e) => e.key === "Enter" && joinRoom()} />
            <button className="btn ghost" onClick={joinRoom} disabled={!!busy}>Entrar</button>
          </div>
          {busy ? <p className="muted" role="status">{busy}</p> : null}
          {err ? <p className="err" role="alert">{err}</p> : null}
        </div>
        <details className="how">
          <summary>Como funciona</summary>
          <ol>
            <li>De 2 a 10 jogadores, cada um no seu celular. A cada rodada sai uma categoria, de palavras ("coisas de escola") ou de frases ("frases que toda mãe fala").</li>
            <li>Na sua vez, diga em voz alta uma palavra (ou frase) da categoria e toque na letra com que ela começa. A letra some para todo mundo.</li>
            <li>Você tem poucos segundos. Sem tempo, você perde.</li>
            <li>Se achar que a resposta do colega estava errada, toque em Contestar. Com mais da metade contestando, ele perde.</li>
            <li>O anfitrião escolhe: quem perde sai da rodada (o último a ficar ganha 1 ponto) ou só perde 1 ponto e segue jogando.</li>
            <li>Se as letras acabarem (o anfitrião escolhe 20 sem as difíceis, ou as 26), todos que ainda estão na rodada ganham 1 ponto (no modo "sai").</li>
          </ol>
        </details>
        <Toast msg={toastMsg} />
      </div>
    );
  }

  const host = r.host;
  return (
    <div className="wrap">
      <TopBar r={r} confirmLeave={confirmLeave} setConfirmLeave={setConfirmLeave} onLeave={leave} />
      {!st ? (
        <div className="panel center"><p className="muted">Conectando à sala…</p></div>
      ) : st.v === "lobby" ? (
        <Lobby st={st} host={host} code={r.code} cfg={cfg} custom={custom}
          onCustom={(c) => { setCustom(c); store.set("tapple.custom", c); setCfg({ custom: c }); }}
          onCfg={setCfg} onAvatar={pickAvatar} onGo={() => engine.current?.startGame()} toast={toast} />
      ) : st.v === "play" ? (
        <Play st={st} host={host} onPick={pick} onContest={contest} engine={engine.current} askEnd={askEnd} setAskEnd={setAskEnd} />
      ) : st.v === "round" ? (
        <RoundEnd st={st} host={host} engine={engine.current} askEnd={askEnd} setAskEnd={setAskEnd} />
      ) : (
        <End st={st} host={host} engine={engine.current} onLeave={leave} />
      )}
      <Toast msg={toastMsg} />
    </div>
  );
}

/* ---------- partes ---------- */

const KINDS: { v: KindSel; t: string }[] = [
  { v: "all", t: "Mistas" },
  { v: "w", t: "Só palavras" },
  { v: "f", t: "Só frases" },
];

function Lobby(p: { st: TpState; host: boolean; code: string; cfg: Cfg; custom: string[]; onCustom: (c: string[]) => void; onCfg: (c: Partial<Cfg>) => void; onAvatar: (i: number) => void; onGo: () => void; toast: (m: string) => void }) {
  const { st, host, cfg } = p;
  const [word, setWord] = useState("");
  const pl = st.pl || [];
  const n = pl.filter((x) => x.o).length;
  const can = host && n >= MIN_PLAYERS && poolFor(cfg).length >= MIN_POOL;
  const addCustom = () => {
    const c = word.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!c) return;
    if (p.custom.some((x) => x.toLowerCase() === c.toLowerCase())) return setWord("");
    if (p.custom.length >= 12) return p.toast("Limite de 12 categorias próprias.");
    p.onCustom([...p.custom, c]);
    setWord("");
  };
  const modeName = (m: Mode) => (m === "elim" ? "Quem perde sai da rodada" : "Quem perde só perde 1 ponto");
  const sc = st.cfg;
  return (
    <>
      <CodeBox code={p.code} host={host} toast={p.toast} />
      <div className="grid2">
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <PlayersPanel pl={pl} uid={UID} hu={st.hu} />
          <AvatarPanel pl={pl} uid={UID} onPick={p.onAvatar} />
        </div>
        {host ? (
          <div className="panel">
            <h3>Quando alguém perder</h3>
            <div className="modebox">
              {(["elim", "pts"] as Mode[]).map((m) => (
                <button key={m} className={"chip" + (cfg.mode === m ? " on" : "")} aria-pressed={cfg.mode === m} onClick={() => p.onCfg({ mode: m })}>{modeName(m)}</button>
              ))}
            </div>
            <p className="muted">{cfg.mode === "elim" ? "O último que sobra ganha 1 ponto. Se as letras acabarem, todos que sobraram ganham." : "A rodada só acaba quando as letras acabam (ou você encerra)."}</p>
            <h3>Tempo por vez</h3>
            <div className="seg">
              {TIMES.map((v) => (
                <button key={v} className={"chip" + (cfg.tm === v ? " on" : "")} aria-pressed={cfg.tm === v} onClick={() => p.onCfg({ tm: v })}>{v} s</button>
              ))}
            </div>
            <h3>Letras</h3>
            <div className="seg">
              <button className={"chip" + (cfg.abc === "easy" ? " on" : "")} aria-pressed={cfg.abc === "easy"} onClick={() => p.onCfg({ abc: "easy" })}>Sem as difíceis (20)</button>
              <button className={"chip" + (cfg.abc === "all" ? " on" : "")} aria-pressed={cfg.abc === "all"} onClick={() => p.onCfg({ abc: "all" })}>Todas (26)</button>
            </div>
            {cfg.abc === "easy" ? <p className="muted">Fora: K, Q, W, X, Y e Z.</p> : null}
            <h3>Categorias</h3>
            <div className="seg">
              {KINDS.map((k) => (
                <button key={k.v} className={"chip" + (cfg.kind === k.v ? " on" : "")} aria-pressed={cfg.kind === k.v} onClick={() => p.onCfg({ kind: k.v })}>{k.t}</button>
              ))}
            </div>
            <div className="join">
              <input type="text" maxLength={40} autoComplete="off" placeholder="Sua própria categoria" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCustom()} />
              <button className="btn ghost" onClick={addCustom}>Adicionar</button>
            </div>
            {p.custom.length ? (
              <div className="chips">
                {p.custom.map((c) => (
                  <button key={c} className="chip on" aria-label={"Remover " + c} onClick={() => p.onCustom(p.custom.filter((x) => x !== c))}>{c} ✕</button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="panel">
            <h3>Configuração da partida</h3>
            <p><b>Quem perde:</b> {sc ? modeName(sc.mode).toLowerCase() : ""}</p>
            <p><b>Tempo por vez:</b> {sc?.tm} s</p>
            <p><b>Letras:</b> {sc?.abc === "all" ? "todas (26)" : "sem K, Q, W, X, Y e Z (20)"}</p>
            <p><b>Categorias:</b> {sc ? KINDS.find((k) => k.v === sc.kind)?.t.toLowerCase() : ""}{sc && sc.custom.length ? " + " + sc.custom.length + " do anfitrião" : ""}</p>
          </div>
        )}
      </div>
      {host ? (
        <>
          <button className="btn xl" disabled={!can} onClick={p.onGo}>Começar o jogo</button>
          {!can ? <p className="muted center">Falta gente: são necessários {MIN_PLAYERS} jogadores.</p> : null}
        </>
      ) : (
        <div className="panel center"><p className="muted">Aguardando o anfitrião começar o jogo…</p></div>
      )}
    </>
  );
}

function HostBar({ host, askEnd, setAskEnd, engine, round }: { host: boolean; askEnd: boolean; setAskEnd: (b: boolean) => void; engine: TappleEngine | null; round: boolean }) {
  if (!host) return null;
  if (askEnd)
    return (
      <div className="panel">
        <p><b>Encerrar a partida e mostrar o placar final?</b></p>
        <div className="acts one">
          <button className="btn" onClick={() => { setAskEnd(false); engine?.finishNow(); }}>Sim, finalizar</button>
          <button className="btn ghost" onClick={() => setAskEnd(false)}>Continuar</button>
        </div>
      </div>
    );
  return (
    <div className="row hostrow">
      {!round ? <button className="btn ghost sm" onClick={() => engine?.stopNow()}>Encerrar rodada</button> : null}
      <button className="btn ghost sm" onClick={() => setAskEnd(true)}>Finalizar partida</button>
    </div>
  );
}

function Strip({ pl, turn, mode }: { pl: TpPlayer[]; turn: string; mode: Mode }) {
  return (
    <div className="tplist">
      {pl.filter((x) => x.r).map((x) => (
        <div key={x.u} className={"tpp" + (x.u === turn ? " turn" : "") + (mode === "elim" && !x.i ? " out" : "")}>
          <span className="mini"><Avatar i={x.a} /></span>
          <span className="nm">{x.n}</span>
          <small>{mode === "elim" && !x.i ? "fora" : x.s + " " + plural(Math.abs(x.s), "pt", "pts")}</small>
        </div>
      ))}
    </div>
  );
}

function Play({ st, host, onPick, onContest, engine, askEnd, setAskEnd }: { st: TpState; host: boolean; onPick: (L: string) => void; onContest: () => void; engine: TappleEngine | null; askEnd: boolean; setAskEnd: (b: boolean) => void }) {
  const me = st.pl.find((x) => x.u === UID);
  const inRound = !!me && me.r === 1;
  const mine = st.turn === UID;
  const turnP = st.pl.find((x) => x.u === st.turn);
  const lastP = st.pl.find((x) => x.u === st.lu);
  const others = st.pl.filter((x) => x.r && x.o && x.u !== st.lu).length;
  const need = Math.floor(others / 2) + 1;
  const iContested = st.ct.includes(UID);
  return (
    <>
      {st.lm ? <div className="banner ok" role="status">{st.lm}</div> : null}
      <div className="panel tpcat">
        <span className="tag">{st.ck === "f" ? "Diga uma frase" : "Diga uma palavra"}</span>
        <h2>{st.cat}</h2>
        {st.ck === "f" ? <small className="muted">A frase precisa começar com a letra que você tocar.</small> : null}
      </div>
      <div className="panel">
        <div className="tpturn">
          <div className={"tpclock" + (st.tl <= 3 ? " low" : "")} aria-label="Tempo restante">{st.tl}</div>
          <div className="who">
            <small className="muted">VEZ DE</small>
            <h3>{mine ? "Você!" : turnP?.n || "…"}</h3>
          </div>
        </div>
      </div>
      <div className="panel">
        <div className={"letters" + (mine ? "" : " wait")}>
          {st.lt.split("").map((L) => {
            const used = st.used.includes(L);
            return (
              <button key={L} className={used ? "used" : ""} disabled={used || !mine} aria-label={"Letra " + L} onClick={() => onPick(L)}>{L}</button>
            );
          })}
        </div>
        {mine ? <p className="muted center">Diga a {st.ck === "f" ? "frase" : "palavra"} em voz alta e toque na letra.</p> : null}
        {!inRound ? <p className="muted center">A rodada já começou. Você joga na próxima.</p> : null}
        {inRound && me && !me.i && st.cfg.mode === "elim" ? <p className="muted center">Você está fora desta rodada, mas pode contestar.</p> : null}
      </div>
      {st.lu && lastP ? (
        <div className="panel lastmv">
          <span>Última: <b>{lastP.n}</b> com a letra <b>{st.ll}</b></span>
          {inRound && st.lu !== UID ? (
            <button className={"btn sm " + (iContested ? "" : "ghost")} onClick={onContest}>
              {iContested ? "Contestado" : "Contestar"}{st.ct.length ? " " + st.ct.length + "/" + need : ""}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="panel"><Strip pl={st.pl} turn={st.turn} mode={st.cfg.mode} /></div>
      <HostBar host={host} askEnd={askEnd} setAskEnd={setAskEnd} engine={engine} round={false} />
    </>
  );
}

function RoundEnd({ st, host, engine, askEnd, setAskEnd }: { st: TpState; host: boolean; engine: TappleEngine | null; askEnd: boolean; setAskEnd: (b: boolean) => void }) {
  const pl = [...st.pl].filter((x) => x.r).sort((a, b) => b.s - a.s);
  return (
    <>
      <div className="panel">
        <h3>Fim da rodada {st.rd}</h3>
        <p><b>{st.cat}</b></p>
        <p>{st.res}</p>
        <ol className="rank">
          {pl.map((x, i) => (
            <li key={x.u}>
              <span className="pos">{i + 1}</span>
              <span className="mini"><Avatar i={x.a} /></span>
              <span className="nm">{x.n}</span>
              <span className="sc">{x.s}</span>
            </li>
          ))}
        </ol>
      </div>
      {host ? <button className="btn xl" onClick={() => engine?.startRound()}>Próxima rodada</button> : <p className="muted center">Aguardando o anfitrião começar a próxima rodada…</p>}
      <HostBar host={host} askEnd={askEnd} setAskEnd={setAskEnd} engine={engine} round />
    </>
  );
}

function End({ st, host, engine, onLeave }: { st: TpState; host: boolean; engine: TappleEngine | null; onLeave: () => void }) {
  const pl = [...(st.pl || [])].sort((a, b) => b.s - a.s);
  const top = pl.length ? pl[0].s : 0;
  let pos = 0;
  let prev: number | null = null;
  const rows = pl.map((p, i) => {
    if (p.s !== prev) {
      pos = i + 1;
      prev = p.s;
    }
    return { p, pos };
  });
  const winners = pl.filter((p) => p.s === top).map((p) => p.n);
  const title = winners.length > 1 ? "Empate: " + winners.join(", ") : (winners[0] || "") + " venceu!";
  return (
    <>
      <div className="panel">
        <h3>Resultado final</h3>
        <h2>{title}</h2>
        <ol className="rank">
          {rows.map(({ p, pos: ps }) => (
            <li key={p.u} className={p.s === top ? "win" : ""}>
              <span className="pos">{ps}</span>
              <span className="mini"><Avatar i={p.a} /></span>
              <span className="nm">{p.n}</span>
              <span className="sc">{p.s}</span>
            </li>
          ))}
        </ol>
      </div>
      {host ? <button className="btn xl" onClick={() => engine?.playAgain()}>Jogar de novo</button> : <p className="muted center">Aguardando o anfitrião começar outra partida…</p>}
      <button className="btn ghost" onClick={onLeave}>Sair da sala</button>
    </>
  );
}
