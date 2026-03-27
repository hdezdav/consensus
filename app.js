/**
 * ConsensusChain — Frontend JavaScript
 * =====================================
 * Consume la API Flask (Python) con el algoritmo CUCA.
 * Persiste el usuario activo en localStorage.
 *
 * Arquitectura:
 *   - api.*      → Funciones de fetch hacia el backend Python
 *   - ui.*       → Funciones de render del DOM
 *   - state.*    → Estado de la aplicacion en memoria
 *   - handlers.* → Event listeners y acciones del usuario
 */

'use strict';

const API_BASE = 'http://localhost:5000/api';

/* ============================================================
   STATE — en memoria + localStorage para persistencia
   ============================================================ */

const state = {
  /** Usuario activo (persistido en localStorage) */
  get activeUser() {
    const raw = localStorage.getItem('cc_active_user');
    return raw ? JSON.parse(raw) : null;
  },
  set activeUser(user) {
    if (user) localStorage.setItem('cc_active_user', JSON.stringify(user));
    else       localStorage.removeItem('cc_active_user');
  },

  /** Lista de todos los usuarios */
  users: [],

  /** Bets cached */
  bets: [],

  /** ID de la apuesta abierta en el modal de detalle */
  activeBetId: null,
};

/* ============================================================
   API — Capa de comunicacion con Flask
   ============================================================ */

const api = {
  async _fetch(endpoint, options = {}) {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  },

  getUsers:           ()            => api._fetch('/users'),
  getUser:            (id)          => api._fetch(`/users/${id}`),
  getBets:            ()            => api._fetch('/bets'),
  getBet:             (id)          => api._fetch(`/bets/${id}`),
  getStats:           ()            => api._fetch('/stats'),
  getBlockchain:      ()            => api._fetch('/blockchain'),
  validateBlockchain: ()            => api._fetch('/blockchain/validate'),

  createBet: (payload) => api._fetch('/bets', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  castVote: (betId, payload) => api._fetch(`/bets/${betId}/vote`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  releaseFunds: (betId) => api._fetch(`/bets/${betId}/release`, {
    method: 'POST',
  }),
};

/* ============================================================
   UTILS
   ============================================================ */

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = String(str || '');
  return d.innerHTML;
}

function formatDate(iso) {
  return new Date(iso).toLocaleString('es', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

function truncateHash(hash = '', len = 22) {
  return hash.length > len ? hash.substring(0, len) + '…' : hash;
}

let toastTimer = null;

function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  const msg   = document.getElementById('toast-message');
  toast.className = `toast toast-${type} show`;
  toast.setAttribute('aria-hidden', 'false');
  msg.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    toast.setAttribute('aria-hidden', 'true');
  }, 3600);
}

function openModal(id) {
  const el = document.getElementById(id);
  el.classList.add('active');
  el.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    const first = el.querySelector('button:not(.modal-close), input, [tabindex]:not([tabindex="-1"])');
    if (first) first.focus();
  }, 120);
}

