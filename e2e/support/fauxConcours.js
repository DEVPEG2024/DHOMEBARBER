// Jeu concours (contrat : docs/fonctions/concours-contrat.md) : faux serveur des routes /contests…,
// branché par mockApi.js (`api.concours`). Mêmes règles et mêmes formes de réponse que
// lib/contests.js du vrai serveur, en mémoire, sur l'heure du faux serveur (`serveur.maintenant()`).
//
// Aides pour les tests (toutes rendent `this`, sauf mention) :
//   creer({ phase, participants, moi, staff, avecPostInstagram, spinMs, tirageAuto })
//     phase : 'open' (tirage dans 18 jours, défaut) | 'soon' (dans 4 min) | 'live' (heure passée, aucun tour) | 'done'
//     participants : nombre de participations éligibles d'autres comptes (défaut 214)
//     moi : null (le compte du test n'a pas participé, défaut) | 'like' (a réagi sans pseudo) |
//           { instagram: 'camille.dhb' } (participe avec pseudo, ticket attribué)
//     spinMs : durée du défilé (défaut 9000) ; tirageAuto : tirer au premier `GET live` après l'heure
//   tirer({ ticket, moi })  : tire un tour maintenant (ticket donné, ou le mien avec `moi: true`)
//   cocher({ follow, tags }), confirmer(), retirer(raison)
//   concours (objet courant), tours, lignes (participations)
const erreur = (status, code, message) => ({ status, json: { error: message, code } });
const minuscule = (e) => String(e || '').trim().toLowerCase();
const JOUR_MS = 86400000;
const INSTAGRAM_RE = /^[a-z0-9._]{1,30}$/;
const PRENOMS = ['Sofiane', 'Yanis', 'Nolan', 'Ilyes', 'Kylian', 'Rayan', 'Adam', 'Lina', 'Sarah', 'Inès', 'Lucas', 'Théo', 'Hugo', 'Nathan', 'Enzo'];
const NOMS = ['Khelifi', 'Martin', 'Bernard', 'Durand', 'Petit', 'Robert', 'Richard', 'Moreau', 'Simon', 'Laurent'];

