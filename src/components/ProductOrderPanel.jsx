import React, { useState } from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { X, Star, ArrowDownToLine, GripVertical, Search } from 'lucide-react';
import { useCloseOnBack } from '../hooks/useCloseOnBack';
import { isFeatured, isDemoted, hasPlacement, compareShopOrder, compareRecent } from '../utils/productOrder';

const formatPrice = (price) => `$${Number(price).toLocaleString()}`;
const SEARCH_MIN_PRODUCTS = 8;

// Búsqueda sin importar mayúsculas ni tildes
const normalizeText = (text = '') => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Al arrastrar, la fila solo se mueve en vertical
const restrictToVerticalAxis = ({ transform }) => ({ ...transform, x: 0 });

const dndAccessibility = {
  screenReaderInstructions: {
    draggable: 'Para mover el producto, presioná espacio o Enter, cambialo de lugar con las flechas y volvé a presionar espacio o Enter para soltarlo. Escape cancela.',
  },
  announcements: {
    onDragStart: () => 'Moviendo el producto.',
    onDragOver: ({ over }) => (over ? 'Cambiando de lugar.' : 'Fuera de la lista.'),
    onDragEnd: ({ over }) => (over ? 'Producto movido.' : 'El producto volvió a su lugar.'),
    onDragCancel: () => 'Se canceló el movimiento.',
  },
};

// Fila de un producto: foto, título, precio y las acciones Destacar / Al final. Los destacados además se arrastran.
const ProductRow = ({ product, onToggleFeatured, onToggleDemoted, dragHandle = null, rowRef, style, isDragging = false }) => {
  const featured = isFeatured(product);
  const demoted = isDemoted(product);
  return (
    <li
      ref={rowRef}
      style={style}
      className={`relative flex items-center gap-2 p-1.5 rounded-lg border ${
        isDragging ? 'z-10 bg-white border-[#5A99CB] shadow-lg' : featured ? 'bg-amber-50 border-amber-200' : 'bg-white border-gray-200'
      }`}
    >
      {product.finalImageUrl ? (
        <img src={product.finalImageUrl} alt="" loading="lazy" className="w-11 h-11 rounded-md object-cover shrink-0 bg-gray-100" />
      ) : (
        <div className="w-11 h-11 rounded-md bg-gray-100 flex items-center justify-center shrink-0 text-lg">📷</div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-gray-800 truncate">{product.title}</p>
        <p className="text-xs text-gray-500">{formatPrice(product.price)}</p>
      </div>
      <button
        type="button"
        onClick={() => onToggleFeatured(product)}
        aria-pressed={featured}
        aria-label={featured ? `Quitar destacado de ${product.title}` : `Destacar ${product.title}`}
        title={featured ? 'Quitar destacado' : 'Destacar: se ve primero'}
        className={`p-2 rounded-md transition-colors shrink-0 ${featured ? 'text-amber-500 hover:bg-amber-100' : 'text-gray-400 hover:text-amber-500 hover:bg-gray-100'}`}
      >
        <Star size={20} fill={featured ? 'currentColor' : 'none'} />
      </button>
      <button
        type="button"
        onClick={() => onToggleDemoted(product)}
        aria-pressed={demoted}
        aria-label={demoted ? `Sacar de al final a ${product.title}` : `Mandar al final ${product.title}`}
        title={demoted ? 'Sacar de al final' : 'Mandar al final'}
        className={`p-2 rounded-md transition-colors shrink-0 ${demoted ? 'bg-gray-700 text-white hover:bg-gray-800' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-100'}`}
      >
        <ArrowDownToLine size={20} />
      </button>
      {dragHandle}
    </li>
  );
};

// Destacado arrastrable: se arrastra desde la manija (dedo, mouse o teclado); el resto de la fila hace scroll normal
const SortableFeaturedRow = (props) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: props.product.id });
  return (
    <ProductRow
      {...props}
      rowRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      isDragging={isDragging}
      dragHandle={
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className={`p-2 rounded-md touch-none shrink-0 ${isDragging ? 'cursor-grabbing text-[#252D61]' : 'cursor-grab text-gray-400 hover:text-[#252D61] hover:bg-white'}`}
          aria-label={`Mover ${props.product.title}`}
          title="Arrastrar para cambiar el orden"
        >
          <GripVertical size={20} />
        </button>
      }
    />
  );
};

const SectionTitle = ({ children, hint }) => (
  <div className="mb-2">
    <h4 className="text-sm font-bold text-[#252D61]">{children}</h4>
    {hint && <p className="text-xs text-gray-500">{hint}</p>}
  </div>
);

