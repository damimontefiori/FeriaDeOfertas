import React, { useState } from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { X, ArrowUpDown, ArrowUpToLine, ArrowDownToLine, GripVertical, Search } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { hasCustomOrder, compareShopOrder } from '../utils/productOrder';

const formatPrice = (price) => `$${Number(price).toLocaleString()}`;
const SEARCH_MIN_PRODUCTS = 8;
// Filas que se muestran de entrada (y de a cuántas se suman): con cientos de productos, la lista sigue ágil
const ROWS_STEP = 50;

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

// Fila de un producto: foto, título y precio; flechas arriba/abajo de todo y manija para arrastrarlo.
// Se arrastra solo desde la manija (dedo, mouse o teclado): el resto de la fila hace scroll normal.
const SortableProductRow = ({ product, atTop, atBottom, onMoveTop, onMoveBottom }) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: product.id });
  const arrowClass = 'p-2 rounded-md text-gray-500 hover:text-[#252D61] hover:bg-gray-100 transition-colors shrink-0 disabled:text-gray-200 disabled:hover:bg-transparent disabled:cursor-default';
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex items-center gap-1.5 p-1.5 rounded-lg border ${isDragging ? 'z-10 bg-white border-[#5A99CB] shadow-lg' : 'bg-white border-gray-200'}`}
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
        onClick={() => onMoveTop(product)}
        disabled={atTop}
        aria-label={`Mandar arriba de todo: ${product.title}`}
        title="Arriba de todo"
        className={arrowClass}
      >
        <ArrowUpToLine size={20} />
      </button>
      <button
        type="button"
        onClick={() => onMoveBottom(product)}
        disabled={atBottom}
        aria-label={`Mandar abajo de todo: ${product.title}`}
        title="Abajo de todo"
        className={arrowClass}
      >
        <ArrowDownToLine size={20} />
      </button>
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        className={`p-2 rounded-md touch-none shrink-0 ${isDragging ? 'cursor-grabbing text-[#252D61]' : 'cursor-grab text-gray-400 hover:text-[#252D61] hover:bg-gray-100'}`}
        aria-label={`Mover ${product.title}`}
        title="Arrastrar para cambiar el lugar"
      >
        <GripVertical size={20} />
      </button>
    </li>
  );
};

// Modal "Destacar y ordenar" del panel del vendedor: una sola lista con el orden de la tienda (o de una
// categoría), igual al que ven los compradores. Los cambios se guardan al instante (los aplica ProductList).
// views: [{ key, label, match(product) }] (Todos, cada categoría y "Sin categoría"), en el orden de las pastillas.
// onMove(viewOrder, movedId): la vista completa ya reordenada después de arrastrar.
const ProductOrderPanel = ({ products, views, initialViewKey = 'all', onClose, onMoveTop, onMoveBottom, onMove, onClearOrder, isAtTop, isAtBottom }) => {
  const [search, setSearch] = useState('');
  const [rowsShown, setRowsShown] = useState(ROWS_STEP);
  const viewsWithProducts = views
    .map(view => ({ ...view, count: products.filter(view.match).length }))
    .filter(view => view.count > 0);
  const [viewKey, setViewKey] = useState(
    viewsWithProducts.some(view => view.key === initialViewKey) ? initialViewKey : 'all'
  );

  useModal(true, onClose);

  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const currentView = viewsWithProducts.find(view => view.key === viewKey) || viewsWithProducts[0];
  const viewProducts = currentView ? products.filter(currentView.match) : [];
  const query = normalizeText(search.trim());
  const ordered = (query ? viewProducts.filter(p => normalizeText(p.title).includes(query)) : viewProducts).sort(compareShopOrder);
  const shown = ordered.slice(0, rowsShown);
  const remaining = ordered.length - shown.length;

  const changeView = (key) => {
    setViewKey(key);
    setSearch('');
    setRowsShown(ROWS_STEP);
  };

  // Lo que se ve es el principio de la vista: el producto queda antes del que le quedó debajo (aunque ese
  // todavía no se muestre), así el lugar se calcula sobre la vista completa
  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const from = shown.findIndex(p => p.id === active.id);
    const to = shown.findIndex(p => p.id === over.id);
    if (from < 0 || to < 0) return;
    onMove([...arrayMove(shown, from, to), ...ordered.slice(shown.length)], active.id);
  };

  const handleClear = () => {
    const custom = viewProducts.filter(hasCustomOrder);
    const where = currentView.key === 'all' ? 'de toda la tienda' : `de "${currentView.label}"`;
    if (!window.confirm(`¿Volver a ordenar por más nuevos los productos ${where}? Se pierde el orden que elegiste para ${custom.length} producto${custom.length === 1 ? '' : 's'}.`)) return;
    onClearOrder(custom);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden h-[85vh] flex flex-col">
        <div className="border-b bg-gray-50 shrink-0 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-lg flex items-center gap-2 text-gray-800">
              <ArrowUpDown size={20} className="text-[#252D61]" /> Destacar y ordenar
            </h3>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Cerrar">
              <X size={24} />
            </button>
          </div>
          {viewsWithProducts.length > 1 && (
            <select
              value={currentView?.key}
              onChange={e => changeView(e.target.value)}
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
                onChange={e => { setSearch(e.target.value); setRowsShown(ROWS_STEP); }}
                placeholder="Buscar producto..."
                aria-label="Buscar producto"
                className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg text-base bg-white focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none"
              />
            </div>
          )}
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          <p className="text-xs text-gray-500">
            Los compradores ven los productos en este orden. Con <ArrowUpToLine size={12} className="inline -mt-0.5" /> mandás un producto arriba de todo
            y con <ArrowDownToLine size={12} className="inline -mt-0.5" />, abajo de todo. Para ubicarlo donde quieras, arrastralo desde <GripVertical size={12} className="inline -mt-0.5" />.
            Los productos nuevos aparecen debajo de los que mandaste arriba de todo. Los cambios se guardan solos.
          </p>

          {ordered.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-6">No hay productos que coincidan con "{search.trim()}".</p>
          ) : (
            <DndContext
              sensors={dragSensors}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis]}
              accessibility={dndAccessibility}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={shown.map(p => p.id)} strategy={verticalListSortingStrategy}>
                <ol className="space-y-2">
                  {shown.map(product => (
                    <SortableProductRow
                      key={product.id}
                      product={product}
                      atTop={isAtTop(product)}
                      atBottom={isAtBottom(product)}
                      onMoveTop={onMoveTop}
                      onMoveBottom={onMoveBottom}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}

          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setRowsShown(rows => rows + ROWS_STEP)}
              className="w-full py-2.5 rounded-lg border border-dashed border-gray-300 text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Mostrar {Math.min(ROWS_STEP, remaining)} más (quedan {remaining})
            </button>
          )}
        </div>

        <div className="border-t p-3 flex items-center gap-2 shrink-0">
          {viewProducts.some(hasCustomOrder) && (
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
