// Système Raimon — connexion (Firebase Authentication, e-mail + mot de passe).
// On ne tape qu'un prénom et un code à 4 chiffres : l'adresse et le mot de passe Firebase en sont tirés
// (Firebase exige 6 caractères au moins). Une fois connecté, le téléphone le reste (jeton renouvelé tout seul).
// Famille (Michèle, Damien, Hélène) : comptes réservés, code de la famille.
// Invités (salon) : comptes créés par Damien (👤 Mon profil → Créer un joueur) ; à la connexion, prénom choisi dans la liste + mot de passe.

const AUTH = (() => {
  'use strict';
  const FAMILY = ['Michèle', 'Damien', 'Hélène'];
  const fb = firebase.initializeApp({
    apiKey: FIRESTORE.key,
    authDomain: 'systeme-raimon.firebaseapp.com',
    projectId: 'systeme-raimon',
  });
  const auth = fb.auth();
  // ?test=1 : session propre à l'onglet (pour tester une table à 4 dans un seul navigateur)
  if (/[?&]test=1\b/.test(location.search)) auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(() => {});
  const slug = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const isFamily = name => FAMILY.includes(name);
  const emailOf = name => (isFamily(name) ? '' : 'invite-') + slug(name) + '@systeme-raimon.app';
  const pwdOf = code => 'raimon-' + code;
  const FIRST_CODE = '0000';                                             // code de première connexion des invités
  // Prénom d'invité : pas celui d'un membre de la famille (même sans accent ni majuscule)
  const reserved = name => FAMILY.some(f => slug(f) === slug(name));
  // Changement de code : on revérifie l'ancien d'abord (Firebase l'exige si la connexion date un peu)
  async function changePassword(oldCode, newCode) {
    const u = auth.currentUser; if (!u) throw Object.assign(new Error('non connecté'), { code: 'auth/requires-recent-login' });
    if (newCode === undefined) { newCode = oldCode; oldCode = null; }
    if (oldCode !== null) await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, pwdOf(oldCode)));
    await u.updatePassword(pwdOf(newCode));
  }
  // Premier état connu (connecté ou non) : l'appli attend cette réponse avant de s'afficher.
  const ready = new Promise(res => { const off = auth.onAuthStateChanged(u => { off(); res(u); }); });

  async function signIn(name, code) {
    const email = emailOf(name), pwd = pwdOf(code);
    try {
      await auth.signInWithEmailAndPassword(email, pwd);
    } catch (e) {
      throw e;                                                           // plus de création de compte ici (23/11/2026)
    }
    if (auth.currentUser.displayName !== name) await auth.currentUser.updateProfile({ displayName: name }).catch(() => {});
    return auth.currentUser;
  }
  // Création d'un compte invité par Damien, sans le déconnecter : on passe par une 2e instance Firebase
  const WORDS = ['Trefle', 'Carreau', 'Coeur', 'Pique', 'Atout', 'Chelem', 'Manche', 'Impasse', 'Contre', 'Levee', 'Mort', 'Partie'];
  const randomPassword = () => { const a = new Uint32Array(2); crypto.getRandomValues(a); return WORDS[a[0] % WORDS.length] + '-' + String(1000 + (a[1] % 9000)); };
  async function createGuest(name) {
    const pwd = randomPassword();
    const sec = firebase.apps.find(a => a.name === 'creation') || firebase.initializeApp(fb.options, 'creation');
    try {
      const cred = await sec.auth().createUserWithEmailAndPassword(emailOf(name), pwdOf(pwd));
      await cred.user.updateProfile({ displayName: name }).catch(() => {});
      return { name, pwd, uid: cred.user.uid };
    } finally { await sec.auth().signOut().catch(() => {}); }
  }
  const errorText = e => ({
    'auth/invalid-credential': 'Mot de passe incorrect.',
    'auth/invalid-login-credentials': 'Mot de passe incorrect.',
    'auth/wrong-password': 'Mot de passe incorrect.',
    'auth/email-already-in-use': 'Ce prénom a déjà un compte.',
    'auth/user-not-found': 'Compte introuvable.',
    'auth/too-many-requests': 'Trop d’essais : réessaie dans quelques minutes.',
    'auth/network-request-failed': 'Pas de connexion internet.',
    'raimon/name-taken': 'Ce prénom est déjà pris (ou ton mot de passe est faux). Si ce n’est pas toi, ajoute l’initiale de ton nom, par exemple « Paul D ».',
    'auth/requires-recent-login': 'Reconnecte-toi puis recommence.',
    'auth/weak-password': 'Mot de passe trop faible.',
  }[e && e.code] || 'Connexion impossible (' + ((e && (e.code || e.message)) || 'erreur') + ').');

  // fetch vers Firestore avec le jeton de connexion (renouvelé automatiquement quand il expire).
  async function authFetch(url, opts = {}) {
    const u = auth.currentUser;
    const headers = { ...(opts.headers || {}) };
    if (u) headers.Authorization = 'Bearer ' + await u.getIdToken();
    return fetch(url, { ...opts, headers });
  }

  return {
    ready, signIn, errorText, authFetch, isFamily, FAMILY, FIRST_CODE, reserved, changePassword, createGuest, slug,
    signOut: () => auth.signOut(),
    user: () => auth.currentUser,
    name: () => (auth.currentUser && auth.currentUser.displayName) || '',
  };
})();
