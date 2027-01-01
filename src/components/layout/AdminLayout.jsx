import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Outlet, Link, useLocation, Navigate } from 'react-router-dom';
import {
  LayoutDashboard, Calendar, Users, Scissors, UserCircle,
  BarChart3, Settings, Menu, X, ChevronLeft, ChevronDown, ShoppingBag, Star, Bell, Brain, Sun, Moon, ClipboardList, ShieldCheck, Sparkles, CalendarDays, Newspaper, Warehouse, PartyPopper, LogOut, Gift, GripVertical, Shirt, Camera, Handshake, Volume2, VolumeX, Bug, Activity, IdCard, Home, TrendingUp, Trophy, Repeat, Hourglass } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { useTheme } from '@/lib/ThemeContext';
import { useAuth } from '@/lib/AuthContext';
import NotificationPrompt from '@/components/shared/NotificationPrompt';
import { useMusic } from '@/lib/MusicContext';
import ActivityBell from '@/components/admin-activity/ActivityBell';
import { useUnreadActivity, useActivityToasts } from '@/lib/adminActivity';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/apiClient';
import { useCoupeEnabled } from '@/lib/coupe/coupeApi';
import { useSubscriptionsFeature } from '@/lib/subscriptions';
import { useContestFeature } from '@/lib/contest';
import { useWaitlistAdminFeature } from '@/lib/waitlist';

