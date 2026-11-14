import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'fr.dhomebarber.app',
  appName: "D'Home Barber",
  webDir: 'dist',
  server: {
    // En dev, pointer vers le serveur Vite local
    // url: 'http://192.168.1.X:5173',
    // cleartext: true,
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#1a1a2e',
      showSpinner: false,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#1a1a2e',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    Keyboard: {
      // `native` : la WKWebView elle-même est réduite de la hauteur du clavier. Avec `body`,
      // Apple a constaté (review du 9 sept. 2026, iPad Air 11" en mode compatibilité iPhone)
      // que le clavier recouvrait les champs de connexion : la hauteur rapportée au JS ne
      // correspondait pas à la fenêtre réduite. Complété par src/lib/capacitor.js (défilement
      // du champ actif, repli visualViewport).
      resize: 'native',
      resizeOnFullScreen: true,
    },
    // Mises à jour à distance (src/lib/liveUpdate.js, docs/fonctions/mises-a-jour-a-distance.md) :
    // le module est piloté par l'app seule, la version vient de dhomebarber.fr. Rien ne part chez
    // Capgo : vérification automatique coupée, statistiques coupées (`statsUrl` vide), aucun canal.
    // Ne jamais appeler getLatest, setChannel ni triggerUpdateCheck (ils parleraient à Capgo).
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
      // Un nouveau build store efface les versions téléchargées : l'app repart de la sienne
      resetWhenUpdate: true,
      // Une version qui ne confirme pas son démarrage en 30 s est annulée (retour à la précédente).
      // 30 s et pas 15 : premier lancement mesuré à 11 s sur le simulateur (14 nov. 2026), une
      // bonne version ne doit jamais être annulée sur un téléphone lent
      appReadyTimeout: 30000,
      responseTimeout: 30,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
      // Après le passage à une nouvelle version, l'app rouvre à la même page
      keepUrlPathAfterReload: true,
    },
  },
};

export default config;
