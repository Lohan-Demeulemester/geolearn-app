import { createRouter, createWebHistory } from 'vue-router'
import Accueil from '../views/Accueil.vue'
import Explorer from '../views/Explorer.vue'
import Quiz from '../views/Quiz.vue'
import Scores from '../views/Scores.vue'
import Duel from '../views/Duel.vue'
import Profil from '../views/Profil.vue'
import Confidentialite from '../views/Confidentialite.vue'
import APropos from '../views/APropos.vue'
import Feedback from '../views/Feedback.vue'
import Admin from '../views/Admin.vue'
import Collection from '../views/Collection.vue';
import Leaderboard from '../views/Leaderboard.vue';
import GeoGuessr from '../views/GeoGuessr.vue';
import { session } from '../lib/session';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // --- ROUTES PUBLIQUES ---
    {
      path: '/',
      name: 'accueil',
      component: Accueil
    },
    {
      path: '/profil',
      name: 'profil',
      component: Profil
    },
    {
      path: '/confidentialite',
      name: 'confidentialite',
      component: Confidentialite
    },
    {
      path: '/a-propos',
      name: 'a-propos',
      component: APropos
    },
    {
      path: '/feedback',
      name: 'feedback',
      component: Feedback
    },

    { path: '/classement',
      name: 'Leaderboard',
      component: Leaderboard 
    },

    // --- ROUTES PROTÉGÉES ---
    {
      path: '/explorer',
      name: 'explorer',
      component: Explorer,
      meta: { requiresAuth: true }
    },
    {
      path: '/quiz',
      name: 'quiz',
      component: Quiz,
      meta: { requiresAuth: true }
    },
    {
      path: '/scores',
      name: 'scores',
      component: Scores,
      meta: { requiresAuth: true }
    },
    { path: '/collection',
      name: 'Collection',
      component: Collection,
      meta: { requiresAuth: true }
    },
  
    {
      path: '/geoguessr',
      name: 'geoguessr',
      component: GeoGuessr,
      meta: { requiresAuth: true }
    },

    {
      path: '/duel',
      name: 'Duel',
      component: Duel,
      meta: { requiresAuth: true }
    },

    // --- ROUTE ADMINISTRATEUR ---
    {
      path: '/admin',
      name: 'admin',
      component: Admin,
      meta: { requiresAuth: true, requiresAdmin: true }
    }
  ],
  scrollBehavior(to) {
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' }
    }
    return { top: 0, behavior: 'smooth' }
  }
})

// ==========================================
// LE GARDIEN DE SÉCURITÉ (ROUTE GUARD)
// ==========================================
router.beforeEach((to) => {
  const requiresAuth = to.matched.some(record => record.meta.requiresAuth)
  const requiresAdmin = to.matched.some(record => record.meta.requiresAdmin)
  const loggedIn = Boolean(session.token && session.user)

  if (requiresAuth && !loggedIn) return { path: '/profil', query: { redirect: to.fullPath } }
  // Simple confort d'affichage : l'API refuse de toute façon les non-admins.
  if (requiresAdmin && !session.user?.isAdmin) return '/'
  return true
})

export default router