// All nav items with their default category
const allNavItems = [
  // Tableau de bord du barber : en tête, c'est aussi sa page d'arrivée et la cible de la redirection
  { path: '/admin/me', icon: Home, label: 'Mon espace', barberOnly: true, alwaysShow: true },
  { path: '/admin', icon: LayoutDashboard, label: 'Dashboard', exact: true, perm: 'dashboard' },
  // Activité clients : chronologie des actions des clients (RDV, commandes, avis…), admin seulement,
  // pastille du nombre d'actions non lues (src/lib/adminActivity.js)
  { path: '/admin/activity', icon: Activity, label: 'Activité clients', adminOnly: true, badge: 'activity' },
  // Trafic de l'app (mesure d'audience interne, src/lib/analytics.js) : admin seulement
  { path: '/admin/traffic', icon: TrendingUp, label: 'Trafic', adminOnly: true },
  { path: '/admin/agenda', icon: Calendar, label: 'Agenda', perm: 'agenda' },
  // Écritures réservées à l'admin côté serveur : ces pages ne s'ouvrent plus par une permission
  // barber (une ancienne permission en base n'y donne plus accès, la garde de route redirige)
  { path: '/admin/smart-agenda', icon: Brain, label: 'Agenda IA', adminOnly: true },
  // Liste d'attente par barber (1er janv. 2027) : qui attend une place, et chez qui ; admin seulement,
  // cachée tant que le serveur ne l'ouvre pas (`features.waitlistAdmin`, faux avec WAITLIST=off)
  { path: '/admin/waitlist', icon: Hourglass, label: "Liste d'attente", adminOnly: true, waitlist: true },
  { path: '/admin/clients', icon: UserCircle, label: 'Clients', perm: 'clients', category: 'Clients' },
  // Cartes Gang : niveaux, habitués à relancer, top de la saison, écussons (admin seulement)
  { path: '/admin/gang-cards', icon: IdCard, label: 'Cartes Gang', adminOnly: true, category: 'Clients' },
  // La Coupe du Gang (29 oct. 2026) : chiffres, paires qui jouent le plus ensemble, signalements ;
  // admin seulement, cachée tant que le jeu est coupé (`features.coupe`, variable COUPE_WS=off)
  { path: '/admin/coupe', icon: Trophy, label: 'La Coupe du Gang', adminOnly: true, category: 'Clients', coupe: true },
  { path: '/admin/reviews', icon: Star, label: 'Avis', perm: 'reviews', category: 'Clients' },
  { path: '/admin/notifications', icon: Bell, label: 'Notifications', adminOnly: true, category: 'Clients' },
  { path: '/admin/feedback', icon: Bug, label: 'Bugs et suggestions', adminOnly: true, category: 'Clients' },
  { path: '/admin/services', icon: Scissors, label: 'Prestations', adminOnly: true, category: 'Commerce' },
  { path: '/admin/products', icon: ShoppingBag, label: 'Produits', adminOnly: true, category: 'Commerce' },
  { path: '/admin/stock', icon: Warehouse, label: 'Stock Produits', adminOnly: true, category: 'Commerce' },
  { path: '/admin/orders', icon: ClipboardList, label: 'Commandes', perm: 'orders', category: 'Commerce' },
  { path: '/admin/gift-cards', icon: Gift, label: 'Cartes Cadeau', adminOnly: true, category: 'Commerce' },
  // Abonnements au mois (4 nov. 2026) : à valider, en cours, terminés ; admin seulement, cachés tant que
  // le serveur ne les ouvre pas (`features.subscriptions`, variable SUBSCRIPTIONS=off)
  { path: '/admin/subscriptions', icon: Repeat, label: 'Abonnements', adminOnly: true, category: 'Commerce', subscriptions: true },
  // Textile & drops : l'admin gère drops et pièces, un barber avec la permission produits suit les retraits
  { path: '/admin/textile', icon: Shirt, label: 'Textile & Drops', perm: 'products', category: 'Commerce' },
  // Bons plans du Gang : partenaires du salon et leurs remises réservées aux clients
  { path: '/admin/partners', icon: Handshake, label: 'Bons plans', adminOnly: true, category: 'Commerce' },
  { path: '/admin/team', icon: Users, label: 'Équipe', adminOnly: true, category: 'Équipe' },
  { path: '/admin/barber-accounts', icon: ShieldCheck, label: 'Comptes Barbers', adminOnly: true, category: 'Équipe' },
  { path: '/admin/leave', icon: CalendarDays, label: 'Congés', adminOnly: true, category: 'Équipe', badge: 'leave' },
  { path: '/admin/cleaning', icon: Sparkles, label: 'Entretien', adminOnly: true, category: 'Équipe' },
  { path: '/admin/my-cleaning', icon: Sparkles, label: 'Entretien', barberOnly: true, alwaysShow: true, category: 'Mon espace' },
  { path: '/admin/my-leave', icon: CalendarDays, label: 'Mes Congés', barberOnly: true, alwaysShow: true, category: 'Mon espace' },
  { path: '/admin/my-settings', icon: Settings, label: 'Paramètres', barberOnly: true, alwaysShow: true, category: 'Mon espace' },
  { path: '/admin/my-notifications', icon: Bell, label: 'Mes notifications', barberOnly: true, alwaysShow: true, category: 'Mon espace' },
  { path: '/admin/stats', icon: BarChart3, label: 'Statistiques', perm: 'stats', category: 'Analyse' },
  { path: '/admin/feed', icon: Newspaper, label: 'New\'sGang', alwaysShow: true, category: 'Divers' },
  // Jeu concours (6 déc. 2026, docs/fonctions/concours-contrat.md) : réglages, participants, tirage en
  // direct ; admin seulement, cachée tant que le serveur ne l'ouvre pas (`features.contest`, CONTEST=off)
  { path: '/admin/concours', icon: Gift, label: 'Concours', adminOnly: true, category: 'Divers', contest: true },
  { path: '/admin/events', icon: PartyPopper, label: 'Privatisations', adminOnly: true, category: 'Divers' },
  // Événements organisés par le salon (invitations ciblées, RSVP) : distincts des privatisations demandées par les clients
  { path: '/admin/salon-events', icon: Sparkles, label: 'Événements du salon', adminOnly: true, category: 'Divers' },
  // Filtres Snap (Camera Kit) : interrupteur, lentilles, palette, jeton, statistiques
  { path: '/admin/snap', icon: Camera, label: 'Filtres Snap', adminOnly: true, category: 'Divers' },
  { path: '/admin/settings', icon: Settings, label: 'Paramètres', adminOnly: true, category: 'Divers' },
];

const CATEGORY_ICONS = {
  Clients: UserCircle,
  Commerce: ShoppingBag,
  'Équipe': Users,
  'Mon espace': Settings,
  Analyse: BarChart3,
  Divers: Newspaper,
};

const COLLAPSED_KEY = 'admin_sidebar_collapsed';
const ORDER_KEY = 'admin_sidebar_order_v2';

// Build a flat list of entries: { type: 'header', id, name } and { type: 'item', id, ...navItem }
function buildDefaultFlatList(filteredItems) {
  const list = [];
  const seenCategories = new Set();
  filteredItems.forEach(item => {
    if (item.category && !seenCategories.has(item.category)) {
      seenCategories.add(item.category);
      list.push({ type: 'header', id: `hdr:${item.category}`, name: item.category });
    }
    list.push({ type: 'item', id: item.path, ...item });
  });
  return list;
}

