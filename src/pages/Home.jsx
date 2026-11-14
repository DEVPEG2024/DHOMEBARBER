import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/api/apiClient';
import { fetchPublicBarbers } from '@/lib/publicBarbers';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Clock, Phone, Star, ArrowRight, Scissors, ShoppingBag, Newspaper, Gift, GripVertical, Pencil, Check, X, Volume2, VolumeX, Shirt, Handshake, Eye, EyeOff } from 'lucide-react';
import { motion, useMotionValue, useSpring, useTransform, Reorder, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import LoadError, { isNetworkError, queryFailed } from '@/components/shared/LoadError';
import { isShopProduct } from '@/components/shop/productUtils';
import { useAndroidBack } from '@/lib/useAndroidBack';
import SectionHeader from '@/components/shared/SectionHeader';
import StarRating from '@/components/shared/StarRating';
import { useAuth } from '@/lib/AuthContext';
import { useMusic } from '@/lib/MusicContext';
import { BARBER_PHOTO_ASPECT, BARBER_PHOTO_BG } from '@/lib/barberPhoto';
import { barberPhotoLayoutId } from '@/components/shared/BarberCard';
import RebookCard from '@/components/home/RebookCard';
import LastMinuteSection from '@/components/home/LastMinuteSection';
import GamesSection from '@/components/home/GamesSection';
import OpenStatusBadge from '@/components/home/OpenStatusBadge';
import { snapFeatureEnabled } from '@/lib/snapLenses';
import TextileHomeCard from '@/components/textile/TextileHomeCard';
import SalonEventHomeCard from '@/components/salon-events/SalonEventHomeCard';
import { TEXTILE_QUERY_KEY, fetchTextileOverview } from '@/lib/textileApi';
import PartnersHomeCard from '@/components/partners/PartnersHomeCard';
import NewsPollCard from '@/components/home/NewsPollCard';
import Reveal from '@/components/motion/Reveal';
import SnapCarousel from '@/components/motion/SnapCarousel';
import TiltCard from '@/components/motion/TiltCard';
import { PARTNERS_QUERY_KEY, fetchPartners, visiblePartners } from '@/lib/partnersApi';
import { hiddenHomeSections, homeHiddenSupported } from '@/lib/homeSections';

const IS_MOBILE = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

function useParallaxTilt() {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);

  const springConfig = { stiffness: 120, damping: 18, mass: 0.8 };
  const sx = useSpring(x, springConfig);
  const sy = useSpring(y, springConfig);
  const srx = useSpring(rotateX, springConfig);
  const sry = useSpring(rotateY, springConfig);

  useEffect(() => {
    if (IS_MOBILE) return;

    const handleMouse = (e) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const nx = ((e.clientX - cx) / cx) * 15;
      const ny = ((e.clientY - cy) / cy) * 15;
      x.set(nx);
      y.set(ny);
      rotateY.set(nx * 0.5);
      rotateX.set(-ny * 0.5);
    };

    window.addEventListener('mousemove', handleMouse);
    return () => window.removeEventListener('mousemove', handleMouse);
  }, [x, y, rotateX, rotateY]);

  return { x: sx, y: sy, rotateX: srx, rotateY: sry };
}

const LOGO_URL = '/logo.png';

// Décor parallaxe sous les cartes des barbers : nuances de vert et de bleu
// (halos flous répétés). Chaque couche est translatée modulo la période de son
// motif répété, le défilement est donc sans couture.
const GREEN_PERIOD = 440;
const BLUE_PERIOD = 340;

/** Vitesse du défilement automatique du carrousel (px/s) : l'allure d'avant, 1 px toutes les 20 ms. */
const MARQUEE_SPEED = 50;

