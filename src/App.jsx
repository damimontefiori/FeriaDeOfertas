import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import { LoggerProvider, useLogger } from './context/LoggerContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import SystemLogger from './components/SystemLogger';
import CreateShop from './components/CreateShop';
import AddProduct, { getDefaultCondition } from './components/AddProduct';
import ProductList from './components/ProductList';
import ShopView from './pages/ShopView';
import CategoryManager from './components/CategoryManager';
import ShopCustomization from './components/ShopCustomization';
import { deleteProduct, getShopById, updateShop } from './services/db';
import { Copy, Share2, Check, Plus, ExternalLink, Settings, Palette, X, LogOut, Store, Phone, MapPin, Map as MapIcon, CreditCard, Save, Tag } from 'lucide-react';
import { deleteFiles } from './services/storage';
import { useImageUrl } from './hooks/useImageUrl';
import { resolveTheme } from './utils/themes';
import { getMapsSearchUrl } from './utils/maps';
import { useModal } from './hooks/useModal';
import { useThemeColor } from './hooks/useThemeColor';
import SnowEffect from './components/SnowEffect';
import LeafEffect from './components/LeafEffect';

const Dashboard = () => {
  const { user, userProfile, profileError, loginWithGoogle, logout, refreshProfile } = useAuth();
  const { addLog } = useLogger();
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [shopData, setShopData] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);
  const [refreshProducts, setRefreshProducts] = useState(0);
  // Nuevo/Usado con el que arranca el alta de producto; se recalcula con cada carga del catálogo propio
  const [defaultCondition, setDefaultCondition] = useState('used');
  const [copiedLink, setCopiedLink] = useState(false);
  const navigate = useNavigate();

  // Settings State
  const [activeTab, setActiveTab] = useState('data');
  const [savingSettings, setSavingSettings] = useState(false);
  const [editFormData, setEditFormData] = useState({
    name: '',
    description: '',
    whatsapp: '',
    location: '',
    mapArea: '',
    alias: '',
    cbu: ''
  });

  // Modal de configuración: "atrás" lo cierra y la página de atrás no se desliza mientras está abierto
  useModal(showSettings, () => setShowSettings(false));

  const logoUrl = useImageUrl(shopData?.logo);
  // El panel usa el mismo tema que la tienda pública (se actualiza en vivo al cambiarlo en Personalizar).
  // resolveTheme aplica el tema por defecto si no hay tema o si un tema especial ya caducó.
  const theme = resolveTheme(shopData);
  // La barra del navegador también toma el color del tema (en el login y el alta de tienda queda el de la marca)
  useThemeColor(shopData ? theme.themeColor : null);
  const shopUrl = userProfile?.shopId ? `${window.location.origin}/shop/${userProfile.shopId}` : '';

  useEffect(() => {
    if (userProfile?.shopId) {
      getShopById(userProfile.shopId).then(setShopData);
    }
  }, [userProfile]);

  // Initialize form when opening settings
  useEffect(() => {
    if (showSettings && shopData) {
      setEditFormData({
        name: shopData.name || '',
        description: shopData.description || '',
        whatsapp: shopData.whatsapp ? shopData.whatsapp.replace(/^549/, '') : '',
        location: shopData.location || '',
        mapArea: shopData.mapArea || '',
        alias: shopData.alias || '',
        cbu: shopData.cbu || ''
      });
      setActiveTab('data');
    }
  }, [showSettings]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    
    if (editFormData.name.length < 4 || editFormData.name.length > 20) {
      alert("El nombre de la tienda debe tener entre 4 y 20 caracteres.");
      return;
    }

    if (editFormData.cbu && editFormData.cbu.length !== 22) {
      alert("El CBU/CVU debe tener exactamente 22 números.");
      return;
    }

    setSavingSettings(true);
    try {
      const cleanPhone = editFormData.whatsapp.replace(/\D/g, '');
      const finalWhatsapp = `549${cleanPhone}`;
      
      const updates = {
        name: editFormData.name,
        description: editFormData.description,
        whatsapp: finalWhatsapp,
        location: editFormData.location,
        mapArea: editFormData.mapArea.trim(),
        alias: editFormData.alias.toUpperCase(),
        cbu: editFormData.cbu
      };

      await updateShop(shopData.id, updates);
      
      setShopData(prev => ({ ...prev, ...updates }));
      addLog("Datos de la tienda actualizados", "success");
      setShowSettings(false);
    } catch (error) {
      console.error("Error updating shop:", error);
      addLog(`Error al actualizar: ${error.message}`, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Los componentes de configuración guardan en Firestore y avisan acá para actualizar el estado local
  const handleShopUpdated = (updates) => {
    setShopData(prev => ({ ...prev, ...updates }));
  };

  const handleEditProduct = (product) => {
    setEditingProduct(product);
    setShowAddProduct(true);
  };

  const shopCategories = shopData?.categories || [];

  const handleDeleteProduct = async (product) => {
    if (!window.confirm("¿Estás seguro de que quieres eliminar este producto permanentemente?")) {
      return;
    }

    try {
      await deleteProduct(product.id);
      setRefreshProducts(prev => prev + 1);
      addLog('Producto eliminado correctamente', 'info');
    } catch (error) {
      console.error("Error eliminando producto:", error);
      alert("Hubo un error al intentar borrar el producto.");
      addLog(`Error eliminando producto: ${error.message}`, 'error');
      return;
    }

    // Con el producto ya borrado de Firestore, limpiar sus imágenes en R2 (best-effort)
    deleteFiles(product.images || []).catch(err => {
      addLog(`No se pudo borrar la imagen del producto: ${err.message}`, 'error');
    });
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shopUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Mi Tienda en FeriaDeOfertas',
          text: '¡Mira mis productos!',
          url: shopUrl,
        });
      } catch (error) {
        console.log('Error sharing', error);
      }
    }
  };

  const hasChanges = shopData && (
    editFormData.name !== (shopData.name || '') ||
    editFormData.description !== (shopData.description || '') ||
    editFormData.whatsapp !== (shopData.whatsapp ? shopData.whatsapp.replace(/^549/, '') : '') ||
    editFormData.location !== (shopData.location || '') ||
    editFormData.mapArea.trim() !== (shopData.mapArea || '') ||
    editFormData.alias !== (shopData.alias || '') ||
    editFormData.cbu !== (shopData.cbu || '')
  );

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4">
        <h1 className="text-4xl font-bold text-blue-600 mb-4">Tienda Veloz</h1>
        <p className="text-xl text-gray-600 mb-8 text-center max-w-md">
          Crea tu propia tienda virtual en segundos y comparte tus productos con amigos.
        </p>
        <button 
          onClick={loginWithGoogle}
          className="bg-blue-600 text-white px-8 py-3 rounded-full text-lg font-semibold shadow-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
        >
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-6 h-6 bg-white rounded-full p-1" alt="G" />
          Comenzar con Google
        </button>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="p-10 text-center">
        <h2 className="text-xl text-red-600 font-bold mb-2">Error cargando perfil</h2>
        <p className="text-gray-700 mb-4">{profileError}</p>
        <p className="text-sm text-gray-500 mb-6">
          Posible causa: No has creado la base de datos en Firebase Console o las reglas de seguridad bloquean el acceso.
        </p>
        <button onClick={logout} className="bg-gray-200 px-4 py-2 rounded hover:bg-gray-300">
          Cerrar Sesión e Intentar de Nuevo
        </button>
      </div>
    );
  }

  // Usuario logueado pero sin tienda
  if (userProfile && !userProfile.shopId) {
    return (
      <div className="container mx-auto p-4">
        <div className="flex justify-between items-center mb-8">
          <p>Hola, <b>{user.displayName}</b></p>
          <button onClick={logout} className="text-sm text-red-500 hover:underline">Cerrar Sesión</button>
        </div>
        <CreateShop onShopCreated={refreshProfile} />
      </div>
    );
  }

  // Usuario con tienda (Dashboard Vendedor)
  if (userProfile && userProfile.shopId) {
    return (
      <div className={`min-h-screen transition-colors duration-500 ${theme.bg}`}>
        {/* --- HEADER CON EL TEMA DE LA TIENDA --- */}
        {/* isolate: el z-20 del contenido (sobre la nieve/hojas) queda dentro del header y no tapa los modales */}
        <div className={`relative isolate overflow-hidden ${theme.header} ${theme.text} pb-12 pt-8 px-4 shadow-lg`}>
          {theme.snow && <SnowEffect />}
          {theme.leaf && <LeafEffect />}
          <div className="max-w-[1600px] mx-auto relative z-20">
            <div className="flex justify-between items-center mb-6">

              {/* Título / Logo */}
              <div>
                  <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                      <Store className="text-[#75D2C1]" size={28} /> {/* Icono color Menta */}
                      Tienda Veloz
                  </h1>
                  <p className={`${theme.muted} text-sm mt-1`}>Panel de Vendedor</p>
              </div>

              {/* Perfil de Usuario */}
              <div className={`flex items-center gap-3 ${theme.surface} px-4 py-2 rounded-full backdrop-blur-sm border`}>
                  <span className="text-sm font-medium hidden sm:block">{user?.displayName}</span>
                  {user?.photoURL ? (
                      <img 
                          src={user.photoURL} 
                          alt="Perfil" 
                          className="w-8 h-8 rounded-full border-2 border-[#75D2C1]" // Borde color Menta
                      />
                  ) : (
                      <div className="w-8 h-8 rounded-full bg-[#75D2C1] text-[#252D61] flex items-center justify-center font-bold">
                          {user?.displayName?.charAt(0) || 'U'}
                      </div>
                  )}
                  <button 
                      onClick={logout}
                      className={`ml-2 ${theme.muted} hover:opacity-70 transition-opacity`}
                      title="Cerrar Sesión"
                  >
                      <LogOut size={18} />
                  </button>
              </div>
            </div>

            {/* Action Bar inside Header */}
            <div className={`${theme.surface} rounded-xl p-4 backdrop-blur-md border flex flex-wrap gap-3 items-center justify-between`}>
                <div className="flex items-center gap-3 min-w-0">
                    {logoUrl && (
                        <img src={logoUrl} alt="Logo" className="w-11 h-11 rounded-xl bg-white object-contain p-0.5 shrink-0" />
                    )}
                    <div className="text-sm min-w-0">
                        <p className={theme.muted}>Tu tienda:</p>
                        <p className="font-bold text-lg leading-tight truncate">{shopData?.name || 'Cargando...'}</p>
                    </div>
                </div>
                <div className="flex gap-2">
                    <button 
                        onClick={() => navigate(`/shop/${userProfile.shopId}`)}
                        className="bg-[#75D2C1] hover:bg-[#64c4b2] text-[#252D61] px-4 py-2 rounded-lg text-sm font-bold transition-colors flex items-center gap-2 shadow-sm"
                    >
                        <ExternalLink size={16} /> Ver Tienda Pública
                    </button>
                    <button 
                        onClick={() => setShowSettings(true)}
                        className={`${theme.backButton} border px-3 py-2 rounded-lg transition-colors`}
                        title="Configuración"
                    >
                        <Settings size={20} />
                    </button>
                </div>
            </div>

          </div>
        </div>

        {/* Contenedor principal (se superpone un poco al header para efecto moderno) */}
        <div className="max-w-[1600px] mx-auto px-4 -mt-6 relative z-10">
          
          {/* SETTINGS MODAL */}
          {showSettings && shopData && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in duration-200 h-[80vh] flex flex-col">
                
                {/* Header & Tabs */}
                <div className="border-b bg-gray-50 shrink-0">
                  <div className="flex justify-between items-center p-4 pb-2">
                    <h3 className="font-bold text-lg flex items-center gap-2 text-gray-800">
                      <Settings size={20} /> Configurar Tienda
                    </h3>
                    <button onClick={() => setShowSettings(false)} className="text-gray-400 hover:text-gray-600">
                      <X size={24} />
                    </button>
                  </div>
                  
                  <div className="flex px-4 gap-2 overflow-x-auto">
                    <button 
                      onClick={() => setActiveTab('data')}
                      className={`pb-2 px-2 text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                        activeTab === 'data' 
                        ? 'border-[#252D61] text-[#252D61]' 
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      <Store size={16} /> Datos
                    </button>
                    <button 
                      onClick={() => setActiveTab('customize')}
                      className={`pb-2 px-2 text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                        activeTab === 'customize'
                        ? 'border-[#252D61] text-[#252D61]'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      <Palette size={16} /> Personalizar
                    </button>
                    <button 
                      onClick={() => setActiveTab('categories')}
                      className={`pb-2 px-2 text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                        activeTab === 'categories' 
                        ? 'border-[#252D61] text-[#252D61]' 
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      <Tag size={16} /> Categorías
                    </button>
                  </div>
                </div>
                
                {/* Content */}
                <div className="p-6 overflow-y-auto">
                  
                  {activeTab === 'data' && (
                    <form onSubmit={handleSaveSettings} className="space-y-5">
                      <div>
                        <label className="block text-sm font-bold text-[#252D61] mb-1.5">Nombre de la Tienda</label>
                        <input
                          type="text"
                          required
                          minLength={4}
                          maxLength={20}
                          className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none transition-all text-base bg-gray-50 focus:bg-white"
                          value={editFormData.name}
                          onChange={e => setEditFormData({...editFormData, name: e.target.value})}
                        />
                        <p className="mt-1 text-xs text-gray-400">El cambio de nombre no afecta el enlace de tu tienda.</p>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-[#252D61] mb-1.5">Descripción Corta</label>
                        <textarea
                          className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none transition-all text-base bg-gray-50 focus:bg-white resize-none h-20"
                          value={editFormData.description}
                          onChange={e => setEditFormData({...editFormData, description: e.target.value})}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-bold text-[#252D61] mb-1.5 flex items-center gap-1">
                            <Phone size={14} className="text-[#5A99CB]"/> WhatsApp
                          </label>
                          <div className="relative rounded-lg shadow-sm">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none bg-gray-100 rounded-l-lg border-r border-gray-300 px-3">
                              <span className="text-gray-500 text-sm font-bold">+54 9</span>
                            </div>
                            <input
                              type="tel"
                              required
                              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none transition-all text-base bg-gray-50 focus:bg-white pl-[5.5rem]"
                              value={editFormData.whatsapp}
                              onChange={e => setEditFormData({...editFormData, whatsapp: e.target.value})}
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-[#252D61] mb-1.5 flex items-center gap-1">
                            <MapPin size={14} className="text-[#5A99CB]"/> Ubicación
                          </label>
                          <input
                            type="text"
                            required
                            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none transition-all text-base bg-gray-50 focus:bg-white"
                            value={editFormData.location}
                            onChange={e => setEditFormData({...editFormData, location: e.target.value})}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-[#252D61] mb-1.5 flex items-center gap-1">
                          <MapIcon size={14} className="text-[#5A99CB]"/> Zona en Google Maps <span className="font-normal text-gray-400">(opcional)</span>
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          placeholder="Ej: Palermo, CABA"
                          className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#5A99CB] focus:border-[#5A99CB] outline-none transition-all text-base bg-gray-50 focus:bg-white"
                          value={editFormData.mapArea}
                          onChange={e => setEditFormData({...editFormData, mapArea: e.target.value})}
                        />
                        <p className="mt-1 text-xs text-gray-400">
                          Poné tu barrio o localidad, no tu dirección exacta. Tus clientes van a poder ver la zona en el mapa.
                          {editFormData.mapArea.trim() && (
                            <>
                              {' '}
                              <a
                                href={getMapsSearchUrl(editFormData.mapArea)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#5A99CB] font-bold hover:underline whitespace-nowrap"
                              >
                                Probar en el mapa ↗
                              </a>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="bg-[#252D61]/5 p-4 rounded-xl border border-[#252D61]/10">
                        <h3 className="text-sm font-bold text-[#252D61] mb-3 flex items-center gap-2">
                          <CreditCard size={16} className="text-[#5A99CB]" /> Datos de Pago
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-gray-600 mb-1">Alias</label>
                            <input 
                              type="text" 
                              className="w-full p-2 border border-gray-300 rounded-lg text-sm uppercase"
                              value={editFormData.alias}
                              onChange={e => setEditFormData({...editFormData, alias: e.target.value.toUpperCase()})}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-gray-600 mb-1">CBU / CVU</label>
                            <input 
                              type="text" 
                              className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                              value={editFormData.cbu}
                              onChange={e => {
                                const val = e.target.value.replace(/\D/g, '');
                                if (val.length <= 22) setEditFormData({...editFormData, cbu: val});
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={savingSettings || !hasChanges}
                        className={`w-full py-3 rounded-lg font-bold transition-colors flex items-center justify-center gap-2 ${
                          savingSettings || !hasChanges
                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                            : 'bg-[#252D61] text-white hover:bg-[#1a214d]'
                        }`}
                      >
                        {savingSettings ? 'Guardando...' : <><Save size={18} /> Guardar Cambios</>}
                      </button>
                    </form>
                  )}

                  {activeTab === 'customize' && (
                    <ShopCustomization shopData={shopData} onShopUpdated={handleShopUpdated} />
                  )}

                  {activeTab === 'categories' && (
                    <CategoryManager
                      shopData={shopData}
                      onCategoriesChange={(categories) => handleShopUpdated({ categories })}
                      onProductsChanged={() => setRefreshProducts(prev => prev + 1)}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 mb-8">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="text-center md:text-left">
                <h2 className="text-lg font-bold text-gray-800">¡Tu tienda está lista! 🚀</h2>
                <p className="text-sm text-gray-500">Comparte el enlace para empezar a vender.</p>
              </div>
              
              <div className="flex items-center gap-2 w-full md:w-auto bg-gray-50 p-2 rounded-lg border border-gray-200 max-w-full">
                <div className="flex-grow md:flex-grow-0 overflow-hidden min-w-0">
                  <p className="text-sm text-gray-600 truncate md:max-w-[300px] select-all font-mono">
                    {shopUrl}
                  </p>
                </div>
                
                <div className="flex gap-1 shrink-0">
                  <button 
                    onClick={handleCopyLink}
                    className="p-2 hover:bg-white rounded-md text-gray-600 transition-colors shadow-sm"
                    title="Copiar enlace"
                  >
                    {copiedLink ? <Check size={18} className="text-green-600" /> : <Copy size={18} />}
                  </button>
                  
                  <button 
                    onClick={handleShare}
                    className="p-2 hover:bg-white rounded-md text-blue-600 transition-colors shadow-sm"
                    title="Compartir"
                  >
                    <Share2 size={18} />
                  </button>

                  <a 
                    href={shopUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="p-2 hover:bg-white rounded-md text-gray-600 transition-colors shadow-sm"
                    title="Abrir en nueva pestaña"
                  >
                    <ExternalLink size={18} />
                  </a>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-center md:justify-start border-t pt-6">
               <button 
                onClick={() => {
                  setEditingProduct(null);
                  setShowAddProduct(true);
                }}
                className="bg-blue-600 text-white px-5 py-2.5 rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 font-medium shadow-sm shadow-blue-200"
              >
                <Plus size={20} />
                Agregar Nuevo Producto
              </button>
            </div>
          </div>

          <h3 className={`text-lg font-bold mb-4 ${theme.heading}`}>Mis Productos</h3>
          <ProductList
            shopId={userProfile.shopId}
            refreshTrigger={refreshProducts}
            isOwner={true}
            onDelete={handleDeleteProduct}
            onEdit={handleEditProduct}
            categories={shopCategories}
            defaultView={shopData?.defaultView}
            theme={theme}
            onProductsChange={(products) => setDefaultCondition(getDefaultCondition(products))}
          />

          {showAddProduct && (
            <AddProduct 
              onClose={() => {
                setShowAddProduct(false);
                setEditingProduct(null);
              }} 
              onProductAdded={() => {
                setShowAddProduct(false);
                setEditingProduct(null);
                setRefreshProducts(prev => prev + 1);
                addLog(editingProduct ? 'Producto actualizado' : 'Producto agregado', 'info');
              }}
              productToEdit={editingProduct}
              shopCategories={shopCategories}
              defaultCondition={defaultCondition}
            />
          )}
        </div>
      </div>
    );
  }

  return <div className="p-10 text-center">Cargando perfil...</div>;
};

function App() {
  const appVersion = import.meta.env.VITE_APP_VERSION || 'DEV';
  const SHOW_LOGS = false;

  return (
    <LoggerProvider>
      <AuthProvider>
        <div className="min-h-screen flex flex-col bg-gray-50">
          <main className="flex-grow">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/shop/:shopId" element={<ShopView />} />
              <Route path="/shop/:shopId/p/:productId" element={<ShopView />} />
            </Routes>
          </main>
          
          <footer className="bg-white p-4 text-center text-gray-500 text-sm border-t">
            <p>&copy; {new Date().getFullYear()} Tienda Veloz</p>
            <p className="mt-1">
              Desarrollado por <a href="https://www.linkedin.com/in/damian-montefiori/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Damian Montefiori</a>
            </p>
            <p className="text-xs mt-1">v{appVersion}</p>
          </footer>

          {SHOW_LOGS && <SystemLogger />}
        </div>
      </AuthProvider>
    </LoggerProvider>
  );
}

export default App;
