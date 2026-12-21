/* ============================================================
   SwimFest — Login / Auth   login.js
   Session persisted in localStorage under 'swimfest_session'
   ============================================================ */
'use strict';

// ── Role → label + landing page ──────────────────────────────
const ROLE_CONFIG = {
  swimmer:       { label:'Swimmer / Parent',     landing:'index.html' },
  event_manager: { label:'Admin',        landing:'admin.html' },
  organizer:     { label:'Tournament Organizer', landing:'orgdashboard.html' },
  super_admin:   { label:'Super Admin',          landing:'superadmin.html' },
};

let selectedGender = 'Boy';
let accountType    = 'swimmer';  // 'swimmer' | 'organizer' (signup form)

const TOURNAMENT_YEAR = 2026;
const AGE_CATEGORIES = [
  { label:'U-10', minAge:8,  maxAge:9  },
  { label:'U-12', minAge:10, maxAge:11 },
  { label:'U-14', minAge:12, maxAge:13 },
  { label:'U-16', minAge:14, maxAge:15 },
];
function deriveCategory(dob) {
  if (!dob) return null;
  const age = TOURNAMENT_YEAR - new Date(dob).getFullYear();
  const cat = AGE_CATEGORIES.find(c => age >= c.minAge && age <= c.maxAge);
  return cat ? { label: cat.label, age } : null;
}

// ── Utilities ─────────────────────────────────────────────────
const $ = id => document.getElementById(id);

function showError(fieldId, msg) {
  const input = $(fieldId);
  const err   = $(fieldId + 'Err');
  if (input) input.classList.add('error');
  if (err)   err.textContent = msg;
}

function clearError(fieldId) {
  const input = $(fieldId);
  const err   = $(fieldId + 'Err');
  if (input) input.classList.remove('error');
  if (err)   err.textContent = '';
}

function clearAllErrors() {
  document.querySelectorAll('.login-error').forEach(e => e.textContent = '');
  document.querySelectorAll('.login-input.error').forEach(e => e.classList.remove('error'));
}

// ── Tab switching ─────────────────────────────────────────────
// Views: 'login' | 'signup' | 'forgot' (request reset link) | 'reset' (set new password)
window.switchTab = function(tab) {
  const forms = { login: 'loginForm', signup: 'signupForm', forgot: 'forgotForm', reset: 'resetForm' };
  Object.entries(forms).forEach(([key, id]) => { $(id).style.display = key === tab ? '' : 'none'; });
  $('tabLogin').classList.toggle('active', tab === 'login');
  $('tabSignup').classList.toggle('active', tab === 'signup');
  $('tabLogin').setAttribute('aria-pressed', String(tab === 'login'));
  $('tabSignup').setAttribute('aria-pressed', String(tab === 'signup'));
  // The Login / Sign Up tabs only make sense on those two views
  document.querySelector('.login-tabs').style.display = (tab === 'login' || tab === 'signup') ? '' : 'none';
  if (tab === 'forgot') {
    const typed = $('loginEmail').value.trim();
    if (typed.includes('@') && !$('forgotEmail').value) $('forgotEmail').value = typed;
    $('forgotSent').style.display = 'none';
  }
  clearAllErrors();
};

// ── Forgot password: email a reset link ───────────────────────
window.handleForgot = async function(e) {
  e.preventDefault();
  clearAllErrors();
  const email = $('forgotEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showError('forgotEmail', 'Enter the email you signed up with.'); return; }
  if (!window.sb) { showError('forgotEmail', 'Could not reach the server — refresh the page.'); return; }

  const btn = e.target.querySelector('.login-submit-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Sending…';
  btn.disabled = true;

  // The link brings the user back to this page in "reset" mode
  const redirectTo = `${window.location.origin}${window.location.pathname}?mode=reset`;
  const { error } = await window.sb.auth.resetPasswordForEmail(email, { redirectTo });

  btn.innerHTML = orig; btn.disabled = false;
  if (error) { showError('forgotEmail', error.message || 'Could not send the reset link. Try again.'); return; }

  // Same message whether or not the account exists, so emails can't be probed
  $('forgotSentText').textContent = `If an account exists for ${email}, a reset link is on its way. Check your inbox and spam folder.`;
  $('forgotSent').style.display = '';
};

// ── Reset password: opened from the emailed link ──────────────
function isRecoveryLink() {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'reset' || /type=recovery/.test(window.location.hash);
}

// The emailed link can also come back with an error (expired / already used)
function recoveryLinkError() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const msg = hash.get('error_description') || query.get('error_description');
  return msg ? msg.replace(/\+/g, ' ') : null;
}

function initPasswordRecovery() {
  const linkError = recoveryLinkError();
  if (linkError) {
    switchTab('forgot');
    showError('forgotEmail', `${linkError}. Request a new link below.`);
    history.replaceState(null, '', window.location.pathname);
    return;
  }
  if (isRecoveryLink()) switchTab('reset');
  // Supabase signals a recovery sign-in once it has read the link
  if (window.sb) {
    window.sb.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') switchTab('reset');
    });
  }
}

