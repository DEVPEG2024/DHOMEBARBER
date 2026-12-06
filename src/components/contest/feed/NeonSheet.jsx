import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useAndroidBack } from '@/lib/useAndroidBack';
import { useEscapeLayer } from '@/lib/feed/escapeStack';
import { JC, KAUSHAN } from './contestFeedUtils';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
// Croix ignorée ce temps-là après qu'un champ a perdu la main clavier ouvert : le toucher qui ferme
// le clavier arrive sinon à l'ancien endroit du doigt, parfois sur la croix (règle du clavier)
const KEYBOARD_TAP_MS = 700;

/**
 * Fenêtre du bas du jeu concours, DA néon : portail dans `body`, `.kb-sheet`, fermée par la croix
 * seulement (le fond ne ferme rien), Échap (fenêtre du dessus seulement), retour Android, Tab qui
 * tourne dans la fenêtre. À placer dans un `<AnimatePresence>` chez l'appelant.
 *
 * @param {object} props
 * @param {string} props.title
 * @param {React.ReactNode} [props.subtitle]
 * @param {() => void} props.onClose
 * @param {boolean} [props.closeDisabled]  envoi en cours : croix, Échap et retour inactifs
 */
export default function NeonSheet({ title, subtitle = null, onClose, closeDisabled = false, children }) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = closeDisabled ? () => {} : onClose;
  useAndroidBack(true, () => closeRef.current?.());
  useEscapeLayer(true, () => closeRef.current?.());

  const keyboardBlurAt = useRef(-Infinity);
  const onBlurCapture = (e) => {
    if (document.body.classList.contains('keyboard-open') && e.target.tagName === 'INPUT') {
      keyboardBlurAt.current = performance.now();
    }
  };
  const onCloseClick = () => {
    if (performance.now() - keyboardBlurAt.current < KEYBOARD_TAP_MS) return;
    closeRef.current?.();
  };

  // Focus dans la fenêtre à l'ouverture (sans ouvrir le clavier), rendu au bouton d'origine ensuite
  useEffect(() => {
    const previous = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  const trapTab = (e) => {
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };

  return createPortal(
    <>
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-[60] touch-none"
        style={{ background: 'rgba(6,2,12,0.72)' }}
      />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trapTab}
        onBlurCapture={onBlurCapture}
        data-app-overlay=""
        initial={reduce ? { opacity: 0 } : { y: '100%' }}
        animate={reduce ? { opacity: 1 } : { y: 0 }}
        exit={reduce ? { opacity: 0 } : { y: '100%' }}
        transition={reduce ? { duration: 0.15 } : { type: 'spring', damping: 30, stiffness: 320 }}
        className="kb-sheet max-h-[92vh] fixed inset-x-0 bottom-0 z-[60] mx-auto w-full max-w-lg rounded-t-[26px] flex flex-col overflow-hidden outline-none"
        style={{
          background: JC.nuit2,
          borderTop: `1.5px solid ${JC.rose}`,
          boxShadow: '0 -10px 40px rgba(255,79,189,0.35)',
          color: '#f5f5f5',
        }}
      >
        <div className="shrink-0 px-4 pt-[18px] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="m-0 text-[30px] leading-[1.1] text-white"
              style={{ ...KAUSHAN, textShadow: '0 0 12px rgba(255,79,189,0.8)' }}
            >
              {title}
            </h2>
            {subtitle && <div className="mt-1 text-[13px] leading-[1.45]" style={{ color: JC.gris }}>{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onCloseClick}
            disabled={closeDisabled}
            aria-label="Fermer"
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white disabled:opacity-50"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,79,189,0.4)' }}
          >
            <X className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3.5 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
          {children}
        </div>
      </motion.div>
    </>,
    document.body,
  );
}
