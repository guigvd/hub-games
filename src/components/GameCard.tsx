import { Link } from "react-router-dom";
import type { Game } from "../games";

export default function GameCard({ game }: { game: Game }) {
  const open = !!(game.route || game.href);
  const inner = (
    <>
      <div className="gart" style={{ background: game.color }} aria-hidden="true">
        <span>{game.emoji}</span>
      </div>
      <div className="gbody">
        <div className="ghead">
          <h2>{game.name}</h2>
          {open ? <span className="htag on">Disponível</span> : <span className="htag">Em breve</span>}
        </div>
        <p>{game.tagline}</p>
        <small>{game.players}</small>
      </div>
    </>
  );
  if (game.route)
    return (
      <Link className="gcard" to={game.route}>
        {inner}
        <span className="ggo">Jogar</span>
      </Link>
    );
  return open ? (
    <a className="gcard" href={game.href}>
      {inner}
      <span className="ggo">Jogar</span>
    </a>
  ) : (
    <div className="gcard soon" aria-disabled="true">
      {inner}
    </div>
  );
}
