# Jogos com os amigos (hub)

Site com vários jogos para jogar online com amigos. A página inicial mostra cards com uma frase explicando cada jogo.

Feito com **Vite + React + TypeScript**. Salas em tempo real com **Supabase Realtime**. Publicação na **Vercel**.

## Jogos

| Jogo | Situação |
| --- | --- |
| Quem Sou Eu | Disponível (React + TypeScript, em `/quem-sou-eu`) |
| O Espião | Disponível (React + TypeScript, em `/espiao`) |
| Stop | Disponível (React + TypeScript, em `/stop`) |
| Tapple | Disponível (React + TypeScript, em `/tapple`) |
| Just One | Em breve |
| Lobisomem | Em breve |

Para adicionar ou editar um card, mexa em `src/games.ts`. Quando um jogo ganhar o campo `route`, ele vira "Disponível".

**Limite: 10 jogadores por sala** em todos os jogos (10 avatares: Gato, Cachorro, Panda, Raposa, Coruja, Sapo, Robô, Alien, Leão e Macaco). A versão clássica em `public/quem-sou-eu-classico` continua com 8.

### O Espião

- De 3 a 10 jogadores. Todos recebem o mesmo local, menos o(s) espião(ões). **O anfitrião escolhe quantos espiões** (sempre minoria: 3-4 jogadores = 1, 5-6 = até 2, 7-8 = até 3, 9-10 = até 4). Os espiões não sabem quem são os outros.
- Cada um pergunta algo a outra pessoa, que responde em voz alta e passa a perguntar (não vale perguntar de volta a quem acabou de perguntar).
- **Acusar**: qualquer jogador ativo pode acusar alguém, uma vez por rodada. Se a maioria dos votantes concordar, a pessoa é revelada. O relógio fica parado durante a votação.
- **Espião adivinha o local**: se acertar, os espiões vencem. Se errar, ele é descoberto.
- **Civis vencem** quando todos os espiões são descobertos. **Espiões vencem** se o tempo acabar, se os civis acusarem um inocente ou se um espião acertar o local.
- **Pontos**: acusador que descobre um espião +1. Civis vencem: cada civil +2. Espiões vencem: cada espião não descoberto +4 (+2 para quem acertou o local).
- Tema dos locais (Dia a dia, Viagem e aventura, Festas e eventos), tempo da rodada (5, 8 ou 10 min) e número de espiões ficam no lobby.
- O papel e o local de cada jogador vão em mensagens privadas (o anfitrião manda a cada um só o que é dele), mas tudo passa pelo mesmo canal: serve para jogar entre amigos, não para torneios.

### Stop

- De 2 a 10 jogadores. Cada rodada sorteia uma letra (todas de A a Z, sem repetir até acabarem) e todos escrevem ao mesmo tempo uma palavra por categoria.
- O anfitrião escolhe no lobby de 5 a 10 categorias (24 prontas, mais as que ele criar) e o tempo da rodada (1, 2 ou 3 min). Padrão: Nome, Animal, Cidade, Comida, Objeto, Profissão, Cor e Marca.
- Quem preencher tudo toca em **STOP!**; os outros têm 10 segundos para terminar. Sem STOP, vale o tempo. O anfitrião também pode parar a rodada.
- **Conferência**: todos veem as respostas de todos e podem contestar. A resposta é anulada quando mais da metade dos outros jogadores contesta.
- **Pontos**: resposta única 10, repetida 5. Em branco, anulada ou que não comece com a letra: 0. Quem apertou STOP leva +5 se acertou tudo.
- Com letras difíceis pode ser que ninguém preencha tudo: o tempo (ou o botão "Parar a rodada") encerra.
- Quem entra no meio da rodada joga a partir da próxima.

### Tapple

