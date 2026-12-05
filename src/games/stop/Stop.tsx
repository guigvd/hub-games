import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Avatar, MAXP } from "../../shared/avatars";
import { Room } from "../../shared/room";
import { store, UID } from "../../shared/storage";
import { AvatarPanel, CodeBox, PlayersPanel, Toast, TopBar } from "../../shared/ui";
import { plural } from "../../shared/util";
import { CATEGORIES, DEFAULT_CATS, MAX_CATS, MIN_CATS } from "./categories";
import { StopEngine, MIN_PLAYERS, type Cfg, type StPlayer, type StState } from "./engine";
import { cellKey, scoreRound, startsWithLetter, norm } from "./score";
import "../../shared/game.css";
import "./stop.css";

const MYC = parseInt(UID.slice(0, 2), 36) % MAXP;
const TIMES = [60, 120, 180];
const mmss = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

function loadCustom(): string[] {
  const c = store.get<string[]>("stop.custom", []);
  return Array.isArray(c) ? c.filter((x) => typeof x === "string").slice(0, 12) : [];
}
function loadCfg(custom: string[]): Cfg {
  const s = store.get<{ cats?: unknown; tm?: unknown }>("stop.cfg", {});
  const all = [...CATEGORIES, ...custom];
  let cats = Array.isArray(s.cats) ? (s.cats as unknown[]).filter((c): c is string => typeof c === "string" && all.includes(c)) : [];
  if (cats.length < MIN_CATS) cats = DEFAULT_CATS.slice();
  const tm = TIMES.includes(Number(s.tm)) ? Number(s.tm) : 120;
  return { cats: cats.slice(0, MAX_CATS), tm };
}

type Ask = "" | "game";

