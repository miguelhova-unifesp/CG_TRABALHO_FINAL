// Contas pra converter posicao no mundo -> pixel do mini-mapa. Vista de cima, com +Z pra cima e +X pra
// esquerda (igual o jogador ve no 3D).

/**
 * @param {ArrayLike<number>} xs
 * @param {ArrayLike<number>} zs
 * @param {number} size lado do mini-mapa (px)
 * @param {number} [padding] px
 */
export function createMinimapLayout(xs, zs, size, padding = 10) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    x0 = Math.min(x0, xs[i]);
    x1 = Math.max(x1, xs[i]);
    z0 = Math.min(z0, zs[i]);
    z1 = Math.max(z1, zs[i]);
  }
  const w = x1 - x0 || 1;
  const h = z1 - z0 || 1;
  const scale = (size - 2 * padding) / Math.max(w, h);
  // centraliza no eixo menor
  const offX = (size - w * scale) / 2;
  const offY = (size - h * scale) / 2;
  return {
    scale,
    // x do mundo -> px (espelhado)
    toX: (x) => size - offX - (x - x0) * scale,
    // z do mundo -> px (+Z pra cima)
    toY: (z) => size - offY - (z - z0) * scale,
  };
}
