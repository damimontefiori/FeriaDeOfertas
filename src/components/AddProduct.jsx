import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { addProduct, updateProduct } from '../services/db';
import { uploadFile, deleteFiles } from '../services/storage';
import { useLogger } from '../context/LoggerContext';
import { compressImage, MAX_PRODUCT_PHOTOS, PRODUCT_PHOTO_OPTIONS } from '../utils/image';
import { useModal } from '../hooks/useModal';
import { PackagePlus, X, Upload, ImagePlus, Wand2, Loader2, Edit } from 'lucide-react';

let photoIdCounter = 0;
const newPhotoId = () => `photo-${Date.now()}-${photoIdCounter++}`;

// Devuelve el contenido del archivo (o blob) en base64, sin la cabecera data:image/...
const readFileAsBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
};

// Estado (Nuevo/Usado) con el que arranca el formulario de un producto nuevo, a partir de los productos de la tienda:
// 1) si todos los disponibles son nuevos → 'new' (misma regla que oculta la pastilla en ProductList);
// 2) si no, el del último producto creado: recuerda la última opción elegida, en cualquier dispositivo;
// 3) tienda sin productos → 'used'.
export const getDefaultCondition = (products = []) => {
  const available = products.filter(p => p.status !== 'sold');
  if (available.length > 0 && available.every(p => p.condition === 'new')) return 'new';

  const createdSeconds = (product) => product.createdAt?.seconds ?? 0;
  const latest = products.reduce(
    (last, product) => (!last || createdSeconds(product) > createdSeconds(last) ? product : last),
    null
  );
  return latest?.condition === 'new' ? 'new' : 'used';
};