function closeModal(id) {
  const el = document.getElementById(id);
  el.classList.remove('active');
  el.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

/* ============================================================
   UI — USERS
   ============================================================ */

function renderUserBar(users) {
  const switcher  = document.getElementById('user-switcher');
  const active    = state.activeUser;
  const statusEl  = document.getElementById('active-user-name');

  switcher.innerHTML = '';

  users.forEach(user => {
    const chip = document.createElement('button');
    chip.className = `user-chip${active && active.id === user.id ? ' active' : ''}`;
    chip.setAttribute('aria-label', `Seleccionar usuario: ${user.name}`);
    chip.setAttribute('aria-pressed', active && active.id === user.id ? 'true' : 'false');
    chip.type = 'button';

    chip.innerHTML = `
      <span class="user-chip-avatar" style="background:${user.color}" aria-hidden="true">
        ${user.name[0].toUpperCase()}
      </span>
      ${escapeHtml(user.username)}
    `;

    chip.addEventListener('click', () => selectUser(user));
    switcher.appendChild(chip);
  });

  if (active) {
    statusEl.textContent = `${active.name} (@${active.username})`;
    document.getElementById('btn-create-bet').disabled = false;
    document.getElementById('hero-hint').textContent = `Hola, ${active.name.split(' ')[0]}. Puedes crear apuestas y votar.`;
  } else {
    statusEl.textContent = 'Selecciona un usuario';
    document.getElementById('btn-create-bet').disabled = true;
    document.getElementById('hero-hint').textContent = 'Selecciona un usuario en la barra superior para comenzar.';
  }
}

function selectUser(user) {
  state.activeUser = user;
  renderUserBar(state.users);
  renderBets(state.bets);         // Re-render para marcar "mis apuestas"
  showToast(`Sesion activa: ${user.name} (@${user.username})`, 'info');
}

/* ============================================================
   UI — STATS (navbar)
   ============================================================ */

async function refreshStats() {
  try {
    const stats = await api.getStats();
    document.getElementById('nav-blocks').textContent  = stats.blocks;
    document.getElementById('nav-pending').textContent = stats.pending;
    document.getElementById('nav-locked').textContent  = `$${Number(stats.locked).toLocaleString('es')}`;
  } catch (_) { /* silencioso */ }
}

async function refreshIntegrity() {
  try {
    const res   = await api.validateBlockchain();
    const pill  = document.getElementById('integrity-pill');
    const valEl = document.getElementById('nav-integrity');
    valEl.textContent = res.valid ? 'OK' : 'ERROR';
    pill.className    = `stat-pill integrity-pill ${res.valid ? 'valid' : 'invalid'}`;
  } catch (_) {}
}

/* ============================================================
   UI — BETS
   ============================================================ */

function renderBets(bets) {
  const container = document.getElementById('bets-container');
  const countEl   = document.getElementById('bets-count');

  container.innerHTML = '';
  countEl.textContent = `${bets.length} apuesta${bets.length !== 1 ? 's' : ''}`;

  if (bets.length === 0) {
    container.innerHTML = `
      <div class="empty-state" aria-label="No hay apuestas aun">
        <p class="empty-title">No hay apuestas aun</p>
        <p class="empty-desc">Crea una nueva apuesta para demostrar el algoritmo CUCA.</p>
      </div>`;
    return;
  }

  const active = state.activeUser;

  bets.slice().reverse().forEach((bet, i) => {
    const card = createBetCard(bet, active);
    card.style.animationDelay = `${i * 40}ms`;
    container.appendChild(card);
  });
}

function createBetCard(bet, activeUser) {
  const statusMap = {
    PENDING:   ['status-pending',   'Pendiente'],
    CONSENSUS: ['status-consensus', 'Consenso'],
    DISPUTE:   ['status-dispute',   'Disputa'],
    RELEASED:  ['status-released',  'Liberado'],
  };

  const [statusClass, statusText] = statusMap[bet.status] || ['status-pending', bet.status];

  const votes      = bet.votes || {};
  const parts      = bet.participants || [];
  const voteCount  = Object.keys(votes).length;
  const progress   = parts.length > 0 ? (voteCount / parts.length) * 100 : 0;
  const round      = bet.round_number || 1;

  let fillClass = 'fill-pending';
  if (bet.status === 'CONSENSUS' || bet.status === 'RELEASED') fillClass = 'fill-success';
  if (bet.status === 'DISPUTE') fillClass = 'fill-danger';

  const amParticipant = activeUser && parts.includes(activeUser.id);
  const myVote = activeUser && votes[activeUser.id];
  const cardClass = `bet-card bet-card-${bet.status.toLowerCase()}`;

  const article = document.createElement('article');
  article.className = cardClass;
  article.role      = 'listitem';
  article.tabIndex  = 0;
  article.setAttribute('aria-label', `Apuesta: ${bet.name}. Estado: ${statusText}. Ronda: ${round}. Pool: $${bet.pool}`);

  article.innerHTML = `
    <div class="bet-card-top">
      <div class="bet-status-row">
        <div style="display:flex;align-items:center;gap:6px">
          <span class="status-badge ${statusClass}" aria-label="Estado: ${statusText}">${statusText}</span>
          <span class="bet-round-badge" aria-label="Ronda numero ${round}">Ronda #${round}</span>
          ${amParticipant ? `<span class="my-bet-tag" aria-label="Eres participante de esta apuesta">TU APUESTA</span>` : ''}
        </div>
        <div>
          <div class="bet-pool-label">POOL</div>
          <div class="bet-pool-amount" aria-label="Fondo: ${bet.pool} dolares">$${Number(bet.pool).toLocaleString('es')}</div>
        </div>
      </div>
      <h3 class="bet-name">${escapeHtml(bet.name)}</h3>
      <div class="bet-matchup" aria-label="${escapeHtml(bet.team_a)} vs ${escapeHtml(bet.team_b)}">
        <span class="team-name">${escapeHtml(bet.team_a)}</span>
        <span class="vs-text" aria-hidden="true">VS</span>
        <span class="team-name" style="text-align:right">${escapeHtml(bet.team_b)}</span>
      </div>
    </div>
    <div class="bet-card-bottom">
      <div class="consensus-row">
        <span class="consensus-label">Consenso CUCA</span>
        <span class="consensus-fraction" aria-label="${voteCount} de ${parts.length} votos">${voteCount}/${parts.length} votos</span>
      </div>
      <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(progress)}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-fill ${fillClass}" style="width:${progress}%"></div>
      </div>
      ${amParticipant && myVote ? `<p style="margin-top:6px;font-size:11px;color:var(--success);font-family:var(--font-mono)">Tu voto: ${escapeHtml(myVote)}</p>` : ''}
      ${amParticipant && !myVote && bet.status !== 'RELEASED' ? `<p style="margin-top:6px;font-size:11px;color:var(--warning);font-family:var(--font-mono)">Necesita tu voto</p>` : ''}
      ${bet.status === 'DISPUTE' ? `<p style="margin-top:6px;font-size:11px;color:var(--danger);font-family:var(--font-mono)">[REINTENTO] Votad nuevamente</p>` : ''}
    </div>
  `;

  article.addEventListener('click', () => openBetDetail(bet.id));
  article.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBetDetail(bet.id); }
  });

  return article;
}