// Modal "Destacar y ordenar" del panel del vendedor. Los cambios se guardan al instante (los aplica ProductList).
// views: [{ key, label, match(product) }] (Todos, cada categoría y "Sin categoría"), en el orden de las pastillas.
const ProductOrderPanel = ({ products, views, initialViewKey = 'all', onClose, onToggleFeatured, onToggleDemoted, onReorderFeatured, onClearPlacements }) => {
  const [search, setSearch] = useState('');
  const viewsWithProducts = views
    .map(view => ({ ...view, count: products.filter(view.match).length }))
    .filter(view => view.count > 0);
  const [viewKey, setViewKey] = useState(
    viewsWithProducts.some(view => view.key === initialViewKey) ? initialViewKey : 'all'
  );

  useCloseOnBack(true, onClose);

  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const currentView = viewsWithProducts.find(view => view.key === viewKey) || viewsWithProducts[0];
  const viewProducts = currentView ? products.filter(currentView.match) : [];
  const query = normalizeText(search.trim());
  const shown = query ? viewProducts.filter(p => normalizeText(p.title).includes(query)) : viewProducts;

  const featured = shown.filter(isFeatured).sort(compareShopOrder);
  const regular = shown.filter(p => !hasPlacement(p)).sort(compareRecent);
  const demoted = shown.filter(isDemoted).sort(compareRecent);
  const viewHasPlacements = viewProducts.some(hasPlacement);

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const from = featured.findIndex(p => p.id === active.id);
    const to = featured.findIndex(p => p.id === over.id);
    if (from < 0 || to < 0) return;
    onReorderFeatured(arrayMove(featured, from, to));
  };

  const handleClear = () => {
    const placed = viewProducts.filter(hasPlacement);
    const where = currentView.key === 'all' ? 'de toda la tienda' : `de "${currentView.label}"`;
    if (!window.confirm(`¿Quitar los destacados y "al final" ${where} (${placed.length} producto${placed.length === 1 ? '' : 's'})? Vuelven a ordenarse por más nuevos.`)) return;
    onClearPlacements(placed);
  };

  const rowProps = { onToggleFeatured, onToggleDemoted };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden h-[85vh] flex flex-col">
        <div className="border-b bg-gray-50 shrink-0 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-lg flex items-center gap-2 text-gray-800">
              <Star size={20} className="text-amber-500" fill="currentColor" /> Destacar y ordenar
            </h3>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Cerrar">
              <X size={24} />
            </button>
          </div>
          {viewsWithProducts.length > 1 && (
            <select
              value={currentView?.key}
              onChange={e => { setViewKey(e.target.value); setSearch(''); }}
              aria-label="Categoría"
              className="w-full p-2.5 border border-gray-300 rounded-lg text-base bg-white focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none"
            >
              {viewsWithProducts.map(view => (
                <option key={view.key} value={view.key}>{view.label} ({view.count})</option>
              ))}
            </select>
          )}
          {viewProducts.length > SEARCH_MIN_PRODUCTS && (
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar producto..."
                aria-label="Buscar producto"
                className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg text-base bg-white focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none"
              />
            </div>
          )}
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-5">
          <p className="text-xs text-gray-500">
            Tocá <Star size={12} className="inline -mt-0.5" /> para que un producto se vea primero y arrastralo para elegir su orden.
            Con <ArrowDownToLine size={12} className="inline -mt-0.5" /> lo mandás al final. El resto se muestra de más nuevo a más viejo.
            Los cambios se guardan solos.
          </p>

          <section>
            <SectionTitle hint={featured.length > 1 ? 'Arrastrá desde la manija para cambiar el orden.' : null}>
              Destacados ({featured.length})
            </SectionTitle>
            {featured.length === 0 ? (
              <p className="text-sm text-gray-400 bg-gray-50 border border-dashed border-gray-200 rounded-lg p-3 text-center">
                {query ? 'Ningún destacado coincide con la búsqueda.' : 'Todavía no hay destacados. Tocá la estrella de un producto.'}
              </p>
            ) : (
              <DndContext
                sensors={dragSensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis]}
                accessibility={dndAccessibility}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={featured.map(p => p.id)} strategy={verticalListSortingStrategy}>
                  <ol className="space-y-2">
                    {featured.map(product => <SortableFeaturedRow key={product.id} product={product} {...rowProps} />)}
                  </ol>
                </SortableContext>
              </DndContext>
            )}
          </section>

          {regular.length > 0 && (
            <section>
              <SectionTitle>Resto, de más nuevo a más viejo ({regular.length})</SectionTitle>
              <ul className="space-y-2">
                {regular.map(product => <ProductRow key={product.id} product={product} {...rowProps} />)}
              </ul>
            </section>
          )}

          {demoted.length > 0 && (
            <section>
              <SectionTitle hint="Se muestran después de todos los demás.">Al final ({demoted.length})</SectionTitle>
              <ul className="space-y-2">
                {demoted.map(product => <ProductRow key={product.id} product={product} {...rowProps} />)}
              </ul>
            </section>
          )}

          {query && shown.length === 0 && (
            <p className="text-sm text-gray-500 text-center">No hay productos que coincidan con "{search.trim()}".</p>
          )}
        </div>

        <div className="border-t p-3 flex items-center gap-2 shrink-0">
          {viewHasPlacements && (
            <button type="button" onClick={handleClear} className="text-sm text-gray-500 hover:text-gray-700 hover:bg-gray-100 px-2 py-1.5 rounded-md transition-colors text-left">
              Volver a ordenar por más nuevos
            </button>
          )}
          <button type="button" onClick={onClose} className="ml-auto px-6 py-2 bg-[#252D61] text-white rounded-lg font-bold hover:bg-[#1a214d] transition-colors text-sm">
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProductOrderPanel;