window.handleResetPassword = async function(e) {
  e.preventDefault();
  clearAllErrors();
  const pass = $('resetPassword').value;
  const confirm = $('resetConfirm').value;
  if (pass.length < 6) { showError('resetPassword', 'Use at least 6 characters.'); return; }
  if (pass !== confirm) { showError('resetConfirm', 'The two passwords do not match.'); return; }
  if (!window.sb) { showError('resetPassword', 'Could not reach the server — refresh the page.'); return; }

  const { data } = await window.sb.auth.getSession();
  if (!data || !data.session) {
    switchTab('forgot');
    showError('forgotEmail', 'This reset link has expired or was already used. Request a new one.');
    return;
  }

  const btn = e.target.querySelector('.login-submit-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Saving…';
  btn.disabled = true;
  const { error } = await window.sb.auth.updateUser({ password: pass });
  btn.innerHTML = orig; btn.disabled = false;
  if (error) { showError('resetPassword', error.message || 'Could not save the new password.'); return; }

  // Sign out of the recovery session so the user logs in normally
  await window.sb.auth.signOut();
  history.replaceState(null, '', window.location.pathname);
  $('resetPassword').value = '';
  $('resetConfirm').value = '';
  switchTab('login');
  showToast('Password updated. Sign in with your new password.', 'success');
};

// ── Password toggle ───────────────────────────────────────────
window.togglePassword = function(fieldId, btn) {
  const input = $(fieldId);
  const icon  = btn.querySelector('i');
  const label = btn.querySelector('span');
  if (input.type === 'password') {
    input.type = 'text';
    icon.className = 'fas fa-eye-slash';
    if (label) label.textContent = 'Hide';
    btn.setAttribute('aria-label', 'Hide password');
  } else {
    input.type = 'password';
    icon.className = 'fas fa-eye';
    if (label) label.textContent = 'Show';
    btn.setAttribute('aria-label', 'Show password');
  }
};

// ── Signup gender toggle + DOB category derive ────────────────
function initSignupExtras() {
  // Gender toggle (scoped so it doesn't clash with the account-type toggle)
  document.querySelectorAll('#signupGenderToggle .signup-gender-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#signupGenderToggle .signup-gender-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedGender = btn.dataset.gender;
      updateSignupDerived();
    });
  });

  // Account-type toggle: Swimmer vs Organizer
  document.querySelectorAll('#signupTypeToggle .signup-gender-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#signupTypeToggle .signup-gender-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      accountType = btn.dataset.acctype;
      applyAccountType();
    });
  });

  const dob = $('signupDob');
  if (dob) {
    dob.max = `${TOURNAMENT_YEAR - 8}-12-31`;   // youngest eligible
    dob.addEventListener('change', updateSignupDerived);
  }
}

// Show/hide fields + relabel based on the chosen account type
function applyAccountType() {
  const isOrg = accountType === 'organizer';
  const swimmerFields   = $('swimmerFields');
  const organizerFields = $('organizerFields');
  if (swimmerFields)   swimmerFields.style.display   = isOrg ? 'none' : '';
  if (organizerFields) organizerFields.style.display = isOrg ? '' : 'none';

  if ($('signupSub'))        $('signupSub').textContent        = isOrg
    ? 'Host and run your own swim meets.'
    : 'Free for parents and swimmers.';
  if ($('signupPhoneLabel')) $('signupPhoneLabel').textContent = isOrg ? 'Contact mobile' : "Parent's mobile";
  if ($('signupNameLabel'))  $('signupNameLabel').textContent  = isOrg ? 'Contact person' : 'Full name';
}

