import { useCloseOnBack } from './useCloseOnBack';
import { useScrollLock } from './useScrollLock';

// Comportamiento común de todo modal (overlay fixed inset-0): "atrás" del celular lo cierra en vez de salir del
// sitio, y la página que queda detrás no se puede deslizar mientras está abierto. Todo modal nuevo lo usa.
export const useModal = (isOpen, onClose) => {
  useCloseOnBack(isOpen, onClose);
  useScrollLock(isOpen);
};
