// Fotos de producto: hasta 3 por producto, la primera es la portada (la que se ve en las cards y en la vista previa
// de los links compartidos por WhatsApp).
export const MAX_PRODUCT_PHOTOS = 3;

// Compresión de las fotos de producto: JPEG de hasta 1200 px con calidad 0.8 (se ve muy bien en celulares).
// Si aun así pasa los 300 KB (fotos con mucho detalle, pocas), se reintenta con 0.7: ahorra espacio en R2 y
// mantiene la foto dentro del tamaño que WhatsApp acepta para mostrarla en la vista previa del link.
export const PRODUCT_PHOTO_OPTIONS = { maxSize: 1200, type: 'image/jpeg', quality: [0.8, 0.7], maxBytes: 300 * 1024 };

// Redimensiona y recomprime una imagen en el navegador (canvas) antes de subirla a R2 o mandarla a la IA.
// type: 'image/jpeg' para fotos de producto, 'image/png' para logos (conserva la transparencia).
// quality: un número o una lista de calidades a probar en orden; con maxBytes, se usa la primera que no lo supera
// (si ninguna lo logra, queda la última).
export const compressImage = (file, { maxSize = 1200, type = 'image/jpeg', quality = 0.8, maxBytes = null } = {}) => {
  const qualities = Array.isArray(quality) ? quality : [quality];
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('El navegador no pudo leer la imagen.'));
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxSize) {
            height *= maxSize / width;
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width *= maxSize / height;
            height = maxSize;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const encode = (attempt) => {
          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error('No se pudo procesar la imagen.'));
              return;
            }
            if (maxBytes && blob.size > maxBytes && attempt < qualities.length - 1) {
              encode(attempt + 1);
              return;
            }
            // La extensión del nombre define la de la key en R2: que coincida con el contenido real
            const extension = type === 'image/png' ? 'png' : 'jpg';
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'imagen';
            resolve(new File([blob], `${baseName}.${extension}`, {
              type,
              lastModified: Date.now(),
            }));
          }, type, qualities[attempt]);
        };
        encode(0);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
};
