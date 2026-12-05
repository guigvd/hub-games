import { Avatar } from "../../shared/avatars";
import { plural } from "../../shared/util";
import type { GState, Player } from "./engine";

const wsize = (w: string) => (w.length <= 8 ? "w1" : w.length <= 14 ? "w2" : w.length <= 22 ? "w3" : "w4");

function Seat({ p, top, st, me, reveal }: { p: Player; top: boolean; st: GState; me: string; reveal: boolean }) {
  const mine = p.u === me;
  const turn = st.v === "play" && st.g === p.u;
  let card;
  if (!p.i && (st.v === "play" || st.v === "round")) {
    card = (
      <div className="wcard wait">
        <span>Entra na próxima rodada</span>
      </div>
    );
  } else if (reveal || !mine || p.d) {
    card = (
      <div className={"wcard " + wsize(p.w || "") + (p.d ? " done" : "")}>
        <span>{p.w}</span>
      </div>
    );
  } else {
    card = (
      <div className="wcard q">
        <span>?</span>
      </div>
    );
  }
  const info = (
    <div className="info">
      <b>
        {p.n}
        {mine ? " (você)" : ""}
      </b>
      <small>
        {p.s} {plural(p.s, "ponto", "pontos")}
      </small>
    </div>
  );
  const face = (
    <div className="avw">
      <div className="face">
        <Avatar i={p.a} />
      </div>
      {p.d && p.r ? <span className="medal">{p.r}º</span> : null}
    </div>
  );
  return (
    <div className={"seat" + (turn ? " turn" : "") + (p.o ? "" : " off") + (mine ? " me" : "")}>
      {top ? (
        <>
          {info}
          {face}
          {card}
        </>
      ) : (
        <>
          {card}
          {face}
          {info}
        </>
      )}
    </div>
  );
}

/** Mesa com os jogadores sentados, cada um com a sua palavra (a sua aparece como "?"). */
export default function Table({ st, me, reveal }: { st: GState; me: string; reveal: boolean }) {
  const pl = st.pl || [];
  const half = Math.ceil(pl.length / 2);
  return (
    <div className="room">
      <div className="seats">
        {pl.slice(0, half).map((p) => (
          <Seat key={p.u} p={p} top st={st} me={me} reveal={reveal} />
        ))}
      </div>
      <div className="table">
        <small>Tema</small>
        <b>{st.cfg?.th}</b>
        <span>Rodada {st.rd}</span>
      </div>
      <div className="seats">
        {pl.slice(half).map((p) => (
          <Seat key={p.u} p={p} top={false} st={st} me={me} reveal={reveal} />
        ))}
      </div>
    </div>
  );
}
