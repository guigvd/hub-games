import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { AVN, Avatar, MAXP } from "../../shared/avatars";
import { Room } from "../../shared/room";
import { store, getUid } from "../../shared/storage";
import { clean, parseWords, plural } from "../../shared/util";
import { QSEngine, type Cfg, type GState } from "./engine";
import Table from "./Table";
import { LVN, lvWords, type Theme } from "./themes";
import { BUILTIN } from "./words";
import "../../shared/game.css";

type Screen = "home" | "themes" | "edit" | "game";
type Edit = { id: string | null; name: string; text: string };
type Saved = { th?: unknown; tm?: unknown; lv?: unknown };

const UID = getUid();
const MYC = parseInt(UID.slice(0, 2), 36) % MAXP;
const CIRC = 188.5;

function loadCfg(themes: Theme[]): Cfg {
  const s = store.get<Saved>("cfg", {});
  let th = typeof s.th === "string" ? s.th : "famosos-br";
  if (th !== "crowd" && !themes.some((t) => t.id === th)) th = BUILTIN[0].id;
  const tm = [30, 45, 60].includes(Number(s.tm)) ? Number(s.tm) : 45;
  const lv = [1, 2, 3].includes(Number(s.lv)) ? Number(s.lv) : 1;
  return { th, tm, lv };
}

