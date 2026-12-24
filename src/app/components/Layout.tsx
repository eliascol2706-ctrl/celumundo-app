import { Suspense, useMemo } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  LayoutDashboard,
  Package,
  FileText,
  ArrowRightLeft,
  BarChart3,
  Receipt,
  Menu,
  X,
  Moon,
  Sun,
  DoorOpen,
  LogOut,
  Building2,
  FolderOpen,
  RotateCcw,
  Users,
  Plus,
  ChevronDown,
  ChevronUp,
  Search,
  Settings,
  Eye,
  EyeOff,
  RefreshCw,
  Shield,
  Wallet,
  Wrench,
  Printer,
  Code,
  Trash2,
  Edit,
  Calendar,
  AlertTriangle,
  Fingerprint,
  BookOpen
} from 'lucide-react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { getCurrentUser, logoutUser, getSession, searchProductsForInvoice, type Product, type User, getUsersFromDB, updateUserCredentials, addUser, addAdminUser, scopeInvoices, deleteUser, saveSession, canCreateInvoice, supabase } from '../lib/supabase';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { Label } from '../components/ui/label';
import { formatCOP } from '../lib/currency';
import { getPrinterConfig, savePrinterConfig, getAvailablePrinters, getLabelPrinterSettings, saveLabelPrinterSettings, type LabelPrinterSettings, defaultLabelSettings } from '../lib/printer-config';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { isPrintingAvailable } from '../lib/platform-detector';
import { NotificationCenter } from './NotificationCenter';
import { LabelPrinterConfigDialog } from './LabelPrinterConfigDialog';
import { UnitIDManager } from './UnitIDManager';
import { DevPanelCustomersTab } from './DevPanelCustomersTab';

const adminNavigation = [
  // Sección 1: Gestión de Inventario
  {
    section: 'Gestión de Inventario',
    items: [
      { name: 'Dashboard', href: '/sistema', icon: LayoutDashboard },
      { name: 'Departamentos', href: '/sistema/departamentos', icon: FolderOpen },
      { name: 'Productos', href: '/sistema/productos', icon: Package },
      { name: 'Garantías', href: '/sistema/garantias', icon: Shield },
      { name: 'Proveedores', href: '/sistema/proveedores', icon: Building2 },
    ]
  },
  // Sección 2: Operaciones
  {
    section: 'Operaciones',
    items: [
      { name: 'Facturación', href: '/sistema/facturacion', icon: FileText },
      { name: 'Devoluciones', href: '/sistema/devoluciones', icon: RotateCcw },
      { name: 'Cambios', href: '/sistema/cambios', icon: RefreshCw },
      { name: 'Clientes', href: '/sistema/clientes', icon: Users },
      { name: 'Movimientos', href: '/sistema/movimientos', icon: ArrowRightLeft },
      { name: 'Comunes', href: '/sistema/comunes', icon: Package },
    ]
  },
  // Sección 3: Finanzas y Reportes
  {
    section: 'Finanzas y Reportes',
    items: [
      { name: 'Gestión de Finanzas', href: '/sistema/facturacion/historial', icon: Wallet },
      { name: 'Gastos', href: '/sistema/gastos', icon: Receipt },
      { name: 'Cierres', href: '/sistema/cierres', icon: DoorOpen },
      { name: 'Reportes', href: '/sistema/reportes', icon: BarChart3 },
      { name: 'Registro', href: '/sistema/registro', icon: BookOpen },
    ]
  }
];

const sellerNavigation = [
  // Sección 1: Ventas
  {
    section: 'Ventas',
    items: [
      { name: 'Facturación', href: '/sistema/facturacion', icon: FileText },
      { name: 'Devoluciones', href: '/sistema/devoluciones', icon: RotateCcw },
      { name: 'Cambios', href: '/sistema/cambios', icon: RefreshCw },
      { name: 'Clientes', href: '/sistema/clientes', icon: Users },
      { name: 'Gastos', href: '/sistema/gastos', icon: Receipt },
    ]
  },
];