- De 2 a 10 jogadores, cada um no seu celular. A cada rodada sai uma categoria: de **palavras** ("coisas que têm em escola") ou de **frases** engraçadas ("frases que toda mãe fala"). O anfitrião escolhe mistas, só palavras ou só frases, e pode criar categorias próprias.
- Na sua vez, diga **em voz alta** uma palavra (ou frase começando com a letra) e toque na letra. Ela some para todos. Tempo por vez: 8, 12 ou 16 s (anfitrião escolhe). Sem tempo, perde. O anfitrião escolhe as letras: **sem as difíceis** (20, sem K, Q, W, X, Y e Z, padrão) ou **todas** (26).
- **Contestar**: os outros podem contestar a última jogada. Com mais da metade contestando, o jogador perde.
- **Quem perde** (anfitrião escolhe): **sai da rodada** (o último que sobra ganha 1 ponto; se as letras acabarem, todos que sobraram ganham 1) ou **só perde 1 ponto** e segue jogando (a rodada acaba quando as letras acabam ou o anfitrião encerra).
- Quem entra no meio da rodada joga a partir da próxima. O ranking final soma as rodadas.

## Rodar no seu PC

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera a pasta dist
```

## Publicar na Vercel

1. Suba **todos os arquivos desta pasta** na raiz do repositório do GitHub (sem a pasta `node_modules`).
2. Na Vercel, o projeto já deve estar com o preset **Vite**. Se for um projeto novo, importe o repositório e use esse preset (Build Command `npm run build`, Output `dist`). Sem variáveis de ambiente.
3. Clique em **Deploy**.

O `vercel.json` faz as rotas do React Router funcionarem ao recarregar a página (por exemplo, `/quem-sou-eu`) e deixa a pasta `quem-sou-eu-classico` fora do redirecionamento.

Se o repositório já tinha o `index.html` do jogo antigo na raiz, **apague-o**: ele agora fica em `public/quem-sou-eu-classico/index.html`.

## Estrutura

```
index.html                         entrada do Vite
src/main.tsx, src/App.tsx          início do React e rotas (/, /quem-sou-eu, /espiao)
src/games.ts                       lista de jogos (cards do hub)
src/pages/Hub.tsx                  página inicial
src/components/GameCard.tsx        card de jogo
src/shared/room.ts                 sala em tempo real (Supabase), usada por todos os jogos
src/shared/roster.ts               jogadores da sala, ordem e avatares sem repetir
src/shared/ui.tsx                  barra de topo, código da sala, jogadores, avatares
src/shared/avatars.tsx, game.css   8 avatares em SVG e o visual dos jogos
src/shared/storage.ts, util.ts     armazenamento local e funções comuns
src/games/quem-sou-eu/             engine.ts (regras), QuemSouEu.tsx (telas), Table.tsx, words.ts (temas)
src/games/espiao/                  engine.ts (regras), Espiao.tsx (telas), locations.ts (locais), spy.css
src/games/tapple/                  engine.ts (regras), categories.ts, Tapple.tsx (telas), tapple.css
src/games/stop/                    engine.ts (regras), score.ts (pontuação), categories.ts, Stop.tsx (telas), stop.css
public/quem-sou-eu-classico/       versão antiga em JavaScript puro (reserva; pode apagar depois)
vercel.json                        rotas da Vercel
```

### Como um jogo novo se encaixa

1. Criar a pasta `src/games/<jogo>/` com o motor (regras, roda no navegador do anfitrião) e as telas.
2. Usar `Room` de `src/shared/room.ts` para criar/entrar na sala e trocar mensagens.
3. Adicionar a rota em `src/App.tsx` e o card em `src/games.ts`.

## Supabase

A URL e a chave pública do Supabase ficam em `src/shared/room.ts`. Em **Realtime > Settings**, deixe **Allow public access** ligado. Nunca coloque a chave `secret` ou `service_role` no código.

## Próximos passos

1. Just One e Lobisomem.
2. Fazer o Quem Sou Eu usar também `Roster` e `ui.tsx` (hoje só o Espião usa).
