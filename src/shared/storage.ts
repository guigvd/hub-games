/** Mesmas chaves do jogo antigo (qse.*), para manter nome, avatar e temas já salvos. */
export const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem("qse." + k);
      return v == null ? d : (JSON.parse(v) as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem("qse." + k, JSON.stringify(v));
    } catch {
      /* sem armazenamento: segue sem salvar */
    }
  },
};

/** Cada aba é um jogador: o id fica na sessão da aba, então recarregar mantém o lugar. */
export function getUid(): string {
  let id: string | null = null;
  try {
    id = sessionStorage.getItem("qse.uid");
  } catch {
    /* ignora */
  }
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    try {
      sessionStorage.setItem("qse.uid", id);
    } catch {
      /* ignora */
    }
  }
  return id;
}

export const UID = getUid();
