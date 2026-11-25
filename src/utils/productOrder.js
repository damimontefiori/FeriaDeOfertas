// Orden de la tienda ("Recomendados"): primero los destacados, en el orden que eligió el vendedor; después el resto,
// de más nuevo a más viejo; al final, los que el vendedor mandó al final. Los vendidos siempre van últimos (eso lo
// resuelve ProductList antes de llegar acá).
//
// Campos opcionales del producto (no existen en los productos viejos ni se crean al darlos de alta):
// - featuredRank: number → destacado. Menor = más arriba. Ausente o null = no destacado.
// - demoted: true → "al final". Nunca convive con featuredRank (destacar lo limpia y viceversa).
// Los ranks son de toda la tienda: un destacado va primero en su categoría y también en "Todos".

export const isFeatured = (product) => typeof product.featuredRank === 'number';
export const isDemoted = (product) => !isFeatured(product) && product.demoted === true;
export const hasPlacement = (product) => isFeatured(product) || isDemoted(product);

const tier = (product) => (isFeatured(product) ? 0 : isDemoted(product) ? 2 : 1);

export const getTimestampValue = (timestamp) => {
  if (!timestamp) return 0;
  if (typeof timestamp.seconds === 'number') return timestamp.seconds;
  return Math.floor(new Date(timestamp).getTime() / 1000) || 0;
};

export const compareRecent = (a, b) => getTimestampValue(b.createdAt) - getTimestampValue(a.createdAt);

export const compareShopOrder = (a, b) => {
  const byTier = tier(a) - tier(b);
  if (byTier !== 0) return byTier;
  if (isFeatured(a) && a.featuredRank !== b.featuredRank) return a.featuredRank - b.featuredRank;
  return compareRecent(a, b);
};

// Rank para un producto que se destaca: queda primero entre todos los destacados de la tienda
export const getTopFeaturedRank = (products) => {
  const ranks = products.filter(isFeatured).map(p => p.featuredRank);
  return ranks.length > 0 ? Math.min(...ranks) - 1 : 0;
};

// Reordena destacados que se ven juntos (ej. los de una categoría) repartiendo entre ellos los mismos ranks que ya
// tenían: así cambia su orden sin moverlos respecto de los destacados de otras categorías. Devuelve solo los cambios.
export const reorderFeaturedRanks = (orderedProducts) => {
  let ranks = orderedProducts.map(p => p.featuredRank).sort((a, b) => a - b);
  // Con ranks repetidos (ej. destacados al mismo tiempo desde dos dispositivos) el reparto no cambiaría nada
  if (new Set(ranks).size !== ranks.length) ranks = ranks.map((_, i) => ranks[0] + i);
  return orderedProducts
    .map((product, i) => ({ id: product.id, featuredRank: ranks[i], demoted: false }))
    .filter((change, i) => orderedProducts[i].featuredRank !== change.featuredRank);
};
