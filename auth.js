/**
 * auth.js
 * Auth — Login / logout for three roles
 * Passwords: user123 | ems123 | admin123
 */
const Auth = (() => {
  const PASSWORDS = {
    user:      'user123',
    emergency: 'ems123',
    admin:     'admin123',
  };

  let _currentUser = null;

  function login(role) {
    const passMap = { user: 'u-pass', emergency: 'e-pass', admin: 'a-pass' };
    const nameMap = { user: 'u-name', emergency: 'e-name', admin:  'a-name' };

    const passEl = document.getElementById(passMap[role]);
    const nameEl = document.getElementById(nameMap[role]);
    if (!passEl) return;

    const enteredPass = passEl.value.trim();
    const enteredName = nameEl ? nameEl.value.trim() : '';

    const status = document.getElementById('login-status');

    if (enteredPass !== PASSWORDS[role]) {
      status.className = 'login-status err';
      status.textContent = '✕ Incorrect password. Try again.';
      passEl.value = '';
      passEl.focus();
      // Shake card
      const cardId = { user:'lc-user', emergency:'lc-emergency', admin:'lc-admin' }[role];
      const card = document.getElementById(cardId);
      if (card) {
        card.style.animation = 'none';
        card.style.transform = 'translateX(-8px)';
        setTimeout(() => { card.style.transform = 'translateX(8px)'; }, 80);
        setTimeout(() => { card.style.transform = ''; }, 160);
      }
      return;
    }

    const displayName = enteredName || (role === 'admin' ? 'Admin' : role === 'emergency' ? 'Responder' : 'Civilian');
    _currentUser = { role, name: displayName };

    status.className = 'login-status ok';
    status.textContent = `✔ Welcome, ${displayName} — loading dashboard…`;

    setTimeout(() => _showApp(role, displayName), 700);
  }

  function _showApp(role, name) {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'flex';

    // Update header badge
    const dotColors = { user: '#00e5ff', emergency: '#ff2255', admin: '#b366ff' };
    const libDot = document.getElementById('lib-dot');
    const libText = document.getElementById('lib-text');
    if (libDot) libDot.style.background = dotColors[role] || '#fff';
    if (libText) libText.textContent = `Logged in as: ${name} [${role.toUpperCase()}]`;

    // Update bottom bar role badge
    const bbRole = document.getElementById('bb-role');
    if (bbRole) bbRole.textContent = role.toUpperCase();

    // Activate the correct dashboard
    App.setRole(role);

    // Welcome toast
    const msgs = {
      user:      `Welcome ${name} — civilian mode active`,
      emergency: `${name} online — select unit and activate SOS when needed`,
      admin:     `Admin ${name} — full system access granted`,
    };
    const icos = { user:'🚗', emergency:'🚨', admin:'🛡️' };
    setTimeout(() => App.toast('ok', icos[role], 'AUTHENTICATED', msgs[role], 5000), 500);
  }

  function logout() {
    _currentUser = null;
    // Reset all form inputs
    ['u-name','u-pass','e-name','e-pass','a-name','a-pass'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const status = document.getElementById('login-status');
    if (status) { status.className = 'login-status'; status.textContent = ''; }

    document.getElementById('app').style.display = 'none';
    document.getElementById('login-screen').style.display = 'flex';
  }

  function currentUser() { return _currentUser; }
  function currentRole() { return _currentUser ? _currentUser.role : null; }

  return { login, logout, currentUser, currentRole };
})();
