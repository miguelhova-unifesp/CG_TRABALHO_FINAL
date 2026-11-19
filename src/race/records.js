// Recorde pessoal (melhor tempo de corrida, melhor volta e melhor pontuacao) no localStorage. Tudo com
// try/catch: modo privado, armazenamento cheio ou bloqueado, JSON corrompido ou valores estranhos nunca
// quebram o jogo (cai para "sem recorde"). O armazenamento e injetavel para os testes.

const KEY = 'kartRacing3d.records.v1';

/**
 * @typedef {object} Records
 * @property {number | null} bestTime melhor tempo de corrida (s) - so corridas em que o jogador terminou
 * @property {number | null} bestLap melhor volta (s)
 * @property {number | null} bestScore melhor pontuacao total
 */

const empty = () => ({ bestTime: null, bestLap: null, bestScore: null });
const valid = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** localStorage do navegador, ou null se nao existe/esta bloqueado (so acessar a propriedade pode lancar). */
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
      return false; // sem persistencia: continua valendo na sessao
    }
  }
  data = load();

  return {
    /** @returns {Records} copia dos recordes atuais */
    get() {
      return { ...data };
    },
    /**
     * Registra o resultado de uma corrida e devolve o que virou recorde.
     * @param {{ time: number | null, bestLap: number | null, score: number }} result
     *   time/bestLap = null quando o jogador nao terminou (tempo estimado nao vale como recorde)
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
    /** Apaga os recordes (so nesta sessao e no armazenamento, se der). */
    clear() {
      data = empty();
      save();
    },
  };
}
