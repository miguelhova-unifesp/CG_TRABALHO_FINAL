import { describe, expect, it } from 'vitest';
import { createRecords } from '../src/race/records.js';

/** localStorage de mentira. */
function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}
const KEY = 'kartRacing3d.records.v1';

describe('recorde pessoal (localStorage)', () => {
  it('comeca sem recorde; a 1a corrida e recorde de tudo e fica salva', () => {
    const store = fakeStorage();
    const rec = createRecords(store);
    expect(rec.get()).toEqual({ bestTime: null, bestLap: null, bestScore: null });
    const r = rec.submit({ time: 150, bestLap: 49.5, score: 2400 });
    expect(r).toMatchObject({ newBestTime: true, newBestLap: true, newBestScore: true, saved: true });
    expect(r.records).toEqual({ bestTime: 150, bestLap: 49.5, bestScore: 2400 });
    expect(JSON.parse(store.map.get(KEY))).toEqual(r.records);
  });

  it('persiste entre sessoes (novo createRecords le o que foi salvo)', () => {
    const store = fakeStorage();
    createRecords(store).submit({ time: 160, bestLap: 52, score: 1800 });
    expect(createRecords(store).get()).toEqual({ bestTime: 160, bestLap: 52, bestScore: 1800 });
  });

  it('melhor tempo = o MENOR; melhor pontuacao = a MAIOR; cada um independente', () => {
    const rec = createRecords(fakeStorage());
    rec.submit({ time: 150, bestLap: 50, score: 2000 });
    const worse = rec.submit({ time: 170, bestLap: 55, score: 1500 });
    expect(worse).toMatchObject({ newBestTime: false, newBestLap: false, newBestScore: false });
    expect(rec.get()).toEqual({ bestTime: 150, bestLap: 50, bestScore: 2000 });
    const mixed = rec.submit({ time: 155, bestLap: 48, score: 2600 });
    expect(mixed).toMatchObject({ newBestTime: false, newBestLap: true, newBestScore: true });
    expect(mixed.records).toEqual({ bestTime: 150, bestLap: 48, bestScore: 2600 });
    expect(mixed.previous).toEqual({ bestTime: 150, bestLap: 50, bestScore: 2000 });
  });

  it('empate nao e recorde novo', () => {
    const rec = createRecords(fakeStorage());
    rec.submit({ time: 150, bestLap: 50, score: 2000 });
    expect(rec.submit({ time: 150, bestLap: 50, score: 2000 })).toMatchObject({ newBestTime: false, newBestScore: false });
  });

  it('corrida sem terminar (tempo/volta nulos) so conta a pontuacao', () => {
    const rec = createRecords(fakeStorage());
    const r = rec.submit({ time: null, bestLap: null, score: 900 });
    expect(r).toMatchObject({ newBestTime: false, newBestLap: false, newBestScore: true });
    expect(rec.get()).toEqual({ bestTime: null, bestLap: null, bestScore: 900 });
  });

  it('valores invalidos (NaN, negativo, texto) sao ignorados', () => {
    const rec = createRecords(fakeStorage());
    const r = rec.submit({ time: NaN, bestLap: -3, score: 'abc' });
    expect(r).toMatchObject({ newBestTime: false, newBestLap: false, newBestScore: false });
    expect(rec.get()).toEqual({ bestTime: null, bestLap: null, bestScore: null });
  });

  it('JSON corrompido ou campos estranhos no armazenamento: comeca vazio, sem lancar', () => {
    expect(createRecords(fakeStorage({ [KEY]: '{nao e json' })).get()).toEqual({ bestTime: null, bestLap: null, bestScore: null });
    expect(createRecords(fakeStorage({ [KEY]: '"texto"' })).get().bestTime).toBeNull();
    expect(createRecords(fakeStorage({ [KEY]: JSON.stringify({ bestTime: 'x', bestLap: -1, bestScore: 5 }) })).get()).toEqual({
      bestTime: null,
      bestLap: null,
      bestScore: 5,
    });
  });

  it('armazenamento que lanca (modo privado/bloqueado/cheio): nunca quebra e continua valendo na sessao', () => {
    const broken = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    const rec = createRecords(broken);
    expect(rec.get().bestTime).toBeNull();
    const r = rec.submit({ time: 150, bestLap: 50, score: 2000 });
    expect(r.newBestTime).toBe(true);
    expect(r.saved).toBe(false);
    expect(rec.get().bestTime).toBe(150); // na memoria da sessao
    expect(rec.submit({ time: 140, bestLap: 50, score: 2000 }).newBestTime).toBe(true);
  });

  it('sem armazenamento nenhum (null) tambem funciona', () => {
    const rec = createRecords(null);
    expect(rec.submit({ time: 150, bestLap: 50, score: 2000 }).newBestTime).toBe(true);
    expect(rec.get().bestScore).toBe(2000);
  });

  it('clear apaga os recordes', () => {
    const store = fakeStorage();
    const rec = createRecords(store);
    rec.submit({ time: 150, bestLap: 50, score: 2000 });
    rec.clear();
    expect(rec.get()).toEqual({ bestTime: null, bestLap: null, bestScore: null });
    expect(createRecords(store).get().bestTime).toBeNull();
  });
});