function updateSignupDerived() {
  const dobVal = $('signupDob').value;
  const box = $('signupDerived');
  if (!dobVal) { box.style.display = 'none'; return; }
  const cat = deriveCategory(dobVal);
  if (!cat) {
    box.style.display = '';
    box.innerHTML = `<span class="sd-pill err"><i class="fas fa-exclamation-triangle"></i> Age not within U-10 to U-16</span>`;
    return;
  }
  const yob = new Date(dobVal).getFullYear();
  box.style.display = '';
  box.innerHTML = `
    <span class="sd-pill"><i class="fas fa-calendar"></i> YOB: <strong>${yob}</strong></span>
    <span class="sd-pill"><i class="fas fa-birthday-cake"></i> Age: <strong>${cat.age}</strong></span>
    <span class="sd-pill cat">${selectedGender === 'Girl' ? 'GIRLS' : 'BOYS'} ${cat.label}</span>`;
}

// ── Login ─────────────────────────────────────────────────────
window.handleLogin = async function(e) {
  e.preventDefault();
  clearAllErrors();

  const email = $('loginEmail').value.trim();
  const pass  = $('loginPassword').value;
  let ok = true;

  if (!email) { showError('loginEmail', 'Email address is required.'); ok = false; }
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showError('loginEmail', 'Enter the email address you signed up with, e.g. yourname@gmail.com.'); ok = false; }
  if (!pass)  { showError('loginPassword', 'Password is required.'); ok = false; }
  if (!ok) return;

  const remember = $('rememberMe').checked;
  const btn = e.target.querySelector('.login-submit-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Signing in…';
  btn.disabled = true;

  if (!window.SwimAuth) { showError('loginPassword', 'Auth not loaded — refresh the page.'); btn.innerHTML=orig; btn.disabled=false; return; }
  if (!window.SwimAuth.hasSupabase()) { console.warn('[SwimFest] Supabase SDK not loaded — using demo mode.'); }

  const res = await window.SwimAuth.signIn({ email, password: pass, remember });
  console.log('[SwimFest] signIn result:', res);

  btn.innerHTML = orig; btn.disabled = false;

  if (!res.ok) {
    showError('loginPassword', res.error || 'Invalid email or password.');
    return;
  }

  const role = res.session.role || 'swimmer';
  const returnTo = getReturnTo();

  // If the user explicitly came here to reach a specific page, honor it.
  if (returnTo) {
    showToast('Signed in. Redirecting…', 'success');
    setTimeout(() => { window.location.href = returnTo; }, 800);
    return;
  }

  // Dual-role check: an account that is BOTH a swimmer and an organizer
  // gets a "choose your space" screen instead of auto-routing. Staff
  // roles (event_manager / super_admin) always go straight to their console.
  if (role === 'swimmer' || role === 'organizer') {
    const caps = await window.SwimAuth.detectCapabilities(res.session.userId);
    if (caps.swimmer && caps.organizer) {
      showToast('Signed in. Choose where to go…', 'success');
      setTimeout(() => { window.location.href = 'chooserole.html'; }, 600);
      return;
    }
  }

  // Single-role: route on the resolved role.
  const landing = (ROLE_CONFIG[role] && ROLE_CONFIG[role].landing) || 'profile.html';
  showToast('Signed in. Redirecting…', 'success');
  setTimeout(() => { window.location.href = landing; }, 800);
};

