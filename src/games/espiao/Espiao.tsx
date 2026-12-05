import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Avatar, MAXP } from "../../shared/avatars";
import { Room } from "../../shared/room";
import { store, UID } from "../../shared/storage";
import { plural } from "../../shared/util";
import { AvatarPanel, CodeBox, PlayersPanel, Toast, TopBar } from "../../shared/ui";
import { SpyEngine, maxSpies, MIN_PLAYERS, type Cfg, type Priv, type SPlayer, type SState } from "./engine";
import { LOC_THEMES } from "./locations";
import "../../shared/game.css";
import "./spy.css";

const MYC = parseInt(UID.slice(0, 2), 36) % MAXP;
const TIMES = [300, 480, 600];
const mmss = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

function loadCfg(): Cfg {
  const s = store.get<{ th?: unknown; tm?: unknown; sp?: unknown }>("spy.cfg", {});
  const th = LOC_THEMES.some((t) => t.id === s.th) ? (s.th as string) : LOC_THEMES[0].id;
  const tm = TIMES.includes(Number(s.tm)) ? Number(s.tm) : 480;
  const sp = [1, 2, 3, 4].includes(Number(s.sp)) ? Number(s.sp) : 1;
  return { th, tm, sp };
}

type Ask = "" | "ask" | "acc" | "loc" | "round" | "game";

export default function Espiao() {
  const [screen, setScreen] = useState<"home" | "game">("home");
  const [name, setName] = useState<string>(() => store.get("name", ""));
  const [av, setAv] = useState<number>(() => {
    const v = store.get<number>("av", -1);
    return v >= 0 && v < MAXP ? v : -1;
  });
  const [cfg, setCfgState] = useState<Cfg>(loadCfg);
  const [codeIn, setCodeIn] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [priv, setPriv] = useState<Priv | null>(null);
  const [panel, setPanel] = useState<Ask>("");
  const [out, setOut] = useState<string[]>([]);

  const refs = useRef({ name, av });
  refs.current = { name, av };
  const nick = () => (refs.current.name || "").trim().slice(0, 14) || "Jogador";

  const room = useRef<Room<SState>>(null as unknown as Room<SState>);
  if (!room.current) room.current = new Room<SState>(UID, () => ({ n: nick(), c: MYC, av: refs.current.av }));
  const r = room.current;
  useSyncExternalStore(r.subscribe, r.snapshot);

  const engine = useRef<SpyEngine | null>(null);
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
    r.listen("pv", (p) => {
      if (p && p.u === UID) setPriv({ rd: p.rd, s: !!p.s, l: String(p.l || "") });
    });
    return () => {
      engine.current?.dispose();
      void r.leave();
    };
  }, [r]);

  const st = r.st;
  /* a mensagem privada do anfitrião vem do motor; a dos convidados, de "pv" */
  const me: Priv | null = r.host && engine.current ? engine.current.privFor(UID) : priv && st && priv.rd === st.rd ? priv : null;

  // ao mudar de fase, fecha os painéis de escolha e zera os locais riscados
  const rdKey = st ? st.rd + ":" + st.v : "";
  const lastKey = useRef("");
  useEffect(() => {
    if (lastKey.current !== rdKey) {
      if (lastKey.current.split(":")[0] !== rdKey.split(":")[0]) setOut([]);
      setPanel((p) => (p === "round" || p === "game" ? p : ""));
      lastKey.current = rdKey;
    }
  }, [rdKey]);

  const setCfg = (patch: Partial<Cfg>) => {
    const n = { ...cfg, ...patch };
    setCfgState(n);
    store.set("spy.cfg", n);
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
      const eng = new SpyEngine(r, () => ({ n: nick(), c: MYC, av: refs.current.av }), cfg);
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
    setPanel("");
    setConfirmLeave(false);
    setErr("");
    setPriv(null);
  };

  const pickAvatar = (i: number) => {
    setAv(i);
    store.set("av", i);
    refs.current.av = i;
    if (r.host && engine.current) engine.current.setAvatar(UID, i);
    else r.send("av", { u: UID, av: i });
  };

  /** Ações do jogo: o anfitrião executa direto, os convidados mandam para o anfitrião. */
  const act = (t: "ask" | "ans" | "acc" | "loc" | "vote", z = "", y = 0) => {
    if (lock.current > Date.now()) return;
    lock.current = Date.now() + 300;
    const e = engine.current;
    if (!st) return;
    setPanel("");
    if (r.host && e) {
      if (t === "ask") e.doAsk(UID, z);
      else if (t === "ans") e.doAnswered(UID);
      else if (t === "acc") e.doAccuse(UID, z);
      else if (t === "loc") e.doGuessLoc(UID, z);
      else e.doVote(UID, y === 1);
    } else {
      r.send("act", { t, k: st.k, x: Date.now() + "-" + Math.random().toString(36).slice(2, 7), u: UID, z, y });
    }
  };

  if (screen === "home") {
    return (
      <div className="wrap">
        <div className="top">
          <Link className="btn sm ghost" to="/">Todos os jogos</Link>
        </div>
        <section className="hero">
          <h1>O Espião</h1>
          <p className="lead">Todos sabem o local, menos o espião. Descubra quem ele é antes que ele descubra o lugar.</p>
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
            <li>De 3 a 10 jogadores. Todos recebem o mesmo local, menos o espião (pode haver mais de um, e eles não se conhecem).</li>
            <li>Cada um pergunta algo a outra pessoa, que responde em voz alta. Depois quem respondeu faz a próxima pergunta.</li>
            <li>Os civis tentam descobrir quem é espião sem entregar o local. Os espiões tentam descobrir o local sem se entregar.</li>
            <li>Qualquer um pode acusar alguém, uma vez por rodada. Se a maioria concordar, a pessoa é revelada.</li>
            <li>Civis ganham descobrindo todos os espiões. Espiões ganham se o tempo acabar, se acusarem um inocente ou se um deles acertar o local.</li>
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
        <Lobby st={st} host={host} code={r.code} cfg={cfg} onCfg={setCfg} onAvatar={pickAvatar} onGo={() => engine.current?.startGame()} toast={toast} />
      ) : st.v === "round" ? (
        <RoundView st={st} host={host} panel={panel} setPanel={setPanel} engine={engine.current} />
      ) : st.v === "end" ? (
        <End st={st} host={host} engine={engine.current} onLeave={leave} />
      ) : (
        <Play st={st} me={me} host={host} panel={panel} setPanel={setPanel} act={act} out={out} setOut={setOut} engine={engine.current} />
      )}
      <Toast msg={toastMsg} />
    </div>
  );
}