// Reorder flat list based on saved order of IDs
function applyOrder(defaultList, savedIds) {
  if (!savedIds?.length) return defaultList;
  const map = {};
  defaultList.forEach(entry => { map[entry.id] = entry; });
  const ordered = [];
  savedIds.forEach(id => {
    if (map[id]) { ordered.push(map[id]); delete map[id]; }
  });
  // Entrées absentes de l'ordre sauvegardé (ajoutées depuis) : insérées juste après leur voisin
  // précédent de l'ordre par défaut, donc dans leur rubrique, et non en bas du menu
  defaultList.forEach((entry, idx) => {
    if (!map[entry.id]) return;
    let insertAt = 0;
    for (let i = idx - 1; i >= 0; i--) {
      const pos = ordered.findIndex(e => e.id === defaultList[i].id);
      if (pos >= 0) { insertAt = pos + 1; break; }
    }
    ordered.splice(insertAt, 0, entry);
    delete map[entry.id];
  });
  return ordered;
}

// Determine which category each item belongs to based on position in flat list
// Items after a header belong to that header's category, until the next header
/**
 * L'adresse correspond-elle à l'entrée de menu ? Comparaison par segment de chemin :
 * `/admin/feed` couvre `/admin/feed` et `/admin/feed/…`, jamais `/admin/feedback`.
 */
function matchesPath(pathname, item) {
  if (item.exact) return pathname === item.path;
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
}

