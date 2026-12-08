// Recordes (melhor tempo, melhor volta e maior pontuacao) salvos no localStorage.
// Tem try/catch em tudo porque o localStorage pode estar bloqueado, cheio ou com lixo, e isso nao
// pode quebrar o jogo. O storage pode ser passado de fora pros testes.

const KEY = 'kartRacing3d.records.v1';

/**
 * @typedef {object} Records
 * @property {number | null} bestTime melhor tempo de corrida (s)
 * @property {number | null} bestLap melhor volta (s)
 * @property {number | null} bestScore melhor pontuacao total
 */

const empty = () => ({ bestTime: null, bestLap: null, bestScore: null });
const valid = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

// pega o localStorage, ou null se nao tiver (so de acessar ja pode dar erro em alguns navegadores)
export function browserStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ getItem: (k: string) => string | null, setItem: (k: string, v: string) => void } | null} [storage]
 */
export function createRecords(storage = browserStorage()) {
  /** @type {Records} */
  let data = empty();

  function load() {
    try {
      const raw = storage?.getItem(KEY);
      if (!raw) return empty();
      const o = JSON.parse(raw);
      return { bestTime: valid(o?.bestTime), bestLap: valid(o?.bestLap), bestScore: valid(o?.bestScore) };
    } catch {
      return empty();
    }
  }
  function save() {
    try {
      storage?.setItem(KEY, JSON.stringify(data));
      return storage != null;
    } catch {
      return false; // nao salvou, mas vale enquanto o jogo estiver aberto
    }
  }
  data = load();

  return {
    /** @returns {Records} copia dos recordes */
    get() {
      return { ...data };
    },
    /**
     * Salva o resultado de uma corrida e diz o que foi recorde.
     * @param {{ time: number | null, bestLap: number | null, score: number }} result
     *   time/bestLap = null se o jogador nao terminou
     */
    submit({ time, bestLap, score }) {
      const before = data;
      const t = valid(time);
      const l = valid(bestLap);
      const sc = valid(score);
      const next = { ...before };
      const out = { newBestTime: false, newBestLap: false, newBestScore: false, previous: { ...before } };
      if (t !== null && (before.bestTime === null || t < before.bestTime)) {
        next.bestTime = t;
        out.newBestTime = true;
      }
      if (l !== null && (before.bestLap === null || l < before.bestLap)) {
        next.bestLap = l;
        out.newBestLap = true;
      }
      if (sc !== null && (before.bestScore === null || sc > before.bestScore)) {
        next.bestScore = sc;
        out.newBestScore = true;
      }
      data = next;
      if (out.newBestTime || out.newBestLap || out.newBestScore) out.saved = save();
      else out.saved = true;
      return { ...out, records: { ...data } };
    },
    // apaga os recordes
    clear() {
      data = empty();
      save();
    },
  };
}