const catalogAdminNavigation = [
  // Sección única: Administración de Catálogo
  {
    section: 'Catálogo',
    items: [
      { name: 'Administrar Catálogo', href: '/sistema/catalogo', icon: LayoutDashboard },
    ]
  }
];

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  // Memoizar getCurrentUser y getSession para evitar re-ejecución innecesaria
  const currentUser = useMemo(() => getCurrentUser(), []);
  const session = useMemo(() => getSession(), []);
  const companyName = session?.company === 'celumundo' ? 'CELUMUNDO VIP' : 'REPUESTOS VIP';
  
  // Estado para controlar qué secciones están abiertas/cerradas
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const saved = localStorage.getItem('nav-sections-state');
    if (saved) {
      return JSON.parse(saved);
    }
    // Por defecto, todas las secciones abiertas
    return {};
  });

  // Función para toggle de secciones
  const toggleSection = (sectionName: string) => {
    setOpenSections(prev => {
      const newState = {
        ...prev,
        [sectionName]: !prev[sectionName]
      };
      localStorage.setItem('nav-sections-state', JSON.stringify(newState));
      return newState;
    });
  };

  // Función para verificar si una sección está abierta (por defecto true)
  const isSectionOpen = (sectionName: string) => {
    return openSections[sectionName] !== false;
  };
  
  // Estados para consulta de producto (solo para seller)
  const [productSearchDialogOpen, setProductSearchDialogOpen] = useState(false);
  const [productSearchTerm, setProductSearchTerm] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isSearchingProducts, setIsSearchingProducts] = useState(false);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Estados para configuración (solo para admin)
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [currentAdminPassword, setCurrentAdminPassword] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Multi-seller management
  const [allSellers, setAllSellers] = useState<User[]>([]);
  const [showAddSellerForm, setShowAddSellerForm] = useState(false);
  const [newSellerUsername, setNewSellerUsername] = useState("");
  const [newSellerPassword, setNewSellerPassword] = useState("");
  const [showNewSellerPassword, setShowNewSellerPassword] = useState(false);
  const [isAddingSeller, setIsAddingSeller] = useState(false);
  const [editingSeller, setEditingSeller] = useState<User | null>(null);
  const [editSellerUsername, setEditSellerUsername] = useState("");
  const [editSellerPassword, setEditSellerPassword] = useState("");
  const [showEditSellerPassword, setShowEditSellerPassword] = useState(false);
  const [isSavingSeller, setIsSavingSeller] = useState(false);

  // Alta de administradores adicionales
  const [showAddAdminForm, setShowAddAdminForm] = useState(false);
  const [newAdminUsername, setNewAdminUsername] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [newAdminOwnPassword, setNewAdminOwnPassword] = useState("");
  const [isAddingAdmin, setIsAddingAdmin] = useState(false);

  // Estados para configuración de impresoras
  const [thermalPrinter, setThermalPrinter] = useState("");
  const [labelPrinter, setLabelPrinter] = useState("");
  const [pdfPrinter, setPdfPrinter] = useState("");
  const [availablePrinters, setAvailablePrinters] = useState<string[]>([]);

  // Estados para configuración de impresora de etiquetas
  const [labelPrinterConfigDialogOpen, setLabelPrinterConfigDialogOpen] = useState(false);
  const [labelPrinterSettings, setLabelPrinterSettings] = useState<LabelPrinterSettings>(defaultLabelSettings);

  // Estados para Developer Panel
  const [devPanelTokenDialogOpen, setDevPanelTokenDialogOpen] = useState(false);
  const [devPanelDialogOpen, setDevPanelDialogOpen] = useState(false);
  const [devPanelToken, setDevPanelToken] = useState("");
  const [devPanelTab, setDevPanelTab] = useState<'closures' | 'invoices' | 'unit_ids' | 'customers'>('closures');

  // Enfocar input cuando se abre el diálogo
  useEffect(() => {
    if (productSearchDialogOpen && currentUser?.role === 'seller') {
      // Enfocar el input cuando se abre el diálogo
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 100);
    }
  }, [productSearchDialogOpen, currentUser]);

  // Cargar usuarios e impresoras cuando se abre el diálogo de configuración
  useEffect(() => {
    if (!settingsDialogOpen || !session) return;
    loadPrinterConfig();
    if (currentUser?.role === 'admin') {
      void loadUsers();
      setAdminPassword('');
      setCurrentAdminPassword('');
      setEditSellerPassword('');
      setEditingSeller(null);
      setNewSellerPassword('');
    }
  }, [settingsDialogOpen]);

  const loadUsers = async () => {
    setAdminUsername(getCurrentUser()?.username || '');
    try {
      setAllSellers((await getUsersFromDB()).filter(u => u.role === 'seller'));
    } catch (error) {
      setAllSellers([]);
      toast.error(error instanceof Error ? error.message : 'No se pudieron cargar los usuarios.');
    }
  };

  const loadPrinterConfig = async () => {
    // Solo cargar en Electron
    if (!isPrintingAvailable()) {
      setAvailablePrinters([]);
      return;
    }

    // Cargar configuración guardada
    const config = await getPrinterConfig();
    setThermalPrinter(config.thermal);
    setLabelPrinter(config.labels);
    setPdfPrinter(config.pdf);

    // Cargar impresoras disponibles
    const printers = await getAvailablePrinters();
    setAvailablePrinters(printers);

    // Cargar configuración de impresora de etiquetas
    const labelSettings = await getLabelPrinterSettings();
    setLabelPrinterSettings(labelSettings);
  };

  const handleSaveLabelPrinterSettings = async (settings: LabelPrinterSettings) => {
    try {
      await saveLabelPrinterSettings(settings);
      setLabelPrinterSettings(settings);
      alert('Configuración de impresora de etiquetas guardada correctamente');
    } catch (error) {
      console.error('Error al guardar configuración:', error);
      alert('Error al guardar la configuración de impresora de etiquetas');
    }
  };

  const handleSaveSettings = async () => {
    const activeSession = getSession();
    if (!activeSession?.user.id || activeSession.user.role !== 'admin') return;

    setIsSavingSettings(true);

    try {
      const username = adminUsername.trim();
      if (!username) {
        alert('El nombre de usuario del administrador no puede estar vacío.');
        return;
      }

      if (username !== activeSession.user.username || adminPassword) {
        if (!currentAdminPassword) {
          alert('Escribe tu contraseña actual para cambiar tus credenciales.');
          return;
        }
        await updateUserCredentials(activeSession.user.id, {
          username,
          password: adminPassword || undefined,
          currentPassword: currentAdminPassword,
        });
        saveSession({ ...activeSession, user: { ...activeSession.user, username } });
        setAdminPassword('');
      }

      try {
        await savePrinterConfig({
          thermal: thermalPrinter || '',
          labels: labelPrinter || '',
          pdf: pdfPrinter || '',
        });
      } catch (printerError) {
        console.error('❌ Error al guardar impresoras:', printerError);
        alert('⚠️ Las credenciales se guardaron pero hubo un error al guardar la configuración de impresoras.');
        setIsSavingSettings(false);
        return;
      }

      alert('✅ Configuración guardada exitosamente');
      setSettingsDialogOpen(false);
    } catch (error) {
      alert(`Error al guardar la configuración: ${error instanceof Error ? error.message : 'Error desconocido'}`);
    } finally {
      setCurrentAdminPassword('');
      setIsSavingSettings(false);
    }
  };

  const handleAddAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isAddingAdmin) return;
    if (!newAdminUsername.trim() || !newAdminPassword || !newAdminOwnPassword) {
      toast.error('Completa el usuario, la contraseña del nuevo administrador y tu contraseña.');
      return;
    }
    setIsAddingAdmin(true);
    try {
      const created = await addAdminUser({
        username: newAdminUsername.trim(),
        password: newAdminPassword,
        currentPassword: newAdminOwnPassword,
      });
      toast.success(`Administrador "${created.username}" creado. Sus ventas se mantienen separadas de las tuyas.`);
      setNewAdminUsername('');
      setShowAddAdminForm(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear el administrador.');
    } finally {
      setNewAdminPassword('');
      setNewAdminOwnPassword('');
      setIsAddingAdmin(false);
    }
  };

  const handleAddSeller = async () => {
    if (!session) return;
    if (!newSellerUsername.trim()) {
      alert('El nombre de usuario no puede estar vacío');
      return;
    }
    if (!newSellerPassword.trim()) {
      alert('La contraseña no puede estar vacía');
      return;
    }

    setIsAddingSeller(true);
    try {
      const newUser = await addUser({
        username: newSellerUsername.trim(),
        password: newSellerPassword,
      });
      setAllSellers(prev => [...prev, newUser]);
      setNewSellerUsername('');
      setNewSellerPassword('');
      setShowAddSellerForm(false);
      alert(`Vendedor "${newUser.username}" creado exitosamente`);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Error al crear el vendedor.');
    } finally {
      setIsAddingSeller(false);
    }
  };

  const handleSaveSellerEdit = async () => {
    if (!session || !editingSeller?.id) return;
    if (!editSellerUsername.trim()) {
      alert('El nombre de usuario no puede estar vacío');
      return;
    }
    setIsSavingSeller(true);
    try {
      await updateUserCredentials(editingSeller.id, {
        username: editSellerUsername.trim(),
        password: editSellerPassword || undefined,
      });

      setAllSellers(prev => prev.map(s =>
        s.id === editingSeller.id ? { ...s, username: editSellerUsername.trim() } : s
      ));
      setEditSellerPassword('');
      setEditingSeller(null);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Error al guardar los cambios.');
    } finally {
      setIsSavingSeller(false);
    }
  };

  const handleDeleteSeller = async (seller: User) => {
    if (!seller.id) return;
    if (!confirm(`¿Eliminar vendedor "${seller.username}"? Esta acción no se puede deshacer.`)) return;

    try {
      await deleteUser(seller.id);
      setAllSellers(prev => prev.filter(s => s.id !== seller.id));
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Error al eliminar el vendedor.');
    }
  };

  // Búsqueda optimizada de productos con debounce
  const performProductSearch = useCallback(async (searchTerm: string) => {
    if (!searchTerm || searchTerm.trim().length < 2) {
      setProducts([]);
      return;
    }

    setIsSearchingProducts(true);
    try {
      const results = await searchProductsForInvoice(searchTerm);
      setProducts(results);

      // Si hay un producto exacto por código, seleccionarlo automáticamente
      const exactMatch = results.find(
        p => p.code.toLowerCase() === searchTerm.toLowerCase()
      );
      if (exactMatch) {
        setSelectedProduct(exactMatch);
      }
    } catch (error) {
      console.error('Error searching products:', error);
    } finally {
      setIsSearchingProducts(false);
    }
  }, []);

  // Efecto para búsqueda con debounce de 500ms
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (productSearchTerm.trim().length >= 2) {
      searchTimeoutRef.current = setTimeout(() => {
        performProductSearch(productSearchTerm);
      }, 500);
    } else {
      setProducts([]);
      setSelectedProduct(null);
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [productSearchTerm, performProductSearch]);
  
  // Redirigir a select mode si no hay usuario
  useEffect(() => {
    if (!currentUser) {
      navigate('/', { replace: true });
    }
  }, [currentUser, navigate]);

  const navigation =
    currentUser?.role === 'admin' ? adminNavigation :
    currentUser?.role === 'catalog_admin' ? catalogAdminNavigation :
    sellerNavigation;

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark') {
      setIsDark(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  // Atajo CTRL+F para crear nueva factura
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      // Detectar CTRL+F (o CMD+F en Mac)
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        // Verificar que no estemos ya en una página de facturación activa
        const isInInvoicePage = location.pathname === '/facturacion/regular' || location.pathname === '/facturacion/credito';

        if (!isInInvoicePage) {
          e.preventDefault(); // Prevenir el comportamiento por defecto del navegador

          // Verificar si se puede crear factura
          const validation = await canCreateInvoice();

          if (!validation.canCreate) {
            alert(validation.message || 'No se pueden crear facturas en este momento.');
            return;
          }

          // Ir directo a factura regular
          navigate('/sistema/facturacion/regular');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [location, navigate]);

  const toggleTheme = () => {
    if (isDark) {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
      setIsDark(false);
    } else {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
      setIsDark(true);
    }
  };

  const handleLogout = () => {
    logoutUser();
    navigate('/', { replace: true });
  };

  // Funciones del Developer Panel
  const handleDevPanelTokenSubmit = () => {
    if (devPanelToken === "010101") {
      setDevPanelTokenDialogOpen(false);
      setDevPanelDialogOpen(true);
      setDevPanelToken("");
    } else {
      alert("Token incorrecto");
      setDevPanelToken("");
    }
  };

  const handleDeleteClosure = async (type: 'daily' | 'monthly' | 'finance', closureId: string) => {
    if (!session) return;

    const confirmation = confirm(
      `¿Estás seguro de que deseas eliminar este cierre ${
        type === 'daily' ? 'diario' : type === 'monthly' ? 'mensual' : 'de finanzas'
      }? Esta acción no se puede deshacer.`
    );

    if (!confirmation) return;

    try {
      let tableName = '';
      if (type === 'daily') tableName = 'daily_closures';
      else if (type === 'monthly') tableName = 'monthly_closures';
      else if (type === 'finance') tableName = 'closures_finances';

      const { error } = await supabase
        .from(tableName)
        .delete()
        .eq('id', closureId)
        .eq('company', session.company);

      if (error) throw error;

      alert('Cierre eliminado exitosamente');
    } catch (error) {
      console.error('Error deleting closure:', error);
      alert('Error al eliminar el cierre');
    }
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    if (!session) return;

    const confirmation = confirm(
      '¿Estás seguro de que deseas eliminar esta factura? Se revertirán todos los cambios (stock, IDs únicas, etc.). Esta acción no se puede deshacer.'
    );

    if (!confirmation) return;

    try {
      // Obtener la factura
      const { data: invoice, error: fetchError } = await supabase
        .from('invoices')
        .select('*')
        .eq('id', invoiceId)
        .eq('company', session.company)
        .single();

      if (fetchError) throw fetchError;
      if (!invoice) throw new Error('Factura no encontrada');
      if (invoice.is_vip) throw new Error('Las facturas VIP deben anularse, no eliminarse.');

      // Revertir stock y IDs únicas
      for (const item of invoice.items) {
        const { data: product } = await supabase
          .from('products')
          .select('*')
          .eq('id', item.productId)
          .eq('company', session.company)
          .single();

        if (product) {
          const updates: any = {
            stock: product.stock + item.quantity
          };

          // Si el producto usa IDs únicas, restaurarlas
          if (product.use_unit_ids && item.unitIds && item.unitIds.length > 0) {
            const restoredIds = item.unitIds.map((id: string) => ({
              id,
              note: item.unitIdNotes?.[id] || ''
            }));

            updates.registered_ids = [
              ...(product.registered_ids || []),
              ...restoredIds
            ];
          }

          await supabase
            .from('products')
            .update(updates)
            .eq('id', item.productId)
            .eq('company', session.company);
        }
      }

      // Si es crédito, eliminar pagos asociados
      if (invoice.is_credit) {
        await supabase
          .from('credit_payments')
          .delete()
          .eq('invoice_id', invoiceId)
          .eq('company', session.company);
      }

      // Eliminar la factura
      const { error: deleteError } = await supabase
        .from('invoices')
        .delete()
        .eq('id', invoiceId)
        .eq('company', session.company);

      if (deleteError) throw deleteError;

      alert('Factura eliminada exitosamente y stock restaurado');
    } catch (error) {
      console.error('Error deleting invoice:', error);
      alert('Error al eliminar la factura');
    }
  };

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar para móvil */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div 
            className="absolute inset-0 bg-black/50" 
            onClick={() => setSidebarOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-64 bg-[#0a1810] dark:bg-[#050c08]">
            <div className="flex items-center justify-between p-4 border-b border-green-800/30">
              <h1 className="text-xl font-bold text-white">{companyName}</h1>
              <button 
                onClick={() => setSidebarOpen(false)}
                className="text-green-300 hover:text-white"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-4 overflow-y-auto">
              {navigation.map((section, sectionIndex) => {
                const isOpen = isSectionOpen(section.section);
                return (
                  <div key={section.section}>
                    {/* Título de la sección con botón toggle */}
                    <button
                      onClick={() => toggleSection(section.section)}
                      className="w-full flex items-center gap-2 mb-3 hover:opacity-80 transition-opacity group"
                    >
                      <div className="h-px flex-1 bg-green-800/30 group-hover:bg-green-700/40 transition-colors"></div>
                      <h3 className="text-xs font-semibold text-green-400/80 uppercase tracking-wider px-2 flex items-center gap-2">
                        {section.section}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </h3>
                      <div className="h-px flex-1 bg-green-800/30 group-hover:bg-green-700/40 transition-colors"></div>
                    </button>
                    
                    {/* Items de la sección con animación de colapso */}
                    <div 
                      className={`overflow-hidden transition-all duration-300 ease-in-out ${
                        isOpen ? 'max-h-[1000px] opacity-100' : 'max-h-0 opacity-0'
                      }`}
                    >
                      <div className="space-y-1 mb-4">
                        {section.items.filter((item: any) => !item.repuestosOnly || session?.company === 'repuestos').map((item) => {
                          const isActive = location.pathname === item.href;
                          return (
                            <Link
                              key={item.name}
                              to={item.href}
                              onClick={() => setSidebarOpen(false)}
                              className={`flex items-center gap-3 px-4 py-2.5 rounded-lg transition-colors ${
                                isActive
                                  ? 'bg-green-600 text-white shadow-lg'
                                  : 'text-green-100 hover:bg-green-900/50 hover:text-white'
                              }`}
                            >
                              <item.icon className="h-5 w-5" />
                              <span className="text-sm">{item.name}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                    
                    {/* Separador entre secciones (excepto después de la última) */}
                    {sectionIndex < navigation.length - 1 && (
                      <div className="h-px bg-green-800/20 my-4"></div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Sidebar para desktop */}
      <div className="hidden lg:flex lg:flex-col lg:w-64 bg-[#0a1810] dark:bg-[#050c08]">
        <div className="flex items-center justify-center h-16 border-b border-green-800/30 px-4">
          <h1 className="text-xl font-bold text-white">{companyName}</h1>
        </div>
        <nav className="flex-1 p-4 space-y-4 overflow-y-auto">
          {navigation.map((section, sectionIndex) => {
            const isOpen = isSectionOpen(section.section);
            return (
              <div key={section.section}>
                {/* Título de la sección con botón toggle */}
                <button
                  onClick={() => toggleSection(section.section)}
                  className="w-full flex items-center gap-2 mb-3 hover:opacity-80 transition-opacity group"
                >
                  <div className="h-px flex-1 bg-green-800/30 group-hover:bg-green-700/40 transition-colors"></div>
                  <h3 className="text-xs font-semibold text-green-400/80 uppercase tracking-wider px-2 flex items-center gap-2">
                    {section.section}
                    {isOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </h3>
                  <div className="h-px flex-1 bg-green-800/30 group-hover:bg-green-700/40 transition-colors"></div>
                </button>
                
                {/* Items de la sección con animación de colapso */}
                <div 
                  className={`overflow-hidden transition-all duration-300 ease-in-out ${
                    isOpen ? 'max-h-[1000px] opacity-100' : 'max-h-0 opacity-0'
                  }`}
                >
                  <div className="space-y-1 mb-4">
                    {section.items.filter((item: any) => !item.repuestosOnly || session?.company === 'repuestos').map((item) => {
                      const isActive = location.pathname === item.href;
                      return (
                        <Link
                          key={item.name}
                          to={item.href}
                          className={`flex items-center gap-3 px-4 py-2.5 rounded-lg transition-colors ${
                            isActive
                              ? 'bg-green-600 text-white shadow-lg'
                              : 'text-green-100 hover:bg-green-900/50 hover:text-white'
                          }`}
                        >
                          <item.icon className="h-5 w-5" />
                          <span className="text-sm">{item.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
                
                {/* Separador entre secciones (excepto después de la última) */}
                {sectionIndex < navigation.length - 1 && (
                  <div className="h-px bg-green-800/20 my-4"></div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Contenido principal */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-card border-b border-border flex items-center justify-between px-4 lg:px-6">
          <button
            className="lg:hidden text-foreground"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-6 w-6" />
          </button>
          <div className="flex-1 flex items-center justify-center gap-4">
            <div className="text-sm">
              <span className="text-muted-foreground">Usuario: </span>
              <span className="font-medium text-green-600 dark:text-green-400">
                {currentUser?.username} ({currentUser?.role === 'admin' ? 'Administrador' : 'Vendedor'})
              </span>
            </div>
            <div className="hidden md:block text-sm text-muted-foreground">
              {new Date().toLocaleDateString('es-ES', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </div>
            <NotificationCenter />
            {currentUser?.role === 'admin' && (
              <button
                onClick={() => setDevPanelTokenDialogOpen(true)}
                className="p-2 rounded-lg transition-all duration-200 hover:bg-purple-100 dark:hover:bg-purple-900/20 border border-purple-300 dark:border-purple-700"
                aria-label="Developer Panel"
                title="Developer Panel"
              >
                <Code className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              </button>
            )}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg transition-all duration-200 hover:bg-amber-100 dark:hover:bg-amber-900/20 border border-amber-300 dark:border-amber-700"
              aria-label="Toggle theme"
              title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              {isDark ? <Sun className="h-5 w-5 text-amber-500" /> : <Moon className="h-5 w-5 text-amber-600" />}
            </button>
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all duration-200 text-red-500 hover:text-red-400 hover:bg-red-900/10 border border-red-900/30 hover:border-red-700/50"
              title="Cerrar sesión"
            >
              <LogOut className="h-5 w-5" />
              <span className="hidden lg:inline text-sm font-medium">Cerrar sesión</span>
            </button>
          </div>
        </header>

        {/* Contenido */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Suspense
            fallback={
              <div className="flex items-center justify-center h-96">
                <div className="text-center">
                  <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                  <p className="text-lg font-semibold text-gray-700">Cargando...</p>
                </div>
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Botón flotante de Nueva Factura (para todos los usuarios) */}
      <button
        onClick={async () => {
          // Verificar si se puede crear factura
          const validation = await canCreateInvoice();

          if (!validation.canCreate) {
            alert(validation.message || 'No se pueden crear facturas en este momento.');
            return;
          }

          // Ir directo a factura regular
          navigate('/sistema/facturacion/regular');
        }}
        className="fixed bottom-4 right-4 lg:bottom-6 lg:right-6 z-50 p-3 lg:p-4 rounded-full shadow-xl transition-all duration-300 group bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 hover:scale-110 hover:shadow-2xl cursor-pointer text-white"
        aria-label="Nueva Factura"
        title="Crear Nueva Factura Regular"
      >
        <div className="relative">
          <FileText className="h-5 w-5 lg:h-6 lg:w-6" />
          <Plus className="h-2.5 w-2.5 lg:h-3 lg:w-3 absolute -top-1 -right-1 bg-blue-500 rounded-full p-0.5 group-hover:rotate-90 transition-transform duration-300" />
        </div>
      </button>

      {/* Botón flotante de Settings (admin y sellers) */}
      {(currentUser?.role === 'admin' || currentUser?.role === 'seller') && (
        <button
          onClick={() => {
            setSettingsDialogOpen(true);
          }}
          className="fixed bottom-36 right-4 lg:bottom-40 lg:right-6 z-50 p-3 lg:p-4 bg-gradient-to-r from-gray-600 to-gray-700 hover:from-gray-700 hover:to-gray-800 text-white rounded-full shadow-xl transition-all duration-300 hover:scale-110 hover:shadow-2xl"
          aria-label="Configuración"
          title="Configuración del Sistema"
        >
          <Settings className="h-5 w-5 lg:h-6 lg:w-6" />
        </button>
      )}

      {/* Botón flotante de Consultar Producto (para admin y sellers) */}
      {(currentUser?.role === 'seller' || currentUser?.role === 'admin') && (
        <button
          onClick={() => {
            setProductSearchDialogOpen(true);
            setProductSearchTerm("");
            setSelectedProduct(null);
          }}
          className="fixed bottom-20 right-4 lg:bottom-24 lg:right-6 z-50 p-3 lg:p-4 bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800 text-white rounded-full shadow-xl transition-all duration-300 hover:scale-110 hover:shadow-2xl"
          aria-label="Consultar Producto"
          title="Consultar Producto"
        >
          <Search className="h-5 w-5 lg:h-6 lg:w-6" />
        </button>
      )}

      {/* Diálogo de Consultar Producto (para admin y sellers) */}
      {(currentUser?.role === 'seller' || currentUser?.role === 'admin') && (
        <Dialog open={productSearchDialogOpen} onOpenChange={setProductSearchDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Consultar Producto</DialogTitle>
              <DialogDescription>
                Busca por nombre o código de barras para ver la información del producto
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {/* Buscador con soporte para lector de código de barras */}
              <div className="space-y-2">
                <Label htmlFor="productSearch">Buscar Producto</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    id="productSearch"
                    ref={barcodeInputRef}
                    type="text"
                    placeholder="Escanea código de barras o escribe nombre/código..."
                    value={productSearchTerm}
                    onChange={(e) => {
                      setProductSearchTerm(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && products.length === 1) {
                        setSelectedProduct(products[0]);
                      }
                    }}
                    className="pl-10"
                    autoFocus
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  💡 Tip: La búsqueda se realiza automáticamente 500ms después de dejar de escribir
                </p>
              </div>

              {/* Mostrar producto seleccionado */}
              {selectedProduct && (
                <div className="border-2 border-green-500 dark:border-green-600 rounded-lg p-6 bg-green-50 dark:bg-green-950/30">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-xl font-bold text-green-900 dark:text-green-100">
                        {selectedProduct.name}
                      </h3>
                      <p className="text-sm text-green-700 dark:text-green-300 mt-1">
                        {selectedProduct.description}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedProduct(null)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-green-700 dark:text-green-400">Código</p>
                      <p className="text-lg font-mono font-bold text-green-900 dark:text-green-100">
                        {selectedProduct.code}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-medium text-green-700 dark:text-green-400">Categoría</p>
                      <p className="text-lg font-semibold text-green-900 dark:text-green-100">
                        {selectedProduct.category}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-medium text-green-700 dark:text-green-400">Stock</p>
                      <p className={`text-lg font-bold ${
                        selectedProduct.stock <= selectedProduct.min_stock
                          ? 'text-red-600'
                          : selectedProduct.stock <= 10
                          ? 'text-yellow-600'
                          : 'text-green-600'
                      }`}>
                        {selectedProduct.stock} unidades
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-medium text-green-700 dark:text-green-400">Stock Mínimo</p>
                      <p className="text-lg font-semibold text-green-900 dark:text-green-100">
                        {selectedProduct.min_stock} unidades
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 pt-6 border-t border-green-200 dark:border-green-800">
                    <h4 className="font-semibold text-green-900 dark:text-green-100 mb-3">Precios de Venta</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="bg-white dark:bg-gray-900 p-4 rounded-lg border border-green-200 dark:border-green-800">
                        <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Precio 1</p>
                        <p className="text-2xl font-bold text-green-600">
                          {formatCOP(selectedProduct.price1)}
                        </p>
                        {currentUser?.role === 'admin' && selectedProduct.margin1 && (
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            Margen: {selectedProduct.margin1.toFixed(1)}%
                          </p>
                        )}
                      </div>

                      <div className="bg-white dark:bg-gray-900 p-4 rounded-lg border border-green-200 dark:border-green-800">
                        <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Precio 2</p>
                        <p className="text-2xl font-bold text-green-600">
                          {formatCOP(selectedProduct.price2)}
                        </p>
                        {currentUser?.role === 'admin' && selectedProduct.margin2 && (
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            Margen: {selectedProduct.margin2.toFixed(1)}%
                          </p>
                        )}
                      </div>

                      <div className="bg-white dark:bg-gray-900 p-4 rounded-lg border-2 border-green-500 dark:border-green-600">
                        <p className="text-xs font-medium text-green-700 dark:text-green-400 mb-1">💰 Precio Final</p>
                        <p className="text-2xl font-bold text-green-600">
                          {formatCOP(selectedProduct.final_price)}
                        </p>
                        {currentUser?.role === 'admin' && selectedProduct.margin_final && (
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            Margen: {selectedProduct.margin_final.toFixed(1)}%
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {currentUser?.role === 'admin' && (
                  <div className="mt-4 pt-4 border-t border-green-200 dark:border-green-800">
                    <h4 className="font-semibold text-green-900 dark:text-green-100 mb-2">Información de Costos</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Costo Actual</p>
                        <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                          {formatCOP(selectedProduct.current_cost)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Costo Anterior</p>
                        <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                          {formatCOP(selectedProduct.old_cost)}
                        </p>
                      </div>
                    </div>
                  </div>
                  )}

                  {selectedProduct.use_unit_ids && (
                    <div className="mt-4 pt-4 border-t border-green-200 dark:border-green-800">
                      <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
                        <Package className="h-5 w-5" />
                        <span className="font-semibold">Este producto usa IDs únicas por unidad</span>
                      </div>
                      {selectedProduct.registered_ids && selectedProduct.registered_ids.length > 0 && (
                        <p className="text-sm text-blue-600 dark:text-blue-400 mt-2">
                          Total de IDs registradas: {selectedProduct.registered_ids.length}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Lista de productos si no hay selección */}
              {!selectedProduct && productSearchTerm && (
                <div className="border border-border rounded-lg overflow-hidden">
                  <div className="max-h-[400px] overflow-y-auto">
                    {isSearchingProducts ? (
                      <div className="py-12 text-center">
                        <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                        <p className="text-muted-foreground">Buscando productos...</p>
                      </div>
                    ) : products.length > 0 ? (
                      <div className="divide-y divide-border">
                        {products.map((product) => (
                          <button
                            key={product.id}
                            type="button"
                            onClick={() => setSelectedProduct(product)}
                            className="w-full p-4 text-left hover:bg-muted transition-colors flex items-center justify-between gap-4"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-3 mb-2">
                                <span className="font-mono font-bold text-sm bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">
                                  {product.code}
                                </span>
                                <span className="text-xs bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300 px-2 py-1 rounded font-medium">
                                  {product.category}
                                </span>
                                {product.use_unit_ids && (
                                  <span className="text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded">
                                    🔢 IDs
                                  </span>
                                )}
                              </div>
                              <p className="font-medium text-base truncate">{product.name}</p>
                              <p className="text-sm text-muted-foreground truncate">{product.description}</p>
                            </div>

                            <div className="flex items-center gap-6">
                              <div className="text-right">
                                <p className="text-xs text-muted-foreground">Stock</p>
                                <p className={`font-bold text-lg ${
                                  product.stock <= 5
                                    ? "text-red-600"
                                    : product.stock <= 10
                                    ? "text-yellow-600"
                                    : "text-green-600"
                                }`}>
                                  {product.stock}
                                </p>
                              </div>

                              <div className="text-right">
                                <p className="text-xs text-muted-foreground">Precio</p>
                                <p className="font-bold text-lg text-green-600">
                                  {formatCOP(product.final_price)}
                                </p>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="py-12 text-center">
                        <p className="text-muted-foreground">No se encontraron productos</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          Intenta con otro término de búsqueda
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!selectedProduct && !productSearchTerm && (
                <div className="text-center py-12">
                  <Search className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-muted-foreground">Escribe al menos 2 caracteres para buscar</p>
                  <p className="text-xs text-muted-foreground mt-1">O escanea un código de barras</p>
                </div>
              )}

              {!selectedProduct && productSearchTerm && productSearchTerm.trim().length < 2 && !isSearchingProducts && (
                <div className="text-center py-12">
                  <Search className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-muted-foreground">Escribe al menos 2 caracteres para buscar</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Diálogo de Configuración (admin y sellers) */}
      {(currentUser?.role === 'admin' || currentUser?.role === 'seller') && (
        <Dialog open={settingsDialogOpen} onOpenChange={setSettingsDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Configuración del Sistema
              </DialogTitle>
              <DialogDescription>
                {currentUser?.role === 'admin'
                  ? `Administra las credenciales de los usuarios de ${companyName}`
                  : 'Configura tus impresoras'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
            {currentUser?.role === 'admin' && (<>
              {/* Sección de Administrador */}
              <div className="border border-green-200 dark:border-green-800 rounded-lg p-6 bg-green-50 dark:bg-green-950/30">
                <div className="flex items-center gap-2 mb-4">
                  <Building2 className="h-5 w-5 text-green-600" />
                  <h3 className="text-lg font-bold text-green-900 dark:text-green-100">
                    Credenciales de Administrador
                  </h3>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="adminUsername">Nombre de Usuario</Label>
                    <input
                      id="adminUsername"
                      type="text"
                      placeholder="admin1"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      readOnly
                      aria-describedby="adminUsernameHint"
                      disabled={isSavingSettings}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>

                  <p id="adminUsernameHint" className="-mt-2 text-xs text-muted-foreground">El usuario del administrador no se puede cambiar porque identifica sus ventas.</p>
                  <div className="space-y-2">
                    <Label htmlFor="currentAdminPassword">Contraseña actual (para cambiar credenciales)</Label>
                    <Input id="currentAdminPassword" type="password" autoComplete="current-password"
                      className="min-h-11" value={currentAdminPassword} onChange={e => setCurrentAdminPassword(e.target.value)}
                      disabled={isSavingSettings} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="adminPassword">Nueva contraseña (opcional)</Label>
                    <div className="relative">
                      <input
                        id="adminPassword"
                        type={showAdminPassword ? "text" : "password"}
                        autoComplete="new-password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        disabled={isSavingSettings}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword(!showAdminPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                        tabIndex={-1}
                      >
                        {showAdminPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Administradores adicionales */}
              <div className="border border-amber-200 dark:border-amber-800 rounded-lg p-6 bg-amber-50 dark:bg-amber-950/30">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Shield className="h-5 w-5 text-amber-700 dark:text-amber-300" />
                    <h3 className="text-lg font-bold text-amber-950 dark:text-amber-100">Administradores</h3>
                  </div>
                  {!showAddAdminForm && (
                    <Button type="button" className="min-h-11" onClick={() => setShowAddAdminForm(true)}>
                      <Plus className="h-4 w-4" /> Agregar administrador
                    </Button>
                  )}
                </div>
                <p className="text-sm text-amber-900 dark:text-amber-200">
                  Cada administrador ve sus propias ventas y las de los vendedores. Las ventas, la contabilidad y los cierres de otro administrador no se muestran en tu cuenta.
                </p>
                {showAddAdminForm && (
                  <form onSubmit={handleAddAdmin} className="mt-4 space-y-3" aria-busy={isAddingAdmin}>
                    <div className="space-y-2">
                      <Label htmlFor="newAdminUsername">Usuario del nuevo administrador</Label>
                      <Input id="newAdminUsername" className="min-h-11" autoComplete="off" value={newAdminUsername}
                        onChange={e => setNewAdminUsername(e.target.value)} disabled={isAddingAdmin} required />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="newAdminPassword">Contraseña del nuevo administrador</Label>
                      <Input id="newAdminPassword" type="password" className="min-h-11" autoComplete="new-password"
                        value={newAdminPassword} onChange={e => setNewAdminPassword(e.target.value)} disabled={isAddingAdmin} required />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="newAdminOwnPassword">Tu contraseña ({currentUser?.username}) para confirmar</Label>
                      <Input id="newAdminOwnPassword" type="password" className="min-h-11" autoComplete="current-password"
                        value={newAdminOwnPassword} onChange={e => setNewAdminOwnPassword(e.target.value)} disabled={isAddingAdmin} required />
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button type="button" variant="outline" className="min-h-11" disabled={isAddingAdmin}
                        onClick={() => { setShowAddAdminForm(false); setNewAdminPassword(''); setNewAdminOwnPassword(''); }}>Cancelar</Button>
                      <Button type="submit" className="min-h-11" disabled={isAddingAdmin}>{isAddingAdmin ? 'Creando…' : 'Crear administrador'}</Button>
                    </div>
                  </form>
                )}
              </div>

              {/* Sección de Vendedores (multi-seller) */}
              <div className="border border-blue-200 dark:border-blue-800 rounded-lg p-6 bg-blue-50 dark:bg-blue-950/30">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-blue-600" />
                    <h3 className="text-lg font-bold text-blue-900 dark:text-blue-100">
                      Vendedores ({allSellers.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowAddSellerForm(true); setEditingSeller(null); }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-sm hover:bg-blue-700 transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                    Agregar Vendedor
                  </button>
                </div>

                {/* Lista de vendedores */}
                <div className="space-y-2 mb-4">
                  {allSellers.length === 0 && (
                    <p className="text-sm text-blue-700 dark:text-blue-300 text-center py-3">
                      No hay vendedores registrados
                    </p>
                  )}
                  {allSellers.map(seller => (
                    <div key={seller.id} className="bg-white dark:bg-zinc-900 rounded-lg border border-blue-200 dark:border-blue-800 p-3">
                      {editingSeller?.id === seller.id ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editSellerUsername}
                              onChange={e => setEditSellerUsername(e.target.value)}
                              placeholder="Usuario"
                              className="flex h-8 rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            />
                            <div className="relative">
                              <input
                                type={showEditSellerPassword ? "text" : "password"}
                                value={editSellerPassword}
                                onChange={e => setEditSellerPassword(e.target.value)}
                                placeholder="Nueva contraseña (opcional)"
                                aria-label="Nueva contraseña del vendedor, opcional"
                                autoComplete="new-password"
                                className="flex h-8 w-full rounded-md border border-input bg-background px-3 py-1 text-sm pr-8 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                              />
                              <button
                                type="button"
                                onClick={() => setShowEditSellerPassword(!showEditSellerPassword)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                tabIndex={-1}
                              >
                                {showEditSellerPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                            </div>
                          </div>
                          <div className="flex gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingSeller(null)}
                              className="px-3 py-1 text-xs rounded border border-zinc-300 dark:border-zinc-600 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveSellerEdit}
                              disabled={isSavingSeller}
                              className="px-3 py-1 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              {isSavingSeller ? 'Guardando...' : 'Guardar'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-sm text-zinc-900 dark:text-zinc-100">{seller.username}</p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Vendedor</p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSeller(seller);
                                setEditSellerUsername(seller.username);
                                setEditSellerPassword('');
                                setShowEditSellerPassword(false);
                                setShowAddSellerForm(false);
                              }}
                              className="p-1.5 rounded hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 transition-colors"
                              title="Editar"
                            >
                              <Edit className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSeller(seller)}
                              className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-600 transition-colors"
                              title="Eliminar"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Formulario para agregar vendedor */}
                {showAddSellerForm && (
                  <div className="border-t border-blue-200 dark:border-blue-800 pt-4 space-y-3">
                    <p className="text-sm font-medium text-blue-900 dark:text-blue-100">Nuevo Vendedor</p>
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={newSellerUsername}
                        onChange={e => setNewSellerUsername(e.target.value)}
                        placeholder="Nombre de usuario"
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      />
                      <div className="relative">
                        <input
                          type={showNewSellerPassword ? "text" : "password"}
                          value={newSellerPassword}
                          onChange={e => setNewSellerPassword(e.target.value)}
                          placeholder="Contraseña"
                          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm pr-10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewSellerPassword(!showNewSellerPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          tabIndex={-1}
                        >
                          {showNewSellerPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => { setShowAddSellerForm(false); setNewSellerUsername(''); setNewSellerPassword(''); }}
                        className="px-3 py-1.5 text-sm rounded border border-zinc-300 dark:border-zinc-600 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleAddSeller}
                        disabled={isAddingSeller}
                        className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {isAddingSeller ? 'Creando...' : 'Crear Vendedor'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

            </>)}
              {/* Sección de Impresoras */}
              <div className="border border-purple-200 dark:border-purple-800 rounded-lg p-6 bg-purple-50 dark:bg-purple-950/30">
                <div className="flex items-center gap-2 mb-4">
                  <Printer className="h-5 w-5 text-purple-600" />
                  <h3 className="text-lg font-bold text-purple-900 dark:text-purple-100">
                    Configuración de Impresoras
                  </h3>
                </div>

                {/* Advertencia cuando está en navegador web */}
                {!isPrintingAvailable() && (
                  <div className="mb-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-4">
                    <div className="flex items-start gap-3">
                      <div className="text-red-600 dark:text-red-400 mt-0.5 text-xl">⚠️</div>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-red-900 dark:text-red-100 mb-1">
                          Impresión No Disponible
                        </p>
                        <p className="text-sm text-red-800 dark:text-red-200">
                          La impresión directa solo está disponible en la aplicación de escritorio.
                          Por favor, descarga e instala la versión de escritorio para poder imprimir facturas,
                          etiquetas y documentos.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="thermalPrinter">Impresora Térmica (Facturas)</Label>
                    <Select value={thermalPrinter || undefined} onValueChange={setThermalPrinter} disabled={isSavingSettings || !isPrintingAvailable()}>
                      <SelectTrigger id="thermalPrinter" className="bg-white dark:bg-zinc-900">
                        <SelectValue placeholder="Sin configurar" />
                      </SelectTrigger>
                      <SelectContent className="bg-white dark:bg-zinc-900">
                        {availablePrinters.map((printer) => (
                          <SelectItem key={printer} value={printer}>
                            {printer}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Impresora para facturas y comprobantes térmicos
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="labelPrinter">Impresora de Etiquetas</Label>
                      <button
                        onClick={() => setLabelPrinterConfigDialogOpen(true)}
                        disabled={!isPrintingAvailable()}
                        className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Configuración de impresora de etiquetas"
                      >
                        <Settings className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                      </button>
                    </div>
                    <Select value={labelPrinter || undefined} onValueChange={setLabelPrinter} disabled={isSavingSettings || !isPrintingAvailable()}>
                      <SelectTrigger id="labelPrinter" className="bg-white dark:bg-zinc-900">
                        <SelectValue placeholder="Sin configurar" />
                      </SelectTrigger>
                      <SelectContent className="bg-white dark:bg-zinc-900">
                        {availablePrinters.map((printer) => (
                          <SelectItem key={printer} value={printer}>
                            {printer}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Impresora para etiquetas de productos
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pdfPrinter">Impresora PDF (Documentos)</Label>
                    <Select value={pdfPrinter || undefined} onValueChange={setPdfPrinter} disabled={isSavingSettings || !isPrintingAvailable()}>
                      <SelectTrigger id="pdfPrinter" className="bg-white dark:bg-zinc-900">
                        <SelectValue placeholder="Sin configurar" />
                      </SelectTrigger>
                      <SelectContent className="bg-white dark:bg-zinc-900">
                        {availablePrinters.map((printer) => (
                          <SelectItem key={printer} value={printer}>
                            {printer}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Impresora para facturas PDF y documentos formales
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadPrinterConfig}
                    disabled={isSavingSettings || !isPrintingAvailable()}
                    className="w-full"
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Actualizar lista de impresoras
                  </Button>
                </div>
              </div>

              {currentUser?.role === 'admin' && (
              <div className="bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <div className="text-yellow-600 dark:text-yellow-400 mt-0.5">ℹ️</div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-yellow-900 dark:text-yellow-100 mb-1">
                      Información Importante
                    </p>
                    <ul className="text-xs text-yellow-800 dark:text-yellow-200 space-y-1 list-disc list-inside">
                      <li>Los cambios solo afectan a {companyName}</li>
                      <li>Todas las credenciales deben tener al menos 1 carácter</li>
                      <li>Los nombres de usuario deben ser únicos</li>
                    </ul>
                  </div>
                </div>
              </div>
              )}

              {/* Botones de acción */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSettingsDialogOpen(false);
                    if (currentUser?.role === 'admin') {
                      setAdminUsername('');
                      setAdminPassword('');
                      setShowAddSellerForm(false);
                      setEditingSeller(null);
                    }
                  }}
                  disabled={isSavingSettings}
                >
                  Cancelar
                </Button>
                {currentUser?.role === 'admin' ? (
                  <Button
                    onClick={handleSaveSettings}
                    disabled={isSavingSettings}
                    className="bg-green-600 hover:bg-green-700 text-white"
                  >
                    {isSavingSettings ? 'Guardando...' : 'Guardar Cambios'}
                  </Button>
                ) : (
                  <Button
                    onClick={async () => {
                      setIsSavingSettings(true);
                      try {
                        await savePrinterConfig({
                          thermal: thermalPrinter || '',
                          labels: labelPrinter || '',
                          pdf: pdfPrinter || '',
                        });
                        alert('✅ Configuración de impresoras guardada');
                        setSettingsDialogOpen(false);
                      } catch {
                        alert('Error al guardar la configuración de impresoras');
                      } finally {
                        setIsSavingSettings(false);
                      }
                    }}
                    disabled={isSavingSettings}
                    className="bg-green-600 hover:bg-green-700 text-white"
                  >
                    {isSavingSettings ? 'Guardando...' : 'Guardar Impresoras'}
                  </Button>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Diálogo de Configuración de Impresora de Etiquetas */}
      <LabelPrinterConfigDialog
        open={labelPrinterConfigDialogOpen}
        onOpenChange={setLabelPrinterConfigDialogOpen}
        settings={labelPrinterSettings}
        onSave={handleSaveLabelPrinterSettings}
      />

      {/* Diálogo de Token del Developer Panel */}
      {currentUser?.role === 'admin' && (
        <Dialog open={devPanelTokenDialogOpen} onOpenChange={setDevPanelTokenDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Code className="h-5 w-5 text-purple-600" />
                Developer Panel
              </DialogTitle>
              <DialogDescription>
                Ingresa el token de acceso para continuar
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="devToken">Token de Acceso</Label>
                <Input
                  id="devToken"
                  type="password"
                  placeholder="Ingresa el token..."
                  value={devPanelToken}
                  onChange={(e) => setDevPanelToken(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleDevPanelTokenSubmit();
                    }
                  }}
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setDevPanelTokenDialogOpen(false);
                    setDevPanelToken("");
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  onClick={handleDevPanelTokenSubmit}
                  className="bg-purple-600 hover:bg-purple-700 text-white"
                >
                  Acceder
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Diálogo del Developer Panel */}
      {currentUser?.role === 'admin' && (
        <Dialog open={devPanelDialogOpen} onOpenChange={setDevPanelDialogOpen}>
          <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Code className="h-5 w-5 text-purple-600" />
                Developer Panel
              </DialogTitle>
              <DialogDescription>
                Panel de administración avanzada del sistema
              </DialogDescription>
            </DialogHeader>

            {/* Tabs */}
            <div className="flex gap-2 border-b pb-2">
              <button
                onClick={() => setDevPanelTab('closures')}
                className={`px-4 py-2 rounded-lg transition-colors ${
                  devPanelTab === 'closures'
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Gestión de Cierres
                </div>
              </button>
              <button
                onClick={() => setDevPanelTab('invoices')}
                className={`px-4 py-2 rounded-lg transition-colors ${
                  devPanelTab === 'invoices'
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Gestión de Facturas
                </div>
              </button>
              <button
                onClick={() => setDevPanelTab('unit_ids')}
                className={`px-4 py-2 rounded-lg transition-colors ${
                  devPanelTab === 'unit_ids'
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Fingerprint className="h-4 w-4" />
                  Gestión de ID's
                </div>
              </button>
              <button
                onClick={() => setDevPanelTab('customers')}
                className={`px-4 py-2 rounded-lg transition-colors ${
                  devPanelTab === 'customers'
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Gestión de Clientes y Crédito
                </div>
              </button>
            </div>

            {/* Contenido de tabs */}
            {devPanelTab === 'closures' && (
              <DevPanelClosuresTab
                session={session}
                onDelete={handleDeleteClosure}
              />
            )}

            {devPanelTab === 'invoices' && (
              <DevPanelInvoicesTab
                session={session}
                onDelete={handleDeleteInvoice}
              />
            )}

            {devPanelTab === 'unit_ids' && (
              <UnitIDManager
                isOpen={true}
                onClose={() => {}}
                inline={true}
              />
            )}

            {devPanelTab === 'customers' && (
              <DevPanelCustomersTab />
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// Componente para la pestaña de Gestión de Cierres
function DevPanelClosuresTab({ session, onDelete }: any) {
  const [closureType, setClosureType] = useState<'daily' | 'monthly' | 'finance'>('daily');
  const [closures, setClosures] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadClosures();
  }, [closureType, session]);

  const loadClosures = async () => {
    if (!session) return;

    setLoading(true);
    try {
      let tableName = '';
      if (closureType === 'daily') tableName = 'daily_closures';
      else if (closureType === 'monthly') tableName = 'monthly_closures';
      else if (closureType === 'finance') tableName = 'closures_finances';

      const { data, error } = await supabase
        .from(tableName)
        .select('*')
        .eq('company', session.company)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      setClosures(data || []);
    } catch (error) {
      console.error('Error loading closures:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (closureId: string) => {
    await onDelete(closureType, closureId);
    loadClosures();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Label>Tipo de Cierre</Label>
        <Select value={closureType} onValueChange={(value: any) => setClosureType(value)}>
          <SelectTrigger className="w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="daily">Cierres Diarios</SelectItem>
            <SelectItem value="monthly">Cierres Mensuales</SelectItem>
            <SelectItem value="finance">Cierres de Finanzas</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          onClick={loadClosures}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </Button>
      </div>

      <div className="border rounded-lg overflow-hidden">
        {loading ? (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-muted-foreground">Cargando cierres...</p>
          </div>
        ) : closures.length === 0 ? (
          <div className="text-center py-12">
            <AlertTriangle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <p className="text-muted-foreground">No hay cierres disponibles</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-900 sticky top-0">
                <tr>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">ID</th>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">
                    {closureType === 'daily' ? 'Fecha' : closureType === 'monthly' ? 'Mes/Año' : 'Fecha'}
                  </th>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Total</th>
                  <th className="text-center text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                {closures.map((closure) => (
                  <tr key={closure.id} className="hover:bg-gray-50 dark:hover:bg-gray-900/50">
                    <td className="px-4 py-3 text-sm font-mono text-gray-900 dark:text-gray-100">
                      {closure.id.substring(0, 8)}...
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                      {closureType === 'daily' && closure.date}
                      {closureType === 'monthly' && `${closure.month}/${closure.year}`}
                      {closureType === 'finance' && new Date(closure.closure_timestamp || closure.period_end).toLocaleDateString('es-ES')}
                    </td>
                    <td className="px-4 py-3 text-sm font-bold text-green-600">
                      {formatCOP(closure.total || closure.total_revenue || closure.net_profit || 0)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(closure.id)}
                        className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// Componente para la pestaña de Gestión de Facturas
function DevPanelInvoicesTab({ session, onDelete }: any) {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    loadInvoices();
  }, [session]);

  const loadInvoices = async () => {
    if (!session) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('company', session.company)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;

      setInvoices(await scopeInvoices(data || []));
    } catch (error) {
      console.error('Error loading invoices:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (invoiceId: string) => {
    await onDelete(invoiceId);
    loadInvoices();
  };

  const filteredInvoices = invoices.filter(inv =>
    inv.number.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (inv.customer_name || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            type="text"
            placeholder="Buscar por número de factura o cliente..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadInvoices}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </Button>
      </div>

      <div className="border rounded-lg overflow-hidden">
        {loading ? (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-muted-foreground">Cargando facturas...</p>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="text-center py-12">
            <AlertTriangle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <p className="text-muted-foreground">
              {searchTerm ? 'No se encontraron facturas' : 'No hay facturas disponibles'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-900 sticky top-0">
                <tr>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Factura</th>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Cliente</th>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Fecha</th>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Total</th>
                  <th className="text-left text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Estado</th>
                  <th className="text-center text-xs font-semibold text-gray-600 dark:text-gray-400 px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                {filteredInvoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-gray-50 dark:hover:bg-gray-900/50">
                    <td className="px-4 py-3 text-sm font-mono font-semibold text-gray-900 dark:text-gray-100">
                      #{invoice.number}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                      {invoice.customer_name || 'Sin cliente'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                      {new Date(invoice.date).toLocaleDateString('es-ES')}
                    </td>
                    <td className="px-4 py-3 text-sm font-bold text-green-600">
                      {formatCOP(invoice.total)}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <span className={`px-2 py-1 rounded text-xs ${
                        invoice.status === 'paid' ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400' :
                        invoice.status === 'pending' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400' :
                        'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400'
                      }`}>
                        {invoice.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(invoice.id)}
                        className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