function getCategoryForIndex(flatList, index) {
  for (let i = index - 1; i >= 0; i--) {
    if (flatList[i].type === 'header') return flatList[i].name;
  }
  return null; // top-level
}

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  // Musique d'ambiance : le bouton flottant global est masqué dans l'admin (il recouvrait le contenu),
  // la musique démarrant seule au premier tap, on garde de quoi la couper dans l'en-tête et le menu
  const { playing: musicPlaying, toggle: toggleMusic } = useMusic();
  // Activité clients (admin seulement : le hook de données est désactivé pour un barber) — toasts
  // montés une seule fois ici, compteur partagé par l'entrée de menu et les cloches de l'en-tête
  const isAdmin = user?.role === 'admin';
  const { count: activityUnread } = useUnreadActivity();
  useActivityToasts();
  // Demandes de congé en attente (admin) : pastille sur « Congés ». Préfixe ['timeOffs'] : les
  // pages Congés / Mes congés la rafraîchissent en invalidant. Échec : pas de pastille, rien bloqué.
  const { data: pendingLeaves } = useQuery({
    queryKey: ['timeOffs', 'pending'],
    queryFn: () => api.entities.TimeOff.filter({ status: 'pending' }, '-created_at', 100),
    enabled: isAdmin,
    refetchInterval: 60000,
    staleTime: 60000,
  });
  const pendingLeaveCount = isAdmin && Array.isArray(pendingLeaves) ? pendingLeaves.length : 0;
  // La Coupe du Gang : entrée de menu seulement quand le jeu est ouvert (drapeau du serveur)
  const coupeOn = useCoupeEnabled();
  const subscriptionsOn = useSubscriptionsFeature();
  const { enabled: contestOn } = useContestFeature();
  const waitlistOn = useWaitlistAdminFeature(isAdmin);

  // Filter items by role/permissions
  const filteredItems = useMemo(() => {
    const items = allNavItems.filter(item => (!item.coupe || coupeOn) && (!item.subscriptions || subscriptionsOn) && (!item.contest || contestOn) && (!item.waitlist || waitlistOn));
    if (!user || user.role === 'admin') {
      return items.filter(item => !item.barberOnly);
    }
    const perms = user.permissions || [];
    return items.filter(item => {
      if (item.adminOnly) return false;
      if (item.alwaysShow || item.barberOnly) return true;
      return perms.includes(item.perm);
    });
  }, [user, coupeOn, subscriptionsOn, contestOn, waitlistOn]);

  // Build default flat list
  const defaultFlatList = useMemo(() => buildDefaultFlatList(filteredItems), [filteredItems]);

  // Flat list state with persistence
  const [flatList, setFlatList] = useState(defaultFlatList);

  useEffect(() => {
    try {
      const savedIds = JSON.parse(localStorage.getItem(ORDER_KEY));
      setFlatList(applyOrder(defaultFlatList, savedIds));
    } catch { setFlatList(defaultFlatList); }
  }, [defaultFlatList]);

  const handleDragEnd = useCallback((result) => {
    if (!result.destination || result.source.index === result.destination.index) return;
    const reordered = Array.from(flatList);
    const [moved] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, moved);
    setFlatList(reordered);
    localStorage.setItem(ORDER_KEY, JSON.stringify(reordered.map(e => e.id)));
  }, [flatList]);

  // Collapsed state per category
  const [collapsedCats, setCollapsedCats] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(COLLAPSED_KEY)) || {};
    } catch { return {}; }
  });

  const toggleCategory = useCallback((catName) => {
    setCollapsedCats(prev => {
      const next = { ...prev, [catName]: !prev[catName] };
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const isBarber = user?.role === 'barber';
  const allItems = useMemo(() => flatList.filter(e => e.type === 'item'), [flatList]);

  const isActive = (item) => matchesPath(location.pathname, item);

  // Determine which items are hidden (inside a collapsed category)
  // We need to figure out current category for each item based on position
  const visibilityMap = useMemo(() => {
    const map = {};
    let currentCat = null;
    flatList.forEach(entry => {
      if (entry.type === 'header') {
        currentCat = entry.name;
        map[entry.id] = true; // headers always visible
      } else {
        map[entry.id] = currentCat ? !collapsedCats[currentCat] : true;
      }
    });
    return map;
  }, [flatList, collapsedCats]);

  // Check if a collapsed category has an active item
  const collapsedActiveMap = useMemo(() => {
    const map = {};
    let currentCat = null;
    flatList.forEach(entry => {
      if (entry.type === 'header') {
        currentCat = entry.name;
      } else if (currentCat && collapsedCats[currentCat] && isActive(entry)) {
        map[currentCat] = true;
      }
    });
    return map;
  }, [flatList, collapsedCats, location.pathname]);

  // For indentation: is this item inside a category?
  const inCategoryMap = useMemo(() => {
    const map = {};
    let currentCat = null;
    flatList.forEach(entry => {
      if (entry.type === 'header') {
        currentCat = entry.name;
      } else {
        map[entry.id] = currentCat;
      }
    });
    return map;
  }, [flatList]);

  // Barber route protection — après tous les hooks : un retour anticipé avant les useMemo
  // ci-dessus changeait leur nombre d'un rendu à l'autre (erreur React « more hooks ») après la redirection
  if (isBarber) {
    const currentPath = location.pathname;
    const isAllowed = allItems.some(item => matchesPath(currentPath, item));
    if (!isAllowed) {
      const target = allItems[0]?.path || '/admin/my-cleaning';
      return <Navigate to={target} replace />;
    }
  }

  return (
    <div className="min-h-screen bg-background flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`fixed lg:sticky top-0 left-0 h-screen w-[260px] bg-card border-r border-border z-50
        pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]
        transform transition-transform duration-300 lg:translate-x-0 flex flex-col
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>

        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="Logo" className="w-9 h-9 object-contain" />
            <div>
              <h1 className="font-display text-sm font-bold text-primary tracking-wide">D'HOME BARBER</h1>
              <p className="text-[10px] text-muted-foreground tracking-[0.15em] uppercase">Back Office</p>
            </div>
          </div>
          {isAdmin && <ActivityBell placement="sidebar" className="hidden lg:flex" />}
          <button className="lg:hidden w-9 h-9 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors"
            onClick={() => setSidebarOpen(false)}>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Nav with drag & drop */}
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="sidebar">
            {(provided) => (
              <nav
                className="flex-1 overflow-y-auto p-2.5"
                ref={provided.innerRef}
                {...provided.droppableProps}
              >
                {flatList.map((entry, index) => {
                  // Hide items inside collapsed categories
                  if (!visibilityMap[entry.id]) return null;

                  return (
                    <Draggable key={entry.id} draggableId={entry.id} index={index}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          className={snapshot.isDragging ? 'opacity-90 shadow-lg shadow-primary/10 rounded-lg ring-1 ring-primary/20 bg-card' : ''}
                        >
                          {entry.type === 'header' ? (
                            /* Category header */
                            <div className="flex items-center group mt-2 first:mt-0">
                              <div {...provided.dragHandleProps} className="w-4 flex items-center justify-center shrink-0 opacity-0 group-hover:opacity-40 transition-opacity cursor-grab">
                                <GripVertical className="w-3 h-3" />
                              </div>
                              <button
                                onClick={() => toggleCategory(entry.name)}
                                className={`flex items-center gap-3 flex-1 px-2 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                                  collapsedActiveMap[entry.name]
                                    ? 'bg-primary/10 text-primary'
                                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                                }`}
                              >
                                {(() => { const CatIcon = CATEGORY_ICONS[entry.name] || Settings; return <CatIcon className="w-4 h-4 shrink-0" />; })()}
                                <span className="flex-1 text-left">{entry.name}</span>
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${collapsedCats[entry.name] ? '-rotate-90' : ''}`} />
                              </button>
                            </div>
                          ) : (
                            /* Nav item */
                            <div className={`flex items-center group ${inCategoryMap[entry.id] ? 'ml-3 pl-2 border-l border-border/40' : ''}`}>
                              <div {...provided.dragHandleProps} className="w-4 flex items-center justify-center shrink-0 opacity-0 group-hover:opacity-40 transition-opacity cursor-grab">
                                <GripVertical className="w-3 h-3" />
                              </div>
                              <Link
                                to={entry.path}
                                onClick={() => setSidebarOpen(false)}
                                className={`flex items-center gap-3 flex-1 px-2 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                                  isActive(entry)
                                    ? 'bg-primary/10 text-primary'
                                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                                }`}
                              >
                                <entry.icon className="w-4 h-4 shrink-0" />
                                <span className="flex-1 min-w-0 truncate">{entry.label}</span>
                                {entry.badge === 'activity' && isAdmin && activityUnread > 0 && (
                                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-[18px] text-center shrink-0">
                                    {activityUnread > 99 ? '99+' : activityUnread}
                                  </span>
                                )}
                                {entry.badge === 'leave' && pendingLeaveCount > 0 && (
                                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-[18px] text-center shrink-0"
                                    aria-label={`${pendingLeaveCount} demande${pendingLeaveCount > 1 ? 's' : ''} de congé en attente`}>
                                    {pendingLeaveCount > 99 ? '99+' : pendingLeaveCount}
                                  </span>
                                )}
                              </Link>
                            </div>
                          )}
                        </div>
                      )}
                    </Draggable>
                  );
                })}
                {provided.placeholder}
              </nav>
            )}
          </Droppable>
        </DragDropContext>

        {/* Bottom */}
        <div className="p-2.5 border-t border-border space-y-0.5 shrink-0">
          <button
            onClick={toggleTheme}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-yellow-400" /> : <Moon className="w-4 h-4" />}
            {theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          </button>
          <button
            onClick={toggleMusic}
            aria-pressed={musicPlaying}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
          >
            {musicPlaying ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4" />}
            {musicPlaying ? 'Couper la musique' : 'Activer la musique'}
          </button>
          {!isBarber && (
            <Link to="/" className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-secondary hover:text-foreground transition-all">
              <ChevronLeft className="w-4 h-4" />
              Retour au salon
            </Link>
          )}
          <button
            onClick={logout}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-red-400 hover:bg-red-500/10 transition-all"
          >
            <LogOut className="w-4 h-4" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-h-screen min-w-0 overflow-x-clip">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-xl border-b border-border px-3 h-[calc(3.5rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] mt-[calc(env(safe-area-inset-top,0px)*-1)] flex items-center lg:hidden">
          <button className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors"
            onClick={() => setSidebarOpen(true)}>
            <Menu className="w-5 h-5" />
          </button>
          <span className="ml-2 font-display text-sm font-semibold text-primary flex-1 truncate">D'HOME BARBER</span>
          {!isBarber && (
            <Link to="/" className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors">
              <ChevronLeft className="w-4 h-4" />
            </Link>
          )}
          {isAdmin && <ActivityBell placement="mobile" />}
          <button className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors"
            onClick={toggleMusic}
            aria-label={musicPlaying ? 'Couper la musique' : 'Activer la musique'}>
            {musicPlaying ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4 text-muted-foreground" />}
          </button>
          <button className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors"
            onClick={toggleTheme}>
            {theme === 'dark' ? <Sun className="w-4 h-4 text-yellow-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        {/* Page content */}
        <main className="p-3 sm:p-4 lg:p-6 max-w-[1600px]">
          <Outlet />
        </main>
      </div>
      {/* Staff : nouveaux rendez-vous, congés, signalements… arrivent aussi par notification */}
      <NotificationPrompt />
    </div>
  );
}
