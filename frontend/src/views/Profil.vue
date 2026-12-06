<template>
  <div class="profil-container">
    <transition name="fade">
      <div v-if="toast.show" :class="['toast-notification', toast.type]">
        {{ toast.message }}
      </div>
    </transition>

    <div class="profil-header">
      <h1>{{ t('profil.title') }}</h1>
      <p>{{ t('profil.subtitle') }}</p>
    </div>

    <!-- ========================================== -->
    <!-- CAS 1 : UTILISATEUR NON CONNECTÉ           -->
    <!-- ========================================== -->
    <div v-if="!isLoggedIn" class="auth-wrapper">
      <div class="auth-card">
        
        <!-- A. ÉCRAN DE VÉRIFICATION DU CODE PAR EMAIL -->
        <div v-if="showVerificationForm" class="verification-box">
          <h2>{{ t('profil.verify_title') }}</h2>
          <p class="verify-text">
            {{ t('profil.verify_desc') }}<br />
            <strong>{{ registeredEmail }}</strong>
          </p>

          <div v-if="errorMessage" class="error-banner">
            {{ errorMessage }}
          </div>

          <form @submit.prevent="verifyCode" class="auth-form">
            <div class="form-group">
              <input
                type="text"
                v-model="verificationCode"
                placeholder="123456"
                maxlength="6"
                class="code-input"
                required
              />
            </div>

            <button type="submit" class="btn-primary" :disabled="isLoading">
              {{ isLoading ? t('common.loading') : t('profil.validate_btn') }}
            </button>
          </form>

          <div class="verify-actions">
            <button @click="resendCode" class="btn-link" type="button">
              {{ t('profil.resend') }}
            </button>
            <button @click="showVerificationForm = false" class="btn-link secondary" type="button">
              {{ t('profil.back_register') }}
            </button>
          </div>
        </div>

        <!-- B. ÉCRAN CONNEXION / INSCRIPTION -->
        <div v-else>
          <div class="auth-tabs">
            <button
              type="button"
              :class="['tab-btn', { active: showLoginForm }]"
              @click="switchTab(true)"
            >
              {{ t('profil.login_tab') }}
            </button>
            <button
              type="button"
              :class="['tab-btn', { active: !showLoginForm }]"
              @click="switchTab(false)"
            >
              {{ t('profil.register_tab') }}
            </button>
          </div>

          <div v-if="errorMessage" class="error-banner">
            {{ errorMessage }}
          </div>

          <!-- FORMULAIRE DE CONNEXION -->
          <form v-if="showLoginForm" @submit.prevent="login" class="auth-form">
            <div class="form-group">
              <label>{{ t('profil.email') }}</label>
              <div class="input-wrapper">
                <input
                  type="email"
                  v-model="loginForm.email"
                  placeholder="votre@email.com"
                  required
                />
              </div>
            </div>

            <div class="form-group">
              <div class="label-row">
                <label>{{ t('profil.password') }}</label>
                <button
                  type="button"
                  @click="openForgotModal"
                  class="forgot-link"
                >
                  {{ locale === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?' }}
                </button>
              </div>
              <div class="input-wrapper">
                <input
                  type="password"
                  v-model="loginForm.password"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <button type="submit" class="btn-primary" :disabled="isLoading">
              {{ isLoading ? t('profil.connecting') : t('profil.connect_btn') }}
            </button>
          </form>

          <!-- FORMULAIRE D'INSCRIPTION -->
          <form v-else @submit.prevent="register" class="auth-form">
            <div class="form-group">
              <label>{{ t('profil.username') }}</label>
              <div class="input-wrapper">
                <input
                  type="text"
                  v-model="registerForm.username"
                  :placeholder="t('profil.username')"
                  minlength="3"
                  maxlength="25"
                  required
                />
              </div>
              <small class="input-hint">
                {{ locale === 'fr' ? '3 à 25 caractères (lettres, chiffres, espace, -, _, .)' : '3 to 25 characters (letters, numbers, space, -, _, .)' }}
              </small>
            </div>

            <div class="form-group">
              <label>{{ t('profil.email') }}</label>
              <div class="input-wrapper">
                <input
                  type="email"
                  v-model="registerForm.email"
                  placeholder="votre@email.com"
                  required
                />
              </div>
            </div>

            <div class="form-group">
              <label>{{ t('profil.password') }}</label>
              <div class="input-wrapper">
                <input
                  type="password"
                  v-model="registerForm.password"
                  placeholder="••••••••"
                  minlength="8"
                  maxlength="72"
                  required
                />
              </div>
              <small class="input-hint">
                {{ locale === 'fr' ? '8 caractères minimum, au moins 1 majuscule et 1 chiffre' : 'At least 8 characters, 1 uppercase letter and 1 number' }}
              </small>
            </div>

            <button type="submit" class="btn-primary" :disabled="isLoading">
              {{ isLoading ? t('profil.creating') : t('profil.create_btn') }}
            </button>
          </form>

          <!-- SÉPARATEUR GOOGLE -->
          <div class="divider">
            <span>{{ t('profil.or_continue') }}</span>
          </div>

          <div class="google-btn-container">
            <GoogleLogin :callback="handleGoogleLogin" />
          </div>
        </div>

      </div>
    </div>

    <!-- ========================================== -->
    <!-- CAS 2 : UTILISATEUR CONNECTÉ               -->
    <!-- ========================================== -->
    <div v-else class="profile-connected">
      <div class="profile-card">
        <div class="profile-top">
          <img :src="user.avatar" alt="Avatar" class="profile-avatar" />
          <div class="profile-meta">
            <h2>{{ user.name }}</h2>
            <p class="profile-email">{{ user.email }}</p>
            <span class="member-badge">
              {{ t('profil.member_since', { date: user.joinDate }) }}
            </span>
          </div>
        </div>

        <hr class="profile-divider" />

        <form @submit.prevent="updateProfile" class="profile-edit-form">
          <h3>{{ t('profil.personal_info') }}</h3>

          <div class="form-group">
            <label>{{ t('profil.username') }}</label>
            <div class="input-wrapper">
              <input
                type="text"
                v-model="user.name"
                minlength="3"
                maxlength="25"
                required
              />
            </div>
            <small class="input-hint">
              {{ locale === 'fr' ? '3 à 25 caractères (lettres, chiffres, espace, -, _, .)' : '3 to 25 characters (letters, numbers, space, -, _, .)' }}
            </small>
          </div>

          <div class="form-group">
            <label>{{ t('profil.email') }}</label>
            <div class="input-wrapper">
              <input
                type="email"
                v-model="user.email"
                :disabled="emailChangePending"
                required
              />
            </div>
            <small class="input-hint">
              {{ locale === 'fr'
                ? 'Une nouvelle adresse devra être confirmée par un code envoyé dessus.'
                : 'A new address must be confirmed with a code sent to it.' }}
            </small>
          </div>

          <div v-if="emailChangePending" class="form-group">
            <label>{{ locale === 'fr' ? 'Code reçu sur la nouvelle adresse' : 'Code sent to the new address' }}</label>
            <div class="input-wrapper">
              <input
                type="text"
                v-model="emailChangeCode"
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength="6"
                placeholder="123456"
              />
            </div>
            <div class="profile-actions">
              <button type="button" class="btn-save" :disabled="isLoading || emailChangeCode.trim().length !== 6" @click="confirmEmailChange">
                {{ locale === 'fr' ? 'Confirmer l\'adresse' : 'Confirm address' }}
              </button>
              <button type="button" class="btn-logout" @click="cancelEmailChange">
                {{ locale === 'fr' ? 'Annuler' : 'Cancel' }}
              </button>
            </div>
          </div>

          <div class="profile-actions">
            <button type="submit" class="btn-save" :disabled="isLoading || emailChangePending">
              {{ t('common.save') }}
            </button>
            <button type="button" @click="logout" class="btn-logout">
              {{ t('profil.logout') }}
            </button>
          </div>
        </form>

        <hr class="profile-divider" />

        <section class="danger-zone">
          <h3>{{ locale === 'fr' ? 'Supprimer mon compte' : 'Delete my account' }}</h3>
          <p class="input-hint">
            {{ locale === 'fr'
              ? 'Ton compte, tes scores et tes retours seront effacés définitivement. Impossible de revenir en arrière.'
              : 'Your account, scores and feedback will be permanently erased. This cannot be undone.' }}
          </p>
          <button v-if="!showDeleteConfirm" type="button" class="btn-logout" @click="showDeleteConfirm = true">
            {{ locale === 'fr' ? 'Supprimer mon compte' : 'Delete my account' }}
          </button>
          <div v-else class="form-group">
            <label>
              {{ locale === 'fr' ? 'Pour confirmer, écris ton pseudo :' : 'To confirm, type your username:' }}
              <strong>{{ user.username }}</strong>
            </label>
            <div class="input-wrapper">
              <input type="text" v-model="deleteConfirmText" autocomplete="off" />
            </div>
            <div class="profile-actions">
              <button
                type="button"
                class="btn-logout"
                :disabled="isLoading || deleteConfirmText.trim() !== user.username"
                @click="deleteAccount"
              >
                {{ locale === 'fr' ? 'Supprimer définitivement' : 'Delete permanently' }}
              </button>
              <button type="button" class="btn-save" @click="showDeleteConfirm = false; deleteConfirmText = ''">
                {{ locale === 'fr' ? 'Annuler' : 'Cancel' }}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- ========================================== -->
    <!-- MODALE : MOT DE PASSE OUBLIÉ               -->
    <!-- ========================================== -->
    <transition name="fade">
      <div
        v-if="showForgotModal"
        class="modal-overlay"
        @click.self="closeForgotModal"
      >
        <div class="modal-card">
          <div class="modal-header">
            <h3>
              🔒 {{ locale === 'fr' ? 'Mot de passe oublié' : 'Reset Password' }}
            </h3>
            <button
              type="button"
              class="modal-close-btn"
              @click="closeForgotModal"
              aria-label="Fermer"
            >
              ✕
            </button>
          </div>

          <div v-if="forgotError" class="error-banner">
            {{ forgotError }}
          </div>

          <!-- ÉTAPE 1 : SAISIR L'ADRESSE EMAIL -->
          <form v-if="forgotStep === 1" @submit.prevent="requestPasswordReset" class="auth-form">
            <p class="modal-desc">
              {{ locale === 'fr'
                ? 'Entrez l\'adresse e-mail associée à votre compte pour recevoir un code de sécurité à 6 chiffres.'
                : 'Enter the email address associated with your account to receive a 6-digit security code.' }}
            </p>

            <div class="form-group">
              <label>{{ t('profil.email') }}</label>
              <div class="input-wrapper">
                <input
                  type="email"
                  v-model="forgotEmail"
                  placeholder="votre@email.com"
                  required
                />
              </div>
            </div>

            <button type="submit" class="btn-primary" :disabled="isLoading">
              {{ isLoading
                ? t('common.loading')
                : (locale === 'fr' ? 'Envoyer le code par e-mail' : 'Send code by email') }}
            </button>
          </form>

          <!-- ÉTAPE 2 : SAISIR LE CODE À 6 CHIFFRES + NOUVEAU MOT DE PASSE -->
          <form v-else @submit.prevent="confirmPasswordReset" class="auth-form">
            <p class="modal-desc">
              {{ locale === 'fr' ? 'Un code à 6 chiffres a été envoyé à :' : 'A 6-digit code was sent to:' }}
              <strong>{{ forgotEmail }}</strong>
            </p>

            <div class="form-group">
              <label>{{ locale === 'fr' ? 'Code de sécurité (6 chiffres)' : 'Security Code (6 digits)' }}</label>
              <input
                type="text"
                v-model="forgotCode"
                placeholder="123456"
                maxlength="6"
                class="code-input"
                required
              />
            </div>

            <div class="form-group">
              <label>{{ locale === 'fr' ? 'Nouveau mot de passe' : 'New Password' }}</label>
              <div class="input-wrapper">
                <input
                  type="password"
                  v-model="forgotNewPassword"
                  placeholder="••••••••"
                  minlength="8"
                  maxlength="72"
                  required
                />
              </div>
              <small class="input-hint">
                {{ locale === 'fr'
                  ? '8 caractères minimum, au moins 1 majuscule et 1 chiffre'
                  : 'At least 8 characters, 1 uppercase letter and 1 number' }}
              </small>
            </div>

            <button type="submit" class="btn-primary" :disabled="isLoading">
              {{ isLoading
                ? t('common.loading')
                : (locale === 'fr' ? 'Valider mon nouveau mot de passe' : 'Save new password') }}
            </button>

            <div class="verify-actions">
              <button
                type="button"
                class="btn-link secondary"
                @click="forgotStep = 1; forgotError = ''"
              >
                ← {{ locale === 'fr' ? 'Modifier l\'adresse e-mail' : 'Change email address' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { api } from '../lib/api';
import { session, setSession, updateSessionUser, clearSession } from '../lib/session';
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { GoogleLogin } from 'vue3-google-login';
import { useI18n } from 'vue-i18n';

const { t, locale } = useI18n();


const isLoggedIn = ref(false);
const showLoginForm = ref(true);
const errorMessage = ref('');
const isLoading = ref(false);

const showVerificationForm = ref(false);
const verificationCode = ref('');
const registeredEmail = ref('');

// État de la modale "Mot de passe oublié"
const showForgotModal = ref(false);
const forgotStep = ref(1);
const forgotEmail = ref('');
const forgotCode = ref('');
const forgotNewPassword = ref('');
const forgotError = ref('');

const user = ref({ id: null, name: '', username: '', email: '', joinDate: '', avatar: '' });
const loginForm = ref({ email: '', password: '' });
const registerForm = ref({ username: '', email: '', password: '' });

const toast = ref({ show: false, message: '', type: 'success' });
const showToast = (message, type = 'success') => {
  toast.value = { show: true, message, type };
  setTimeout(() => { toast.value.show = false; }, 3500);
};

const switchTab = (isLogin) => {
  showLoginForm.value = isLogin;
  errorMessage.value = '';
};

const route = useRoute();
const router = useRouter();

// Champs de l'espace connecté
const originalEmail = ref('');
const emailChangePending = ref(false);
const emailChangeCode = ref('');
const showDeleteConfirm = ref(false);
const deleteConfirmText = ref('');

const avatarFor = (name) =>
  `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=E0F2FE&color=2563EB&size=128`;

const formatJoinDate = (createdAt) => {
  const parsed = createdAt ? new Date(createdAt) : new Date();
  return (isNaN(parsed) ? new Date() : parsed).toLocaleDateString('fr-FR');
};

// Remplit le formulaire depuis le profil renvoyé par le serveur.
const fillUser = (u) => {
  const cleanName = u.username || 'Explorateur';
  user.value = {
    id: u.id,
    name: cleanName,
    username: cleanName,
    email: u.email,
    isAdmin: Boolean(u.isAdmin),
    createdAt: u.createdAt,
    joinDate: formatJoinDate(u.createdAt),
    avatar: avatarFor(cleanName)
  };
  originalEmail.value = u.email;
  isLoggedIn.value = true;
};

onMounted(() => {
  if (session.user) fillUser(session.user);
});

const checkCredentials = (username, password = null) => {
  const cleanUsername = (username || '').trim();
  
  if (cleanUsername.length < 3 || cleanUsername.length > 25) {
    return "L'identifiant doit contenir entre 3 et 25 caractères.";
  }
  if (/ {2,}/.test(cleanUsername)) {
    return "L'identifiant ne peut pas contenir plusieurs espaces à la suite.";
  }
  // Vérification sans caractère '$' susceptible d'être échappé :
  if (/[^a-zA-Z0-9À-ÿ_.\- ]/.test(cleanUsername)) {
    return "Caractères autorisés pour l'identifiant : lettres, chiffres, espace, -, _ et .";
  }

  if (password !== null) {
    if (password.length < 8 || password.length > 72) {
      return "Le mot de passe doit contenir entre 8 et 72 caractères.";
    }
    if (!/[A-Z]/.test(password) || !/\d/.test(password)) {
      return "Le mot de passe doit contenir au moins une majuscule et un chiffre.";
    }
  }
  return null;
};

const apiCall = (endpoint, payload, method = 'POST') => api(endpoint, { method, body: payload });

const handleGoogleLogin = async (response) => {
  errorMessage.value = '';
  isLoading.value = true;
  try {
    const data = await apiCall('/api/google-login', { credential: response.credential });
    connectUser(data.token, data.user);
    showToast(t('profil.welcome_back'), 'success');
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    isLoading.value = false;
  }
};

const register = async () => {
  errorMessage.value = '';
  registerForm.value.username = registerForm.value.username.trim();

  const validationError = checkCredentials(registerForm.value.username, registerForm.value.password);
  if (validationError) {
    errorMessage.value = validationError;
    return;
  }

  isLoading.value = true;
  try {
    await apiCall('/api/register', registerForm.value);
    registeredEmail.value = registerForm.value.email;
    showVerificationForm.value = true;
    showToast(t('profil.code_sent'), 'success');
    registerForm.value.password = '';
  } catch (error) {
    errorMessage.value = error.message;
    // Compte créé mais e-mail non parti : on laisse redemander un code.
    if (error.status === 502 && error.data?.email) {
      registeredEmail.value = error.data.email;
      showVerificationForm.value = true;
    }
  } finally {
    isLoading.value = false;
  }
};

const verifyCode = async () => {
  errorMessage.value = '';
  isLoading.value = true;
  try {
    const data = await apiCall('/api/verify-code', {
      email: registeredEmail.value,
      code: verificationCode.value.trim()
    });
    showVerificationForm.value = false;
    verificationCode.value = '';
    connectUser(data.token, data.user);
    showToast(t('common.success'), 'success');
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    isLoading.value = false;
  }
};

const resendCode = async () => {
  errorMessage.value = '';
  try {
    await apiCall('/api/resend-code', { email: registeredEmail.value });
    showToast(t('profil.new_code_sent'), 'success');
  } catch (error) {
    errorMessage.value = error.message;
  }
};

const login = async () => {
  errorMessage.value = '';
  isLoading.value = true;
  try {
    const data = await apiCall('/api/login', loginForm.value);
    connectUser(data.token, data.user);
    showToast(t('profil.welcome_back'), 'success');
  } catch (error) {
    errorMessage.value = error.message;
    // Compte pas encore vérifié : on rouvre directement l'écran du code.
    if (error.data?.needsVerification) {
      registeredEmail.value = loginForm.value.email.trim();
      showVerificationForm.value = true;
    }
  } finally {
    isLoading.value = false;
  }
};

const openForgotModal = () => {
  forgotError.value = '';
  forgotStep.value = 1;
  forgotEmail.value = loginForm.value.email || '';
  forgotCode.value = '';
  forgotNewPassword.value = '';
  showForgotModal.value = true;
};

const closeForgotModal = () => {
  showForgotModal.value = false;
  forgotError.value = '';
};

const requestPasswordReset = async () => {
  forgotError.value = '';
  isLoading.value = true;
  try {
    await apiCall('/api/forgot-password', { email: forgotEmail.value.trim() });
    forgotStep.value = 2;
    showToast(
      locale.value === 'fr' ? 'Code envoyé par e-mail !' : 'Code sent by email!',
      'success'
    );
  } catch (err) {
    forgotError.value = err.message;
  } finally {
    isLoading.value = false;
  }
};

const confirmPasswordReset = async () => {
  forgotError.value = '';
  const pwdError = checkCredentials('UtilisateurValide', forgotNewPassword.value);
  if (pwdError) {
    forgotError.value = pwdError;
    return;
  }

  isLoading.value = true;
  try {
    await apiCall('/api/reset-password', {
      email: forgotEmail.value.trim(),
      code: forgotCode.value.trim(),
      newPassword: forgotNewPassword.value
    });
    showToast(
      locale.value === 'fr'
        ? 'Mot de passe mis à jour ! Vous pouvez vous connecter.'
        : 'Password updated! You can now log in.',
      'success'
    );
    closeForgotModal();
    loginForm.value.email = forgotEmail.value.trim();
    loginForm.value.password = '';
  } catch (err) {
    forgotError.value = err.message;
  } finally {
    isLoading.value = false;
  }
};

const updateProfile = async () => {
  user.value.name = user.value.name.trim();
  const validationError = checkCredentials(user.value.name);
  if (validationError) {
    showToast(validationError, 'error');
    return;
  }

  // Lu avant fillUser(), qui remet le champ à l'adresse actuelle.
  const newEmail = (user.value.email || '').trim();

  isLoading.value = true;
  try {
    const data = await apiCall('/api/me', { username: user.value.name }, 'PUT');
    updateSessionUser(data.user);
    fillUser(session.user);

    // Une nouvelle adresse doit d'abord être confirmée par un code.
    if (newEmail && newEmail.toLowerCase() !== originalEmail.value.toLowerCase()) {
      await apiCall('/api/me/email', { newEmail });
      user.value.email = newEmail;
      emailChangePending.value = true;
      showToast(
        locale.value === 'fr' ? 'Code envoyé à ta nouvelle adresse.' : 'Code sent to your new address.',
        'success'
      );
    } else {
      showToast(t('common.success'), 'success');
    }
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    isLoading.value = false;
  }
};

const confirmEmailChange = async () => {
  isLoading.value = true;
  try {
    const data = await apiCall('/api/me/email/confirm', { code: emailChangeCode.value.trim() });
    updateSessionUser(data.user);
    fillUser(session.user);
    emailChangePending.value = false;
    emailChangeCode.value = '';
    showToast(locale.value === 'fr' ? 'Adresse e-mail mise à jour.' : 'Email address updated.', 'success');
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    isLoading.value = false;
  }
};

const cancelEmailChange = () => {
  emailChangePending.value = false;
  emailChangeCode.value = '';
  user.value.email = originalEmail.value;
};

const deleteAccount = async () => {
  isLoading.value = true;
  try {
    await apiCall('/api/me', undefined, 'DELETE');
    showDeleteConfirm.value = false;
    deleteConfirmText.value = '';
    logout();
    showToast(
      locale.value === 'fr' ? 'Ton compte a été supprimé.' : 'Your account has been deleted.',
      'success'
    );
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    isLoading.value = false;
  }
};

const connectUser = (token, userData) => {
  setSession(token, userData);
  fillUser(userData);
  // Retour à la page demandée avant la connexion (ex. /quiz).
  const redirect = route.query.redirect;
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    router.push(redirect);
  }
};

const logout = () => {
  isLoggedIn.value = false;
  loginForm.value = { email: '', password: '' };
  user.value = { id: null, name: '', username: '', email: '', joinDate: '', avatar: '' };
  originalEmail.value = '';
  emailChangePending.value = false;
  clearSession();
};
</script>

<style scoped>
.profil-container {
  max-width: 820px;
  margin: 0 auto;
}

.profil-header {
  margin-bottom: 2.2rem;
}

.profil-header h1 {
  font-size: 2.2rem;
  font-weight: 800;
  color: var(--text-main);
  margin-bottom: 0.35rem;
}

.profil-header p {
  color: var(--text-muted);
  font-size: 1.05rem;
}

.auth-wrapper {
  display: flex;
  justify-content: center;
  margin-top: 1rem;
}

.auth-card {
  background: var(--card-bg);
  border-radius: 22px;
  padding: 2.5rem;
  width: 100%;
  max-width: 450px;
  box-shadow: var(--shadow-lg);
  border: 1px solid var(--border-color);
}

.auth-tabs {
  display: flex;
  background: var(--input-bg);
  padding: 0.35rem;
  border-radius: 12px;
  margin-bottom: 1.6rem;
  border: 1px solid var(--border-color);
}

.tab-btn {
  flex: 1;
  padding: 0.65rem;
  border: none;
  background: transparent;
  border-radius: 9px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.2s ease;
}

.tab-btn.active {
  background: var(--card-bg);
  color: #2563eb;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.error-banner {
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
  border: 1px solid rgba(239, 68, 68, 0.3);
  padding: 0.85rem 1rem;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 600;
  text-align: center;
  margin-bottom: 1.25rem;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.form-group label {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-main);
}

.forgot-link {
  background: none;
  border: none;
  color: #2563eb;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}

.forgot-link:hover {
  text-decoration: underline;
}

.input-wrapper input {
  width: 100%;
  padding: 0.85rem 1rem;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  font-size: 0.95rem;
  background: var(--input-bg);
  color: var(--text-main);
  transition: all 0.2s;
}

.input-wrapper input:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
}

.input-hint {
  font-size: 0.78rem;
  color: var(--text-muted);
  margin-top: 0.1rem;
}

.btn-primary {
  margin-top: 0.5rem;
  padding: 0.9rem;
  background: #2563eb;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s, transform 0.2s;
}

.btn-primary:hover:not(:disabled) {
  background: #1d4ed8;
  transform: translateY(-1px);
}

.btn-primary:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.divider {
  display: flex;
  align-items: center;
  text-align: center;
  margin: 1.6rem 0 1.25rem;
  color: var(--text-muted);
  font-size: 0.85rem;
}

.divider::before,
.divider::after {
  content: '';
  flex: 1;
  border-bottom: 1px solid var(--border-color);
}

.divider span {
  padding: 0 0.75rem;
}

.google-btn-container {
  display: flex;
  justify-content: center;
}

.verification-box {
  text-align: center;
}

.verification-box h2 {
  margin-bottom: 0.6rem;
  color: var(--text-main);
}

.verify-text {
  color: var(--text-muted);
  font-size: 0.94rem;
  margin-bottom: 1.5rem;
  line-height: 1.5;
}

.code-input {
  width: 100%;
  padding: 0.85rem;
  font-size: 1.5rem;
  letter-spacing: 8px;
  text-align: center;
  font-weight: 700;
  border: 2px solid var(--border-color);
  background: var(--input-bg);
  color: var(--text-main);
  border-radius: 10px;
}

.verify-actions {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 1.25rem;
}

.btn-link {
  background: none;
  border: none;
  color: #2563eb;
  font-weight: 600;
  cursor: pointer;
  font-size: 0.9rem;
}

.btn-link.secondary {
  color: var(--text-muted);
}

.profile-card {
  background: var(--card-bg);
  border-radius: 22px;
  padding: 2.5rem;
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--border-color);
}

.profile-top {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}

.profile-avatar {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  object-fit: cover;
  border: 3px solid rgba(37, 99, 235, 0.25);
}

.profile-meta h2 {
  font-size: 1.55rem;
  color: var(--text-main);
  margin: 0 0 0.25rem 0;
}

.profile-email {
  color: var(--text-muted);
  margin: 0 0 0.65rem 0;
}

.member-badge {
  display: inline-block;
  background: rgba(37, 99, 235, 0.12);
  color: #3b82f6;
  font-size: 0.82rem;
  font-weight: 600;
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
}

.profile-divider {
  border: none;
  border-top: 1px solid var(--border-color);
  margin: 1.8rem 0;
}

.profile-edit-form h3 {
  margin-bottom: 1.2rem;
  color: var(--text-main);
  font-size: 1.2rem;
}

.profile-actions {
  display: flex;
  gap: 1rem;
  margin-top: 1.8rem;
}

.btn-save {
  flex: 1;
  padding: 0.9rem;
  background: #2563eb;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  font-weight: 600;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background 0.2s;
}

.btn-save:hover {
  background: #1d4ed8;
}

.btn-logout {
  padding: 0.9rem 1.5rem;
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
  border: 1px solid rgba(239, 68, 68, 0.25);
  border-radius: 10px;
  font-weight: 600;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background 0.2s;
}

.btn-logout:hover {
  background: rgba(239, 68, 68, 0.22);
}

.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: rgba(15, 23, 42, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.modal-card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: 22px;
  padding: 2rem;
  width: 100%;
  max-width: 440px;
  box-shadow: var(--shadow-lg);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1rem;
}

.modal-header h3 {
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--text-main);
  margin: 0;
}

.modal-close-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--border-color);
  background: var(--input-bg);
  color: var(--text-muted);
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-close-btn:hover {
  color: #ef4444;
  border-color: #ef4444;
}

.modal-desc {
  color: var(--text-muted);
  font-size: 0.9rem;
  line-height: 1.5;
  margin-bottom: 0.5rem;
}

.toast-notification {
  position: fixed;
  bottom: 24px;
  right: 24px;
  padding: 1rem 1.5rem;
  border-radius: 12px;
  color: white;
  font-weight: 600;
  z-index: 9999;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
}

.toast-notification.success {
  background: #10b981;
}

.toast-notification.error {
  background: #ef4444;
}

@media (max-width: 768px) {
  .profil-container {
    padding: 1rem 0.75rem;
    width: 100%;
  }

  .profile-card, .auth-card, .modal-card {
    padding: 1.5rem 1rem;
    width: 100%;
    border-radius: 16px;
  }

  .profile-top {
    flex-direction: column;
    text-align: center;
    gap: 1rem;
  }

  .profile-actions {
    flex-direction: column;
    gap: 0.75rem;
  }

  .btn-save, .btn-logout {
    width: 100%;
  }
}
</style>