/* ============================================================
   UI — BET DETAIL
   ============================================================ */

async function openBetDetail(betId) {
  state.activeBetId = betId;
  document.getElementById('detail-content').innerHTML = `
    <div class="loading-state"><div class="spinner" aria-hidden="true"></div><p>Cargando detalle...</p></div>
  `;
  openModal('modal-detail');
  await refreshBetDetail();
}

async function refreshBetDetail() {
  if (!state.activeBetId) return;
  try {
    const bet = await api.getBet(state.activeBetId);
    renderBetDetail(bet);
  } catch (err) {
    document.getElementById('detail-content').innerHTML = `
      <p class="form-error" role="alert">Error al cargar: ${escapeHtml(err.message)}</p>
    `;
  }
}

function renderBetDetail(bet) {
  const content  = document.getElementById('detail-content');
  const titleEl  = document.getElementById('modal-detail-title');
  titleEl.textContent = bet.name;

  const active    = state.activeUser;
  const votes     = bet.votes || {};
  const parts     = bet.participants || [];
  const cuca      = bet.cuca || {};
  const amPart    = active && parts.includes(active.id);
  const myVote    = active && votes[active.id];
  const blocked   = bet.blocked_participants || [];
  const isBlocked = active && blocked.includes(active.id);
  const canVote   = amPart && !myVote && !isBlocked && (bet.status === 'PENDING' || bet.status === 'DISPUTE');
  const round     = bet.round_number || 1;
  const strikes   = bet.dispute_strikes || {};

  const statusMap = {
    PENDING:   { label: 'PENDIENTE', cls: 'amber' },
    CONSENSUS: { label: 'CONSENSO',  cls: 'green' },
    DISPUTE:   { label: 'DISPUTA',   cls: 'amber' },
    RELEASED:  { label: 'LIBERADO',  cls: 'blue'  },
  };
  const si = statusMap[bet.status] || { label: bet.status, cls: 'amber' };

  let html = `
    <!-- Matchup -->
    <div class="detail-matchup" role="group" aria-label="Enfrentamiento">
      <div class="matchup-team">
        <div class="matchup-team-name">${escapeHtml(bet.team_a)}</div>
        <div class="matchup-team-role">Local</div>
      </div>
      <div class="matchup-vs" aria-hidden="true">VS</div>
      <div class="matchup-team">
        <div class="matchup-team-name">${escapeHtml(bet.team_b)}</div>
        <div class="matchup-team-role">Visitante</div>
      </div>
    </div>

    <!-- Meta -->
    <div class="detail-meta" role="group" aria-label="Resumen de la apuesta">
      <div class="meta-card">
        <span class="meta-card-label">Pool Total</span>
        <span class="meta-card-value blue">$${Number(bet.pool).toLocaleString('es')}</span>
      </div>
      <div class="meta-card">
        <span class="meta-card-label">Ronda</span>
        <span class="meta-card-value amber">#${round}</span>
      </div>
      <div class="meta-card">
        <span class="meta-card-label">Estado</span>
        <span class="meta-card-value ${si.cls}">${si.label}</span>
      </div>
    </div>

    <!-- Participants -->
    <div class="subsection-title">Participantes y Votos</div>
    <div class="participants-list" role="list" aria-label="Lista de participantes">
  `;

  for (const partId of parts) {
    const user   = state.users.find(u => u.id === partId);
    const name   = user ? user.name : partId;
    const color  = user ? user.color : '#6366f1';
    const hasVoted = votes[partId] !== undefined;
    const isSelf = active && active.id === partId;
    const strikeCount = strikes[partId] || 0;
    const isBlocked = blocked.includes(partId);

    let strikeHTML = '';
    if (strikeCount > 0) {
      strikeHTML = `<div class="part-strikes">`;
      for (let i = 0; i < strikeCount; i++) {
        strikeHTML += `<div class="strike-dot"></div>`;
      }
      strikeHTML += `</div>`;
    }

    html += `
      <div class="participant-row${hasVoted ? ' has-voted' : ''}${isBlocked ? ' is-blocked' : ''}"
           role="listitem"
           aria-label="${escapeHtml(name)}. ${hasVoted ? 'Voto: ' + votes[partId] : 'Sin votar'}${isBlocked ? ' - Bloqueado' : ''}${strikeCount > 0 ? ` - ${strikeCount} discrepancia(s)` : ''}">
        <div class="part-avatar" style="background:${color}" aria-hidden="true">
          ${name[0].toUpperCase()}
        </div>
        <div style="flex:1">
          <div class="part-name">${escapeHtml(name)}${isSelf ? ' <span style="font-size:10px;color:var(--primary)">(tu)</span>' : ''}${isBlocked ? ' <span style="font-size:10px;color:var(--danger)">[BLOQUEADO]</span>' : ''}</div>
          <div class="part-subname">@${escapeHtml(partId)}${strikeHTML}</div>
        </div>
        <span class="part-vote ${hasVoted ? 'vote-done' : 'vote-none'}"
              aria-label="${hasVoted ? 'Voto: ' + votes[partId] : 'Sin votar'}">
          ${hasVoted ? escapeHtml(votes[partId]) : 'Sin votar'}
        </span>
        ${(canVote && isSelf && !isBlocked) ? `
          <button class="btn btn-sm btn-ghost" id="btn-open-vote"
                  aria-label="Reportar tu resultado como ${escapeHtml(name)}">
            Votar
          </button>` : ''}
      </div>
    `;
  }

  html += `</div>`;

  // Vote form (si corresponde)
  if (canVote) {
    html += `
      <div class="vote-form" id="vote-form-container" role="group" aria-labelledby="vote-form-heading">
        <div class="vote-form-title" id="vote-form-heading">
          Reportar resultado como <strong>${escapeHtml(active.name)}</strong>
        </div>
        <form id="vote-form" novalidate>
          <div class="score-inputs" role="group" aria-label="Marcador del partido">
            <div class="score-field">
              <label class="score-label" for="score-a">${escapeHtml(bet.team_a)}</label>
              <input class="score-input" type="number" id="score-a" min="0" max="99" value="0"
                     required aria-required="true" aria-label="Goles o puntos de ${escapeHtml(bet.team_a)}" />
            </div>
            <span class="score-separator" aria-hidden="true">—</span>
            <div class="score-field">
              <label class="score-label" for="score-b">${escapeHtml(bet.team_b)}</label>
              <input class="score-input" type="number" id="score-b" min="0" max="99" value="0"
                     required aria-required="true" aria-label="Goles o puntos de ${escapeHtml(bet.team_b)}" />
            </div>
          </div>
          <div id="vote-error" class="form-error" role="alert" aria-live="assertive" hidden></div>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            <button type="submit" class="btn btn-primary btn-sm"
                    aria-label="Confirmar y enviar voto al sistema">
              Confirmar Resultado
            </button>
          </div>
        </form>
      </div>
    `;
  }

  // Nota si ya vote
  if (amPart && myVote) {
    html += `
      <div style="padding:12px 16px;background:var(--color-success-dim);border:1px solid rgba(16,185,129,0.3);border-radius:var(--radius-md);margin-bottom:16px;font-size:13px;color:var(--color-success);">
        Ya emitiste tu voto: <strong style="font-family:var(--font-mono)">${escapeHtml(myVote)}</strong>
      </div>
    `;
  }

  // Nota si no es participante
  if (!amPart && active) {
    html += `
      <div style="padding:12px 16px;background:var(--color-surface3);border:1px solid var(--color-border);border-radius:var(--radius-md);margin-bottom:16px;font-size:13px;color:var(--color-text-3);">
        No eres participante de esta apuesta. Solo puedes observar.
      </div>
    `;
  }

  // Traza del algoritmo CUCA
  html += `<div class="subsection-title" style="margin-top:4px">Traza del Algoritmo CUCA (Python)</div>`;
  html += `<div class="algo-trace" role="log" aria-label="Traza de ejecucion del algoritmo" aria-live="polite">`;

  for (const line of (cuca.trace || [])) {
    const cls = traceClass(line);
    html += `<span class="tl ${cls}">${escapeHtml(line)}</span>\n`;
  }

  html += `</div>`;

  // Resultado del consenso
  if (!bet.cuca || Object.keys(votes).length < parts.length) {
    const remaining = parts.length - Object.keys(votes).length;
    html += `
      <div class="consensus-result r-pending" role="status" aria-label="Esperando votos">
        <div class="cr-title">[ESPERANDO] Esperando ${remaining} voto${remaining !== 1 ? 's' : ''}</div>
        <div class="cr-desc">Los fondos están bloqueados. Todavía se necesitan ${remaining} voto(s) para ejecutar el algoritmo CUCA.</div>
      </div>
    `;
  } else if (bet.status === 'CONSENSUS' || bet.status === 'RELEASED') {
    html += `
      <div class="consensus-result r-success" role="alert" aria-label="Consenso unanime alcanzado">
        <div class="cr-title">[OK] Consenso Unánime Alcanzado</div>
        <div style="font-family:var(--font-mono);font-size:28px;color:var(--success);margin:8px 0;font-weight:600;">${escapeHtml(bet.consensus_result || '')}</div>
        <div class="cr-desc">Los ${parts.length} participantes reportaron el mismo resultado. Unanimidad del 100%.</div>
      </div>
    `;
    if (bet.status === 'RELEASED') {
      html += `
        <div style="padding:14px 16px;background:rgba(53,208,127,0.12);border-left:3px solid var(--success);border-radius:8px;text-align:center;font-size:12px;color:var(--text);font-weight:600;margin-top:8px;">
          [OK] <strong>Fondos liberados automáticamente</strong><br/>
          $${Number(bet.pool).toLocaleString('es')} USD distribuidos entre ${parts.length} participante(s)
        </div>
      `;
    } else {
      html += `
        <button class="btn btn-success" style="width:100%;justify-content:center;margin-top:8px"
                id="btn-release-funds"
                aria-label="Liberar fondos manualmente (debería ser automático)">
          [LIBERAR] Fondos (Fallback) — $${Number(bet.pool).toLocaleString('es')} USD
        </button>
      `;
    }
  } else if (bet.status === 'DISPUTE') {
    const lastDispute = bet.last_dispute || {};
    html += `
      <div class="consensus-result r-failure" role="alert" aria-label="Disputa activa sin consenso">
        <div class="cr-title">[DISPUTA] Disputa en Ronda #${round}</div>
        <div class="cr-desc">Se detectó discrepancia en los votos. La ronda se reinició y <strong>todos los participantes deben votar nuevamente</strong> hasta lograr unanimidad.</div>
        ${lastDispute.outliers && lastDispute.outliers.length === 1 ? `
          <div style="margin-top:10px;padding:10px;background:rgba(236,170,0,0.12);border-radius:8px;font-size:11px;">
            <strong>${escapeHtml(lastDispute.outliers[0])}</strong> reportó un resultado distinto. 
            ${strikes[lastDispute.outliers[0]] || 0}/3 discrepancias.
          </div>
        ` : ''}
      </div>
    `;
  }

  content.innerHTML = html;

  // Bind events
  const releaseBtn = document.getElementById('btn-release-funds');
  if (releaseBtn) {
    releaseBtn.addEventListener('click', () => handleReleaseFunds(bet.id));
  }

  const voteForm = document.getElementById('vote-form');
  if (voteForm) {
    voteForm.addEventListener('submit', e => {
      e.preventDefault();
      handleCastVote(bet.id, active.id);
    });
  }
}

