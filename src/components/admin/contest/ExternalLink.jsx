/**
 * Lien vers l'extérieur (profil ou post Instagram) : vrai lien sur le site (nouvel onglet) ; dans les
 * apps, `target=_blank` ne fait rien dans la WebView, on ouvre le navigateur intégré (même règle que
 * `LegalLink` et la fiche du concours).
 */
import React from 'react';
import { isNative, openExternalUrl } from '@/lib/capacitor';

export default function ExternalLink({ href, className, style, children, ...rest }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={style}
      onClick={(e) => {
        if (!isNative) return;
        e.preventDefault();
        openExternalUrl(href);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
