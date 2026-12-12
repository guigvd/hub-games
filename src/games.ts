export type Game = {
  id: string;
  name: string;
  tagline: string;
  players: string;
  /** Rota dentro do site. Quando existe (route ou href), o jogo está disponível. */
  route?: string;
  href?: string;
  color: string;
  emoji: string;
};

/** Para adicionar um jogo novo ao hub, basta incluir um item aqui. */
export const GAMES: Game[] = [
  {
    id: "quem-sou-eu",
    name: "Quem Sou Eu",
    tagline: "Todo mundo vê a sua palavra, menos você: pergunte e descubra quem é.",
    players: "2 a 10 jogadores",
    route: "/quem-sou-eu",
    color: "#FFD23F",
    emoji: "🎭",
  },
  {
    id: "espiao",
    name: "O Espião",
    tagline: "Todos sabem o local, menos o espião: descubra quem é ele antes que ele descubra o lugar.",
    players: "3 a 10 jogadores",
    route: "/espiao",
    color: "#FF6B6B",
    emoji: "🕵️",
  },
  {
    id: "stop",
    name: "Stop",
    tagline: "Uma letra sorteada, várias categorias: seja o mais rápido a preencher tudo.",
    players: "2 a 10 jogadores",
    route: "/stop",
    color: "#4ECDC4",
    emoji: "✍️",
  },
  {
    id: "tapple",
    name: "Tapple",
    tagline: "Uma categoria e 26 letras que somem: diga uma palavra (ou frase) antes que o tempo acabe.",
    players: "2 a 10 jogadores",
    route: "/tapple",
    color: "#F59E0B",
    emoji: "⏱️",
  },
  {
    id: "just-one",
    name: "Just One",
    tagline: "Todos dão uma dica de uma palavra só, mas dicas repetidas são anuladas.",
    players: "3 a 10 jogadores",
    color: "#A78BFA",
    emoji: "💡",
  },
  {
    id: "lobisomem",
    name: "Lobisomem",
    tagline: "Papéis secretos, debate de dia e votos: descubra quem são os lobos da vila.",
    players: "5 a 10 jogadores",
    color: "#94A3B8",
    emoji: "🐺",
  },
];
