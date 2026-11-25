import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Fotos de un producto que se pasan deslizando (celular) o con las flechas (compu, y siempre en la foto completa).
// Con una sola foto es una imagen común. Lo usan las cards de la vista grande, el detalle y la foto completa.
// - onPhotoClick(index, event): al tocar una foto (ej. abrir la foto completa). Sin él, el toque sigue de largo
//   (en la card de la vista grande la expande).
// - onIndexChange(index): avisa qué foto quedó a la vista (ej. para abrir la foto completa en esa misma foto).
// Las flechas y los puntos no dejan pasar el toque, así no expanden la card ni cierran la foto completa.
const PhotoCarousel = ({
  photos = [],
  alt = '',
  imgClassName = 'w-full h-full object-cover',
  initialIndex = 0,
  onIndexChange,
  onPhotoClick,
  variant = 'card', // 'card' | 'lightbox'
  eager = false,
}) => {
  const trackRef = useRef(null);
  const indexRef = useRef(initialIndex);
  const [index, setIndex] = useState(initialIndex);
  const count = photos.length;
  const isLightbox = variant === 'lightbox';

  // Arranca en la foto pedida (ej. la foto completa abierta desde la segunda foto del detalle)
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = indexRef.current * track.clientWidth;
  }, []);

  // Si cambia el tamaño (ej. la card que se expande, o girar el celular), se vuelve a alinear con la foto actual
  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(() => {
      track.scrollLeft = indexRef.current * track.clientWidth;
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [count]);

  const goTo = (target, event) => {
    event?.stopPropagation();
    const track = trackRef.current;
    if (!track) return;
    const next = Math.max(0, Math.min(count - 1, target));
    track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' });
  };

  // En la foto completa, las flechas del teclado también pasan de foto
  useEffect(() => {
    if (!isLightbox || count < 2) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'ArrowLeft') goTo(indexRef.current - 1);
      if (event.key === 'ArrowRight') goTo(indexRef.current + 1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightbox, count]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const next = Math.round(track.scrollLeft / track.clientWidth);
    if (next !== indexRef.current && next >= 0 && next < count) {
      indexRef.current = next;
      setIndex(next);
      if (onIndexChange) onIndexChange(next);
    }
  };

  const photoClickHandler = (i) => (onPhotoClick ? (event) => onPhotoClick(i, event) : undefined);

  if (count === 0) return null;

  if (count === 1) {
    return (
      <img
        src={photos[0]}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        draggable={false}
        onClick={photoClickHandler(0)}
        className={imgClassName}
      />
    );
  }

  const arrowClass = isLightbox
    ? 'flex p-2 rounded-full bg-white/10 text-white hover:bg-white/20'
    : 'hidden [@media(hover:hover)]:flex p-1.5 rounded-full bg-white/85 text-gray-700 shadow-sm hover:bg-white';

  return (
    <div className="relative w-full h-full">
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="no-scrollbar flex w-full h-full overflow-x-auto overscroll-x-contain snap-x snap-mandatory"
      >
        {photos.map((src, i) => (
          // overflow-hidden: si la foto se agranda (hover de la card), no invade la de al lado
          <div key={`${i}-${src}`} className="w-full h-full shrink-0 snap-center snap-always flex items-center justify-center overflow-hidden">
            <img
              src={src}
              alt={`${alt} (foto ${i + 1} de ${count})`}
              loading={eager ? 'eager' : 'lazy'}
              draggable={false}
              onClick={photoClickHandler(i)}
              className={imgClassName}
            />
          </div>
        ))}
      </div>

      {index > 0 && (
        <button
          type="button"
          onClick={(event) => goTo(index - 1, event)}
          aria-label="Foto anterior"
          className={`absolute left-2 top-1/2 -translate-y-1/2 z-10 transition-colors ${arrowClass}`}
        >
          <ChevronLeft size={isLightbox ? 32 : 18} />
        </button>
      )}
      {index < count - 1 && (
        <button
          type="button"
          onClick={(event) => goTo(index + 1, event)}
          aria-label="Foto siguiente"
          className={`absolute right-2 top-1/2 -translate-y-1/2 z-10 transition-colors ${arrowClass}`}
        >
          <ChevronRight size={isLightbox ? 32 : 18} />
        </button>
      )}

      {isLightbox ? (
        <div className="absolute top-4 left-4 px-2.5 py-1 rounded-full bg-white/10 text-white text-sm font-bold" aria-live="polite">
          {index + 1} / {count}
        </div>
      ) : (
        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 rounded-full bg-black/25 px-1 py-0.5">
          {photos.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={(event) => goTo(i, event)}
              aria-label={`Ver foto ${i + 1} de ${count}`}
              aria-current={i === index ? 'true' : undefined}
              className="p-0.5"
            >
              <span className={`block w-1.5 h-1.5 rounded-full transition-colors ${i === index ? 'bg-white' : 'bg-white/50'}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default PhotoCarousel;
