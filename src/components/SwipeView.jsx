import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ShoppingCart, MessageCircle, Share2, Settings2 } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { useThemeColor } from '../hooks/useThemeColor';

// "Vista TikTok": los productos a pantalla completa, de a uno. Deslizar a la izquierda pasa al siguiente y a la
// derecha vuelve al anterior (scroll horizontal nativo con snap: el mismo "enganche" con inercia del celular).
// Las fotos de un producto se pasan tocando la mitad derecha (siguiente) o izquierda (anterior), con barritas
// arriba como en las historias. Abajo, título, precio, descripción ("más") y acciones; a la derecha, la columna
// de acciones secundarias, como en TikTok.
// Solo se dibujan el producto actual y sus vecinos: con cientos de productos sigue ágil.
// Es un modal más (useModal): "atrás" la cierra y la página de atrás no se mueve. La barra del navegador se pone
// negra mientras está abierta.
const RENDER_AROUND = 1;
// Descripciones de hasta este largo (y de una línea) entran en dos renglones: se muestran sin "más"
const SHORT_DESCRIPTION = 90;

const SwipeView = ({
  products,
  initialIndex = 0,
  onClose,
  isOwner,
  showBuyButton,
  showConditionBadge,
  hasValidCategory,
  formatPrice,
  onBuy,
  onAsk,
  onShare,
  onManage,
}) => {
  const trackRef = useRef(null);
  const start = Math.max(0, Math.min(initialIndex, products.length - 1));
  const indexRef = useRef(start);
  const [index, setIndex] = useState(start);
  const [photoIndexes, setPhotoIndexes] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [swiped, setSwiped] = useState(false);
  const total = products.length;
  const slideCount = total + 1; // + la tarjeta final

  useModal(true, onClose);
  useThemeColor('#000000');

  // Arranca en el producto pedido (ej. el primero de la página que se estaba viendo)
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = indexRef.current * track.clientWidth;
  }, []);

  // Al girar el celular o cambiar el tamaño, vuelve a alinear con el producto actual
  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(() => { track.scrollLeft = indexRef.current * track.clientWidth; });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const goTo = (target) => {
    const track = trackRef.current;
    if (!track) return;
    const next = Math.max(0, Math.min(slideCount - 1, target));
    track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' });
  };

  // En la compu, las flechas del teclado también pasan de producto
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'ArrowRight') goTo(indexRef.current + 1);
      if (event.key === 'ArrowLeft') goTo(indexRef.current - 1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [slideCount]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const next = Math.round(track.scrollLeft / track.clientWidth);
    if (next !== indexRef.current && next >= 0 && next < slideCount) {
      indexRef.current = next;
      setIndex(next);
      setExpandedId(null);
      setSwiped(true);
    }
  };

  // Tocar la foto: mitad derecha = siguiente foto, mitad izquierda = anterior
  const handlePhotoTap = (product, photoCount) => (event) => {
    if (photoCount < 2) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const forward = event.clientX - rect.left > rect.width * 0.4;
    setPhotoIndexes(prev => {
      const current = prev[product.id] || 0;
      const next = Math.max(0, Math.min(photoCount - 1, current + (forward ? 1 : -1)));
      return { ...prev, [product.id]: next };
    });
  };

  const sideButton = 'flex flex-col items-center gap-1 text-white text-[11px] font-bold drop-shadow';
  const sideIcon = 'w-12 h-12 rounded-full bg-white/15 backdrop-blur-md flex items-center justify-center hover:bg-white/25 transition-colors';

  const renderSlide = (product) => {
    const photos = product.finalImageUrls?.length ? product.finalImageUrls : [];
    const photoIndex = Math.min(photoIndexes[product.id] || 0, Math.max(0, photos.length - 1));
    const photo = photos[photoIndex];
    const sold = product.status === 'sold';
    const expanded = expandedId === product.id;
    const canBuy = !isOwner && !sold && showBuyButton;

    return (
      <>
        {/* Fondo: la misma foto, desenfocada, para que la foto entera no quede sobre negro liso */}
        {photo && <img src={photo} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-50" />}

        {/* Foto entera (sin recortes). Tocar a la derecha o a la izquierda cambia de foto */}
        <div className="absolute inset-0 flex items-center justify-center" onClick={handlePhotoTap(product, photos.length)}>
          {photo ? (
            <img
              src={photo}
              alt={`${product.title}${photos.length > 1 ? ` (foto ${photoIndex + 1} de ${photos.length})` : ''}`}
              draggable={false}
              className={`max-w-full max-h-full object-contain ${sold ? 'grayscale' : ''}`}
            />
          ) : (
            <span className="text-6xl">📷</span>
          )}
        </div>

        {/* Barritas de las fotos, como en las historias */}
        {photos.length > 1 && (
          <div className="absolute top-2 inset-x-3 flex gap-1 pointer-events-none" aria-hidden="true">
            {photos.map((_, i) => (
              <span key={i} className={`h-1 flex-1 rounded-full ${i === photoIndex ? 'bg-white' : 'bg-white/35'}`} />
            ))}
          </div>
        )}

        {/* Info y acciones sobre un degradé (la parte transparente deja tocar la foto) */}
        <div className="absolute inset-x-0 bottom-0 pt-24 bg-gradient-to-t from-black/90 via-black/55 to-transparent pointer-events-none">
          <div className="max-w-xl mx-auto px-4 pb-5 pointer-events-auto">
            <div className="flex items-end gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                  {sold ? (
                    <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-red-600">VENDIDO</span>
                  ) : showConditionBadge && (
                    <span className={`px-2 py-0.5 rounded-md text-xs font-bold uppercase tracking-wide ${product.condition === 'new' ? 'bg-green-500' : 'bg-orange-400/90'}`}>
                      {product.condition === 'new' ? 'Nuevo' : 'Usado'}
                    </span>
                  )}
                  {hasValidCategory(product) && (
                    <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-white/20 backdrop-blur-sm">{product.category}</span>
                  )}
                </div>
                <h2 className="text-lg font-bold leading-snug line-clamp-2 drop-shadow">{product.title}</h2>
                <p className="text-2xl font-extrabold drop-shadow">{sold ? 'Vendido' : formatPrice(product.price)}</p>
                {product.description && (
                  product.description.length <= SHORT_DESCRIPTION && !product.description.includes('\n') ? (
                    <p className="mt-1 text-sm text-white/85">{product.description}</p>
                  ) : expanded ? (
                    <div className="mt-1 max-h-[40vh] overflow-y-auto overscroll-contain pr-1">
                      <p className="text-sm text-white/90 whitespace-pre-wrap">{product.description}</p>
                      <button type="button" onClick={() => setExpandedId(null)} className="mt-1 text-sm font-bold text-white/80">menos</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setExpandedId(product.id)} className="mt-1 text-left text-sm text-white/85 w-full" aria-label="Ver la descripción completa">
                      <span className="line-clamp-2">{product.description}</span>
                      <span className="font-bold text-white">más</span>
                    </button>
                  )
                )}
              </div>

              {/* Columna de acciones, como en TikTok */}
              <div className="flex flex-col items-center gap-4 shrink-0 pb-1">
                {!isOwner && !sold && (
                  <button type="button" onClick={() => onAsk(product)} className={sideButton} aria-label={`Consultar por WhatsApp: ${product.title}`}>
                    <span className={sideIcon}><MessageCircle size={24} /></span>
                    Consultar
                  </button>
                )}
                <button type="button" onClick={() => onShare(product)} className={sideButton} aria-label={`Compartir ${product.title}`}>
                  <span className={sideIcon}><Share2 size={22} /></span>
                  Compartir
                </button>
              </div>
            </div>

            {isOwner ? (
              <button type="button" onClick={() => onManage(product)} className="mt-3 w-full py-3 rounded-xl bg-white text-gray-900 font-bold flex items-center justify-center gap-2 hover:bg-gray-100 transition-colors">
                <Settings2 size={18} /> Gestionar
              </button>
            ) : canBuy ? (
              <button type="button" onClick={() => onBuy(product)} className="mt-3 w-full py-3 rounded-xl bg-yellow-400 text-gray-900 font-bold flex items-center justify-center gap-2 hover:bg-yellow-500 transition-colors active:scale-[0.98]">
                <ShoppingCart size={20} /> Comprar
              </button>
            ) : !sold && (
              <button type="button" onClick={() => onAsk(product)} className="mt-3 w-full py-3 rounded-xl bg-green-600 text-white font-bold flex items-center justify-center gap-2 hover:bg-green-700 transition-colors">
                <MessageCircle size={20} /> Preguntar por WhatsApp
              </button>
            )}
          </div>
        </div>
      </>
    );
  };

  const onEndSlide = index >= total;
  const arrowClass = 'hidden [@media(hover:hover)]:flex absolute top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors';

  return (
    <div className="fixed inset-0 z-50 bg-black text-white select-none" role="dialog" aria-modal="true" aria-label="Vista TikTok">
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="no-scrollbar flex w-full h-full overflow-x-auto overflow-y-hidden overscroll-x-contain snap-x snap-mandatory"
      >
        {products.map((product, i) => (
          <section
            key={product.id}
            className="relative w-full h-full shrink-0 snap-center snap-always overflow-hidden"
            aria-label={product.title}
            aria-hidden={i !== index}
          >
            {Math.abs(i - index) <= RENDER_AROUND && renderSlide(product)}
          </section>
        ))}

        {/* Tarjeta final */}
        <section className="relative w-full h-full shrink-0 snap-center snap-always flex flex-col items-center justify-center gap-4 px-8 text-center" aria-hidden={!onEndSlide}>
          <p className="text-5xl">🎉</p>
          <p className="text-xl font-bold">¡Viste todos los productos!</p>
          <button type="button" onClick={onClose} className="px-6 py-3 rounded-xl bg-white text-gray-900 font-bold hover:bg-gray-100 transition-colors">
            Volver al catálogo
          </button>
          {total > 1 && (
            <button type="button" onClick={() => goTo(0)} className="text-sm font-bold text-white/80 hover:text-white">
              Ver desde el principio
            </button>
          )}
        </section>
      </div>

      {/* Arriba: posición y cerrar */}
      <div className="absolute top-5 inset-x-3 z-20 flex items-center justify-between pointer-events-none">
        <span className={`px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-sm text-sm font-bold ${onEndSlide ? 'invisible' : ''}`} aria-live="polite">
          {Math.min(index + 1, total)} / {total}
        </span>
        <button type="button" onClick={onClose} className="pointer-events-auto p-2 rounded-full bg-black/35 backdrop-blur-sm hover:bg-black/50 transition-colors" aria-label="Cerrar">
          <X size={24} />
        </button>
      </div>

      {/* La primera vez, una pista de que se desliza */}
      {!swiped && total > 1 && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-sm text-sm font-bold flex items-center gap-1 animate-pulse pointer-events-none">
          Deslizá <ChevronRight size={16} />
        </div>
      )}

      {/* En la compu: flechas para pasar de producto */}
      {index > 0 && (
        <button type="button" onClick={() => goTo(index - 1)} className={`${arrowClass} left-3`} aria-label="Producto anterior">
          <ChevronLeft size={32} />
        </button>
      )}
      {index < slideCount - 1 && (
        <button type="button" onClick={() => goTo(index + 1)} className={`${arrowClass} right-3`} aria-label="Producto siguiente">
          <ChevronRight size={32} />
        </button>
      )}
    </div>
  );
};

export default SwipeView;
