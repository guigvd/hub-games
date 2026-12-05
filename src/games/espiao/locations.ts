export type LocTheme = { id: string; name: string; locs: string[] };

export const LOC_THEMES: LocTheme[] = [
  {
    id: "dia-a-dia",
    name: "Dia a dia",
    locs: [
      "Escola", "Hospital", "Supermercado", "Padaria", "Banco", "Cinema", "Biblioteca", "Academia",
      "Aeroporto", "Rodoviária", "Farmácia", "Restaurante", "Shopping", "Igreja", "Delegacia",
      "Posto de gasolina", "Salão de beleza", "Oficina mecânica", "Escritório", "Parque",
      "Estádio de futebol", "Universidade", "Hotel", "Lavanderia",
    ],
  },
  {
    id: "viagem",
    name: "Viagem e aventura",
    locs: [
      "Praia", "Cruzeiro", "Acampamento", "Montanha", "Safári", "Estação de esqui", "Parque de diversões",
      "Zoológico", "Aquário", "Museu", "Castelo", "Vulcão", "Floresta amazônica", "Deserto",
      "Ilha deserta", "Submarino", "Estação espacial", "Navio pirata", "Cassino", "Parque aquático",
      "Fazenda", "Cachoeira", "Trem", "Pista de patinação",
    ],
  },
  {
    id: "festas",
    name: "Festas e eventos",
    locs: [
      "Casamento", "Festa junina", "Carnaval", "Show de rock", "Formatura", "Aniversário infantil",
      "Churrasco", "Balada", "Festival de música", "Feira de ciências", "Natal em família", "Réveillon",
      "Jogo de futebol", "Circo", "Teatro", "Convenção de games", "Corrida de rua", "Feira gastronômica",
      "Casa de praia", "Karaokê", "Luau", "Festa de Halloween", "Baile de gala", "Show de stand-up",
    ],
  },
];
