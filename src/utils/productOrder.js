// Orden de la tienda ("Recomendados"): una sola lista que el vendedor ordena a su gusto.
//
// Cada producto tiene una clave de orden (menor = más arriba):
// - position (number, opcional): la que eligió el vendedor con las flechas o arrastrando.
// - sin position: menos la fecha de alta, o sea de más nuevo a más viejo. Una tienda que nunca ordenó nada se ve
//   como "Más recientes", y un producto recién cargado entra arriba de los que no se movieron.
// - "Arriba de todo" (flecha ↑) usa claves menores que TOP_BASE, más chicas que cualquier fecha: esos productos
//   siguen arriba aunque después se carguen productos nuevos (los nuevos entran justo debajo de ellos).
// - "Abajo de todo" (flecha ↓) usa la clave más grande + GAP: los productos nuevos nunca pasan por debajo.
// - Arrastrar ubica el producto justo después del que le quedó arriba en la vista (o justo antes del de abajo, si
//   quedó primero): la clave nueva es el punto medio entre sus vecinos en la tienda, así en una categoría no se
//   desordenan los productos de las otras, y lo que se acomoda debajo de un producto que está arriba de todo queda
//   fijo arriba con él. Si queda primero de toda la tienda equivale a ↑, y si queda último, a ↓.
//   Si los vecinos están tan juntos que no hay lugar entre sus claves (muchos arrastres al mismo hueco), se
//   renumera toda la tienda en el orden final.
//
// Las tiendas que ordenaron con la estrella (v0.8) tienen featuredRank (arriba de todo, en su orden) o demoted
// (abajo): se leen así hasta que el vendedor vuelve a mover ese producto, que pasa a tener position.

export const TOP_BASE = -1e12;
const TOP_THRESHOLD = -1e11; // claves menores: "arriba de todo", por encima de cualquier producto nuevo
const GAP = 1024;
const LEGACY_BOTTOM_BASE = 1e12;

// Fecha como número de segundos (con fracción: dos altas en el mismo segundo no empatan)
export const getTimeValue = (timestamp) => {
  if (!timestamp) return 0;
  if (typeof timestamp.seconds === 'number') return timestamp.seconds + (timestamp.nanoseconds || 0) / 1e9;
  return new Date(timestamp).getTime() / 1000 || 0;
};

export const getOrderKey = (product) => {
  if (typeof product.position === 'number') return product.position;
  if (typeof product.featuredRank === 'number') return TOP_BASE + product.featuredRank * GAP;
  if (product.demoted === true) return LEGACY_BOTTOM_BASE - getTimeValue(product.createdAt);
  return -getTimeValue(product.createdAt);
};

// El vendedor ordenó este producto (flechas, arrastre o la estrella de antes)
export const hasCustomOrder = (product) =>
  typeof product.position === 'number' || typeof product.featuredRank === 'number' || product.demoted === true;

// Arriba de todo: queda arriba también de los productos que se carguen después
export const isPinnedTop = (product) => getOrderKey(product) < TOP_THRESHOLD;

export const compareRecent = (a, b) => getTimeValue(b.createdAt) - getTimeValue(a.createdAt);

export const compareShopOrder = (a, b) => {
  const byKey = getOrderKey(a) - getOrderKey(b);
  if (byKey !== 0) return byKey;
  return compareRecent(a, b) || String(a.id).localeCompare(String(b.id));
};

// Claves para mandar un producto arriba o abajo de todo. `others` = el resto de los productos de la tienda.
export const getTopPosition = (others) => Math.min(TOP_BASE, ...others.map(getOrderKey)) - GAP;
export const getBottomPosition = (others) => (others.length > 0 ? Math.max(...others.map(getOrderKey)) + GAP : 0);

// Renumera toda la tienda en el orden dado (solo cuando no hay lugar entre dos claves). Los que quedan arriba de
// todo siguen debajo de TOP_BASE; el resto queda desde "menos ahora" para arriba, así los productos nuevos siguen
// entrando debajo de los de arriba de todo y arriba de los demás.
const renumberShop = (ordered, movedId) => {
  let topCount = 0;
  while (topCount < ordered.length && (ordered[topCount].id === movedId || isPinnedTop(ordered[topCount]))) topCount++;
  const base = -Date.now() / 1000;
  return ordered.map((product, i) => ({
    id: product.id,
    position: i < topCount ? TOP_BASE - (topCount - i) * GAP : base + (i - topCount) * GAP,
  }));
};

// Cambios para dejar `movedId` donde quedó en `viewOrder` (la vista del panel ya reordenada: una categoría o
// toda la tienda). `products` son todos los productos de la tienda. Devuelve [{ id, position }] (vacío si no
// cambia nada).
export const getMovePlacement = (products, viewOrder, movedId) => {
  const index = viewOrder.findIndex(p => p.id === movedId);
  const moved = products.find(p => p.id === movedId);
  if (index < 0 || !moved) return [];
  const others = products.filter(p => p.id !== movedId).sort(compareShopOrder);
  const below = viewOrder[index + 1];
  const above = viewOrder[index - 1];

  // Lugar en la tienda: justo después del que le quedó arriba en la vista, o justo antes del de abajo si quedó primero
  const anchorIndex = others.findIndex(p => p.id === (above || below)?.id);
  if (anchorIndex < 0) return [];
  const insertAt = above ? anchorIndex + 1 : anchorIndex;

  const previous = others[insertAt - 1];
  const next = others[insertAt];
  const currentKey = getOrderKey(moved);

  if (!previous) {
    // Primero de toda la tienda: arriba de todo (si ya lo estaba, no cambia nada)
    return next && currentKey < getOrderKey(next) && isPinnedTop(moved) ? [] : [{ id: movedId, position: getTopPosition(others) }];
  }
  if (!next) {
    return currentKey > getOrderKey(previous) ? [] : [{ id: movedId, position: getBottomPosition(others) }];
  }

  const low = getOrderKey(previous);
  const high = getOrderKey(next);
  if (currentKey > low && currentKey < high) return [];
  const middle = (low + high) / 2;
  if (middle > low && middle < high) return [{ id: movedId, position: middle }];
  return renumberShop([...others.slice(0, insertAt), moved, ...others.slice(insertAt)], movedId);
};