function traceClass(line) {
  if (line.includes('CONSENSO ALCANZADO') || line.includes('COINCIDE'))  return 'tl-ok';
  if (line.includes('DISCREPANCIA') || line.includes('DISPUTA'))          return 'tl-err';
  if (line.includes('PENDIENTE'))                                          return 'tl-warn';
  if (line.includes('Iniciando') || line.includes('Ejecutando') || line.includes('Comparando')) return 'tl-cmd';
  return 'tl-info';
}

/* ============================================================
   UI — BLOCKCHAIN
   ============================================================ */

async function refreshBlockchain() {
  const container = document.getElementById('blockchain-container');
  try {
    const data = await api.getBlockchain();
    container.innerHTML = '';
    data.chain.forEach((block, i) => {
      const card = createBlockCard(block);
      card.style.animationDelay = `${i * 20}ms`;
      container.appendChild(card);
    });
  } catch (err) {
    container.innerHTML = `<p class="form-error" role="alert">Error al cargar blockchain: ${escapeHtml(err.message)}</p>`;
  }
}

function createBlockCard(block) {
  const typeLabels = {
    GENESIS:     ['Genesis',           'badge-genesis'],
    BET_CREATED: ['Apuesta Creada',    'badge-bet'],
    VOTE:        ['Voto Emitido',      'badge-vote'],
    DISPUTE:     ['Disputa Detectada', 'badge-dispute'],
    USER_BLOCKED:['Usuario Bloqueado', 'badge-blocked'],
    CONSENSUS:   ['Consenso',          'badge-consensus'],
    RELEASE:     ['Fondos Liberados',  'badge-release'],
  };

  const [typeLabel, badgeClass] = typeLabels[block.block_type] || [block.block_type, 'badge-bet'];
  const isGenesis   = block.block_type === 'GENESIS';
  const isConsensus = block.block_type === 'CONSENSUS' || block.block_type === 'RELEASE';
  const isDispute   = block.block_type === 'DISPUTE' || block.block_type === 'USER_BLOCKED';

  const article = document.createElement('article');
  article.className = `block-card${isGenesis ? ' genesis-card' : ''}${isConsensus ? ' consensus-card' : ''}${isDispute ? ' dispute-card' : ''}`;
  article.setAttribute('role', 'listitem');
  article.setAttribute('aria-label', `Bloque ${block.index}: ${typeLabel}`);

  let dataFields = `
    <div class="block-field">
      <span class="field-label">Hash</span>
      <code class="field-value mono" title="${escapeHtml(block.hash)}">${escapeHtml(truncateHash(block.hash, 26))}</code>
    </div>
    <div class="block-field">
      <span class="field-label">Hash Anterior</span>
      <code class="field-value mono" title="${escapeHtml(block.previous_hash)}">${escapeHtml(truncateHash(block.previous_hash, 26))}</code>
    </div>
    <div class="block-field">
      <span class="field-label">Timestamp</span>
      <span class="field-value">${formatDate(block.timestamp)}</span>
    </div>
    <div class="block-field">
      <span class="field-label">ID Validador</span>
      <span class="field-value mono">${escapeHtml(block.validator_id || '')}</span>
    </div>
  `;

  const d = block.data || {};

  if (block.block_type === 'BET_CREATED') {
    dataFields += `
      <div class="block-field">
        <span class="field-label">Evento</span>
        <span class="field-value">${escapeHtml(d.name || '')}</span>
      </div>
      <div class="block-field">
        <span class="field-label">Pool Bloqueado</span>
        <span class="field-value">$${Number(d.pool || 0).toLocaleString('es')} USD</span>
      </div>
    `;
  }

  if (block.block_type === 'VOTE') {
    dataFields += `
      <div class="block-field">
        <span class="field-label">Votante</span>
        <span class="field-value">@${escapeHtml(d.participant || '')}</span>
      </div>
      <div class="block-field">
        <span class="field-label">Resultado Reportado</span>
        <code class="field-value mono" style="color:var(--color-warning)">${escapeHtml(d.result || '')}</code>
      </div>
    `;
  }

  if (block.block_type === 'CONSENSUS') {
    dataFields += `
      <div class="block-field">
        <span class="field-label">Resultado Unanime</span>
        <code class="field-value mono" style="color:var(--color-success)">${escapeHtml(d.result || '')}</code>
      </div>
      <div class="block-field">
        <span class="field-label">Unanimidad</span>
        <span class="field-value" style="color:var(--color-success)">${d.participants}/${d.participants} participantes</span>
      </div>
    `;
  }

  if (block.block_type === 'RELEASE') {
    dataFields += `
      <div class="block-field">
        <span class="field-label">Fondos Liberados</span>
        <span class="field-value" style="color:var(--color-brand-h)">$${Number(d.pool || 0).toLocaleString('es')} USD</span>
      </div>
    `;
  }

  article.innerHTML = `
    <div class="block-header">
      <span class="block-index" aria-label="Bloque numero ${block.index}">Bloque #${block.index}</span>
      <span class="block-type-badge ${badgeClass}" aria-label="Tipo: ${typeLabel}">${typeLabel}</span>
    </div>
    <div class="block-data">${dataFields}</div>
  `;

  return article;
}

