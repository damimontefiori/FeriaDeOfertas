import { useEffect } from 'react';

// Bloquea el scroll de la página mientras hay un modal abierto: lo que queda detrás no se mueve ni se desliza.
//
// Se fija el body (position: fixed) en vez de solo overflow: hidden porque en iPhone eso no alcanza.
// Al cerrar se vuelve a la misma posición de scroll. También se apaga el "tirar para recargar" detrás del modal.
// Cuenta los modales abiertos (ej. el pago abierto encima del detalle): libera el scroll recién al cerrar el último.
let openModals = 0;
let saved = null;

const restoreStyle = (element, style) => {
  if (style === null) element.removeAttribute('style');
  else element.setAttribute('style', style);
};

const lock = () => {
  openModals += 1;
  if (openModals > 1) return;
  const { body, documentElement: html } = document;
  const scrollY = window.scrollY;
  // En la compu, al ocultar la barra de scroll la página se ensancharía: se compensa su ancho
  const scrollbarWidth = window.innerWidth - html.clientWidth;
  saved = { scrollY, body: body.getAttribute('style'), html: html.getAttribute('style') };
  Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
  if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
  html.style.overscrollBehavior = 'none';
};

const unlock = () => {
  openModals = Math.max(0, openModals - 1);
  if (openModals > 0 || !saved) return;
  restoreStyle(document.body, saved.body);
  restoreStyle(document.documentElement, saved.html);
  window.scrollTo(0, saved.scrollY);
  saved = null;
};

export const useScrollLock = (isLocked) => {
  useEffect(() => {
    if (!isLocked) return undefined;
    lock();
    return unlock;
  }, [isLocked]);
};
