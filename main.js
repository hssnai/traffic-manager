/**
 * App — core application state, clock, toasts, events, modals
 */
const App = (() => {
  const G = {
    role:       'user',
    theme:      'dark',
    acc:        2,
    fire:       1,
    units:      3,
    alerts:     0,
    complaints: [],
    events:     [],
  };

  // Clock
  function updateClock() {
    const el = document.getElementById('clock');
    if (el) el.textContent = new Date().toLocaleTimeString('en-PK', { hour12: false });
  }
  setInterval(updateClock, 1000);
  updateClock();

  function nowTime() {
    return new Date().toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  // Theme toggle
  function toggleTheme() {
    G.theme = G.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', G.theme === 'light' ? 'light' : '');
    const btn = document.getElementById('theme-btn');
    if (btn) btn.textContent = G.theme === 'dark' ? '🌙' : '☀️';
  }

  // Dashboard switching (called after login)
  function setRole(role) {
    G.role = role;
    document.querySelectorAll('.rdash').forEach(d => d.classList.remove('active'));
    const dash = document.getElementById(`dash-${role}`);
    if (dash) dash.classList.add('active');
  }

  // Toast notifications
  function toast(type, ico, title, msg, dur = 5000) {
    const wrap = document.getElementById('alerts-wrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `
      <div class="t-ico">${ico}</div>
      <div class="t-body">
        <div class="t-title">${title}</div>
        <div class="t-msg">${msg}</div>
      </div>
      <button class="t-close" onclick="this.parentElement.remove()">✕</button>`;
    wrap.appendChild(el);

    G.alerts++;
    const sal = document.getElementById('s-alerts');
    if (sal) sal.textContent = G.alerts;

    if (dur > 0) {
      setTimeout(() => {
        el.style.animation = 'tout .35s ease forwards';
        setTimeout(() => el.remove(), 360);
      }, dur);
    }
  }

  // User-side notification feed
  function addUserNotif(ico, msg) {
    const c = document.getElementById('user-notifs');
    if (!c) return;
    const d = document.createElement('div');
    d.className = 'ev-item';
    d.style.animation = 'evslide .3s ease';
    d.innerHTML = `
      <span style="font-size:17px">${ico}</span>
      <div class="ev-info">
        <div class="ev-t">${msg.slice(0, 60)}${msg.length > 60 ? '…' : ''}</div>
        <div class="ev-s">${nowTime()}</div>
      </div>`;
    c.insertBefore(d, c.firstChild);
    if (c.children.length > 8) c.lastChild.remove();
  }

  // Events sidebar (left panel)
  const BASE_EVENTS = [
    { ico: '🔥', t: 'Fire — Faizabad',             s: '09:42', badge: 'SOS',    bc: 'b-sos', id: 'pre_e1' },
    { ico: '💥', t: 'Collision — Committee Chowk',  s: '09:55', badge: 'REPORT', bc: 'b-rep', id: 'pre_e2' },
    { ico: '🚑', t: 'Ambulance 1 — On patrol',      s: '10:02', badge: 'ACTIVE', bc: 'b-ok',  id: 'pre_e3' },
  ];

  function renderEvents() {
    const list = document.getElementById('ev-list');
    if (!list) return;
    const all = [...G.events, ...BASE_EVENTS];
    list.innerHTML = all.map(e => `
      <div class="ev-item" onclick="Incidents && Incidents.focusIncident('${e.id || ''}')">
        <div class="ev-ico">${e.ico}</div>
        <div class="ev-info">
          <div class="ev-t">${e.t}</div>
          <div class="ev-s">${e.s}</div>
        </div>
        <div class="badge ${e.bc}">${e.badge}</div>
      </div>`).join('');
  }

  function addEvent(ev) {
    ev.id = ev.id || `ev_${Date.now()}`;
    G.events.unshift(ev);
    renderEvents();
  }

  // Modals
  function showComplaintModal() {
    document.getElementById('complaint-modal').style.display = 'flex';
    document.getElementById('comp-confirm').style.display = 'none';
  }
  function closeModal() { document.getElementById('complaint-modal').style.display = 'none'; }

  function submitComplaint() {
    const type = document.getElementById('comp-type').value;
    const name = document.getElementById('comp-name').value.trim();
    const loc  = document.getElementById('comp-location').value.trim();
    const desc = document.getElementById('comp-desc').value.trim();
    if (!type || !desc) {
      toast('warn', '⚠️', 'REQUIRED', 'Please fill complaint type and description', 4000);
      return;
    }
    const id = `COMP-${Date.now().toString().slice(-5)}`;
    const t  = nowTime();
    G.complaints.push({ id, type, name: name || 'Anonymous', loc, desc, time: t });
    const conf = document.getElementById('comp-confirm');
    conf.style.display  = 'block';
    conf.textContent    = `✅ Complaint ${id} submitted. Services notified.`;
    toast('ok', '📝', 'COMPLAINT FILED', `Reference ${id} — Emergency services notified`, 5000);
    ['comp-type','comp-name','comp-location','comp-desc'].forEach(fid => {
      const el = document.getElementById(fid);
      if (el) el.value = '';
    });
    setTimeout(closeModal, 3000);
  }

  function showEmerModal() { document.getElementById('emergency-modal').style.display = 'flex'; }
  function closeEModal() {
    document.getElementById('emergency-modal').style.display = 'none';
    const st = document.getElementById('ecall-status');
    if (st) st.style.display = 'none';
  }

  function toggleSidebar(side) {
    const sb = document.getElementById(`sidebar-${side}`);
    const btn = document.getElementById(`toggle-${side}`);
    if (!sb || !btn) return;

    sb.classList.toggle('collapsed');
    const isCollapsed = sb.classList.contains('collapsed');

    if (side === 'l') {
      btn.textContent = isCollapsed ? '▶' : '◀';
      btn.style.left = '0';
    } else {
      btn.textContent = isCollapsed ? '◀' : '▶';
      btn.style.right = '0';
    }

    // Trigger map resize
    setTimeout(() => {
      if (window.MapModule && window.MapModule.invalidateSize) {
        window.MapModule.invalidateSize();
      }
    }, 400);
  }

  function simCall(num, service) {
    const st = document.getElementById('ecall-status');
    st.style.display = 'block';
    st.style.color   = 'var(--acc-green)';
    st.textContent   = `📡 Connecting to ${service} (${num})…`;
    setTimeout(() => {
      st.textContent = `✅ Connected to ${service}. Operator on line. Your location shared.`;
    }, 2000);
    toast('ok', '📞', service.toUpperCase(), `Connecting to ${service} — ${num}`, 5000);
  }

  // Kick off
  renderEvents();
  setTimeout(() => {
    toast('info', '🌐', 'NEXUS ONLINE', 'Smart Traffic OS v7 operational — please log in', 3000);
  }, 800);

  return {
    G, nowTime, toggleTheme, setRole, toast,
    addEvent, addUserNotif, renderEvents,
    showComplaintModal, closeModal, submitComplaint,
    showEmerModal, closeEModal, simCall, toggleSidebar,
  };
})();