/* ---------- partes ---------- */

function Lobby(p: { st: SState; host: boolean; code: string; cfg: Cfg; onCfg: (c: Partial<Cfg>) => void; onAvatar: (i: number) => void; onGo: () => void; toast: (m: string) => void }) {
  const { st, host, cfg } = p;
  const pl = st.pl || [];
  const n = pl.filter((x) => x.o).length;
  const maxS = maxSpies(n);
  const eff = Math.min(cfg.sp, maxS);
  const can = host && n >= MIN_PLAYERS;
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
            <h3>Tema dos locais</h3>
            <div className="chips">
              {LOC_THEMES.map((t) => (
                <button key={t.id} className={"chip" + (cfg.th === t.id ? " on" : "")} aria-pressed={cfg.th === t.id} onClick={() => p.onCfg({ th: t.id })}>
                  {t.name}<small>{t.locs.length}</small>
                </button>
              ))}
            </div>
            <h3>Espiões</h3>
            <div className="seg">
              {[1, 2, 3, 4].map((v) => (
                <button key={v} className={"chip" + (eff === v ? " on" : "")} aria-pressed={eff === v} disabled={v > maxS} onClick={() => p.onCfg({ sp: v })}>{v}</button>
              ))}
            </div>
            <p className="muted">Com {Math.max(n, MIN_PLAYERS)} jogadores, no máximo {maxS} {plural(maxS, "espião", "espiões")}. Limite: 1 (3-4 jogadores), 2 (5-6), 3 (7-8) e 4 (9-10).</p>
            <h3>Tempo da rodada</h3>
            <div className="seg">
              {TIMES.map((v) => (
                <button key={v} className={"chip" + (cfg.tm === v ? " on" : "")} aria-pressed={cfg.tm === v} onClick={() => p.onCfg({ tm: v })}>{v / 60} min</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="panel">
            <h3>Configuração da partida</h3>
            <p><b>Tema:</b> {st.cfg?.th}</p>
            <p><b>Espiões:</b> até {st.cfg?.sp}</p>
            <p><b>Tempo da rodada:</b> {(st.cfg?.tm || 480) / 60} minutos</p>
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

function SpyTable({ st, pickable, onPick }: { st: SState; pickable?: (p: SPlayer) => boolean; onPick?: (u: string) => void }) {
  const pl = st.pl || [];
  const half = Math.ceil(pl.length / 2);
  const seat = (p: SPlayer, top: boolean) => {
    const mine = p.u === UID;
    const turn = st.v === "play" && (st.g === p.u || st.q === p.u);
    const can = !!pickable && pickable(p);
    const info = (
      <div className="info">
        <b>{p.n}{mine ? " (você)" : ""}</b>
        <small>{p.s} {plural(p.s, "ponto", "pontos")}</small>
      </div>
    );
    const face = (
      <div className="avw">
        <div className="face"><Avatar i={p.a} /></div>
        {p.x ? <span className="spybadge">Espião</span> : null}
      </div>
    );
    const body = top ? <>{info}{face}</> : <>{face}{info}</>;
    return (
      <div key={p.u} className={"seat" + (turn ? " turn" : "") + (p.o ? "" : " off") + (mine ? " me" : "") + (p.x ? " out" : "")}>
        {can ? <button className="avbtn" style={{ border: "none", background: "none" }} onClick={() => onPick?.(p.u)}>{body}</button> : body}
      </div>
    );
  };
  return (
    <div className="room">
      <div className="seats">{pl.slice(0, half).map((p) => seat(p, true))}</div>
      <div className="table">
        <small>{st.cfg?.th}</small>
        <b>Rodada {st.rd}</b>
        <span>{st.ns} {plural(st.ns, "espião", "espiões")} no jogo</span>
      </div>
      <div className="seats">{pl.slice(half).map((p) => seat(p, false))}</div>
    </div>
  );
}

function HostBox({ host, panel, setPanel, engine, inRound }: { host: boolean; panel: Ask; setPanel: (a: Ask) => void; engine: SpyEngine | null; inRound: boolean }) {
  if (!host) return null;
  if (panel === "round")
    return (
      <div className="panel">
        <p><b>Encerrar esta rodada agora, sem vencedor?</b></p>
        <div className="acts one">
          <button className="btn" onClick={() => { setPanel(""); engine?.endRound("none", "Rodada encerrada pelo anfitrião."); }}>Sim, encerrar</button>
          <button className="btn ghost" onClick={() => setPanel("")}>Continuar</button>
        </div>
      </div>
    );
  if (panel === "game")
    return (
      <div className="panel">
        <p><b>Encerrar a partida e mostrar o placar final?</b></p>
        <div className="acts one">
          <button className="btn" onClick={() => { setPanel(""); engine?.finishNow(); }}>Sim, finalizar</button>
          <button className="btn ghost" onClick={() => setPanel("")}>Continuar</button>
        </div>
      </div>
    );
  return (
    <div className="row hostrow">
      {inRound ? null : <button className="btn ghost sm" onClick={() => setPanel("round")}>Encerrar rodada</button>}
      <button className="btn ghost sm" onClick={() => setPanel("game")}>Finalizar partida</button>
    </div>
  );
}

function Play(p: { st: SState; me: Priv | null; host: boolean; panel: Ask; setPanel: (a: Ask) => void; act: (t: "ask" | "ans" | "acc" | "loc" | "vote", z?: string, y?: number) => void; out: string[]; setOut: (o: string[]) => void; engine: SpyEngine | null }) {
  const { st, me, panel, setPanel, act } = p;
  const mine = st.pl.find((x) => x.u === UID);
  const inGame = !!mine && !!mine.i;
  const exposed = !!mine && !!mine.x;
  const active = st.pl.filter((x) => x.o && x.i && !x.x);
  const nameOf = (u: string) => st.pl.find((x) => x.u === u)?.n || "alguém";
  const isG = st.g === UID;
  const isQ = st.q === UID;
  const voting = st.v === "vote";
  const canAccuse = inGame && !exposed && !st.used.includes(UID) && !voting && active.length > 2;
  const isSpy = !!me && me.s;

  const role = !inGame ? (
    <div className="rolebox"><small>Você</small><b>Espere a próxima rodada</b><p>A rodada já começou. Você entra na próxima.</p></div>
  ) : !me ? (
    <div className="rolebox"><small>Seu papel</small><b>Carregando…</b></div>
  ) : me.s ? (
    <div className="rolebox spy"><small>Seu papel</small><b>Você é o espião</b><p>{exposed ? "Você foi descoberto." : "Descubra o local sem se entregar. Os outros espiões não se conhecem."}</p></div>
  ) : (
    <div className="rolebox civ"><small>Local</small><b>{me.l}</b><p>Você não é o espião. Descubra quem é sem entregar o local.</p></div>
  );

  let turn;
  if (voting) {
    const voters = active.filter((x) => x.u !== st.su);
    const need = Math.floor(voters.length / 2) + 1;
    const myVote = st.vt[UID];
    const canVote = inGame && !exposed && UID !== st.su && myVote === undefined;
    turn = (
      <div className="panel">
        <h3>Votação</h3>
        <p><b>{nameOf(st.ac)}</b> acusa <b>{nameOf(st.su)}</b> de ser espião.</p>
        <div className="votes">
          {voters.map((x) => (
            <span key={x.u} className={st.vt[x.u] === 1 ? "y" : st.vt[x.u] === 0 ? "n" : ""}>
              {x.n}: {st.vt[x.u] === 1 ? "sim" : st.vt[x.u] === 0 ? "não" : "…"}
            </span>
          ))}
        </div>
        <p className="muted">Precisa de {need} {plural(need, "voto", "votos")} para passar.</p>
        {UID === st.su ? <p className="note">Você está sendo acusado. Aguarde a votação.</p> : null}
        {canVote ? (
          <div className="acts">
            <button className="btn hit xl" onClick={() => act("vote", "", 1)}>É espião</button>
            <button className="btn pass xl" onClick={() => act("vote", "", 0)}>Não é</button>
          </div>
        ) : null}
      </div>
    );
  } else {
    turn = (
      <div className="panel status">
        <div className="who">
          <h3>{st.q ? "Pergunta em andamento" : "Vez de perguntar"}</h3>
          <b>{isG ? "Sua vez!" : nameOf(st.g)}</b>
          {st.q ? <span className="muted">{nameOf(st.g)} pergunta para {isQ ? "você" : nameOf(st.q)}</span> : null}
        </div>
      </div>
    );
  }

  const ctl: React.ReactNode[] = [];
  if (!voting && inGame && !exposed) {
    if (isG && !st.q) ctl.push(<button key="ask" className="btn xl" onClick={() => setPanel(panel === "ask" ? "" : "ask")}>Perguntar para…</button>);
    if (st.q && (isG || isQ)) ctl.push(<button key="ans" className="btn xl" onClick={() => act("ans")}>Respondido</button>);
    if (canAccuse) ctl.push(<button key="acc" className="btn pass xl" onClick={() => setPanel(panel === "acc" ? "" : "acc")}>Acusar alguém</button>);
    if (isSpy) ctl.push(<button key="loc" className="btn hit xl" onClick={() => setPanel(panel === "loc" ? "" : "loc")}>Adivinhar o local</button>);
  }

  const chooser = (kind: "ask" | "acc") => (
    <div className="panel">
      <h3>{kind === "ask" ? "Perguntar para quem?" : "Quem é o espião?"}</h3>
      <div className="pickrow">
        {active
          .filter((x) => x.u !== UID && (kind === "acc" || x.u !== st.pg))
          .map((x) => (
            <button key={x.u} className="avbtn" onClick={() => act(kind, x.u)}>
              <Avatar i={x.a} />
              <span>{x.n}</span>
            </button>
          ))}
      </div>
      {kind === "ask" && st.pg ? <p className="muted">Não vale perguntar de volta para {nameOf(st.pg)}.</p> : null}
      {kind === "acc" ? <p className="muted">Você só pode acusar uma vez por rodada.</p> : null}
    </div>
  );

  const toggleOut = (l: string) => p.setOut(p.out.includes(l) ? p.out.filter((x) => x !== l) : [...p.out, l]);
  const picking = panel === "loc";

  return (
    <>
      {st.lm ? <div className="banner ok" role="status">{st.lm}</div> : null}
      {role}
      <div className="panel status">
        <div className={"clock" + (st.tl <= 30 ? " low" : "") + (voting ? " paused" : "")} aria-label="Tempo restante">{mmss(st.tl)}</div>
        <div className="who"><h3>{voting ? "Relógio parado" : "Tempo da rodada"}</h3></div>
      </div>
      {turn}
      <SpyTable st={st} />
      {panel === "ask" ? chooser("ask") : null}
      {panel === "acc" ? chooser("acc") : null}
      {ctl.length ? <div className="acts one">{ctl}</div> : null}
      <div className="panel">
        <h3>{picking ? "Qual é o local?" : "Possíveis locais"}</h3>
        <div className={"locs" + (picking ? " pick" : "")}>
          {st.locs.map((l) =>
            picking ? (
              <button key={l} className="chip" onClick={() => act("loc", l)}>{l}</button>
            ) : (
              <button key={l} className={"chip" + (p.out.includes(l) ? " out" : "")} onClick={() => toggleOut(l)}>{l}</button>
            ),
          )}
        </div>
        <p className="muted">{picking ? "Se errar, você é descoberto. Se acertar, os espiões vencem." : "Toque em um local para riscá-lo da sua lista."}</p>
      </div>
      <HostBox host={p.host} panel={panel} setPanel={setPanel} engine={p.engine} inRound={false} />
    </>
  );
}

function RoundView({ st, host, panel, setPanel, engine }: { st: SState; host: boolean; panel: Ask; setPanel: (a: Ask) => void; engine: SpyEngine | null }) {
  const res = st.res;
  const nameOf = (u: string) => st.pl.find((x) => x.u === u)?.n || "alguém";
  const title = !res ? "" : res.w === "civ" ? "Os civis venceram!" : res.w === "spy" ? "Os espiões venceram!" : "Rodada sem vencedor";
  const rows = st.pl.filter((x) => x.i).sort((a, b) => b.rp - a.rp);
  return (
    <>
      <div className={"res " + (res ? res.w : "none")}>
        <b>{title}</b>
        <p>{res?.why}</p>
        <p>Local: <b style={{ fontSize: "1.1rem" }}>{res?.loc}</b></p>
        <p>{res && res.spies.length > 1 ? "Espiões: " : "Espião: "}{res?.spies.map(nameOf).join(", ")}</p>
      </div>
      <div className="panel">
        <h3>Pontos da rodada {st.rd}</h3>
        <ol className="rank">
          {rows.map((x) => (
            <li key={x.u}>
              <span className="mini"><Avatar i={x.a} /></span>
              <span className="nm">{x.n}{res?.spies.includes(x.u) ? " (espião)" : ""}</span>
              <span className="sc">+{x.rp}</span>
            </li>
          ))}
        </ol>
      </div>
      <SpyTable st={st} />
      {host ? <button className="btn xl" onClick={() => engine?.startRound()}>Próxima rodada</button> : <p className="muted center">Aguardando o anfitrião começar a próxima rodada…</p>}
      <HostBox host={host} panel={panel} setPanel={setPanel} engine={engine} inRound />
    </>
  );
}

function End({ st, host, engine, onLeave }: { st: SState; host: boolean; engine: SpyEngine | null; onLeave: () => void }) {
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
  const title = top > 0 ? (winners.length > 1 ? "Empate: " + winners.join(", ") : winners[0] + " venceu!") : "Fim de jogo";
  return (
    <>
      <div className="panel">
        <h3>Resultado final</h3>
        <h2>{title}</h2>
        <ol className="rank">
          {rows.map(({ p, pos: ps }) => (
            <li key={p.u} className={p.s === top && top > 0 ? "win" : ""}>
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