/* ============================================================
   HANDLERS — Acciones del usuario
   ============================================================ */

async function handleCastVote(betId, participantId) {
  const scoreAEl = document.getElementById('score-a');
  const scoreBEl = document.getElementById('score-b');
  const errorEl  = document.getElementById('vote-error');

  const scoreA = parseInt(scoreAEl.value, 10);
  const scoreB = parseInt(scoreBEl.value, 10);

  if (isNaN(scoreA) || isNaN(scoreB) || scoreA < 0 || scoreB < 0) {
    errorEl.textContent = 'Ingresa marcadores validos (numeros enteros no negativos).';
    errorEl.hidden = false;
    return;
  }

  errorEl.hidden = true;

  try {
    const updatedBet = await api.castVote(betId, {
      participant: participantId,
      score_a: scoreA,
      score_b: scoreB,
    });

    if (updatedBet && updatedBet.notice) {
      showToast(updatedBet.notice, updatedBet.user_blocked ? 'error' : 'info');
    } else if (updatedBet && updatedBet.revote_required) {
      showToast('Se detecto disputa. Todos deben votar de nuevo.', 'error');
    } else {
      showToast(`Voto registrado: ${scoreA}-${scoreB}`, 'success');
    }
    await refreshBetDetail();
    await refreshBets();
    await refreshBlockchain();
    await refreshStats();
    await refreshIntegrity();
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    } else {
      showToast(err.message, 'error');
    }
  }
}