export default function QuemSouEu() {
  const [screen, setScreen] = useState<Screen>("home");
  const [name, setName] = useState<string>(() => store.get("name", ""));
  const [av, setAv] = useState<number>(() => {
    const v = store.get<number>("av", -1);
    return v >= 0 && v < MAXP ? v : -1;
  });
  const [my, setMy] = useState<Theme[]>(() => store.get<Theme[]>("themes", []));
  const themes = useMemo(() => [...BUILTIN, ...my], [my]);
  const [cfg, setCfgState] = useState<Cfg>(() => loadCfg([...BUILTIN, ...store.get<Theme[]>("themes", [])]));
  const [codeIn, setCodeIn] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<Edit | null>(null);
  const [aw, setAw] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<"" | "round" | "game">("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  const refs = useRef({ name, av });
  refs.current = { name, av };
  const nick = () => (refs.current.name || "").trim().slice(0, 14) || "Jogador";

  const room = useRef<Room<GState>>(null as unknown as Room<GState>);
  if (!room.current) room.current = new Room<GState>(UID, () => ({ n: nick(), c: MYC, av: refs.current.av }));
  const r = room.current;
  useSyncExternalStore(r.subscribe, r.snapshot);

  const engine = useRef<QSEngine | null>(null);
  const lock = useRef(0);
  const toastT = useRef<number | undefined>(undefined);
  const toast = useCallback((m: string) => {
    setToastMsg(m);
    clearTimeout(toastT.current);
    toastT.current = window.setTimeout(() => setToastMsg(""), 2600);
  }, []);

  /* mantém o motor do anfitrião com a configuração atual */
  useEffect(() => {
    const e = engine.current;
    if (e) {
      e.cfg = cfg;
      e.themes = themes;
      e.toast = toast;
    }
  }, [cfg, themes, toast]);

  useEffect(() => {
    const m = /^#sala-([A-Za-z0-9]{4})$/.exec(location.hash || "");
    if (m) setCodeIn(m[1].toUpperCase());
    return () => {
      engine.current?.dispose();
      void r.leave();
    };
  }, [r]);

  const setCfg = (patch: Partial<Cfg>) => {
    const n = { ...cfg, ...patch };
    setCfgState(n);
    store.set("cfg", n);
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
      const eng = new QSEngine(r, () => ({ n: nick(), c: MYC, av: refs.current.av }), cfg);
      eng.themes = themes;
      eng.toast = toast;
      engine.current = eng;
      eng.init();
    });
    setBusy("");
    if (e) return setErr(e);
    setAw([]);
    setScreen("game");
    setHash("sala-" + r.code);
  };

  const joinRoom = async () => {
    setErr("");
    setBusy("Entrando na sala…");
    const e = await r.join(codeIn, (st) => {
      const pl = st.pl || [];
      const mine = pl.some((p) => p.u === UID);
      return !mine && pl.filter((p) => p.o).length >= MAXP ? "Sala cheia: o máximo é " + MAXP + " jogadores." : "";
    });
    setBusy("");
    if (e) return setErr(e);
    setAw([]);
    setScreen("game");
    setHash("sala-" + r.code);
  };

  const leave = async () => {
    engine.current?.dispose();
    engine.current = null;
    await r.leave();
    setHash("");
    setScreen("home");
    setConfirm("");
    setConfirmLeave(false);
    setErr("");
    setAw([]);
  };

  /* ações de jogo: o anfitrião executa direto, os convidados mandam para o anfitrião */
  const act = (t: "asked" | "guess" | "hit" | "miss" | "skip") => {
    if (lock.current > Date.now()) return;
    lock.current = Date.now() + 300;
    const e = engine.current;
    const st = r.st;
    if (!st) return;
    if (r.host && e) {
      const isG = st.g === UID;
      if (t === "asked") isG && e.doAsked();
      else if (t === "guess") isG && e.doGuess();
      else if (t === "hit") !isG && e.doHit();
      else if (t === "miss") !isG && e.doMiss();
      else e.doSkip(UID);
    } else {
      r.send("act", { t, k: st.k, x: Date.now() + "-" + Math.random().toString(36).slice(2, 7), u: UID });
    }
  };

  const pickAvatar = (i: number) => {
    setAv(i);
    store.set("av", i);
    refs.current.av = i;
    if (r.host && engine.current) engine.current.setAvatar(UID, i);
    else r.send("av", { u: UID, av: i });
  };

  const shareWords = (list: string[]) => {
    if (r.host && engine.current) engine.current.setCrowd(UID, list);
    else r.send("aw", { u: UID, words: list });
  };

  const onName = (v: string) => {
    setName(v);
    store.set("name", v);
  };

  /* ---- temas próprios ---- */
  const saveTheme = () => {
    if (!edit) return;
    const nm = clean(edit.name).slice(0, 28);
    const words = parseWords(edit.text);
    if (!nm) return setErr("Dê um nome ao tema.");
    if (words.length < 8) return setErr("Adicione pelo menos 8 palavras (uma por linha).");
    let list: Theme[];
    if (edit.id) list = my.map((t) => (t.id === edit.id ? { id: t.id, name: nm, words } : t));
    else {
      const id = "c-" + Math.random().toString(36).slice(2, 8);
      list = [...my, { id, name: nm, words }];
      setCfg({ th: id });
    }
    setMy(list);
    store.set("themes", list);
    setEdit(null);
    setErr("");
    setScreen("themes");
  };
  const deleteTheme = () => {
    const id = edit?.id;
    if (!id) return;
    const list = my.filter((t) => t.id !== id);
    setMy(list);
    store.set("themes", list);
    if (cfg.th === id) setCfg({ th: BUILTIN[0].id });
    setEdit(null);
    setErr("");
    setScreen("themes");
  };

  const toastEl = <div id="toast" role="status" aria-live="polite" className={toastMsg ? "on" : ""}>{toastMsg}</div>;

  /* ---------- telas ---------- */
  if (screen === "themes") {
    return (
      <div className="wrap">
        <div className="top">
          <button className="btn sm ghost" onClick={() => setScreen("home")}>Voltar</button>
        </div>
        <h2>Meus temas</h2>
        <div className="panel">
          {my.length ? (
            <ul className="plist">
              {my.map((t) => (
                <li key={t.id}>
                  <span className="nm">
                    {t.name} <span className="muted">· {t.words.length} {plural(t.words.length, "palavra", "palavras")}</span>
                  </span>
                  <button
                    className="btn sm ghost"
                    onClick={() => {
                      setEdit({ id: t.id, name: t.name, text: t.words.join("\n") });
                      setErr("");
                      setScreen("edit");
                    }}
                  >
                    Editar
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Você ainda não criou temas. Crie um com as palavras do seu grupo, da sua turma ou do seu trabalho.</p>
          )}
          <button
            className="btn"
            onClick={() => {
              setEdit({ id: null, name: "", text: "" });
              setErr("");
              setScreen("edit");
            }}
          >
            Novo tema
          </button>
          <p className="note">
            Os temas ficam salvos neste navegador. Em uma sala online, vale o banco de palavras de quem criou a sala. Quem entra pode
            sugerir palavras direto no lobby.
          </p>
        </div>
        {toastEl}
      </div>
    );
  }

  if (screen === "edit" && edit) {
    const n = parseWords(edit.text).length;
    return (
      <div className="wrap">
        <div className="top">
          <button
            className="btn sm ghost"
            onClick={() => {
              setEdit(null);
              setErr("");
              setScreen("themes");
            }}
          >
            Cancelar
          </button>
        </div>
        <h2>{edit.id ? "Editar tema" : "Novo tema"}</h2>
        <div className="panel">
          <div><label htmlFor="en">Nome do tema</label></div>
          <input type="text" id="en" maxLength={28} placeholder="Ex.: Nossa turma da faculdade" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <div><label htmlFor="ew">Palavras</label></div>
          <textarea id="ew" rows={10} placeholder={"Uma palavra ou expressão por linha\nTambém aceita separar por vírgula"} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
          <p className="muted">{n ? n + " " + plural(n, "palavra", "palavras") + " (mínimo 8, máximo 300)" : "Mínimo de 8 palavras, até 300."}</p>
          {err ? <p className="err" role="alert">{err}</p> : null}
          <button className="btn" onClick={saveTheme}>Salvar tema</button>
          {edit.id ? <button className="btn ghost" onClick={deleteTheme}>Excluir tema</button> : null}
        </div>
        {toastEl}
      </div>
    );
  }

  if (screen === "game") {
    const st = r.st;
    return (
      <div className="wrap">
        <TopBar r={r} confirmLeave={confirmLeave} setConfirmLeave={setConfirmLeave} onLeave={leave} />
        {!st ? (
          <div className="panel center"><p className="muted">Conectando à sala…</p></div>
        ) : st.v === "lobby" ? (
          <Lobby
            st={st} host={r.host} code={r.code} cfg={cfg} themes={themes} aw={aw}
            poolSize={engine.current?.buildPool().length ?? 0}
            onCfg={setCfg} onAvatar={pickAvatar}
            onAddWord={(w) => {
              const list = [...aw, w];
              setAw(list);
              shareWords(list);
            }}
            onRemoveWord={(i) => {
              const list = aw.filter((_, k) => k !== i);
              setAw(list);
              shareWords(list);
            }}
            onGo={() => engine.current?.startGame()}
            onThemes={() => setScreen("themes")}
            toast={toast}
          />
        ) : st.v === "play" ? (
          <Play st={st} host={r.host} confirm={confirm} setConfirm={setConfirm} act={act} engine={engine.current} />
        ) : st.v === "round" ? (
          <RoundView st={st} host={r.host} confirm={confirm} setConfirm={setConfirm} engine={engine.current} />
        ) : (
          <End st={st} host={r.host} engine={engine.current} onLeave={leave} />
        )}
        {toastEl}
      </div>
    );
  }

  const noRoom = false;
  return (
    <div className="wrap">
      <div className="top">
        <Link className="btn sm ghost" to="/">Todos os jogos</Link>
      </div>
      <section className="hero">
        <div className="deck" aria-hidden="true">
          <div className="c2" />
          <div className="c1"><small>Eu sou…</small><b>???</b></div>
        </div>
        <h1>Quem Sou Eu</h1>
        <p className="lead">Todo mundo vê a sua palavra, menos você. Pergunte, descubra quem você é e chegue antes dos amigos.</p>
      </section>
      <div className="panel">
        <div><label htmlFor="nm">Seu apelido</label></div>
        <input type="text" id="nm" maxLength={14} autoComplete="nickname" placeholder="Como os amigos te chamam?" value={name} onChange={(e) => onName(e.target.value)} />
        <button className="btn" onClick={createRoom} disabled={noRoom || !!busy}>Criar sala</button>
        <div className="join">
          <input
            type="text" id="cd" className="code-in" maxLength={4} autoCapitalize="characters" autoComplete="off"
            aria-label="Código da sala" placeholder="CÓDIGO" value={codeIn}
            onChange={(e) => setCodeIn(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
            onKeyDown={(e) => e.key === "Enter" && joinRoom()}
          />
          <button className="btn ghost" onClick={joinRoom} disabled={!!busy}>Entrar</button>
        </div>
        {busy ? <p className="muted" role="status">{busy}</p> : null}
        {err ? <p className="err" role="alert">{err}</p> : null}
      </div>
      <button className="btn link" onClick={() => setScreen("themes")}>Meus temas e palavras ({my.length})</button>
      <details className="how">
        <summary>Como funciona</summary>
        <ol>
          <li>Todos sentam na mesa e cada um recebe uma palavra do mesmo tema. Você vê a dos outros, mas não a sua.</li>
          <li>Na sua vez, você tem alguns segundos para fazer uma pergunta em voz alta. Os outros respondem sim ou não. Depois toque em Perguntei.</li>
          <li>Se achar que sabe quem você é, toque em Dar palpite. Os outros dizem se acertou.</li>
          <li>Quem acerta primeiro ganha mais pontos, o segundo um pouco menos, e assim por diante.</li>
          <li>A rodada acaba quando só sobra uma pessoa sem acertar. Depois começa outra, até o dono da sala finalizar.</li>
        </ol>
      </details>
      {toastEl}
    </div>
  );
}

/* ---------- partes do jogo ---------- */

function TopBar({ r, confirmLeave, setConfirmLeave, onLeave }: { r: Room<GState>; confirmLeave: boolean; setConfirmLeave: (b: boolean) => void; onLeave: () => void }) {
  return (
    <>
      <div className="top">
        <span className="pill">Sala <b>{r.code}</b></span>
        {confirmLeave ? (
          <span className="row">
            <button className="btn sm" onClick={onLeave}>Sair agora</button>
            <button className="btn sm ghost" onClick={() => setConfirmLeave(false)}>Ficar</button>
          </span>
        ) : (
          <button className="btn sm ghost" onClick={() => setConfirmLeave(true)}>Sair</button>
        )}
      </div>
      {r.hostGone ? (
        <div className="banner bad">O anfitrião saiu da sala. Toque em Sair para voltar ao início.</div>
      ) : !r.conn ? (
        <div className="banner">Reconectando à sala…</div>
      ) : null}
    </>
  );
}

function Lobby(p: {
  st: GState; host: boolean; code: string; cfg: Cfg; themes: Theme[]; aw: string[]; poolSize: number;
  onCfg: (c: Partial<Cfg>) => void; onAvatar: (i: number) => void; onAddWord: (w: string) => void; onRemoveWord: (i: number) => void;
  onGo: () => void; onThemes: () => void; toast: (m: string) => void;
}) {
  const { st, host, cfg } = p;
  const [word, setWord] = useState("");
  const pl = st.pl || [];
  const mine = pl.find((x) => x.u === UID);
  const cur = mine ? mine.a : -1;
  const takenBy: Record<number, string> = {};
  pl.forEach((x) => {
    if (x.o && x.a >= 0) takenBy[x.a] = x.u;
  });
  const n = pl.filter((x) => x.o).length;
  const can = host && n >= 2 && p.poolSize >= 8;

  const copy = async (txt: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      p.toast(msg);
    } catch {
      p.toast(txt);
    }
  };
  const link = location.origin + location.pathname + "#sala-" + p.code;
  const add = () => {
    const w = clean(word);
    if (!w) return;
    if (p.aw.length >= 8) return p.toast("Limite de 8 palavras por pessoa.");
    if (p.aw.some((x) => x.toLowerCase() === w.toLowerCase())) return setWord("");
    p.onAddWord(w);
    setWord("");
  };

  return (
    <>
      <div className="panel">
        <div className="codebox">
          <div><span className="lbl">Código da sala</span><b>{p.code}</b></div>
          <span className="row">
            <button className="btn ghost" onClick={() => copy(link, "Link da sala copiado")}>Copiar link</button>
            <button className="btn ghost" onClick={() => copy(p.code, "Código copiado")}>Copiar código</button>
          </span>
        </div>
        <p className="muted">Mande o link para os amigos, ou peça para abrirem o site e digitarem o código. {host ? "Mantenha esta aba aberta durante o jogo." : ""}</p>
      </div>
      <div className="grid2">
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <div className="panel">
            <h3>Jogadores ({pl.length} de {MAXP})</h3>
            {pl.length ? (
              <ul className="plist">
                {pl.map((x) => (
                  <li key={x.u} className={x.o ? "" : "off"}>
                    <span className="mini"><Avatar i={x.a} /></span>
                    <span className="nm">{x.n}</span>
                    {x.u === UID ? <span className="tag">Você</span> : null}
                    {x.u === st.hu ? <span className="tag">Anfitrião</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Aguardando jogadores…</p>
            )}
          </div>
          <div className="panel">
            <h3>Seu avatar</h3>
            <div className="avpick">
              {AVN.map((nm, i) => {
                const off = takenBy[i] !== undefined && takenBy[i] !== UID;
                return (
                  <button key={i} className={"avbtn" + (cur === i ? " on" : "")} aria-pressed={cur === i} disabled={off} onClick={() => p.onAvatar(i)}>
                    <Avatar i={i} />
                    <span>{nm}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="panel">
            <h3>Sugira palavras para a sala</h3>
            <p className="muted">Até 8 por pessoa. O anfitrião pode usar o tema Palavras da galera.</p>
            <div className="join">
              <input type="text" id="aw" maxLength={40} autoComplete="off" placeholder="Ex.: o cachorro da Camila" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
              <button className="btn ghost" onClick={add}>Adicionar</button>
            </div>
            {p.aw.length ? (
              <div className="chips">
                {p.aw.map((w, i) => (
                  <button key={w + i} className="chip x" aria-label={"Remover " + w} onClick={() => p.onRemoveWord(i)}>{w} ✕</button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        {host ? (
          <div className="panel">
            <h3>Tema da partida</h3>
            <p className="muted">Todos jogam com o mesmo tema.</p>
            <div className="chips">
              {p.themes.map((t) => (
                <button key={t.id} className={"chip" + (cfg.th === t.id ? " on" : "")} aria-pressed={cfg.th === t.id} onClick={() => p.onCfg({ th: t.id })}>
                  {t.name}<small>{lvWords(t, cfg.lv).length}</small>
                </button>
              ))}
              <button className={"chip" + (cfg.th === "crowd" ? " on" : "")} aria-pressed={cfg.th === "crowd"} onClick={() => p.onCfg({ th: "crowd" })}>
                Palavras da galera<small>{st.cw || 0}</small>
              </button>
            </div>
            <p className="muted">
              <button className="btn link" style={{ display: "inline", minHeight: 0, padding: 0 }} onClick={p.onThemes}>Criar tema próprio</button>
            </p>
            <h3>Dificuldade</h3>
            <div className="seg">
              {[1, 2, 3].map((v) => (
                <button key={v} className={"chip" + (cfg.lv === v ? " on" : "")} aria-pressed={cfg.lv === v} onClick={() => p.onCfg({ lv: v })}>{LVN[v]}</button>
              ))}
            </div>
            <p className="muted">
              {({ 1: "Só as palavras mais conhecidas.", 2: "As conhecidas e as medianas.", 3: "Tudo, inclusive as mais difíceis." } as Record<number, string>)[cfg.lv]} Vale para os temas prontos.
            </p>
            <h3>Tempo para perguntar</h3>
            <div className="seg">
              {[30, 45, 60].map((v) => (
                <button key={v} className={"chip" + (cfg.tm === v ? " on" : "")} aria-pressed={cfg.tm === v} onClick={() => p.onCfg({ tm: v })}>{v === 60 ? "1 min" : v + "s"}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="panel">
            <h3>Configuração da partida</h3>
            <p><b>Tema:</b> {st.cfg?.th}</p>
            <p><b>Dificuldade:</b> {LVN[st.cfg?.lv] || "Fácil"}</p>
            <p><b>Tempo para perguntar:</b> {st.cfg?.tm || 45} segundos</p>
          </div>
        )}
      </div>
      {host ? (
        <>
          <button className="btn xl" disabled={!can} onClick={p.onGo}>Começar o jogo</button>
          {!can ? <p className="muted center">{n < 2 ? "Falta gente: são necessários 2 jogadores." : "Esse tema precisa de pelo menos 8 palavras."}</p> : null}
        </>
      ) : (
        <div className="panel center"><p className="muted">Aguardando o anfitrião começar o jogo…</p></div>
      )}
    </>
  );
}

function HostBox({ host, inRound, confirm, setConfirm, engine }: { host: boolean; inRound: boolean; confirm: "" | "round" | "game"; setConfirm: (c: "" | "round" | "game") => void; engine: QSEngine | null }) {
  if (!host) return null;
  if (confirm === "round")
    return (
      <div className="panel">
        <p><b>Encerrar esta rodada agora?</b></p>
        <div className="acts one">
          <button className="btn" onClick={() => { setConfirm(""); engine?.endRound("Rodada encerrada pelo anfitrião."); }}>Sim, encerrar</button>
          <button className="btn ghost" onClick={() => setConfirm("")}>Continuar</button>
        </div>
      </div>
    );
  if (confirm === "game")
    return (
      <div className="panel">
        <p><b>Encerrar a partida e mostrar o placar final?</b></p>
        <div className="acts one">
          <button className="btn" onClick={() => { setConfirm(""); engine?.finishNow(); }}>Sim, finalizar</button>
          <button className="btn ghost" onClick={() => setConfirm("")}>Continuar</button>
        </div>
      </div>
    );
  return (
    <div className="row hostrow">
      {inRound ? null : <button className="btn ghost sm" onClick={() => setConfirm("round")}>Encerrar rodada</button>}
      <button className="btn ghost sm" onClick={() => setConfirm("game")}>Finalizar partida</button>
    </div>
  );
}

function Play({ st, host, confirm, setConfirm, act, engine }: { st: GState; host: boolean; confirm: "" | "round" | "game"; setConfirm: (c: "" | "round" | "game") => void; act: (t: "asked" | "guess" | "hit" | "miss" | "skip") => void; engine: QSEngine | null }) {
  const isG = st.g === UID;
  const gp = st.pl.find((x) => x.u === st.g);
  const gname = gp ? gp.n : "alguém";
  const sub = st.sub;
  const what = sub === "guess" ? "Está dando um palpite" : sub === "time" ? "Tempo esgotado" : "Vez de perguntar";
  const tot = st.cfg?.tm || 45;
  const f = Math.max(0, Math.min(1, st.tl / tot));
  const others = st.pl.filter((x) => x.o && x.u !== st.g).length;
  const need = Math.floor(others / 2) + 1;
  const voted = (st.sk || []).includes(UID);

  let ctl;
  if (sub === "guess") {
    ctl = isG ? (
      <p className="note">Fale seu palpite em voz alta. Os outros vão dizer se você acertou.</p>
    ) : (
      <>
        <div className="acts">
          <button className="btn hit xl" onClick={() => act("hit")}>Acertou!</button>
          <button className="btn pass xl" onClick={() => act("miss")}>Errou</button>
        </div>
        <p className="muted center">Palpite de {gname}: toque para dizer se ele acertou ou errou.</p>
      </>
    );
  } else if (isG) {
    ctl = (
      <>
        <div className="acts">
          <button className="btn xl" onClick={() => act("asked")}>Perguntei</button>
          <button className="btn hit xl" onClick={() => act("guess")}>Dar palpite</button>
        </div>
        <p className="muted center">{sub === "time" ? "O tempo acabou. Os outros podem pular a sua vez." : "Faça sua pergunta em voz alta e toque em Perguntei."}</p>
      </>
    );
  } else if (sub === "time") {
    ctl = (
      <>
        <button className="btn pass xl" disabled={voted} onClick={() => act("skip")}>Pular a vez ({(st.sk || []).length}/{need})</button>
        <p className="muted center">Pula quando mais da metade tocar.</p>
      </>
    );
  } else ctl = <p className="muted center">Aguardando {gname} fazer a pergunta…</p>;

  return (
    <>
      {st.lm ? <div className="banner ok" role="status">{st.lm}</div> : null}
      <div className="panel status">
        {sub === "guess" ? null : (
          <div className={"timer" + (st.tl <= 10 ? " low" : "")} aria-label="Tempo restante">
            <svg viewBox="0 0 72 72" aria-hidden="true">
              <circle className="track" cx="36" cy="36" r="30" />
              <circle className="prog" cx="36" cy="36" r="30" strokeDasharray="188.5" style={{ strokeDashoffset: CIRC * (1 - f) }} transform="rotate(-90 36 36)" />
            </svg>
            <span>{st.tl}</span>
          </div>
        )}
        <div className="who">
          <h3>{what}</h3>
          <b>{isG ? "Sua vez!" : gname}</b>
        </div>
      </div>
      <Table st={st} me={UID} reveal={false} />
      {ctl}
      <HostBox host={host} inRound={false} confirm={confirm} setConfirm={setConfirm} engine={engine} />
    </>
  );
}

function RoundView({ st, host, confirm, setConfirm, engine }: { st: GState; host: boolean; confirm: "" | "round" | "game"; setConfirm: (c: "" | "round" | "game") => void; engine: QSEngine | null }) {
  return (
    <>
      {st.lm ? <div className="banner ok" role="status">{st.lm}</div> : null}
      <div className="panel">
        <h3>Fim da rodada {st.rd}</h3>
        <ol className="rank">
          {(st.rr || []).map((x) => {
            const p = st.pl.find((q) => q.u === x[0]);
            return (
              <li key={x[0]} className={x[3] === 1 ? "win" : ""}>
                <span className="pos">{x[3] || "–"}</span>
                <span className="mini"><Avatar i={p ? p.a : 0} /></span>
                <span className="nm">{x[1]}</span>
                <span className="sc">+{x[2]}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <Table st={st} me={UID} reveal />
      {host ? <button className="btn xl" onClick={() => engine?.startRound()}>Próxima rodada</button> : <p className="muted center">Aguardando o anfitrião começar a próxima rodada…</p>}
      <HostBox host={host} inRound confirm={confirm} setConfirm={setConfirm} engine={engine} />
    </>
  );
}

function End({ st, host, engine, onLeave }: { st: GState; host: boolean; engine: QSEngine | null; onLeave: () => void }) {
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