const AddProduct = ({ onClose, onProductAdded, productToEdit, shopCategories = [], defaultCondition = 'used' }) => {
  const { userProfile } = useAuth();
  const { addLog } = useLogger();
  // El modal solo existe mientras está abierto: "atrás" del celular hace lo mismo que la cruz
  useModal(true, onClose);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [compressing, setCompressing] = useState(false);
  // Fotos del producto, hasta MAX_PRODUCT_PHOTOS; la primera es la portada.
  // Ya subidas (al editar): { id, key, url }. Nuevas (comprimidas, todavía sin subir): { id, file, url }.
  const [photos, setPhotos] = useState([]);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    price: '',
    condition: defaultCondition,
    category: ''
  });

  useEffect(() => {
    if (productToEdit) {
      setFormData({
        title: productToEdit.title,
        description: productToEdit.description || '',
        price: productToEdit.price ? productToEdit.price.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") : '',
        condition: productToEdit.condition || 'used',
        category: productToEdit.category || ''
      });
      // Fotos ya subidas, en su orden. Los productos viejos pueden tener solo el campo legacy imageUrl.
      const keys = productToEdit.images?.length ? productToEdit.images : (productToEdit.imageUrl ? [productToEdit.imageUrl] : []);
      setPhotos(keys.slice(0, MAX_PRODUCT_PHOTOS).map((key, i) => ({
        id: newPhotoId(),
        key,
        url: productToEdit.photoUrls?.[i] || (key.startsWith('http') ? key : null),
      })));
    }
  }, [productToEdit]);

  // Al cerrar, se liberan las vistas previas de las fotos nuevas
  useEffect(() => () => {
    photosRef.current.forEach(photo => { if (photo.file) URL.revokeObjectURL(photo.url); });
  }, []);

  // Las fotos se comprimen al elegirlas (misma compresión que antes: JPEG de 1200 px, calidad 0.8)
  const handleAddPhotos = async (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = ''; // permite volver a elegir la misma foto después de quitarla
    if (selected.length === 0) return;

    const free = MAX_PRODUCT_PHOTOS - photosRef.current.length;
    if (free <= 0) return;
    if (selected.length > free) {
      alert(`Podés subir hasta ${MAX_PRODUCT_PHOTOS} fotos por producto. Se agrega${free === 1 ? ' la primera' : `n las primeras ${free}`}.`);
    }

    setCompressing(true);
    try {
      const compressed = await Promise.all(selected.slice(0, free).map(file => compressImage(file, PRODUCT_PHOTO_OPTIONS)));
      setPhotos(prev => [
        ...prev,
        ...compressed.map(file => ({ id: newPhotoId(), file, url: URL.createObjectURL(file) })),
      ].slice(0, MAX_PRODUCT_PHOTOS));
    } catch (error) {
      console.error("Error comprimiendo imagen:", error);
      alert("Error al procesar la imagen.");
    } finally {
      setCompressing(false);
    }
  };

  const removePhoto = (id) => {
    setPhotos(prev => {
      const photo = prev.find(p => p.id === id);
      if (photo?.file) URL.revokeObjectURL(photo.url);
      return prev.filter(p => p.id !== id);
    });
  };

  // La portada es la primera: se pasa adelante y las demás conservan su orden
  const makeCover = (id) => {
    setPhotos(prev => {
      const photo = prev.find(p => p.id === id);
      return photo ? [photo, ...prev.filter(p => p.id !== id)] : prev;
    });
  };

  // La IA analiza la portada. Si ya estaba subida (al editar), se descarga para mandarla.
  const getCoverBase64 = async () => {
    const cover = photos[0];
    if (cover.file) return readFileAsBase64(cover.file);
    const response = await fetch(cover.url);
    if (!response.ok) throw new Error(`No se pudo leer la foto (${response.status})`);
    return readFileAsBase64(await response.blob());
  };

  const handlePriceChange = (e) => {
    // Eliminar todo lo que no sea número
    const rawValue = e.target.value.replace(/\D/g, '');
    
    // Formatear con puntos de miles
    const formattedValue = rawValue.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

    setFormData({ ...formData, price: formattedValue });
  };

  // --- LÓGICA DE IA (OpenAI vía Netlify Function) ---
  const handleMagicFill = async () => {
    if (photos.length === 0 || !photos[0].url) {
      alert("Subí una foto primero.");
      return;
    }

    setAiLoading(true);
    addLog("Consultando a la IA...", "info");

    try {
      // 1. Leer la portada como Base64
      const base64String = await getCoverBase64();

      // 2. Llamar a nuestra función backend
      // Nota: En local esto requiere 'netlify dev'. En producción funciona directo.
      const requestBody = { imageBase64: base64String };
      if (shopCategories.length > 0) {
        requestBody.existingCategories = shopCategories;
      }
      const response = await fetch('/.netlify/functions/analyze-image', {
        method: 'POST',
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.details || "Error en el servidor");
      }

      const data = await response.json();

      // 3. Rellenar formulario
      setFormData(prev => ({
        ...prev,
        title: data.title || prev.title,
        description: data.description || prev.description,
        ...(data.category && shopCategories.includes(data.category) ? { category: data.category } : {})
      }));

      addLog("¡Datos generados por IA!", "success");
    } catch (error) {
      console.error(error);
      addLog(`Error IA: ${error.message}`, "error");
      alert("No se pudo analizar la imagen. (Si estás en local, asegúrate de usar 'netlify dev')");
    } finally {
      setAiLoading(false);
    }
  };
  // ---------------------------

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!userProfile?.shopId) {
      alert('Error: No tienes una tienda asociada.');
      return;
    }
    if (photos.length === 0) {
      alert('Subí al menos una foto del producto.');
      return;
    }
    if (compressing) {
      alert('Esperá a que terminen de procesarse las fotos.');
      return;
    }

    setLoading(true);
    addLog(productToEdit ? 'Actualizando producto...' : 'Iniciando carga de producto...', 'info');

    // Para no dejar imágenes huérfanas en R2 si algo falla a mitad de camino
    const uploadedKeys = [];
    let productSaved = false;

    try {
      // 1. Subir a R2 las fotos nuevas (en paralelo); las ya subidas conservan su key. Se respeta el orden elegido.
      const newPhotos = photos.filter(photo => photo.file);
      if (newPhotos.length > 0) addLog(`Subiendo ${newPhotos.length} foto${newPhotos.length > 1 ? 's' : ''}...`, 'info');
      const results = await Promise.allSettled(
        photos.map(photo => (photo.file ? uploadFile(photo.file) : Promise.resolve(photo.key)))
      );
      results.forEach((result, i) => {
        if (photos[i].file && result.status === 'fulfilled') uploadedKeys.push(result.value);
      });
      const failedUpload = results.find(result => result.status === 'rejected');
      if (failedUpload) throw failedUpload.reason;
      const images = results.map(result => result.value);

      // 2. Guardar producto en Firestore
      const cleanPrice = formData.price.replace(/\./g, '');
      const productData = {
        ...formData,
        price: cleanPrice,
        images
      };

      if (productToEdit) {
        await updateProduct(productToEdit.id, productData);
        addLog('Producto actualizado exitosamente', 'success');
      } else {
        await addProduct(userProfile.shopId, productData);
        addLog('Producto creado exitosamente', 'success');
      }
      productSaved = true;

      // 3. Con el producto ya guardado, borrar de R2 las fotos que quitó (best-effort)
      if (productToEdit) {
        const removedKeys = (productToEdit.images || []).filter(key => !images.includes(key));
        if (removedKeys.length > 0) {
          deleteFiles(removedKeys).catch(err => {
            addLog(`No se pudieron borrar las fotos quitadas: ${err.message}`, 'error');
          });
        }
      }

      if (onProductAdded) onProductAdded();
      if (onClose) onClose();

    } catch (error) {
      // Si el producto no se guardó, las imágenes recién subidas no las referencia nadie
      if (!productSaved && uploadedKeys.length > 0) {
        deleteFiles(uploadedKeys).catch(err => {
          addLog(`No se pudieron limpiar las imágenes subidas: ${err.message}`, 'error');
        });
      }
      console.error("Error detallado:", error);
      addLog(`Error: ${error.message}`, 'error');
      alert(`Hubo un error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-4 border-b">
          <h2 className="text-xl font-bold flex items-center gap-2 text-gray-800">
            {productToEdit ? <Edit size={24} /> : <PackagePlus size={24} />} 
            {productToEdit ? 'Editar Producto' : 'Nuevo Producto'}
          </h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          
          {/* Fotos: hasta 3, la primera es la portada */}
          {photos.length === 0 ? (
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:bg-gray-50 transition-colors relative">
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleAddPhotos}
                aria-label="Subir fotos del producto"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <div className="flex flex-col items-center text-gray-500">
                {compressing ? (
                  <Loader2 size={40} className="mb-2 text-blue-500 animate-spin" />
                ) : (
                  <Upload size={40} className="mb-2 text-blue-500" />
                )}
                <p className="font-medium">{compressing ? 'Procesando fotos...' : 'Tocá para subir fotos'}</p>
                <p className="text-xs text-gray-400 mt-1">Hasta {MAX_PRODUCT_PHOTOS} fotos. La primera es la portada.</p>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-medium text-gray-700">Fotos</span>
                <span className="text-xs text-gray-400">{photos.length}/{MAX_PRODUCT_PHOTOS} · la primera es la portada</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo, i) => (
                  <div key={photo.id} className={`relative aspect-square rounded-lg overflow-hidden bg-gray-100 border ${i === 0 ? 'border-[#252D61] ring-1 ring-[#252D61]' : 'border-gray-200'}`}>
                    {photo.url ? (
                      <img src={photo.url} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-2xl">📷</div>
                    )}
                    {i === 0 ? (
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#252D61] text-white">Portada</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => makeCover(photo.id)}
                        className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-white/90 text-gray-700 shadow-sm hover:bg-white"
                      >
                        Hacer portada
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.id)}
                      aria-label={`Quitar foto ${i + 1}`}
                      title="Quitar foto"
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white hover:bg-black/75 transition-colors"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                {photos.length < MAX_PRODUCT_PHOTOS && (
                  <label className="relative aspect-square rounded-lg border-2 border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-500 hover:bg-gray-50 cursor-pointer text-xs font-medium transition-colors">
                    {compressing ? (
                      <Loader2 size={24} className="text-blue-500 mb-1 animate-spin" />
                    ) : (
                      <ImagePlus size={24} className="text-blue-500 mb-1" />
                    )}
                    {compressing ? 'Procesando...' : 'Agregar foto'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleAddPhotos}
                      disabled={compressing}
                      aria-label="Agregar fotos"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Botón Mágico IA (analiza la portada) */}
          {photos.length > 0 && (
            <button
              type="button"
              onClick={handleMagicFill}
              disabled={aiLoading}
              className="w-full py-2.5 bg-gradient-to-r from-blue-50 to-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg flex items-center justify-center gap-2 hover:from-blue-100 hover:to-indigo-100 transition-all font-medium shadow-sm"
            >
              {aiLoading ? (
                <>
                  <Loader2 size={18} className="animate-spin" /> Analizando imagen...
                </>
              ) : (
                <>
                  <Wand2 size={18} className="text-indigo-600" /> Autocompletar con IA
                </>
              )}
            </button>
          )}

          <div className="flex gap-2">
            <button
                type="button"
                onClick={() => setFormData({ ...formData, condition: 'used' })}
                className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all border ${
                    formData.condition === 'used' 
                    ? 'bg-orange-100 text-orange-700 border-orange-300 ring-1 ring-orange-300' 
                    : 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100'
                }`}
            >
                USADO
            </button>
            <button
                type="button"
                onClick={() => setFormData({ ...formData, condition: 'new' })}
                className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all border ${
                    formData.condition === 'new' 
                    ? 'bg-green-100 text-green-700 border-green-300 ring-1 ring-green-300' 
                    : 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100'
                }`}
            >
                NUEVO ✨
            </button>
          </div>

          {/* Category Selector */}
          {shopCategories.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
              <select
                className="w-full p-2 border rounded focus:ring-2 focus:ring-blue-500 outline-none transition-shadow bg-white text-base"
                value={formData.category}
                onChange={e => setFormData({...formData, category: e.target.value})}
              >
                <option value="">Sin categoría</option>
                {shopCategories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Título del Producto</label>
            <input
              type="text"
              required
              className="w-full p-2 border rounded focus:ring-2 focus:ring-blue-500 outline-none transition-shadow"
              placeholder="Ej: Campera de Jean Vintage"
              value={formData.title}
              onChange={e => setFormData({...formData, title: e.target.value})}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Precio ($)</label>
            <input
              type="text"
              required
              className="w-full p-2 border rounded focus:ring-2 focus:ring-blue-500 outline-none transition-shadow"
              placeholder="0"
              value={formData.price}
              onChange={handlePriceChange}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
            <textarea
              className="w-full p-2 border rounded focus:ring-2 focus:ring-blue-500 h-48 resize-none outline-none transition-shadow"
              placeholder="Detalles del producto, estado, talle..."
              value={formData.description}
              onChange={e => setFormData({...formData, description: e.target.value})}
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:bg-gray-400 flex justify-center items-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 size={20} className="animate-spin" /> {productToEdit ? 'Guardando...' : 'Publicando...'}
                </>
              ) : (
                productToEdit ? 'Guardar Cambios' : 'Publicar Producto'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddProduct;