async function handleReleaseFunds(betId) {
  try {
    await api.releaseFunds(betId);
    showToast('Fondos liberados exitosamente en la blockchain', 'success');
    await refreshBetDetail();
    await refreshBets();
    await refreshBlockchain();
    await refreshStats();
    await refreshIntegrity();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleCreateBet(e) {
  e.preventDefault();
  const errorEl = document.getElementById('form-error');
  errorEl.hidden = true;

  const name  = document.getElementById('bet-name').value.trim();
  const teamA = document.getElementById('team-a').value.trim();
  const teamB = document.getElementById('team-b').value.trim();
  const pool  = parseFloat(document.getElementById('bet-pool').value);

  const checkedChips = document.querySelectorAll('.picker-chip.selected, .picker-chip.self-user');
  const participants = [...checkedChips].map(c => c.dataset.userId);

  if (!name)  return showError(errorEl, 'El nombre del evento es obligatorio.');
  if (!teamA) return showError(errorEl, 'Ingresa el nombre del Equipo A.');
  if (!teamB) return showError(errorEl, 'Ingresa el nombre del Equipo B.');
  if (teamA.toLowerCase() === teamB.toLowerCase()) return showError(errorEl, 'Los equipos deben ser diferentes.');
  if (isNaN(pool) || pool <= 0) return showError(errorEl, 'El pool debe ser un numero positivo.');
  if (participants.length < 2) return showError(errorEl, 'Selecciona minimo 2 participantes (incluido tu usuario).');

  const active = state.activeUser;

  try {
    await api.createBet({
      name,
      team_a:       teamA,
      team_b:       teamB,
      pool,
      participants,
      created_by:   active ? active.id : '',
    });

    document.getElementById('form-create-bet').reset();
    buildParticipantPicker(); // Reset picker
    closeModal('modal-create');

    showToast(`Apuesta "${name}" creada. Pool bloqueado: $${pool.toLocaleString('es')} USD`, 'success');
    await refreshBets();
    await refreshBlockchain();
    await refreshStats();
  } catch (err) {
    showError(errorEl, err.message);
  }
}

function showError(el, msg) {
  el.textContent = msg;
  el.hidden = false;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function handleValidateChain() {
  try {
    const res = await api.validateBlockchain();
    const content = document.getElementById('integrity-content');
    content.innerHTML = `
      <div class="integrity-result ${res.valid ? 'valid' : 'invalid'}"
           role="status" aria-label="Resultado de la validacion: ${res.valid ? 'Valida' : 'Invalida'}">
        <div class="ir-title">${res.valid ? 'Blockchain Valida' : 'Blockchain Comprometida'}</div>
        <div class="ir-msg">${escapeHtml(res.message)}</div>
      </div>
      <div class="block-field" style="margin-top:16px">
        <span class="field-label">Total de bloques verificados</span>
        <span class="field-value mono" style="font-size:18px;font-weight:800;color:var(--color-accent)">${res.blocks}</span>
      </div>
      <div class="algo-trace" style="margin-top:16px" role="log">
        <span class="tl ${res.valid ? 'tl-ok' : 'tl-err'}">Verificacion SHA-256 de cada bloque...</span>
        <span class="tl ${res.valid ? 'tl-ok' : 'tl-err'}">Verificacion de encadenamiento (previousHash)...</span>
        <span class="tl ${res.valid ? 'tl-ok' : 'tl-err'}">Resultado: ${escapeHtml(res.message)}</span>
      </div>
    `;
    openModal('modal-integrity');
    await refreshIntegrity();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ============================================================
   PARTICIPANTS PICKER (en modal crear apuesta)
   ============================================================ */

function buildParticipantPicker() {
  const picker = document.getElementById('participants-picker');
  const active = state.activeUser;

  if (!picker) return;
  picker.innerHTML = '';

  // Actualizar hint con nombre del creador
  const hintEl = document.getElementById('creator-name-hint');
  if (hintEl && active) hintEl.textContent = active.name;

  state.users.forEach(user => {
    const isSelf    = active && user.id === active.id;
    const chip      = document.createElement('button');
    chip.type       = 'button';
    chip.className  = `picker-chip${isSelf ? ' self-user selected' : ''}`;
    chip.dataset.userId = user.id;
    chip.setAttribute('aria-label', `${isSelf ? 'Tu usuario (incluido automaticamente): ' : 'Seleccionar participante: '}${user.name}`);
    chip.setAttribute('aria-pressed', isSelf ? 'true' : 'false');

    chip.innerHTML = `
      <span class="picker-avatar" style="background:${user.color}" aria-hidden="true">
        ${user.name[0].toUpperCase()}
      </span>
      ${escapeHtml(user.name.split(' ')[0])}
    `;

    if (!isSelf) {
      chip.addEventListener('click', () => {
        const sel = chip.classList.toggle('selected');
        chip.setAttribute('aria-pressed', sel ? 'true' : 'false');
      });
    }

    picker.appendChild(chip);
  });
}

/* ============================================================
   DATA LOADING
   ============================================================ */

async function refreshBets() {
  try {
    const bets  = await api.getBets();
    state.bets  = bets;
    renderBets(bets);
  } catch (err) {
    document.getElementById('bets-container').innerHTML = `
      <div class="empty-state">
        <p class="empty-title">Error de conexion</p>
        <p class="empty-desc">No se pudo conectar con el servidor Flask. Asegurate de que <code>python app.py</code> esta en ejecucion.</p>
      </div>
    `;
    document.getElementById('bets-count').textContent = 'Sin conexion';
  }
}

async function loadInitialData() {
  try {
    // Cargar usuarios desde la API
    const users   = await api.getUsers();
    state.users   = users;

    // Restaurar sesion desde localStorage
    const saved   = state.activeUser;
    if (saved) {
      const still = users.find(u => u.id === saved.id);
      if (still) state.activeUser = still; // refresh data
      else state.activeUser = null;
    }

    renderUserBar(users);
    await refreshBets();
    await refreshBlockchain();
    await refreshStats();
    await refreshIntegrity();
  } catch (err) {
    showToast('No se pudo conectar con el servidor. Inicia app.py primero.', 'error');
    document.getElementById('bets-container').innerHTML = `
      <div class="empty-state">
        <p class="empty-title">Sin conexion con el servidor</p>
        <p class="empty-desc">Ejecuta <code style="color:var(--color-accent)">python app.py</code> en la terminal y recarga la pagina.</p>
      </div>
    `;
    document.getElementById('bets-count').textContent = 'Sin conexion';
  }
}

/* ============================================================
   INIT
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  // ── Modal: crear apuesta ───────────────────────────────
  document.getElementById('btn-create-bet').addEventListener('click', () => {
    buildParticipantPicker();
    openModal('modal-create');
  });

  document.getElementById('btn-cancel-create').addEventListener('click', () => closeModal('modal-create'));
  document.getElementById('btn-close-create').addEventListener('click',  () => closeModal('modal-create'));

  document.getElementById('btn-submit-create').addEventListener('click', (e) => {
    handleCreateBet(e);
  });

  // Handle form submit on Enter
  document.getElementById('form-create-bet').addEventListener('submit', handleCreateBet);

  // ── Modal: detalle ────────────────────────────────────
  document.getElementById('btn-close-detail').addEventListener('click', () => {
    closeModal('modal-detail');
    state.activeBetId = null;
  });

  // ── Modal: integridad ─────────────────────────────────
  document.getElementById('btn-validate-chain').addEventListener('click', handleValidateChain);
  document.getElementById('btn-close-integrity').addEventListener('click', () => closeModal('modal-integrity'));

  // ── Blockchain refresh ────────────────────────────────
  document.getElementById('btn-refresh-chain').addEventListener('click', async () => {
    await refreshBlockchain();
    await refreshStats();
    await refreshIntegrity();
    showToast('Cadena de bloques actualizada', 'info');
  });

  // ── Close on overlay click ────────────────────────────
  document.querySelectorAll('.modal-overlay').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target === el) {
        el.classList.remove('active');
        el.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
      }
    });
  });

  // ── Close on Escape ───────────────────────────────────
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.active').forEach(el => {
        el.classList.remove('active');
        el.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
      });
    }
  });

  // ── Cargar datos iniciales ────────────────────────────
  loadInitialData();
});