export default function Stop() {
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
  const [panel, setPanel] = useState<Ask>("");
  const [answers, setAnswers] = useState<string[]>([]);

  const refs = useRef({ name, av, answers });
  refs.current = { name, av, answers };
  const nick = () => (refs.current.name || "").trim().slice(0, 14) || "Jogador";

  const room = useRef<Room<StState>>(null as unknown as Room<StState>);
  if (!room.current) room.current = new Room<StState>(UID, () => ({ n: nick(), c: MYC, av: refs.current.av }));
  const r = room.current;
  useSyncExternalStore(r.subscribe, r.snapshot);

  const engine = useRef<StopEngine | null>(null);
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
  const inRound = !!st && st.pl.some((p) => p.u === UID && p.i);

  /* respostas locais: zera a cada rodada nova */
  const rdRef = useRef(0);
  useEffect(() => {
    if (st && st.v === "play" && st.rd !== rdRef.current) {
      rdRef.current = st.rd;
      setAnswers(st.cats.map(() => ""));
      sentRef.current = "";
    }
  }, [st]);

  const sentRef = useRef("");
  const sendAnswers = (fin: boolean) => {
    const s = r.st;
    if (!s || s.v !== "play") return;
    const a = refs.current.answers;
    if (a.length !== s.cats.length) return;
    const msg = { u: UID, rd: s.rd, a, fin: fin ? 1 : 0 };
    if (r.host && engine.current) engine.current.onAns(msg);
    else r.send("ans", msg);
  };
  // rascunho a cada 2 s durante a rodada
  useEffect(() => {
    if (!st || st.v !== "play" || st.col || !inRound) return;
    const id = window.setInterval(() => {
      const j = JSON.stringify(refs.current.answers);
      if (j !== sentRef.current) {
        sentRef.current = j;
        sendAnswers(false);
      }
    }, 2000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st?.v, st?.col, st?.rd, inRound]);
  // resposta final quando o anfitrião pede (col)
  const finRd = useRef(0);
  useEffect(() => {
    if (st && st.v === "play" && st.col && inRound && finRd.current !== st.rd) {
      finRd.current = st.rd;
      sendAnswers(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st?.col, st?.rd, st?.v, inRound]);

  const setCfg = (patch: Partial<Cfg>) => {
    const n = { ...cfg, ...patch };
    setCfgState(n);
    store.set("stop.cfg", n);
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
      const eng = new StopEngine(r, () => ({ n: nick(), c: MYC, av: refs.current.av }), cfg);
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
    setAnswers([]);
    rdRef.current = 0;
    finRd.current = 0;
  };

  const pickAvatar = (i: number) => {
    setAv(i);
    store.set("av", i);
    refs.current.av = i;
    if (r.host && engine.current) engine.current.setAvatar(UID, i);
    else r.send("av", { u: UID, av: i });
  };

  const stop = () => {
    if (lock.current > Date.now() || !st) return;
    lock.current = Date.now() + 300;
    if (r.host && engine.current) engine.current.doStop(UID, answers);
    else r.send("act", { t: "stop", k: st.k, x: Date.now() + "-" + Math.random().toString(36).slice(2, 7), u: UID, a: answers });
  };
  const contest = (key: string) => {
    if (!st) return;
    if (r.host && engine.current) engine.current.doContest(UID, key);
    else r.send("act", { t: "ct", k: st.k, x: Date.now() + "-" + Math.random().toString(36).slice(2, 7), u: UID, z: key });
  };

  if (screen === "home") {
    return (
      <div className="wrap">
        <div className="top">
          <Link className="btn sm ghost" to="/">Todos os jogos</Link>
        </div>
        <section className="hero">
          <h1>Stop</h1>
          <p className="lead">Uma letra sorteada, várias categorias: seja o mais rápido a preencher tudo.</p>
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
            <li>De 2 a 10 jogadores. A cada rodada o jogo sorteia uma letra e todos preenchem as categorias ao mesmo tempo, com palavras que comecem com ela.</li>
            <li>Quem preencher tudo primeiro toca em STOP. Os outros têm 10 segundos para terminar. Se ninguém tocar, vale o tempo da rodada.</li>
            <li>Depois, todos veem as respostas de todos e podem contestar. A resposta é anulada se mais da metade dos outros contestar.</li>
            <li>Resposta única vale 10 pontos, repetida vale 5. Em branco, anulada ou que não comece com a letra vale 0. Quem apertou STOP ganha +5 se acertou tudo.</li>
            <li>O anfitrião passa para a próxima rodada e, no fim, finaliza a partida para ver o ranking.</li>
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
          onCustom={(c) => { setCustom(c); store.set("stop.custom", c); }}
          onCfg={setCfg} onAvatar={pickAvatar} onGo={() => engine.current?.startGame()} toast={toast} />
      ) : st.v === "play" ? (
        <Play st={st} inRound={inRound} host={host} answers={answers} setAnswers={setAnswers} onStop={stop} panel={panel} setPanel={setPanel} engine={engine.current} />
      ) : st.v === "review" || st.v === "round" ? (
        <Answers st={st} host={host} onContest={contest} panel={panel} setPanel={setPanel} engine={engine.current} />
      ) : (
        <End st={st} host={host} engine={engine.current} onLeave={leave} />
      )}
      <Toast msg={toastMsg} />
    </div>
  );
}

/* ---------- partes ---------- */

function Lobby(p: { st: StState; host: boolean; code: string; cfg: Cfg; custom: string[]; onCustom: (c: string[]) => void; onCfg: (c: Partial<Cfg>) => void; onAvatar: (i: number) => void; onGo: () => void; toast: (m: string) => void }) {
  const { st, host, cfg } = p;
  const [word, setWord] = useState("");
  const pl = st.pl || [];
  const n = pl.filter((x) => x.o).length;
  const nc = cfg.cats.length;
  const can = host && n >= MIN_PLAYERS && nc >= MIN_CATS && nc <= MAX_CATS;
  const all = [...CATEGORIES, ...p.custom];
  const toggle = (c: string) => {
    if (cfg.cats.includes(c)) return p.onCfg({ cats: cfg.cats.filter((x) => x !== c) });
    if (nc >= MAX_CATS) return p.toast("No máximo " + MAX_CATS + " categorias.");
    p.onCfg({ cats: all.filter((x) => x === c || cfg.cats.includes(x)) });
  };
  const addCustom = () => {
    const c = word.replace(/\s+/g, " ").trim().slice(0, 24);
    if (!c) return;
    if (all.some((x) => x.toLowerCase() === c.toLowerCase())) return setWord("");
    if (p.custom.length >= 12) return p.toast("Limite de 12 categorias próprias.");
    p.onCustom([...p.custom, c]);
    setWord("");
    if (nc < MAX_CATS) p.onCfg({ cats: [...cfg.cats, c] });
  };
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
            <h3>Categorias ({nc} de {MIN_CATS} a {MAX_CATS})</h3>
            <div className="chips catpick">
              {all.map((c) => (
                <button key={c} className={"chip" + (cfg.cats.includes(c) ? " on" : "")} aria-pressed={cfg.cats.includes(c)} onClick={() => toggle(c)}>{c}</button>
              ))}
            </div>
            <div className="join">
              <input type="text" maxLength={24} autoComplete="off" placeholder="Sua própria categoria" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCustom()} />
              <button className="btn ghost" onClick={addCustom}>Adicionar</button>
            </div>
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
            <p><b>Categorias:</b> {(st.cfg?.cats || []).join(", ")}</p>
            <p><b>Tempo da rodada:</b> {(st.cfg?.tm || 120) / 60} min</p>
          </div>
        )}
      </div>
      {host ? (
        <>
          <button className="btn xl" disabled={!can} onClick={p.onGo}>Começar o jogo</button>
          {!can ? <p className="muted center">{n < MIN_PLAYERS ? "Falta gente: são necessários " + MIN_PLAYERS + " jogadores." : "Escolha de " + MIN_CATS + " a " + MAX_CATS + " categorias."}</p> : null}
        </>
      ) : (
        <div className="panel center"><p className="muted">Aguardando o anfitrião começar o jogo…</p></div>
      )}
    </>
  );
}