const PAS_UN_PROFIL = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'tv', 'accounts']);
// Même règle que normalizeInstagram du serveur (lib/contests.js) et de l'app (src/lib/contest.js)
export function normaliserInstagram(brut) {
  if (typeof brut !== 'string') return '';
  let s = brut.replace(/\s+/g, '').toLowerCase();
  const lien = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/+/.exec(s);
  if (lien) {
    s = s.slice(lien[0].length);
    if (PAS_UN_PROFIL.has(s.split(/[/?#]/)[0])) return '';
  }
  s = s.replace(/[/?#].*$/, '').replace(/^@+/, '');
  return INSTAGRAM_RE.test(s) ? s : '';
}

const nomCourt = (nom) => {
  const [p, ...r] = String(nom || '').trim().split(/\s+/);
  const n = r.length ? r[r.length - 1] : '';
  return p ? `${p}${n ? ` ${n[0].toUpperCase()}.` : ''}` : 'Membre du Gang';
};
// Premier et dernier mot, comme initialsOf du serveur (« Jean Pierre Dupont » → « JD »)
const initiales = (nom) => {
  const m = String(nom || '').trim().split(/\s+/).filter(Boolean);
  if (!m.length) return '?';
  return ((m[0][0] || '') + (m.length > 1 ? m[m.length - 1][0] || '' : '')).toUpperCase() || '?';
};

export class FauxConcours {
  constructor(serveur) {
    this.serveur = serveur;
    this.concours = null;
    this.lignes = [];
    this.reactions = new Set();
    this.tours = [];
    this.spinMs = 9000;
    this.tirageAuto = false;
    this.suite = 0;
  }

  get features() { return this.serveur.donnees.parametresPublics.features || {}; }
  maintenant() { return this.serveur.maintenant().getTime(); }
  iso(ms) { return new Date(ms).toISOString(); }
  compteDe(email) { return (this.serveur.comptes || []).find((c) => minuscule(c.email) === minuscule(email)) || null; }

  creer({ phase = 'open', participants = 214, moi = null, avecPostInstagram = false, spinMs = 9000, tirageAuto = false } = {}) {
    const now = this.maintenant();
    const drawAt = phase === 'soon' ? now + 4 * 60000 : phase === 'live' || phase === 'done' ? now - 1000 : now + 18 * JOUR_MS;
    this.spinMs = spinMs;
    this.tirageAuto = tirageAuto;
    this.concours = {
      id: 'concours-1',
      title: 'Maillot Vice City #6',
      prize: 'Maillot exclusif Vice City #6 · édition limitée',
      poster_url: null,
      post_id: 'post-concours',
      // Publication du concours publiée par le serveur à `starts_at` (`auto_post`, ajout du 6 déc. 2026) :
      // champ gardé et renvoyé tel quel, `post_id` reste NULL tant que rien ne la crée
      auto_post: false,
      instagram_handle: 'dhomebarber_74',
      instagram_post_url: avecPostInstagram ? 'https://www.instagram.com/p/concours-test/' : null,
      min_tags: 3,
      starts_at: this.iso(now - 2 * JOUR_MS),
      draw_at: this.iso(drawAt),
      status: 'open',
      notified_at: phase === 'open' ? null : this.iso(drawAt - 5 * 60000),
      winner_draw_id: null,
      created_at: this.iso(now - 2 * JOUR_MS),
    };
    this.lignes = [];
    this.reactions = new Set();
    this.tours = [];
    for (let i = 0; i < participants; i += 1) {
      const nom = `${PRENOMS[i % PRENOMS.length]} ${NOMS[i % NOMS.length]}`;
      const email = `participant${i + 1}@exemple.fr`;
      this.lignes.push({
        id: `ligne-${i + 1}`, user_email: email, name: nom, photo_url: null, ticket: i + 1,
        instagram: i % 7 === 3 ? null : `joueur.${i + 1}`, rules_accepted_at: this.iso(now - JOUR_MS),
        excluded_at: null, excluded_reason: null, created_at: this.iso(now - JOUR_MS + i * 1000),
      });
      this.reactions.add(email);
    }
    const client = (this.serveur.comptes || []).find((c) => c.role === 'user');
    if (moi && client) {
      // A réagi (avec ou sans pseudo) : le vrai serveur lui donne une ligne et un ticket à la lecture
      this.reactions.add(minuscule(client.email));
      this.lignes.push({
        id: 'ligne-moi', user_email: minuscule(client.email), name: client.full_name, photo_url: client.photo_url || null,
        ticket: this.lignes.length + 1, instagram: moi === 'like' ? null : normaliserInstagram(moi.instagram || 'camille.dhb'),
        rules_accepted_at: moi === 'like' ? null : this.iso(now - 3600000), excluded_at: null, excluded_reason: null,
        created_at: this.iso(now - 3600000),
      });
    }
    if (phase === 'done') {
      this.tirer({ ticket: 87 });
      const t = this.tours[this.tours.length - 1];
      t.drawn_at = this.iso(now - 60000); t.reveal_at = this.iso(now - 51000);
      this.cocher({ follow: true, tags: true });
      this.confirmer();
    }
    return this;
  }

  eligibles() {
    const retires = new Set(this.tours.filter((t) => t.status === 'rejected').map((t) => t.entry_id));
    return this.lignes.filter((l) => !l.excluded_at && this.reactions.has(minuscule(l.user_email)) && !retires.has(l.id));
  }

  phase(now = this.maintenant()) {
    const c = this.concours;
    if (!c) return null;
    if (c.status === 'done') return 'done';
    const d = Date.parse(c.draw_at);
    if (now >= d || this.tours.length) return 'live';
    if (now >= d - 5 * 60000) return 'soon';
    return 'open';
  }

  tourEnCours() { return this.tours[this.tours.length - 1] || null; }

  tirer({ ticket = null, moi = false } = {}) {
    const pool = this.eligibles();
    let ligne = null;
    if (moi) ligne = pool.find((l) => l.id === 'ligne-moi');
    else if (ticket != null) ligne = pool.find((l) => l.ticket === Number(ticket));
    ligne = ligne || pool[Math.floor(pool.length / 2)];
    if (!ligne) return this;
    const now = this.maintenant();
    this.suite += 1;
    this.tours.push({
      id: `tour-${this.suite}`, round: this.tours.length + 1, entry_id: ligne.id, ticket: ligne.ticket,
      name: nomCourt(ligne.name), initials: initiales(ligne.name), photo_url: ligne.photo_url || null,
      drawn_at: this.iso(now), reveal_at: this.iso(now + this.spinMs),
      check_follow: null, check_tags: null, status: 'checking', decided_at: null, reject_reason: null,
    });
    return this;
  }

  cocher({ follow, tags } = {}) {
    const t = this.tourEnCours();
    if (t && t.status === 'checking') {
      if (typeof follow === 'boolean') t.check_follow = follow;
      if (typeof tags === 'boolean') t.check_tags = tags;
    }
    return this;
  }

  confirmer() {
    const t = this.tourEnCours();
    if (!t || t.status !== 'checking') return this;
    t.status = 'confirmed'; t.decided_at = this.iso(this.maintenant());
    this.concours.status = 'done';
    this.concours.winner_draw_id = t.id;
    return this;
  }

  retirer(raison = null) {
    const t = this.tourEnCours();
    if (!t || t.status !== 'checking') return this;
    t.status = 'rejected'; t.reject_reason = raison; t.decided_at = this.iso(this.maintenant());
    return this.tirer();
  }

  // ─── Vues ───

  moi(compte) {
    if (!compte) return null;
    const email = minuscule(compte.email);
    const staff = compte.role === 'admin' || compte.role === 'barber';
    const l = this.lignes.find((x) => minuscule(x.user_email) === email);
    const t = this.tourEnCours();
    const gagnant = !!(l && t && t.status === 'confirmed' && t.entry_id === l.id);
    return {
      entered: !!l, ticket: l ? l.ticket : null, instagram: l ? l.instagram : null, liked: this.reactions.has(email),
      rules_accepted: !!(l && l.rules_accepted_at), excluded: !!(l && l.excluded_at), staff, winner: gagnant,
    };
  }

  vueConcours(compte) {
    const c = this.concours;
    const t = this.tourEnCours();
    const phase = this.phase();
    return {
      id: c.id, title: c.title, prize: c.prize, poster_url: c.poster_url, post_id: c.post_id,
      instagram_handle: c.instagram_handle, instagram_url: `https://www.instagram.com/${c.instagram_handle}`,
      instagram_post_url: c.instagram_post_url, min_tags: c.min_tags,
      starts_at: c.starts_at, draw_at: c.draw_at, status: c.status, phase,
      participants: this.eligibles().length, likes: this.reactions.size,
      winner: phase === 'done' && t && t.status === 'confirmed' ? { ticket: t.ticket, name: t.name } : null,
      me: this.moi(compte),
    };
  }

  vueTour(t, now, { equipe = false } = {}) {
    if (!t) return null;
    const revele = now >= Date.parse(t.reveal_at);
    const nomVisible = equipe || (revele && t.status !== 'rejected');
    return {
      id: t.id, round: t.round, ticket: t.ticket,
      // Seul le nom attend l'arrêt du défilé (initiales et photo dès le tirage : la carte ressemble aux
      // autres) ; le nom d'un tour retiré et le motif ne sortent jamais hors de l'admin
      name: nomVisible ? t.name : null, initials: t.initials, photo_url: t.photo_url,
      drawn_at: t.drawn_at, reveal_at: t.reveal_at, status: t.status,
      checks: { follow: t.check_follow, tags: t.check_tags }, reject_reason: equipe ? t.reject_reason : null,
    };
  }

  vueLive(compte) {
    const now = this.maintenant();
    if (this.tirageAuto && this.phase(now) === 'live' && !this.tours.length) this.tirer();
    const c = this.concours;
    const t = this.tourEnCours();
    // Photo seulement pour qui a accepté le règlement (mention du défilé) ; sinon initiales
    const bande = this.eligibles().slice(0, 40).map((l) => ({ ticket: l.ticket, initials: initiales(l.name), photo_url: l.rules_accepted_at ? l.photo_url || null : null }));
    const moiVue = this.moi(compte);
    return {
      server_now: this.iso(now),
      contest: { id: c.id, title: c.title, prize: c.prize, poster_url: c.poster_url, draw_at: c.draw_at, status: c.status, phase: this.phase(now), notified_at: c.notified_at },
      participants: this.eligibles().length,
      viewers: 138,
      band: bande,
      round: this.vueTour(t, now),
      rounds: this.tours.slice(0, -1).map((x) => ({ round: x.round, ticket: x.ticket, status: x.status })),
      me: moiVue ? { entered: moiVue.entered, ticket: moiVue.ticket, winner: moiVue.winner } : null,
    };
  }

  vueAdmin(c) {
    return {
      ...c, participants: this.eligibles().length, likes: this.reactions.size, entries_total: this.lignes.length,
      without_instagram: this.lignes.filter((l) => !l.instagram).length, round: this.vueTour(this.tourEnCours(), this.maintenant(), { equipe: true }),
    };
  }

  // ─── Routes ───

  traiter(req) {
    if (this.features.contest !== true) return erreur(404, 'disabled', 'Jeu concours indisponible');
    const { methode, chemin, compte } = req;
    const corps = req.corps && typeof req.corps === 'object' ? req.corps : {};
    const now = this.maintenant();

    if (methode === 'GET' && chemin === '/contests/current') {
      const c = this.concours;
      const publie = c && c.post_id && now >= Date.parse(c.starts_at);
      const montre = publie && (c.status === 'open' || (c.status === 'done' && now - Date.parse(c.draw_at) < 7 * JOUR_MS));
      return { json: { server_now: this.iso(now), contest: montre ? this.vueConcours(compte) : null } };
    }

    const admin = compte && compte.role === 'admin';
    if (chemin === '/contests/admin' && methode === 'GET') {
      if (!compte) return erreur(401, 'unauthorized', 'Connexion requise');
      if (!admin) return erreur(403, 'forbidden', 'Accès réservé aux administrateurs');
      return { json: { server_now: this.iso(now), contests: this.concours ? [this.vueAdmin(this.concours)] : [] } };
    }
    if (chemin === '/contests' && methode === 'POST') {
      if (!admin) return erreur(403, 'forbidden', 'Accès réservé aux administrateurs');
      this.creer({ participants: 0 });
      Object.assign(this.concours, {
        title: corps.title, prize: corps.prize, poster_url: corps.poster_url || null, post_id: corps.post_id || null,
        auto_post: corps.auto_post === true && !corps.post_id,
        instagram_handle: normaliserInstagram(corps.instagram_handle) || 'dhomebarber_74', instagram_post_url: corps.instagram_post_url || null,
        min_tags: Number(corps.min_tags ?? 3), starts_at: corps.starts_at || this.iso(now), draw_at: corps.draw_at,
      });
      return { status: 201, json: { contest: this.vueAdmin(this.concours) } };
    }

    const m = /^\/contests\/([^/]+)(?:\/(enter|leave|live|entries|draw|draws)(?:\/([^/]+)(?:\/(confirm|reject))?)?)?$/.exec(chemin);
    if (!m) return null;
    const c = this.concours;
    if (!c || c.id !== m[1]) return erreur(404, 'not_found', 'Concours introuvable');
    const [, , action, sousId, verbe] = m;

    if (action === 'live' && methode === 'GET') {
      if (!compte) return erreur(401, 'unauthorized', 'Connexion requise');
      if (c.status === 'cancelled') return erreur(404, 'not_found', 'Concours introuvable');
      return { json: this.vueLive(compte) };
    }

    if (action === 'leave' && methode === 'POST') {
      if (!compte) return erreur(401, 'unauthorized', 'Connexion requise');
      if (c.status !== 'open' || now >= Date.parse(c.draw_at) || this.tours.length) return erreur(409, 'closed', 'Les participations sont closes.');
      const email = minuscule(compte.email);
      this.reactions.delete(email);
      const l = this.lignes.find((x) => minuscule(x.user_email) === email);
      if (l) { l.instagram = null; l.rules_accepted_at = null; }
      return { json: { server_now: this.iso(now), me: this.moi(compte), participants: this.eligibles().length, likes: this.reactions.size } };
    }

    if (action === 'enter' && methode === 'POST') {
      if (!compte) return erreur(401, 'unauthorized', 'Connexion requise');
      const pseudo = normaliserInstagram(corps.instagram);
      if (!pseudo) return erreur(400, 'bad_instagram', 'Ce pseudo Instagram n\'est pas valide.');
      if (corps.accept_rules !== true) return erreur(400, 'rules_required', 'Accepte le règlement pour participer.');
      if (compte.role !== 'user') return erreur(403, 'staff_account', 'L\'équipe du salon ne participe pas.');
      if (c.status !== 'open' || !c.post_id || now < Date.parse(c.starts_at) || now >= Date.parse(c.draw_at) || this.tours.length) {
        return erreur(409, 'closed', 'Les participations sont closes.');
      }
      const email = minuscule(compte.email);
      this.reactions.add(email);
      let l = this.lignes.find((x) => minuscule(x.user_email) === email);
      if (!l) {
        l = { id: `ligne-${email}`, user_email: email, name: compte.full_name, photo_url: compte.photo_url || null,
          ticket: Math.max(0, ...this.lignes.map((x) => x.ticket)) + 1, created_at: this.iso(now), excluded_at: null, excluded_reason: null };
        this.lignes.push(l);
      }
      l.instagram = pseudo;
      l.rules_accepted_at = l.rules_accepted_at || this.iso(now);
      return { json: { server_now: this.iso(now), me: this.moi(compte), participants: this.eligibles().length, likes: this.reactions.size } };
    }

    if (!compte) return erreur(401, 'unauthorized', 'Connexion requise');
    if (!admin) return erreur(403, 'forbidden', 'Accès réservé aux administrateurs');

    if (!action && methode === 'PATCH') {
      if (c.status === 'done') return erreur(409, 'done', 'Le tirage est déjà fait.');
      if (corps.draw_at && corps.draw_at !== c.draw_at && (c.notified_at || now >= Date.parse(c.draw_at) - 5 * 60000)) {
        return erreur(409, 'too_late', 'La notification est déjà partie : l\'heure ne change plus.');
      }
      for (const k of ['title', 'prize', 'poster_url', 'post_id', 'instagram_post_url', 'min_tags', 'starts_at', 'draw_at', 'status']) {
        if (corps[k] !== undefined) c[k] = corps[k];
      }
      if (corps.instagram_handle !== undefined) c.instagram_handle = normaliserInstagram(corps.instagram_handle) || c.instagram_handle;
      if (corps.auto_post !== undefined) c.auto_post = corps.auto_post === true;
      return { json: { contest: this.vueAdmin(c) } };
    }
    if (action === 'entries' && methode === 'GET' && !sousId) {
      const elig = new Set(this.eligibles().map((l) => l.id));
      const entries = [...this.lignes].sort((a, b) => a.ticket - b.ticket).map((l) => ({
        id: l.id, ticket: l.ticket, name: l.name, email: l.user_email, instagram: l.instagram,
        instagram_url: l.instagram ? `https://www.instagram.com/${l.instagram}` : null,
        liked: this.reactions.has(minuscule(l.user_email)), eligible: elig.has(l.id), excluded: !!l.excluded_at,
        excluded_reason: l.excluded_reason, drawn_round: (this.tours.find((t) => t.entry_id === l.id) || {}).round || null,
        created_at: l.created_at,
      }));
      return { json: { server_now: this.iso(now), total: entries.length, eligible: elig.size, entries } };
    }
    if (action === 'entries' && methode === 'PATCH' && sousId) {
      const l = this.lignes.find((x) => x.id === sousId);
      if (!l) return erreur(404, 'not_found', 'Participation introuvable');
      const t = this.tourEnCours();
      if (t && t.status === 'checking' && t.entry_id === l.id) return erreur(409, 'in_check', 'Cette participation est en cours de vérification.');
      l.excluded_at = corps.excluded ? this.iso(now) : null;
      l.excluded_reason = corps.excluded ? (corps.reason || null) : null;
      return { json: { entry: { id: l.id, ticket: l.ticket, excluded: !!l.excluded_at, excluded_reason: l.excluded_reason } } };
    }
    if (action === 'draw' && methode === 'POST') {
      if (c.status !== 'open') return erreur(409, 'done', 'Le tirage est déjà fait.');
      const t = this.tourEnCours();
      if (t && t.status === 'checking') return erreur(409, 'in_check', 'Un tirage attend sa vérification.');
      if (now < Date.parse(c.draw_at)) return erreur(409, 'too_early', 'Trop tôt : le tirage se lance à l\'heure annoncée.');
      if (!this.eligibles().length) return erreur(409, 'no_entries', 'Aucune participation valable.');
      this.tirer();
      return { json: this.vueLive(null) };
    }
    if (action === 'draws' && sousId) {
      const t = this.tours.find((x) => x.id === sousId);
      if (!t) return erreur(404, 'not_found', 'Tirage introuvable');
      if (t.status !== 'checking') return erreur(409, 'decided', 'Ce tirage est déjà tranché.');
      if (!verbe && methode === 'PATCH') {
        // `null` = case décochée (« pas encore vérifié »), comme le vrai serveur
        if (typeof corps.check_follow === 'boolean' || corps.check_follow === null) t.check_follow = corps.check_follow;
        if (typeof corps.check_tags === 'boolean' || corps.check_tags === null) t.check_tags = corps.check_tags;
        return { json: this.vueLive(null) };
      }
      if (verbe === 'confirm' && methode === 'POST') {
        if (t.check_follow !== true || (Number(c.min_tags) > 0 && t.check_tags !== true)) {
          return erreur(400, 'checks_required', 'Cochez l\'abonnement et les identifications avant de confirmer.');
        }
        this.confirmer();
        return { json: this.vueLive(null) };
      }
      if (verbe === 'reject' && methode === 'POST') {
        this.retirer(corps.reason || null);
        return { json: this.vueLive(null) };
      }
    }
    return null;
  }
}