function BarberMarquee({ employees }) {
  const reduceMotion = useReducedMotion();
  // Défilement automatique seulement à l'écran, page visible, sans mouvement réduit ni doigt posé :
  // hors écran il recomposait deux couches floutées 50 fois par seconde (saccades, batterie)
  const visibleRef = useRef(false);
  const pageVisibleRef = useRef(typeof document === 'undefined' || document.visibilityState === 'visible');
  const scrollRef = useRef(null);
  const wrapperRef = useRef(null);
  const autoScrollRef = useRef(null);
  const touchActiveRef = useRef(false);
  const resumeTimerRef = useRef(null);
  const lastScrollLeftRef = useRef(0);
  const travelRef = useRef(0);
  const countRef = useRef(employees.length);
  // Transition partagée vers le profil : à la pression d'une vignette, on monte
  // un « fantôme » invisible (position fixe, même rectangle) qui porte le
  // layoutId de la photo de la carte FUT. Framer n'enregistre un layoutId qu'au
  // montage, et les vignettes elles-mêmes ne peuvent pas le porter : les clones
  // du carrousel partageraient l'id et seraient masqués. La photo de la carte
  // démarre alors son animation depuis le rectangle du fantôme.
  const [ghost, setGhost] = useState(null);
  const armGhost = (emp, e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setGhost({ key: `${emp.id}-${Date.now()}`, id: emp.id, left: rect.left, top: rect.top, width: rect.width, height: rect.height });
  };
  countRef.current = employees.length;

  // Largeur d'une série complète de cartes (mesurée sur le DOM) : c'est la
  // période du carrousel, utilisée pour reboucler sans saut visible
  const getPeriod = (el) => {
    const n = countRef.current;
    const kids = el.children;
    if (!n || kids.length <= n) return 0;
    return kids[n].offsetLeft - kids[0].offsetLeft;
  };

  // Parallaxe horizontal : le décor suit le carrousel mais moins vite (profondeur)
  const travel = useMotionValue(0);
  const greenX = useTransform(travel, (v) => -((v * 0.2) % GREEN_PERIOD));
  const blueX = useTransform(travel, (v) => -((v * 0.4) % BLUE_PERIOD));
  // Parallaxe vertical : le décor glisse légèrement quand la page défile
  const pageOffset = useMotionValue(0);
  const smoothOffset = useSpring(pageOffset, { stiffness: 90, damping: 22, mass: 0.6 });
  const greenY = useTransform(smoothOffset, (v) => v * 0.12);
  const blueY = useTransform(smoothOffset, (v) => v * 0.22);

  const syncParallax = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const period = getPeriod(el);
    let delta = el.scrollLeft - lastScrollLeftRef.current;
    // Rebouclage du carrousel (contenu répété) : on neutralise le saut
    if (period > 0 && Math.abs(delta) > period / 2) delta += delta > 0 ? -period : period;
    lastScrollLeftRef.current = el.scrollLeft;
    travelRef.current += delta;
    travel.set(travelRef.current);
  }, [travel]);

  useEffect(() => {
    let raf = null;
    const update = () => {
      raf = null;
      const el = wrapperRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      pageOffset.set(rect.top + rect.height / 2 - window.innerHeight / 2);
    };
    const onScroll = () => {
      if (raf == null) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf != null) cancelAnimationFrame(raf);
    };
  }, [pageOffset]);

  const canRun = useCallback(
    () => !reduceMotion && visibleRef.current && pageVisibleRef.current && !touchActiveRef.current,
    [reduceMotion],
  );

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRef.current) {
      cancelAnimationFrame(autoScrollRef.current);
      autoScrollRef.current = null;
    }
  }, []);

  // Boucle requestAnimationFrame à vitesse constante (px/s) : reste fractionnaire gardé d'une
  // image à l'autre, pas de rattrapage brutal au retour d'une pause (dt borné à 100 ms)
  const startAutoScroll = useCallback(() => {
    if (autoScrollRef.current || !canRun()) return;
    let last = performance.now();
    let acc = 0;
    const step = (now) => {
      if (!canRun()) { autoScrollRef.current = null; return; }
      const dt = Math.min(100, now - last);
      last = now;
      acc += (MARQUEE_SPEED * dt) / 1000;
      const px = Math.floor(acc);
      const el = scrollRef.current;
      if (el && px > 0) {
        acc -= px;
        el.scrollLeft += px;
        // Rebouclage sans couture : on recule d'une série complète de cartes
        const period = getPeriod(el);
        if (period > 0 && el.scrollLeft >= period) {
          el.scrollLeft -= period;
        }
      }
      autoScrollRef.current = requestAnimationFrame(step);
    };
    autoScrollRef.current = requestAnimationFrame(step);
  }, [canRun]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    let observer = null;
    if (typeof IntersectionObserver === 'undefined' || !wrapper) {
      visibleRef.current = true; // vieux navigateur : comportement d'avant
      startAutoScroll();
    } else {
      observer = new IntersectionObserver(([entry]) => {
        visibleRef.current = !!entry?.isIntersecting;
        if (visibleRef.current) startAutoScroll(); else stopAutoScroll();
      }, { rootMargin: '100px' });
      observer.observe(wrapper);
    }
    const onVisibility = () => {
      pageVisibleRef.current = document.visibilityState === 'visible';
      if (pageVisibleRef.current) startAutoScroll(); else stopAutoScroll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (observer) observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      stopAutoScroll();
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, [startAutoScroll, stopAutoScroll, reduceMotion]);

  const handleTouchStart = () => {
    touchActiveRef.current = true;
    stopAutoScroll();
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
  };

  const handleTouchEnd = () => {
    touchActiveRef.current = false;
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    // startAutoScroll vérifie lui-même canRun() : pas de reprise hors écran ni en mouvement réduit
    resumeTimerRef.current = setTimeout(() => {
      startAutoScroll();
    }, 2000);
  };

  // Assez de répétitions pour que le carrousel puisse toujours dépasser une
  // période avant de reboucler, même avec peu de barbers (carte + gap = 124 px)
  const reps = Math.max(2, 1 + Math.ceil(600 / Math.max(1, employees.length * 124)));
  const doubled = Array.from({ length: reps }, () => employees).flat();
  // Fondu sur les quatre côtés (masques horizontal et vertical combinés) :
  // aucun bord net, les nuances se dissolvent dans le fond de la page
  const softMask = 'linear-gradient(to right, transparent, black 18%, black 82%, transparent), linear-gradient(to bottom, transparent, black 38%, black 62%, transparent)';

  return (
    <div ref={wrapperRef} className="relative -mx-5">
      {/* Décor parallaxe sous les cartes */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -inset-y-10 overflow-hidden pointer-events-none"
        style={{ maskImage: softMask, WebkitMaskImage: softMask, maskComposite: 'intersect', WebkitMaskComposite: 'source-in' }}
      >
        {/* Teinte de fond fixe, du vert au bleu */}
        <div
          className="absolute inset-0"
          style={{ backgroundImage: 'linear-gradient(100deg, hsl(var(--primary) / 0.3), rgba(37, 99, 235, 0.3))' }}
        />
        {/* Halos verts (lents) */}
        <motion.div
          className="absolute"
          style={{
            top: -90, bottom: -90, left: -GREEN_PERIOD, right: -GREEN_PERIOD,
            x: greenX, y: greenY,
            backgroundImage: 'radial-gradient(ellipse 46% 70% at 50% 40%, hsl(var(--primary) / 0.85), transparent 70%)',
            backgroundSize: `${GREEN_PERIOD}px 100%`,
            backgroundRepeat: 'repeat-x',
            filter: 'blur(14px)',
          }}
        />
        {/* Halos bleus (plus rapides), décalés d'une demi-période */}
        <motion.div
          className="absolute"
          style={{
            top: -90, bottom: -90, left: -BLUE_PERIOD, right: -BLUE_PERIOD,
            x: blueX, y: blueY,
            backgroundImage: 'radial-gradient(ellipse 40% 62% at 50% 65%, rgba(37, 99, 235, 0.85), transparent 70%)',
            backgroundSize: `${BLUE_PERIOD}px 100%`,
            backgroundPosition: `${BLUE_PERIOD / 2}px 0`,
            backgroundRepeat: 'repeat-x',
            filter: 'blur(14px)',
          }}
        />
      </div>

      <div
        ref={scrollRef}
        className="relative flex gap-3 px-5 py-3 overflow-x-auto scrollbar-hide"
        style={{ WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        onScroll={syncParallax}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleTouchStart}
        onMouseUp={handleTouchEnd}
        onMouseLeave={handleTouchEnd}
      >
        {doubled.map((emp, i) => (
          <Link key={`${emp.id}-${i}`} to={`/barber/${emp.id}`} className="shrink-0">
            <motion.div
              whileTap={{ scale: 0.95 }}
              className="relative w-28 cursor-pointer group"
            >
              <div
                className="w-28 rounded-2xl overflow-hidden border border-white/10 mb-2 relative shadow-xl shadow-black/40"
                style={{ aspectRatio: BARBER_PHOTO_ASPECT, background: BARBER_PHOTO_BG }}
                onPointerDown={(e) => armGhost(emp, e)}
              >
                {emp.photo_url ? (
                  <img src={emp.photo_url} alt={emp.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-2xl font-bold text-muted-foreground bg-gradient-to-br from-primary/10 to-primary/5">
                    {emp.name?.charAt(0)}
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                <div className="absolute bottom-2 left-2 right-2">
                  <p className="text-xs font-bold text-white drop-shadow-lg">{emp.name}</p>
                  <p className="text-[10px] text-white/70">{emp.title || 'Barber'}</p>
                </div>
              </div>
            </motion.div>
          </Link>
        ))}
      </div>

      {/* Fantôme de transition partagée (invisible, voir armGhost) */}
      {ghost && (
        <motion.div
          key={ghost.key}
          layoutId={barberPhotoLayoutId(ghost.id)}
          aria-hidden="true"
          className="pointer-events-none"
          style={{ position: 'fixed', left: ghost.left, top: ghost.top, width: ghost.width, height: ghost.height, borderRadius: 16, zIndex: -1 }}
        />
      )}
    </div>
  );
}

// `last-minute`, `rebook` (« Comme la dernière fois »), `games` (« Jeux ») et `salon-event` sont des
// sections auto-masquées : leur composant rend `null` sans contenu (aucun créneau Last Minute libre,
// pas de RDV passé, La Coupe du Gang coupée, pas d'événement à venir) et le conteneur
// `.auto-section` vide est caché par le wrapper (`[&:has(>.auto-section:empty)]:hidden`).
// `last-minute` est en tête par défaut : la fusion avec un ordre sauvegardé l'insère donc en haut de
// l'accueil tant que l'admin ne l'a pas déplacée ; `games` (29 oct. 2026) arrive après `rebook`.
// L'admin masque aussi des catégories (`salon_settings.homepage_hidden`, src/lib/homeSections.js) :
// une catégorie masquée n'est jamais rendue hors du mode édition (qui la montre grisée).
const DEFAULT_SECTION_ORDER = ['last-minute', 'quick-info', 'rebook', 'games', 'barbers', 'try-on', 'news', 'services', 'shop', 'textile', 'salon-event', 'partners', 'reviews', 'gift-card', 'cta'];

const SECTION_LABELS = {
  'last-minute': 'Last Minute',
  'quick-info': 'Infos rapides',
  'barbers': 'Le Gang',
  'news': 'News Gang',
  'services': 'Prestations',
  'shop': 'Boutique',
  'textile': 'Textile & Drops',
  'reviews': 'Avis Clients',
  'gift-card': 'Carte Cadeau',
  'rebook': 'Comme la dernière fois',
  'games': 'Jeux',
  'salon-event': 'Événement du salon',
  'partners': 'Bons plans du Gang',
  'try-on': 'Filtres Snap',
  'cta': 'Réservation',
};

/**
 * Ordre des sections : l'ordre sauvegardé fait foi ; une section inconnue de cet ordre (ajoutée
 * depuis) est insérée juste après son voisin précédent de l'ordre par défaut, pas en fin de page
 * (« Comme la dernière fois » doit rester en haut tant que l'admin ne l'a pas déplacée).
 * Ordre vide ou absent : l'ordre par défaut.
 */
function mergeSectionOrder(saved) {
  if (!Array.isArray(saved) || saved.length === 0) return [...DEFAULT_SECTION_ORDER];
  const merged = saved.filter(id => DEFAULT_SECTION_ORDER.includes(id));
  DEFAULT_SECTION_ORDER.forEach((id, idx) => {
    if (merged.includes(id)) return;
    let insertAt = 0;
    for (let i = idx - 1; i >= 0; i--) {
      const pos = merged.indexOf(DEFAULT_SECTION_ORDER[i]);
      if (pos >= 0) { insertAt = pos + 1; break; }
    }
    merged.splice(insertAt, 0, id);
  });
  return merged;
}

/** Avis chargés pour la note du hero (limite par défaut du serveur) ; au-delà, « N+ ». */
const REVIEWS_STATS_LIMIT = 500;
/**
 * Publications lues pour « News Gang » : assez pour dépasser les publications Last Minute du jour
 * (une par créneau libre à moins de 6 h, retirées dès qu'il n'est plus libre : une trentaine au plus).
 */
const LATEST_POSTS_LIMIT = 40;

export default function Home() {
  const [showHours, setShowHours] = useState(false);
  const [editMode, setEditMode] = useState(false);
  // Mode édition : copies de l'ordre et des catégories masquées, enregistrées par « Sauvegarder »
  const [sectionOrder, setSectionOrder] = useState(DEFAULT_SECTION_ORDER);
  const [hiddenDraft, setHiddenDraft] = useState([]);
  // Filtres Snap : allumés par l'admin dans Paramètres du salon (et seulement si Camera Kit est
  // configuré côté serveur). Tant qu'on ne sait pas, on n'affiche pas la carte : mieux vaut
  // qu'elle apparaisse une seconde plus tard que de mener à « bientôt disponibles ».
  const [snapEnabled, setSnapEnabled] = useState(null);

  useEffect(() => {
    let alive = true;
    snapFeatureEnabled().then((on) => { if (alive) setSnapEnabled(on); });
    return () => { alive = false; };
  }, []);
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();
  const { playing: musicPlaying, toggle: toggleMusic } = useMusic();
  const queryClient = useQueryClient();
  const tilt = useParallaxTilt();
  const isAdmin = user?.role === 'admin';

  const servicesQuery = useQuery({
    queryKey: ['services'],
    staleTime: 5 * 60 * 1000, // catalogue : change rarement
    // Même requête que la réservation, les Prestations et les favoris (cache ['services'] partagé :
    // une limite plus basse ici leur cacherait des prestations pendant 5 min)
    queryFn: () => api.entities.Service.filter({ is_active: true }, 'sort_order', 100),
  });
  const services = servicesQuery.data ?? [];

  const employeesQuery = useQuery({
    queryKey: ['employees'],
    staleTime: 5 * 60 * 1000, // catalogue : change rarement
    queryFn: fetchPublicBarbers,
  });
  const employees = employeesQuery.data ?? [];

  // Tous les avis visibles, pas seulement les 5 affichés dans la section : la note du hero est la
  // vraie moyenne sur le vrai nombre d'avis (lignes légères : nom, note, commentaire)
  const { data: reviews = [] } = useQuery({
    queryKey: ['reviews'],
    queryFn: () => api.entities.Review.filter({ is_visible: true }, '-created_date', REVIEWS_STATS_LIMIT),
  });

  const { data: productsData } = useQuery({
    queryKey: ['products'],
    staleTime: 5 * 60 * 1000, // catalogue : change rarement
    // Même requête que la Boutique, les favoris et la réservation (cache ['products'] partagé :
    // une limite plus basse ici leur cacherait des produits pendant 5 min)
    queryFn: () => api.entities.Product.filter({ is_active: true }, 'name', 100),
  });
  // Consommables du salon (onglet « Prestations » du stock) : jamais en vitrine
  const products = useMemo(() => (productsData || []).filter(isShopProduct), [productsData]);

  const { data: posts = [] } = useQuery({
    // Sous le préfixe ['posts'] : création, suppression, blocage ou modération dans le fil l'invalident aussi
    queryKey: ['posts', 'latest'],
    // Plusieurs publications : celles des Last Minute (une par créneau libre du jour, posées par le
    // serveur depuis le 22 oct. 2026) sont sautées, voir `latestPost`
    queryFn: () => api.entities.Post.list('-created_at', LATEST_POSTS_LIMIT),
  });

  const settingsQuery = useQuery({
    queryKey: ['salonSettings'],
    staleTime: 5 * 60 * 1000, // catalogue : change rarement
    queryFn: () => api.entities.SalonSettings.list(),
  });
  const settingsData = settingsQuery.data ?? [];

  // Textile & drops : la section n'apparaît que s'il y a un drop annoncé / ouvert ou des
  // pièces du Labo à faire voter (même requête que la page /textile, dédupliquée par React Query)
  const { data: textile } = useQuery({
    queryKey: TEXTILE_QUERY_KEY,
    queryFn: fetchTextileOverview,
    staleTime: 60 * 1000,
  });
  const textileVisible = useMemo(() => {
    const drops = textile?.drops || [];
    const concepts = textile?.concepts || [];
    return drops.some(d => d.status === 'teasing' || d.status === 'live') || concepts.some(c => !c.drop_id && c.is_active !== false);
  }, [textile]);

  // Bons plans du Gang : section cachée tant qu'aucun partenaire n'est visible (même requête que /partners)
  const { data: partnersData } = useQuery({
    queryKey: PARTNERS_QUERY_KEY,
    queryFn: fetchPartners,
    staleTime: 5 * 60 * 1000,
  });
  const partnersVisible = useMemo(() => visiblePartners(partnersData).length > 0, [partnersData]);

  // « News Gang » : la dernière vraie actualité. Une publication Last Minute (« réserve-le vite
  // depuis l'accueil ! ») y prenait la place des nouvelles du salon, et restait affichée une fois le
  // créneau pris : les créneaux libres ont leur propre section (`last-minute`), à jour chaque minute
  const latestPost = posts.find(p => p && p.kind !== 'last_minute') || null;
  const settings = settingsData[0] || null;

  // Ordre et catégories masquées enregistrés (ce que voient les clients). Les sections attendent les
  // paramètres (sauf échec) : sinon l'ordre par défaut s'affichait avant l'ordre enregistré, et une
  // catégorie masquée apparaissait puis disparaissait. Données gardées après une relecture ratée.
  const savedOrder = useMemo(() => mergeSectionOrder(settings?.homepage_order), [settings]);
  const savedHidden = useMemo(() => hiddenHomeSections(settings), [settings]);
  const hiddenSupported = homeHiddenSupported(settings);
  const layoutReady = settingsQuery.data !== undefined || queryFailed(settingsQuery);
  const visibleOrder = useMemo(() => savedOrder.filter(id => !savedHidden.includes(id)), [savedOrder, savedHidden]);
  const hiddenCount = savedOrder.filter(id => savedHidden.includes(id)).length;

  const startEdit = () => {
    setSectionOrder(savedOrder);
    setHiddenDraft(savedHidden);
    setEditMode(true);
  };
  const toggleHidden = (id) => {
    setHiddenDraft(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  // Note du hero : moyenne réelle des avis notés, ou rien du tout sans avis. Jamais de note par
  // défaut : un « 5.0 » sans avis est une déclaration trompeuse (motif du refus Google Play).
  const ratingStats = useMemo(() => {
    const rated = reviews.filter(r => Number(r.rating) > 0);
    if (rated.length === 0) return null;
    const avg = rated.reduce((sum, r) => sum + Number(r.rating), 0) / rated.length;
    return {
      avg: avg.toFixed(1).replace('.', ','),
      count: reviews.length >= REVIEWS_STATS_LIMIT ? `${rated.length}+` : String(rated.length),
    };
  }, [reviews]);

  // Build opening hours data from salon settings
  const openingHours = useMemo(() => {
    const oh = settings?.opening_hours;
    const dayNames = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    const dayLabels = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
    const fmt = (t) => { const [h, m] = t.split(':'); return m === '00' ? `${parseInt(h)}h` : `${parseInt(h)}h${m}`; };
    if (!oh) return dayLabels.map(l => ({ day: l, hours: '-', closed: true }));
    return dayNames.map((d, i) => {
      const info = oh[d];
      if (!info || info.closed) return { day: dayLabels[i], hours: 'Fermé', closed: true };
      return { day: dayLabels[i], hours: `${fmt(info.open)} - ${fmt(info.close)}`, closed: false };
    });
  }, [settings]);

  // Jours en minuscules (« Du lundi au samedi ») ; un jour fermé en semaine n'est jamais annoncé ouvert
  const openDaysLabel = useMemo(() => {
    const openIdx = openingHours.map((d, i) => (d.closed ? -1 : i)).filter(i => i >= 0);
    if (openIdx.length === 0) return 'Fermé';
    const low = (i) => openingHours[i].day.toLowerCase();
    if (openIdx.length === 1) return `Le ${low(openIdx[0])}`;
    const contiguous = openIdx.every((v, k) => k === 0 || v === openIdx[k - 1] + 1);
    if (contiguous) return `Du ${low(openIdx[0])} au ${low(openIdx[openIdx.length - 1])}`;
    // Jours qui ne se suivent pas : plages abrégées, par ex. « Lun.–mar., jeu.–sam. »
    const short = (i) => `${low(i).slice(0, 3)}.`;
    const runs = [];
    openIdx.forEach(i => { const r = runs[runs.length - 1]; if (r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); });
    const txt = runs.map(([a, b]) => (a === b ? short(a) : `${short(a)}–${short(b)}`)).join(', ');
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  }, [openingHours]);

  // Ordre et catégories masquées dans salon_settings : vrai si c'est enregistré (sinon le mode
  // édition reste ouvert avec les choix faits, l'admin peut réessayer). Serveur d'avant la colonne
  // `homepage_hidden` : l'ordre seul (l'interrupteur n'est alors pas proposé)
  const saveLayout = useCallback(async (newOrder, newHidden) => {
    if (!settings?.id) {
      toast.error("Paramètres du salon introuvables : impossible d'enregistrer l'accueil.");
      return false;
    }
    setSaving(true);
    try {
      const changes = { homepage_order: newOrder };
      if (homeHiddenSupported(settings)) changes.homepage_hidden = newHidden;
      await api.entities.SalonSettings.update(settings.id, changes);
      // Accueil tout de suite à jour (il se lit dans le cache), puis relu
      queryClient.setQueryData(['salonSettings'], (old) => (Array.isArray(old)
        ? old.map(row => (row?.id === settings.id ? { ...row, ...changes } : row))
        : old));
      queryClient.invalidateQueries({ queryKey: ['salonSettings'] });
      toast.success('Accueil enregistré');
      return true;
    } catch (err) {
      console.error('Save order error:', err);
      // Session expirée : déjà gérée par AuthContext (retour à la connexion)
      if (err?.status !== 401) {
        // Message repris seulement s'il vient du serveur (status) : jamais « Failed to fetch »
        toast.error(isNetworkError(err) || err?.timeout || (!err?.status && err?.name === 'TypeError')
          ? 'Accueil non enregistré : pas de connexion internet. Vérifiez votre connexion et réessayez.'
          : (err?.status && err?.message && !/^HTTP \d+$/.test(err.message)
            ? `Accueil non enregistré : ${err.message}`
            : 'Accueil non enregistré. Vérifiez votre connexion et réessayez.'));
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, [settings, queryClient]);

  // Bouton retour Android : ferme la fenêtre des horaires (comme sa croix) sans quitter l'app
  useAndroidBack(showHours, () => setShowHours(false));

  // Section renderers
  const renderSection = (id) => {
    switch (id) {
      case 'quick-info':
        return (
          <div className="grid grid-cols-3 gap-2">
            <motion.div whileTap={editMode ? {} : { scale: 0.93 }} onClick={editMode ? undefined : () => setShowHours(true)}
              className="glass rounded-2xl p-3 text-center cursor-pointer active:bg-white/10 transition-colors">
              <div className="float-soft w-10 h-10 rounded-2xl bg-green-500/15 flex items-center justify-center mx-auto mb-2 border border-green-500/20">
                <Clock className="w-4.5 h-4.5 text-green-500" />
              </div>
              <p className="text-xs font-semibold text-foreground">Horaires</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{openDaysLabel}</p>
            </motion.div>
            <motion.a href={editMode ? undefined : "tel:0666083605"} whileTap={editMode ? {} : { scale: 0.93 }} className="glass rounded-2xl p-3 text-center cursor-pointer active:bg-white/10 transition-colors">
              <div className="float-soft float-delay-1 w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center mx-auto mb-2 border border-white/20">
                <Phone className="w-4.5 h-4.5 text-white" />
              </div>
              <p className="text-xs font-semibold text-foreground">Appeler</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">06 66 08 36 05</p>
            </motion.a>
            <motion.a href={editMode ? undefined : "https://maps.google.com/?q=3+Rue+du+Bois+Arquet+74140+Douvaine"} target="_blank" rel="noopener noreferrer" whileTap={editMode ? {} : { scale: 0.93 }} className="glass rounded-2xl p-3 text-center cursor-pointer active:bg-white/10 transition-colors">
              <div className="float-soft float-delay-2 w-10 h-10 rounded-2xl bg-red-500/15 flex items-center justify-center mx-auto mb-2 border border-red-500/20">
                <MapPin className="w-4.5 h-4.5 text-red-500" />
              </div>
              <p className="text-xs font-semibold text-foreground">Itinéraire</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Douvaine</p>
            </motion.a>
          </div>
        );

      case 'barbers':
        return (
          <div>
            <SectionHeader title="Le Gang" subtitle="Les Barbers" />
            {employees.length > 0 ? (
              <BarberMarquee employees={employees} />
            ) : queryFailed(employeesQuery) ? (
              <LoadError compact what="les barbers" error={employeesQuery.error} onRetry={employeesQuery.refetch} retrying={employeesQuery.isFetching} />
            ) : null}
          </div>
        );

      case 'try-on':
        // En mode édition l'admin garde la carte sous les yeux pour la positionner,
        // même si la fonctionnalité est éteinte pour les clients.
        if (!snapEnabled && !editMode) return null;
        return (
          <Link to="/snap">
            <motion.div whileTap={{ scale: 0.98 }} className="shine-sweep shine-delay-1 relative overflow-hidden rounded-3xl cursor-pointer group glass p-5">
              <div className="absolute inset-0 opacity-70 pointer-events-none"
                style={{ background: 'linear-gradient(120deg, rgba(255,214,0,0.16), rgba(224,82,155,0.18) 50%, rgba(30,136,229,0.18))' }} />
              <div className="relative flex items-center gap-4">
                <div className="w-14 h-14 shrink-0 rounded-2xl flex items-center justify-center shadow-lg bg-[#fffc00]">
                  <svg viewBox="0 0 24 24" className="w-7 h-7" aria-hidden="true">
                    <path fill="#000" d="M12 2.2c2.9 0 4.9 2.1 4.9 5v2.4c.6.2 1.3-.3 1.7-.1.5.2.5.7.1 1-.5.4-1.5.6-1.7 1 .8 2 2.3 3 3.6 3.5.3.1.4.4.2.7-.4.6-1.6.7-2 .9-.2.1-.2.5-.3.8-.1.3-.3.4-.7.3-.7-.1-1.6-.2-2.5.3-1 .5-1.9 1.6-3.3 1.6s-2.3-1.1-3.3-1.6c-.9-.5-1.8-.4-2.5-.3-.4.1-.6 0-.7-.3-.1-.3-.1-.7-.3-.8-.4-.2-1.6-.3-2-.9-.2-.3-.1-.6.2-.7 1.3-.5 2.8-1.5 3.6-3.5-.2-.4-1.2-.6-1.7-1-.4-.3-.4-.8.1-1 .4-.2 1.1.3 1.7.1V7.2c0-2.9 2-5 4.9-5z" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] tracking-[0.3em] uppercase text-white/50 font-medium">Nouvelle tête</p>
                  <h3 className="text-base font-bold text-white leading-tight">Filtres Snap</h3>
                  <p className="text-xs text-white/60 mt-0.5">Les lentilles Snapchat, en direct avec la caméra</p>
                </div>
                <ArrowRight className="w-4 h-4 text-primary shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </motion.div>
          </Link>
        );

      case 'news': {
        if (!latestPost) return null;
        // Sondage : le vrai sondage du fil, avec le vote (la carte texte reste le repli)
        const newsCard = (
          <Link to="/feed">
            <motion.div whileTap={{ scale: 0.98 }} className="glass rounded-2xl overflow-hidden cursor-pointer group relative">
              {latestPost.image_url && (
                <div className="w-full aspect-[16/9] relative overflow-hidden">
                  <img src={latestPost.image_url} alt="" className="kenburns w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="inline-flex items-center gap-1 bg-primary/90 backdrop-blur-sm text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-full">
                        <span className="live-dot text-primary-foreground !w-1.5 !h-1.5" aria-hidden="true" /> NEW
                      </span>
                      <span className="text-[11px] text-white/70">
                        {latestPost.created_at ? new Date(latestPost.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''}
                      </span>
                    </div>
                    <p className="text-sm text-white font-medium leading-relaxed line-clamp-2 drop-shadow-lg">{latestPost.content}</p>
                    <span className="inline-flex items-center gap-1 text-xs text-primary font-semibold mt-2">
                      Voir le feed <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              )}
              {!latestPost.image_url && (
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="inline-flex items-center gap-1 bg-primary/90 text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-full">
                      <span className="live-dot text-primary-foreground !w-1.5 !h-1.5" aria-hidden="true" /> NEW
                    </span>
                    <Newspaper className="w-3.5 h-3.5 text-primary" />
                    <span className="text-[11px] text-muted-foreground">
                      {latestPost.created_at ? new Date(latestPost.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''}
                    </span>
                    {latestPost.author_name && <span className="text-[11px] font-medium text-foreground/70">· {latestPost.author_name}</span>}
                  </div>
                  <p className="text-sm text-foreground leading-relaxed line-clamp-3">{latestPost.content}</p>
                  <span className="inline-flex items-center gap-1 text-xs text-primary font-semibold mt-3">
                    Voir le feed <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              )}
            </motion.div>
          </Link>
        );
        return (
          <div>
            <SectionHeader title="News Gang" subtitle="Dernière actu" linkTo="/feed" />
            {latestPost.kind === 'poll' ? <NewsPollCard post={latestPost} fallback={newsCard} /> : newsCard}
          </div>
        );
      }

      case 'services':
        return (
          <div>
            <SectionHeader title="Nos Prestations" subtitle="Services" linkTo="/services" />
            {queryFailed(servicesQuery) ? (
              <LoadError compact what="les prestations" error={servicesQuery.error} onRetry={servicesQuery.refetch} retrying={servicesQuery.isFetching} />
            ) : (
            /* Carrousel aimanté qui avance seul (pause dès qu'on le touche) ; cartes inclinables */
            <SnapCarousel itemWidth="58%" autoplay={editMode ? 0 : 4200} label="Prestations">
              {services.slice(0, 8).map((service, i) => (
                <Link key={service.id} to={`/booking?services=${encodeURIComponent(service.id)}`} className="block h-full">
                  <TiltCard max={7} className="rounded-2xl">
                    <motion.div whileTap={{ scale: 0.97 }}
                      className={`shine-sweep shine-delay-${i % 3} glass rounded-2xl p-4 cursor-pointer h-full min-h-[150px] flex flex-col`}>
                      <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-primary/15 blur-2xl pointer-events-none" />
                      <div className={`float-soft float-delay-${i % 3} w-10 h-10 rounded-xl bg-gradient-to-br from-primary/40 to-primary/10 border border-primary/25 flex items-center justify-center mb-3`}>
                        <Scissors className="w-4 h-4 text-primary" />
                      </div>
                      <p className="text-sm font-semibold text-foreground mb-1 line-clamp-2">{service.name}</p>
                      <p className="text-[11px] text-muted-foreground mb-2 flex items-center gap-1"><Clock className="w-3 h-3" />{service.duration} min</p>
                      <div className="mt-auto flex items-center justify-between">
                        <p className="text-base font-bold text-primary">{service.price}€</p>
                        <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </motion.div>
                  </TiltCard>
                </Link>
              ))}
            </SnapCarousel>
            )}
          </div>
        );

      case 'shop':
        if (products.length === 0) return null;
        return (
          <div>
            <SectionHeader title="Notre Boutique" subtitle="Shop" linkTo="/shop" />
            <SnapCarousel itemWidth="46%" gap={10} label="Boutique" dots={products.length > 2}>
              {products.slice(0, 8).map((product, i) => (
                <Link key={product.id} to="/shop" className="block h-full">
                  <TiltCard max={7} className="rounded-2xl">
                  <motion.div whileTap={{ scale: 0.97 }} className={`shine-sweep shine-delay-${i % 3} glass rounded-2xl overflow-hidden cursor-pointer group h-full`}>
                    {product.image_url ? (
                      <div className="w-full aspect-square bg-white rounded-t-2xl overflow-hidden">
                        <img src={product.image_url} alt={product.name} className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-300" />
                      </div>
                    ) : (
                      <div className="w-full aspect-square bg-white rounded-t-2xl flex items-center justify-center">
                        <ShoppingBag className="w-8 h-8 text-muted-foreground/30" />
                      </div>
                    )}
                    <div className="p-3">
                      <p className="text-xs font-semibold text-foreground truncate">{product.name}</p>
                      {product.brand && <p className="text-[11px] text-muted-foreground truncate">{product.brand}</p>}
                      <p className="text-sm font-bold text-primary mt-1">{product.price}€</p>
                    </div>
                  </motion.div>
                  </TiltCard>
                </Link>
              ))}
            </SnapCarousel>
          </div>
        );

      case 'last-minute':
        // Créneaux libérés par le salon depuis l'agenda, en carrousel de cartes orange (demande du
        // 20 oct. 2026) ; en mode édition, un repère pour la positionner même sans créneau ouvert
        if (editMode) {
          return (
            <div className="rounded-3xl p-5 text-center border border-orange-500/40 bg-orange-500/10">
              <p className="text-xs font-semibold text-foreground">Last Minute</p>
              <p className="text-[11px] text-muted-foreground mt-1">Créneaux publiés depuis l'agenda, en carrousel de cartes orange (cachée quand aucun n'est libre).</p>
            </div>
          );
        }
        return (
          <div className="auto-section">
            <LastMinuteSection />
          </div>
        );

      case 'rebook':
        // « Comme la dernière fois » : déplaçable comme les autres sections (demande du 12 sept. 2026).
        // RebookCard rend null sans RDV exploitable ; en mode édition, un repère pour la positionner.
        if (!user?.email) return null;
        if (editMode) {
          return (
            <div className="glass rounded-3xl p-5 text-center">
              <p className="text-xs font-semibold text-foreground">Comme la dernière fois</p>
              <p className="text-[11px] text-muted-foreground mt-1">Relance de la dernière visite du client (n'apparaît qu'aux clients ayant déjà un rendez-vous).</p>
            </div>
          );
        }
        return (
          <div className="auto-section">
            <RebookCard user={user} employees={employees} services={services} />
          </div>
        );

      case 'games':
        // « Jeux » (29 oct. 2026) : carte vers la page des jeux (/jeux). GamesSection rend null sans
        // jeu ouvert (La Coupe coupée : `features.coupe` faux) ; en mode édition, un repère pour la
        // positionner. Masquée par l'admin, l'entrée « Jeux » du fil disparaît aussi.
        if (editMode) {
          return (
            <div className="rounded-3xl p-5 text-center border border-[#e01f26]/40 bg-[#e01f26]/10">
              <p className="text-xs font-semibold text-foreground">Jeux</p>
              <p className="text-[11px] text-muted-foreground mt-1">Carte vers la page des jeux (La Coupe du Gang), aussi en tête du fil. Cachée tant qu'aucun jeu n'est ouvert.</p>
            </div>
          );
        }
        return (
          <div className="auto-section">
            <GamesSection />
          </div>
        );

      case 'salon-event':
        // Prochain événement du salon auquel le client est invité (ou ouvert à tous) ; null sinon
        if (editMode) {
          return (
            <div className="glass rounded-3xl p-5 text-center">
              <p className="text-xs font-semibold text-foreground">Événement du salon</p>
              <p className="text-[11px] text-muted-foreground mt-1">Prochain événement où le client est invité (caché s'il n'y en a pas).</p>
            </div>
          );
        }
        return (
          <div className="auto-section">
            <SalonEventHomeCard />
          </div>
        );

      case 'textile':
        // En mode édition l'admin garde la section sous les yeux pour la positionner
        if (!textileVisible && !editMode) return null;
        return (
          <div>
            <SectionHeader title="DHB Textile" subtitle="Drops & concepts" linkTo="/textile" />
            {textileVisible ? (
              <TextileHomeCard />
            ) : (
              <div className="glass rounded-3xl p-5 text-center">
                <Shirt className="w-6 h-6 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">Aucun drop annoncé ni pièce du Labo pour l'instant : la section reste cachée aux clients.</p>
              </div>
            )}
          </div>
        );

      case 'partners':
        if (!partnersVisible && !editMode) return null;
        return (
          <div>
            <SectionHeader title="Les bons plans du Gang" subtitle="Partenaires" linkTo="/partners" />
            {partnersVisible ? (
              <PartnersHomeCard />
            ) : (
              <div className="glass rounded-3xl p-5 text-center">
                <Handshake className="w-6 h-6 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">Aucun partenaire visible pour l'instant : la section reste cachée aux clients.</p>
              </div>
            )}
          </div>
        );

      case 'reviews':
        if (reviews.length === 0) return null;
        return (
          <div>
            <SectionHeader title="Avis Clients" subtitle="Témoignages" linkTo="/reviews" />
            <p className="text-[10px] text-muted-foreground -mt-2 mb-3">
              Avis de clients connectés, non vérifiés, du plus récent au plus ancien
            </p>
            <SnapCarousel itemWidth="84%" autoplay={editMode ? 0 : 5200} label="Avis clients">
              {reviews.slice(0, 6).map((review) => (
                <div key={review.id} className="glass rounded-2xl p-4 h-full">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center text-sm font-bold text-primary border border-primary/20">
                        {(review.client_name || 'C').charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">{review.client_name || 'Client'}</p>
                        <StarRating rating={review.rating} />
                      </div>
                    </div>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {new Date(review.created_date).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  {review.comment && <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3 break-words">{review.comment}</p>}
                </div>
              ))}
            </SnapCarousel>
          </div>
        );

      case 'gift-card':
        return (
          <Link to="/gift-cards" className="pulse-card rounded-3xl">
            <motion.div whileTap={{ scale: 0.98 }} className="shine-sweep relative overflow-hidden rounded-3xl cursor-pointer group" style={{ aspectRatio: '2.2/1' }}>
              <div className="absolute inset-0 bg-gradient-to-br from-[#1a1a1a] via-[#111] to-[#0a0a0a]" />
              <div className="absolute top-0 right-0 w-40 h-40 bg-gradient-to-bl from-primary/20 to-transparent rounded-bl-full group-hover:from-primary/30 transition-all duration-500" />
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-gradient-to-tr from-primary/10 to-transparent rounded-tr-full" />
              <div className="absolute inset-[1px] rounded-3xl border border-white/10" />
              <div className="relative h-full flex items-center justify-between p-6">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <Gift className="w-4 h-4 text-primary gift-wiggle" />
                    <p className="text-[10px] tracking-[0.3em] uppercase text-white/50 font-medium">Carte Cadeau</p>
                  </div>
                  <h3 className="text-lg font-bold text-white mb-1">Offrez une expérience</h3>
                  <p className="text-xs text-white/50">Carte premium valable 1 an</p>
                  <span className="inline-flex items-center gap-1 text-xs text-primary font-semibold mt-3 group-hover:gap-2 transition-all">
                    Créer une carte <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
                <img src={LOGO_URL} alt="" className="w-16 h-16 object-contain opacity-30 group-hover:opacity-50 transition-opacity" />
              </div>
            </motion.div>
          </Link>
        );

      case 'cta':
        return (
          <div className="glass-strong rounded-3xl p-6 text-center relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent pointer-events-none" />
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-2xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-24 h-24 bg-primary/5 rounded-full blur-2xl pointer-events-none" />
            <div className="relative">
              <img src={LOGO_URL} alt="D'Home Barber" className="w-16 h-16 object-contain mx-auto mb-3 opacity-80" />
              <h3 className="font-display text-lg font-bold text-foreground">Prêt pour un nouveau look ?</h3>
              <p className="text-xs text-muted-foreground mt-1 mb-4">Réservez votre créneau en quelques clics</p>
              <Link to="/booking" className="orbit-wrap rounded-2xl shadow-lg shadow-primary/25">
                <motion.button whileTap={{ scale: 0.97 }}
                  className="inline-flex items-center gap-2 px-7 h-12 rounded-[14px] bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors">
                  Réserver
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              </Link>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-20 -right-20 w-60 h-60 rounded-full bg-primary/5 blur-3xl" />
          <div className="absolute -bottom-10 -left-20 w-48 h-48 rounded-full bg-primary/8 blur-3xl" />
        </div>

        <div className="relative flex flex-col items-center justify-center px-5 pt-10 pb-6">
          <div className="relative mb-2">
            <motion.div className="absolute inset-0 rounded-full" initial={{ opacity: 0 }}
              animate={{ opacity: [0.3, 0.7, 0.3], scale: [0.8, 1.05, 0.8] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
              style={{ background: 'radial-gradient(circle, rgba(34,197,94,0.4) 0%, rgba(34,197,94,0.15) 40%, transparent 70%)', filter: 'blur(30px)' }} />
            <motion.div className="absolute inset-0 rounded-full"
              animate={{ opacity: [0.2, 0.5, 0.2], scale: [0.9, 1.15, 0.9] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
              style={{ background: 'radial-gradient(circle, rgba(34,197,94,0.25) 0%, transparent 60%)', filter: 'blur(50px)' }} />
            <motion.img
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: [1, 1.03, 1] }}
              transition={{ opacity: { duration: 0.6 }, scale: { duration: 3, repeat: Infinity, ease: 'easeInOut' } }}
              src={LOGO_URL} alt="D'Home Barber"
              className="relative w-64 h-64 object-contain drop-shadow-2xl"
              style={IS_MOBILE ? {} : { x: tilt.x, y: tilt.y, rotateX: tilt.rotateX, rotateY: tilt.rotateY, perspective: 800 }} />
          </div>

          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}
            className="text-sm font-light tracking-[0.3em] uppercase text-white/70 mb-3">
            Premium BarberShop
          </motion.p>

          {/* Deux lignes fixes quelle que soit la largeur d'écran : note + ville, puis état du salon */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
            className="flex flex-col items-center gap-2 mb-5">
            <div className="flex items-center gap-3">
              {ratingStats && (
                <Link to="/reviews" aria-label={`Note moyenne ${ratingStats.avg} sur 5, ${ratingStats.count} avis`}
                  className="flex items-center gap-1.5 backdrop-blur-xl bg-white/10 border border-white/15 rounded-full px-3 py-1.5 active:scale-95 transition-transform">
                  <Star className="w-3.5 h-3.5 text-yellow-400 fill-yellow-400" />
                  <span className="text-white font-bold text-sm">{ratingStats.avg}</span>
                  <span className="text-white/50 text-xs">({ratingStats.count})</span>
                </Link>
              )}
              <div className="flex items-center gap-1.5 text-white/60 text-xs">
                <MapPin className="w-3.5 h-3.5" /> Douvaine
              </div>
            </div>
            {/* Ouvert / Fermé en direct (heure de Paris), rien tant que les horaires ne sont pas chargés */}
            <OpenStatusBadge openingHours={settings?.opening_hours} />
          </motion.div>

          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5 }}>
            <Link to="/booking" className="orbit-wrap rounded-2xl shadow-2xl shadow-primary/30">
              <motion.button whileTap={{ scale: 0.97 }}
                className="flex items-center gap-2 px-7 h-12 rounded-[14px] bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors">
                <Scissors className="w-4 h-4" /> Réserver maintenant
              </motion.button>
            </Link>
          </motion.div>

          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="flex items-center gap-3 mt-4">
            <motion.a href="https://www.instagram.com/dhomebarber_74" target="_blank" rel="noopener noreferrer" whileTap={{ scale: 0.9 }}
              className="w-11 h-11 rounded-xl backdrop-blur-xl bg-white/10 border border-white/15 flex items-center justify-center hover:bg-white/20 transition-colors">
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/>
              </svg>
            </motion.a>
            <motion.a href="https://www.tiktok.com/@dhomebarber" target="_blank" rel="noopener noreferrer" whileTap={{ scale: 0.9 }}
              className="w-11 h-11 rounded-xl backdrop-blur-xl bg-white/10 border border-white/15 flex items-center justify-center hover:bg-white/20 transition-colors">
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 00-.79-.05A6.34 6.34 0 003.15 15.2a6.34 6.34 0 0010.86 4.48V13.2a8.16 8.16 0 005.58 2.17V11.9a4.83 4.83 0 01-3.77-1.87V6.69h3.77z"/>
              </svg>
            </motion.a>
            {/* Musique d'ambiance : ici plutôt qu'en bouton flottant (qui chevauchait le contenu) */}
            <motion.button type="button" onClick={toggleMusic} whileTap={{ scale: 0.9 }}
              aria-label={musicPlaying ? 'Couper la musique' : 'Activer la musique'}
              className="w-11 h-11 rounded-xl backdrop-blur-xl bg-white/10 border border-white/15 flex items-center justify-center hover:bg-white/20 transition-colors">
              {musicPlaying ? <Volume2 className="w-5 h-5 text-primary" /> : <VolumeX className="w-5 h-5 text-white/70" />}
            </motion.button>
          </motion.div>
        </div>
      </div>

      {/* Sections - Reorderable by admin */}
      <div className="max-w-lg mx-auto px-5 py-6">
        {/* Admin : organiser l'accueil. Dans le flux (et collé en haut en mode édition),
            jamais en bouton flottant qui chevaucherait les cartes d'information */}
        {isAdmin && (
          <div className={`flex items-center justify-end gap-2 mb-4 ${editMode ? 'sticky top-2 z-30' : ''}`}>
            {editMode ? (
              <>
                <motion.button
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    // Retour à l'accueil enregistré : les copies du mode édition sont abandonnées
                    setEditMode(false);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass text-xs font-semibold text-muted-foreground shadow-lg"
                >
                  <X className="w-3.5 h-3.5" /> Annuler
                </motion.button>
                <motion.button
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={async () => {
                    if (saving) return;
                    const ok = await saveLayout(sectionOrder, hiddenDraft);
                    if (ok) setEditMode(false);
                  }}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-lg shadow-primary/30 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                </motion.button>
              </>
            ) : (
              <>
                {/* Rappel : des catégories sont masquées aux clients (l'admin voit l'accueil comme eux) */}
                {hiddenCount > 0 && (
                  <span className="text-[11px] text-muted-foreground">
                    {hiddenCount} {hiddenCount === 1 ? 'catégorie masquée' : 'catégories masquées'}
                  </span>
                )}
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  onClick={startEdit}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full glass text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Pencil className="w-3 h-3" /> Organiser l'accueil
                </motion.button>
              </>
            )}
          </div>
        )}
        {editMode && hiddenSupported && (
          <p className="text-[11px] leading-snug text-muted-foreground mb-5">
            Faites glisser une catégorie pour la déplacer. « Visible » / « Masquée » : ce que voient les clients.
          </p>
        )}
        {editMode ? (
          /* Admin edit mode - drag to reorder */
          <Reorder.Group axis="y" values={sectionOrder} onReorder={setSectionOrder} className="space-y-4">
            {sectionOrder.map((id) => {
              const hidden = hiddenDraft.includes(id);
              return (
                <Reorder.Item key={id} value={id} className="cursor-grab active:cursor-grabbing">
                  <div className="relative">
                    {/* Drag handle overlay */}
                    <div className={`absolute -left-2 -right-2 -top-1 -bottom-1 rounded-2xl border-2 border-dashed pointer-events-none z-10 ${hidden ? 'border-muted-foreground/25' : 'border-primary/30'}`} />
                    <div className={`absolute -top-3 left-1 z-20 flex items-center gap-1.5 max-w-[60%] px-3 py-1 rounded-full shadow-lg ${hidden ? 'bg-muted text-muted-foreground' : 'bg-primary text-primary-foreground'}`}>
                      <GripVertical className="w-3 h-3 shrink-0" />
                      <span className="text-[10px] font-bold uppercase tracking-wider truncate">{SECTION_LABELS[id]}</span>
                    </div>
                    {/* Visible / Masquée : la capture arrête le pointeur avant le glisser de la
                        catégorie (qui l'écoute sur l'élément du Reorder.Item) */}
                    {hiddenSupported && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!hidden}
                        aria-label={`${SECTION_LABELS[id]} visible pour les clients`}
                        onPointerDownCapture={(e) => e.stopPropagation()}
                        onClick={() => toggleHidden(id)}
                        className={`absolute -top-3 right-1 z-20 flex items-center gap-1 px-2.5 py-1 rounded-full shadow-lg text-[10px] font-bold uppercase tracking-wider transition-colors ${hidden ? 'bg-muted text-muted-foreground border border-border' : 'bg-green-500 text-white'}`}
                      >
                        {hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {hidden ? 'Masquée' : 'Visible'}
                      </button>
                    )}
                    <div className={`pointer-events-none pt-2 ${hidden ? 'opacity-25 grayscale' : 'opacity-60'}`}>
                      {renderSection(id)}
                    </div>
                  </div>
                </Reorder.Item>
              );
            })}
          </Reorder.Group>
        ) : !layoutReady ? null : (
          /* Normal mode */
          /* Chaque section se dévoile quand elle arrive à l'écran (et non toutes au chargement).
             Écart en `gap` et non `space-y` : une section auto-masquée (display:none) ne laisse
             aucun trou, même en tête (Last Minute sans créneau ouvert : 32 px de vide avant) */
          <div className="flex flex-col gap-8">
            {visibleOrder.map((id) => {
              const content = renderSection(id);
              if (!content) return null;
              return (
                <Reveal key={id} className="[&:has(>.auto-section:empty)]:hidden">
                  {content}
                </Reveal>
              );
            })}
          </div>
        )}
        <div className="h-4" />
      </div>

      {/* Modal horaires */}
      {showHours && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-5">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}
            onClick={e => e.stopPropagation()} className="relative w-full max-w-sm rounded-3xl bg-card border border-border p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-2xl bg-green-500/15 flex items-center justify-center border border-green-500/20">
                <Clock className="w-5 h-5 text-green-500" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Horaires d'ouverture</h3>
                <p className="text-xs text-muted-foreground">{openDaysLabel}</p>
              </div>
            </div>
            <div className="space-y-1.5">
              {openingHours.map(({ day, hours, closed }) => (
                <div key={day} className={`flex items-center justify-between py-2 px-3 rounded-xl ${closed ? 'opacity-40' : 'bg-white/5'}`}>
                  <span className="text-sm font-medium text-foreground">{day}</span>
                  <span className={`text-sm font-semibold ${closed ? 'text-red-400' : 'text-green-400'}`}>{hours}</span>
                </div>
              ))}
            </div>
            <button onClick={() => setShowHours(false)} className="w-full mt-5 py-3 rounded-2xl bg-white/10 text-sm font-semibold text-foreground hover:bg-white/15 transition-colors">
              Fermer
            </button>
          </motion.div>
        </div>
      )}

    </div>
  );
}
