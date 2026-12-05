import GameCard from "../components/GameCard";
import { GAMES } from "../games";

export default function Hub() {
  return (
    <main className="hwrap">
      <header className="hhero">
        <h1>Jogos com os amigos</h1>
        <p className="hlead">Escolha um jogo, crie uma sala e mande o código ou o link para a galera entrar.</p>
      </header>
      <section className="hgrid" aria-label="Jogos">
        {GAMES.map((g) => (
          <GameCard key={g.id} game={g} />
        ))}
      </section>
      <footer className="hfoot">Mais jogos a caminho.</footer>
    </main>
  );
}
