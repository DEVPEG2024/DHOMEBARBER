// Liste d'attente par barber (docs/fonctions/liste-attente.md) : faux serveur des routes /waitlist…,
// branché par mockApi.js (`api.attente`). Le passage qui prévient les inscrits reste au vrai serveur :
// un test ouvre directement le lien de la notification.
import { cleDuJourParis } from './temps.js';

const EQUIPE = ['admin', 'barber'];

export class FauxAttente {
  constructor(serveur) {
    this.serveur = serveur;
    /** Inscriptions actives : forme `Entry` du contrat, plus `email`. */
    this.lignes = [];
    /** Inscriptions terminées (`status`, `ended_at`), lues par l'admin seulement. */
    this.terminees = [];
    this.suite = 0;
  }

  vueAdmin(ligne) {
    const { email, client_name: nom = null, client_phone: tel = null, status = 'active', ended_at: fin = null, ...entree } = ligne;
    const service_names = entree.service_ids.map((id) => this.serveur.tables.Service.find((s) => String(s.id) === String(id))?.name).filter(Boolean);
    return { ...entree, status, ended_at: fin, client_name: nom, client_phone: tel, client_email: email, service_names };
  }

  vue({ email: _email, ...entree }) { return entree; }

  traiter(req) {
    const { methode, chemin, compte, corps } = req;
    if (this.serveur.donnees.parametresPublics.features.waitlist !== true) return { status: 404, json: { error: 'Indisponible', code: 'disabled' } };
    if (!compte) return { status: 401, json: { error: 'Non authentifié' } };
    if (methode === 'GET' && chemin === '/waitlist/admin') {
      if (compte.role !== 'admin') return { status: 403, json: { error: "Réservé à l'administrateur" } };
      return { json: { active: this.lignes.map((l) => this.vueAdmin(l)), ended: this.terminees.map((l) => this.vueAdmin(l)) } };
    }
    const miennes = () => this.lignes.filter((l) => l.email === compte.email);
    if (methode === 'GET' && chemin === '/waitlist/mine') return { json: { entries: miennes().map(this.vue) } };
    if (methode === 'POST' && chemin === '/waitlist') {
      if (EQUIPE.includes(compte.role)) return { status: 403, json: { error: "Les comptes de l'équipe ne s'inscrivent pas.", code: 'staff_account' } };
      const { employee_id: barber, service_ids: ids, from_date: du, until_date: au } = corps || {};
      const fiche = this.serveur.tables.Employee.find((e) => String(e.id) === String(barber));
      const prestations = (Array.isArray(ids) ? ids : []).map((id) => this.serveur.tables.Service.find((s) => String(s.id) === String(id)));
      if (!fiche || !prestations.length || prestations.some((p) => !p) || !(du >= cleDuJourParis(this.serveur.maintenant())) || !(au >= du)) {
        return { status: 400, json: { error: 'Inscription impossible.', code: 'invalid' } };
      }
      const deja = miennes().find((l) => l.employee_id === barber && l.from_date === du && l.until_date === au && l.service_ids.join() === ids.join());
      if (deja) return { json: { entry: this.vue(deja), duplicate: true } };
      if (miennes().length >= 5) return { status: 409, json: { error: "Vous avez déjà 5 listes d'attente en cours.", code: 'waitlist_limit' } };
      this.suite += 1;
      const ligne = {
        id: `att-${this.suite}`, email: compte.email, employee_id: barber, employee_name: fiche.name, service_ids: ids,
        duration: prestations.reduce((n, p) => n + p.duration, 0), from_date: du, until_date: au,
        created_at: this.serveur.maintenant().toISOString(), last_slot: null,
      };
      this.lignes.unshift(ligne);
      return { status: 201, json: { entry: this.vue(ligne) } };
    }
    const m = /^\/waitlist\/([^/]+)$/.exec(chemin);
    if (methode === 'DELETE' && m) {
      if (!miennes().some((l) => l.id === m[1])) return { status: 404, json: { error: 'Inscription introuvable' } };
      this.lignes = this.lignes.filter((l) => l.id !== m[1]);
      return { json: { ok: true } };
    }
    return null;
  }
}