function HostBox({ host, panel, setPanel, engine, children }: { host: boolean; panel: Ask; setPanel: (a: Ask) => void; engine: StopEngine | null; children?: React.ReactNode }) {
  if (!host) return null;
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
      {children}
      <button className="btn ghost sm" onClick={() => setPanel("game")}>Finalizar partida</button>
    </div>
  );
}

function Play(p: { st: StState; inRound: boolean; host: boolean; answers: string[]; setAnswers: (a: string[]) => void; onStop: () => void; panel: Ask; setPanel: (a: Ask) => void; engine: StopEngine | null }) {
  const { st, answers } = p;
  const nameOf = (u: string) => st.pl.find((x) => x.u === u)?.n || "alguém";
  const allFilled = answers.length === st.cats.length && answers.every((a) => norm(a));
  const locked = st.col || !p.inRound;
  const done = st.pl.filter((x) => x.i && x.f).length;
  const total = st.pl.filter((x) => x.i).length;
  return (
    <>
      {st.lm ? <div className="banner ok" role="status">{st.lm}</div> : null}
      <div className="panel">
        <div className="sthead">
          <div className="letter" aria-label={"Letra " + st.L}>{st.L}</div>
          <div className="who">
            <h3>Rodada {st.rd}</h3>
            <div className={"clock" + (st.tl <= 15 ? " low" : "")} aria-label="Tempo restante">{mmss(st.tl)}</div>
            <small className="muted">{done} de {total} {plural(total, "jogador preencheu", "jogadores preencheram")} tudo</small>
          </div>
        </div>
      </div>
      {st.stp ? (
        <div className="stopbanner" role="status">
          <span>{nameOf(st.stp)} apertou STOP! Terminem de escrever.</span>
          <b>{st.sl}</b>
        </div>
      ) : null}
      {st.col ? <div className="banner">Enviando as respostas…</div> : null}
      {!p.inRound ? (
        <div className="panel center"><p className="muted">A rodada já começou. Você joga na próxima.</p></div>
      ) : (
        <div className="panel">
          <div className="qlist">
            {st.cats.map((c, i) => {
              const v = answers[i] || "";
              const bad = !!norm(v) && !startsWithLetter(v, st.L);
              return (
                <div className="qrow" key={c}>
                  <label htmlFor={"q" + i}>{c}</label>
                  <input id={"q" + i} type="text" maxLength={30} autoComplete="off" disabled={locked} className={bad ? "bad" : ""}
                    placeholder={c + " com " + st.L} value={v}
                    onChange={(e) => { const a = answers.slice(); a[i] = e.target.value; p.setAnswers(a); }} />
                  <span className="hint">{bad ? "Não começa com " + st.L : ""}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {p.inRound && !st.stp && !st.col ? (
        <>
          <button className="btn xl stopbtn" disabled={!allFilled} onClick={p.onStop}>STOP!</button>
          {!allFilled ? <p className="muted center">Preencha todas as categorias para apertar STOP. Se uma não existir, espere o tempo acabar.</p> : null}
        </>
      ) : null}
      <HostBox host={p.host} panel={p.panel} setPanel={p.setPanel} engine={p.engine}>
        {!st.col ? <button className="btn ghost sm" onClick={() => p.engine?.stopNow()}>Parar a rodada</button> : null}
      </HostBox>
    </>
  );
}

function Answers({ st, host, onContest, panel, setPanel, engine }: { st: StState; host: boolean; onContest: (k: string) => void; panel: Ask; setPanel: (a: Ask) => void; engine: StopEngine | null }) {
  const review = st.v === "review";
  const players = st.pl.filter((x) => x.i);
  const ids = players.map((x) => x.u);
  const sc = scoreRound({ players: ids, cats: st.cats, letter: st.L, ans: st.ans, ct: st.ct, stp: st.stp });
  const need = Math.floor(Math.max(ids.length - 1, 1) / 2) + 1;
  const mineIn = ids.includes(UID);
  const ranking = [...players].sort((a, b) => b.rp - a.rp);
  const stopper = players.find((x) => x.u === st.stp);
  return (
    <>
      {review && st.lm ? <div className="banner ok" role="status">{st.lm}</div> : null}
      {!review ? (
        <div className="panel">
          <h3>Fim da rodada {st.rd} · letra {st.L}</h3>
          <ol className="rank">
            {ranking.map((x, i) => (
              <li key={x.u} className={i === 0 && x.rp > 0 ? "win" : ""}>
                <span className="pos">{i + 1}</span>
                <span className="mini"><Avatar i={x.a} /></span>
                <span className="nm">{x.n}</span>
                <span className="sc">+{x.rp}</span>
              </li>
            ))}
          </ol>
          {stopper && sc.bonus ? <p className="muted">{stopper.n} apertou STOP e levou +5 de bônus.</p> : null}
        </div>
      ) : (
        <div className="panel">
          <h3>Conferência · letra {st.L}</h3>
          <p className="muted">Toque em Contestar nas respostas que parecerem erradas. Uma resposta é anulada com {need} {plural(need, "contestação", "contestações")}.</p>
        </div>
      )}
      {st.cats.map((c, ci) => (
        <div className="panel" key={c + ci}>
          <h3>{c}</h3>
          <div>
            {players.map((x) => {
              const a = (st.ans[x.u] && st.ans[x.u][ci]) || "";
              const key = cellKey(ci, x.u);
              const cell = sc.cells[key];
              const cts = (st.ct[key] || []).filter((u) => u !== x.u);
              const mine = (st.ct[key] || []).includes(UID);
              return (
                <div className="ansrow" key={x.u}>
                  <span className="nm">{x.n}{x.u === UID ? " (você)" : ""}</span>
                  <span className={"av " + (cell.st === "blank" ? "blank" : cell.st === "ok" ? "" : cell.st)}>{cell.st === "blank" ? "—" : a}</span>
                  {cell.st === "bad" ? <span className="tg no">Letra errada</span> : null}
                  {cell.st === "ann" ? <span className="tg no">Anulada</span> : null}
                  {cell.st === "ok" && cell.dup ? <span className="tg dup">Repetida</span> : null}
                  {!review && cell.st !== "blank" ? <span className={"tg " + (cell.p ? "pts" : "")}>+{cell.p}</span> : null}
                  {review && cell.st !== "blank" && cell.st !== "bad" && mineIn && x.u !== UID ? (
                    <button className={"btn sm " + (mine ? "" : "ghost")} onClick={() => onContest(key)}>{mine ? "Contestado" : "Contestar"}{cts.length ? " " + cts.length + "/" + need : ""}</button>
                  ) : review && cts.length ? (
                    <span className="tg">{cts.length}/{need}</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {host ? (
        review ? (
          <button className="btn xl" onClick={() => engine?.finishReview()}>Concluir conferência</button>
        ) : (
          <button className="btn xl" onClick={() => engine?.startRound()}>Próxima rodada</button>
        )
      ) : (
        <p className="muted center">{review ? "O anfitrião conclui a conferência quando todos terminarem de contestar." : "Aguardando o anfitrião começar a próxima rodada…"}</p>
      )}
      <HostBox host={host} panel={panel} setPanel={setPanel} engine={engine} />
    </>
  );
}

function End({ st, host, engine, onLeave }: { st: StState; host: boolean; engine: StopEngine | null; onLeave: () => void }) {
  const pl: StPlayer[] = [...(st.pl || [])].sort((a, b) => b.s - a.s);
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
