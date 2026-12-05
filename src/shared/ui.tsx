import { Avatar, AVN, MAXP } from "./avatars";
import type { Room } from "./room";

type PlayerRow = { u: string; n: string; a: number; o: number };

export function TopBar({ r, confirmLeave, setConfirmLeave, onLeave }: { r: Room<any>; confirmLeave: boolean; setConfirmLeave: (b: boolean) => void; onLeave: () => void }) {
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

export function CodeBox({ code, host, toast }: { code: string; host: boolean; toast: (m: string) => void }) {
  const copy = async (txt: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      toast(msg);
    } catch {
      toast(txt);
    }
  };
  const link = location.origin + location.pathname + "#sala-" + code;
  return (
    <div className="panel">
      <div className="codebox">
        <div><span className="lbl">Código da sala</span><b>{code}</b></div>
        <span className="row">
          <button className="btn ghost" onClick={() => copy(link, "Link da sala copiado")}>Copiar link</button>
          <button className="btn ghost" onClick={() => copy(code, "Código copiado")}>Copiar código</button>
        </span>
      </div>
      <p className="muted">Mande o link para os amigos, ou peça para abrirem o site e digitarem o código. {host ? "Mantenha esta aba aberta durante o jogo." : ""}</p>
    </div>
  );
}

export function PlayersPanel({ pl, uid, hu }: { pl: PlayerRow[]; uid: string; hu: string }) {
  return (
    <div className="panel">
      <h3>Jogadores ({pl.length} de {MAXP})</h3>
      {pl.length ? (
        <ul className="plist">
          {pl.map((x) => (
            <li key={x.u} className={x.o ? "" : "off"}>
              <span className="mini"><Avatar i={x.a} /></span>
              <span className="nm">{x.n}</span>
              {x.u === uid ? <span className="tag">Você</span> : null}
              {x.u === hu ? <span className="tag">Anfitrião</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Aguardando jogadores…</p>
      )}
    </div>
  );
}

export function AvatarPanel({ pl, uid, onPick }: { pl: PlayerRow[]; uid: string; onPick: (i: number) => void }) {
  const mine = pl.find((x) => x.u === uid);
  const cur = mine ? mine.a : -1;
  const takenBy: Record<number, string> = {};
  pl.forEach((x) => {
    if (x.o && x.a >= 0) takenBy[x.a] = x.u;
  });
  return (
    <div className="panel">
      <h3>Seu avatar</h3>
      <div className="avpick">
        {AVN.map((nm, i) => {
          const off = takenBy[i] !== undefined && takenBy[i] !== uid;
          return (
            <button key={i} className={"avbtn" + (cur === i ? " on" : "")} aria-pressed={cur === i} disabled={off} onClick={() => onPick(i)}>
              <Avatar i={i} />
              <span>{nm}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Toast({ msg }: { msg: string }) {
  return <div id="toast" role="status" aria-live="polite" className={msg ? "on" : ""}>{msg}</div>;
}