// ── Read ?returnTo= param (only allow same-site relative pages) ──
function getReturnTo() {
  const params = new URLSearchParams(window.location.search);
  const rt = params.get('returnTo');
  if (!rt) return null;
  const decoded = decodeURIComponent(rt);
  // Safety: only allow local .html targets, no protocol/host
  if (/^[\w.\-]+\.html(\?[^#]*)?$/.test(decoded)) return decoded;
  return null;
}

// ── Signup ────────────────────────────────────────────────────
window.handleSignup = async function(e) {
  e.preventDefault();
  clearAllErrors();

  const name  = $('signupName').value.trim();
  const email = $('signupEmail').value.trim();
  // Indian mobile: 10 digits starting 6–9, saved as +91XXXXXXXXXX
  const digits = $('signupPhone').value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  const phone = '+91' + digits;
  const dob   = $('signupDob').value;
  const pass  = $('signupPassword').value;
  const terms = $('agreeTerms').checked;
  let ok = true;

  if (!name)  { showError('signupName', 'Full name is required.'); ok = false; }
  if (!email) { showError('signupEmail', 'Email is required.'); ok = false; }
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showError('signupEmail', 'Enter a valid email.'); ok = false; }
  if (!digits) { showError('signupPhone', 'Phone number is required.'); ok = false; }
  else if (!/^[6-9]\d{9}$/.test(digits)) { showError('signupPhone', 'Enter a 10-digit Indian mobile number, e.g. 98765 43210.'); ok = false; }
  const isOrg = accountType === 'organizer';
  if (isOrg) {
    // Organizer path: require org name, skip swimmer DOB/gender checks
    if (!$('signupOrgName') || !$('signupOrgName').value.trim()) { showError('signupOrgName', 'Organization / club name is required.'); ok = false; }
  } else {
    if (!dob) { showError('signupDob', 'Date of birth is required.'); ok = false; }
    else if (!deriveCategory(dob)) { showError('signupDob', 'Swimmer age must fall within U-10 to U-16.'); ok = false; }
  }
  if (!pass)  { showError('signupPassword', 'Password is required.'); ok = false; }
  else if (pass.length < 6) { showError('signupPassword', 'Password must be at least 6 characters.'); ok = false; }
  if (!terms) { $('signupTermsErr').textContent = 'You must agree to the terms to continue.'; ok = false; }
  if (!ok) return;

  const cat = deriveCategory(dob);

  const btn = e.target.querySelector('.login-submit-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Creating account…';
  btn.disabled = true;

  if (!window.SwimAuth) { showError('signupEmail', 'Auth not loaded — refresh the page.'); btn.innerHTML=orig; btn.disabled=false; return; }

  // Role depends on the chosen account type
  const newRole = isOrg ? 'organizer' : 'swimmer';
  let res = await window.SwimAuth.signUp({ email, password: pass, fullName: name, phone, role: newRole });
  console.log('[SwimFest] signUp result:', res);

  // Same email already exists?
  const alreadyExists = res && res.error && /already\s*(registered|exists)|user already/i.test(res.error);

  if (!res.ok && alreadyExists && isOrg) {
    // Existing account (e.g. a swimmer) wants to ALSO become an organizer.
    // Verify with their password and upgrade the account to organizer.
    const up = await window.SwimAuth.becomeOrganizer({ email, password: pass, fullName: name, phone });
    if (up.ok) {
      res = up; // continue the organizer flow below with this session
      showToast('Existing account found — adding organizer access.', 'info');
    } else if (up.error === 'wrong_password') {
      btn.innerHTML = orig; btn.disabled = false;
      showError('signupPassword', 'This email is already registered. Enter its password to add organizer access, or use a different email.');
      return;
    } else {
      btn.innerHTML = orig; btn.disabled = false;
      showError('signupEmail', 'Could not upgrade this account. Try logging in instead.');
      return;
    }
  } else if (!res.ok && alreadyExists && !isOrg) {
    // Existing account (e.g. an organizer) wants to ALSO be a swimmer.
    // Verify with their password by signing in, then add the swimmer profile.
    const si = await window.SwimAuth.signIn({ email, password: pass, remember: true });
    if (si.ok) {
      res = si; // continue the swimmer flow below with this session
      showToast('Existing account found — adding swimmer profile.', 'info');
    } else {
      btn.innerHTML = orig; btn.disabled = false;
      showError('signupPassword', 'This email is already registered. Enter its password to add a swimmer profile, or use a different email.');
      return;
    }
  } else if (!res.ok) {
    btn.innerHTML = orig; btn.disabled = false;
    if (alreadyExists) {
      showError('signupEmail', 'This email is already registered. Please log in instead.');
    } else {
      showError('signupEmail', res.error || 'Could not create account.');
    }
    return;
  }

  if (isOrg) {
    // Organizer: create/update their record in the dedicated organizers
    // table (upsert on owner_id so a swimmer-turned-organizer isn't dupled)
    if (window.sb && res.session && res.session.userId) {
      try {
        await window.sb.from('organizers').upsert({
          owner_id      : res.session.userId,
          org_name      : $('signupOrgName').value.trim(),
          contact_person: name,
          email_id      : email,
          phone_number  : phone,
          status        : 'PENDING_VERIFICATION',
        }, { onConflict: 'owner_id' });
      } catch (err) { console.warn('[SwimFest] organizer upsert:', err.message); }
    }
  } else if (window.sb && res.session && res.session.userId) {
    // Swimmer: create the swimmer record with gender + DOB + derived category
    try {
      // Don't create a duplicate swimmer row if this account already has one
      const { data: existingSw } = await window.sb.from('swimmers')
        .select('swimmer_id').eq('owner_id', res.session.userId).limit(1).maybeSingle();
      if (!existingSw) {
        const swRow = {
          owner_id     : res.session.userId,
          full_name    : name,
          gender       : selectedGender,
          date_of_birth: dob,
          category     : cat ? cat.label : null,
          parent_name  : name,
          parent_phone : phone,
          parent_email : email,
          status       : 'APPROVED_ACTIVE',   // accounts don't need approval; event entries do
        };
        let { error: swErr } = await window.sb.from('swimmers').insert(swRow);
        if (swErr && swErr.message && swErr.message.includes('status')) {
          delete swRow.status;
          await window.sb.from('swimmers').insert(swRow);
        }
        console.log('[SwimFest] swimmer record created for account.');
      }
    } catch (err) { console.warn('[SwimFest] swimmer insert:', err.message); }
  }

  btn.innerHTML = orig; btn.disabled = false;

  if (res.needsConfirm) {
    showToast('Account created! Check your email to confirm, then log in.', 'success');
    setTimeout(() => switchTab('login'), 1500);
    return;
  }

  const returnTo = getReturnTo();
  if (returnTo) {
    showToast('Account created! Redirecting…', 'success');
    setTimeout(() => { window.location.href = returnTo; }, 1000);
    return;
  }

  // If this account now has BOTH swimmer and organizer, send them to the
  // chooser; otherwise go to the space they just created.
  let dest = isOrg ? 'orgdashboard.html' : 'index.html';
  try {
    if (res.session && res.session.userId) {
      const caps = await window.SwimAuth.detectCapabilities(res.session.userId);
      if (caps.swimmer && caps.organizer) dest = 'chooserole.html';
    }
  } catch (_) {}
  showToast('Account created! Redirecting…', 'success');
  setTimeout(() => { window.location.href = dest; }, 1000);
};

// ── Login is mandatory for everyone ───────────────────────────
// The login page never auto-redirects. Even if a session exists,
// the user must explicitly sign in here. (No auto-forward.)
function checkExistingSession() {
  /* intentionally does nothing — the login page always stays put so
     super admin / EM / organizer / swimmer all log in explicitly. */
}

// ── Toast ─────────────────────────────────────────────────────
function showToast(msg, type = 'info') { SF.toast(msg, type); }
window.showToast = showToast;

(function(){
  const s = document.createElement('style');
  s.textContent = `
    .login-toast{position:fixed;bottom:28px;right:28px;z-index:99999;padding:12px 20px;
      background:var(--dark);color:var(--white);border-radius:var(--radius-sm);
      font-size:0.85rem;font-weight:500;display:flex;align-items:center;gap:10px;
      box-shadow:0 8px 24px rgba(0,0,0,0.25);transform:translateY(20px);opacity:0;
      transition:all 0.3s ease;max-width:400px;font-family:'Inter',sans-serif;}
    .login-toast.show{transform:translateY(0);opacity:1;}
    .login-toast i{color:var(--accent);}
    .login-toast.login-toast-success i{color:var(--success);}
    .login-toast.login-toast-warn i{color:var(--warning);}`;
  document.head.appendChild(s);
})();

// ── Bootstrap ─────────────────────────────────────────────────
function showReasonBanner() {
  const params = new URLSearchParams(window.location.search);
  const reason = params.get('reason');
  if (!reason) return;
  const msgs = {
    login_required:     'Please sign in to register for a tournament.',
    wrong_role:         'Your account role does not have access to that page.',
    organizer_required: 'Log in or sign up as an Organizer to host your own event.',
  };
  const msg = msgs[reason];
  if (!msg) return;

  const banner = document.createElement('div');
  banner.style.cssText = `background:#fff3cd;border:1px solid #ffc107;color:#856404;
    padding:11px 16px;border-radius:var(--radius-sm);font-size:0.85rem;font-weight:600;
    margin-bottom:20px;display:flex;align-items:center;gap:8px;`;
  banner.innerHTML = `<i class="fas fa-lock"></i> ${msg}`;
  const wrap = document.querySelector('.login-form-wrap');
  const tabs = document.querySelector('.login-tabs');
  if (wrap && tabs) wrap.insertBefore(banner, tabs);
}

// If arriving via "Host an Event" (?as=organizer), open the Sign Up tab
// with the Organizer account type pre-selected.
function applyPreselectFromUrl() {
  const params = new URLSearchParams(window.location.search);
  // "Create a free account" links (?as=swimmer) open the Sign Up tab as a parent
  if (params.get('as') === 'swimmer') { if (typeof switchTab === 'function') switchTab('signup'); return; }
  if (params.get('as') !== 'organizer') return;
  // Switch to the signup tab
  if (typeof switchTab === 'function') switchTab('signup');
  // Select the Organizer account-type toggle
  const orgBtn = document.querySelector('#signupTypeToggle .signup-gender-btn[data-acctype="organizer"]');
  if (orgBtn) {
    document.querySelectorAll('#signupTypeToggle .signup-gender-btn').forEach(b => b.classList.remove('active'));
    orgBtn.classList.add('active');
    accountType = 'organizer';
    if (typeof applyAccountType === 'function') applyAccountType();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('loginYear').textContent = new Date().getFullYear();
  initSignupExtras();
  showReasonBanner();
  applyPreselectFromUrl();
  initPasswordRecovery();
  checkExistingSession();
});

// ── "@gmail.com" in one tap ─────────────────────────────────
// While someone types the first part of their address, offer to finish it.
document.addEventListener('DOMContentLoaded', () => {
  ['loginEmail', 'signupEmail', 'forgotEmail'].forEach(id => {
    const input = document.getElementById(id);
    const wrap = input && input.closest('.login-input-wrap');
    if (!wrap) return;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'login-email-chip';
    chip.hidden = true;
    wrap.insertAdjacentElement('afterend', chip);
    const update = () => {
      const v = input.value.trim();
      const at = v.indexOf('@');
      const name = at < 0 ? v : v.slice(0, at);
      const typedDomain = at < 0 ? '' : v.slice(at + 1).toLowerCase();
      const show = /^[^\s@]+$/.test(name) && (at < 0 || ('gmail.com'.startsWith(typedDomain) && typedDomain !== 'gmail.com'));
      chip.hidden = !show;
      if (show) chip.textContent = `${name}@gmail.com`;
    };
    input.addEventListener('input', update);
    chip.addEventListener('click', () => {
      input.value = chip.textContent;
      chip.hidden = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
  });
});

// ── Terms, Privacy and Help open in a pop-up (text comes from legal.html and the home page FAQ) ──
(function initInfoPopup() {
  const INFO = {
    terms:   { title: 'Terms of service', page: 'legal.html', pick: d => d.getElementById('terms')?.closest('section') },
    privacy: { title: 'Privacy policy',   page: 'legal.html', pick: d => d.getElementById('privacy')?.closest('section') },
    refund:  { title: 'Refund & cancellation policy', page: 'legal.html', pick: d => d.getElementById('refund')?.closest('section') },
    faq:     { title: 'Help', page: 'index.html', pick: d => d.querySelector('#faq .hp-faq') },
  };
  const cache = {};
  const which = href => {
    const m = /(legal\.html|index\.html)#(terms|privacy|refund|faq)\b/.exec(href || '');
    return m ? m[2] : null;
  };
  async function loadInfo(key) {
    if (cache[key]) return cache[key];
    const r = await fetch(INFO[key].page, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const node = INFO[key].pick(doc);
    if (!node) throw new Error('section missing');
    node.querySelectorAll('script, style, iframe, form, [on]').forEach(n => n.remove());
    node.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); }));
    node.querySelector('h2')?.remove();           // the pop-up has its own heading
    return (cache[key] = node.innerHTML);
  }
  async function openInfo(key, fallbackHref) {
    const dlg = $('loginInfo');
    if (!dlg || typeof dlg.showModal !== 'function') { location.href = fallbackHref; return; }
    let html;
    try { html = await loadInfo(key); } catch (_) { location.href = fallbackHref; return; }
    $('loginInfoTitle').textContent = INFO[key].title;
    $('loginInfoBody').innerHTML = html;
    if (!dlg.open) dlg.showModal();
    $('loginInfoBody').scrollTop = 0;
    $('loginInfoBody').focus();
  }
  document.addEventListener('DOMContentLoaded', () => {
    const dlg = $('loginInfo');
    if (!dlg) return;
    // Footer links, and links inside the pop-up to another policy, swap the pop-up's text
    document.addEventListener('click', e => {
      const a = e.target.closest('a[data-info], #loginInfoBody a');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const key = a.dataset.info || which(a.getAttribute('href'));
      if (!key) return;                            // any other link opens normally
      e.preventDefault();
      openInfo(key, a.href);
    });
    $('loginInfoClose').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });   // click outside the box
  });
})();
