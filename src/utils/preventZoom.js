// Evita el zoom accidental. Completa lo que ya hacen el viewport de index.html (user-scalable=no, que respeta
// Chrome en Android) y touch-action en index.css (sin pellizco ni doble toque):
// - Safari en iPhone ignora user-scalable=no: se cancelan sus eventos de gesto (pellizco con dos dedos).
// - En la compu, el pellizco del touchpad llega como rueda con Ctrl apretado: se cancela.
//   Ctrl + / Ctrl - del teclado siguen funcionando, porque ese zoom es deliberado.
export const preventZoom = () => {
  const cancel = (event) => event.preventDefault();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => {
    document.addEventListener(type, cancel, { passive: false });
  });
  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey) event.preventDefault();
  }, { passive: false });
};
