import { useEffect } from 'react';

// Pinta la barra del navegador del celular (y la de estado en Android) con el color del tema de la tienda,
// cambiando el <meta name="theme-color"> de index.html. Al salir de la vista vuelve al color que había
// (el azul de la marca en el login y el alta de tienda). Con color vacío no toca nada.
export const useThemeColor = (color) => {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!color || !meta) return undefined;
    const previous = meta.getAttribute('content');
    meta.setAttribute('content', color);
    return () => meta.setAttribute('content', previous);
  }, [color]);
};
