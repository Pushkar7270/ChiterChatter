/* ==========================================================================
   ChiterChatter frontend logic
   Flat 2.0 / Discord-like layout.
   Backend handshake:
     - REST  : /app/user/*   (register, lookup users)
     - WS    : /ws (SockJS) + STOMP (send to /app/chat.send, listen /topic/public)
   Unbuilt features stay as PLACEHOLDERS (toast + console).
   ========================================================================== */

// ----- State -----
let currentUser = null;
let stompClient = null;
let activeConversation = null; // index into conversations[]

// chatId maps to backend ChatModel.chatId. joined tracks membership (backend-enforced).
const conversations = [
  { type: 'dm', name: 'Alice Johnson', preview: 'See you at standup', status: 'online', chatId: null, joined: true },
  { type: 'dm', name: 'Bob Smith', preview: 'PR #42 merged', status: 'away', chatId: null, joined: true },
  { type: 'channel', name: 'general', preview: 'Welcome to the team', status: 'online', chatId: 1, joined: false },
  { type: 'channel', name: 'design', preview: 'New mockups ready', status: 'online', chatId: 2, joined: false },
];

// ----- DOM refs -----
const messagesEl = document.getElementById('messages');
const inputEl = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const toastEl = document.getElementById('toast');
const dmList = document.getElementById('dmList');
const channelList = document.getElementById('channelList');

// ==========================================================================
// 1) LOGIN / REGISTER
// Handshake: POST /app/user/register -> backend saves user -> returns UserModel.
// ==========================================================================
document.getElementById('loginBtn').addEventListener('click', async () => {
  const name = document.getElementById('loginName').value.trim();
  const email = document.getElementById('loginEmail').value.trim();
  if (!name || !email) { showToast('Please enter name and email'); return; }

  const userPayload = { userName: name, email: email, status: 'ONLINE' };
  try {
    const res = await fetch('/app/user/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userPayload),
    });
    if (!res.ok) throw new Error('register failed: ' + res.status);
    currentUser = await res.json();
  } catch (e) {
    console.warn('Backend register failed, using local user:', e);
    currentUser = { userID: Date.now(), userName: name, email: email, status: 'ONLINE' };
  }

  document.getElementById('meName').textContent = currentUser.userName;
  document.getElementById('meAvatar').textContent = (currentUser.userName || '?')[0].toUpperCase();
  document.getElementById('meStatus').textContent = (currentUser.status || 'online').toLowerCase();

  document.getElementById('loginBackdrop').style.display = 'none';
  connectWebSocket();
  renderConversations();
  renderMembers();
});

// ==========================================================================
// 2) WEBSOCKET / STOMP
// ==========================================================================
function connectWebSocket() {
  const socket = new SockJS('/ws');
  stompClient = Stomp.over(socket);
  stompClient.debug = () => {};
  stompClient.connect({}, (frame) => {
    showToast('Connected');
    stompClient.subscribe('/topic/public', (payload) => {
      let msg;
      try { msg = JSON.parse(payload.body); } catch (e) { console.error(e); return; }
      // Only render if a conversation is active
      if (activeConversation !== null) renderMessage(msg);
    });
  }, (err) => {
    console.error('WebSocket error:', err);
    showToast('Chat offline (backend not running?)');
  });
}

// ==========================================================================
// 3) SEND MESSAGE
// ==========================================================================
function sendMessage() {
  const text = inputEl.value.trim();
  if (!text) return;
  if (activeConversation === null) { showToast('Select a conversation first'); return; }
  if (!stompClient || !stompClient.connected) { showToast('Not connected to chat backend'); return; }

  const message = {
    sender: currentUser,
    content: text,
    timestamp: new Date().toISOString(),
  };
  stompClient.send('/app/chat.send', {}, JSON.stringify(message));
  inputEl.value = '';
}

sendBtn.addEventListener('click', sendMessage);
inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMessage(); });

// ==========================================================================
// 4) CONVERSATIONS
// ==========================================================================
function renderConversations() {
  const dms = conversations.filter(c => c.type === 'dm');
  const channels = conversations.filter(c => c.type === 'channel');
  dmList.innerHTML = dms.map((c, i) => convItem(c, conversations.indexOf(c))).join('');
  channelList.innerHTML = channels.map((c) => convItem(c, conversations.indexOf(c))).join('');
}

function convItem(c, idx) {
  const active = activeConversation === idx ? 'active' : '';
  const icon = c.type === 'channel' ? '#' : '';
  const statusDot = c.type === 'dm' ? `<span class="conv-status ${c.status}"></span>` : '';
  return `<li class="${active}" data-idx="${idx}" onclick="selectConversation(${idx})">
    ${c.type === 'channel' ? `<span class="conv-icon">${icon}</span>` : ''}
    <span class="conv-name">${escapeHtml(c.name)}</span>
    ${statusDot}
  </li>`;
}

function selectConversation(idx) {
  activeConversation = idx;
  const c = conversations[idx];
  document.getElementById('chatHash').textContent = c.type === 'channel' ? '#' : '@';
  document.getElementById('chatTitle').textContent = c.name;
  document.getElementById('chatSubtitle').textContent = c.preview;

  const joinBar = document.getElementById('joinBar');
  const joinBtn = document.getElementById('joinBtn');
  if (c.type === 'channel' && !c.joined) {
    joinBar.style.display = 'flex';
    inputEl.disabled = true;
    inputEl.placeholder = `Join #${c.name} to chat`;
    joinBtn.onclick = () => joinChannel(idx);
  } else {
    joinBar.style.display = 'none';
    inputEl.disabled = false;
    inputEl.placeholder = `Message ${c.type === 'channel' ? '#' : '@'}${c.name}`;
  }

  const wc = document.getElementById('welcomeCard');
  if (wc) wc.remove();
  messagesEl.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'msg';
  div.innerHTML = `<div class="avatar">CC</div><div class="body"><div class="meta"><span class="name">ChiterChatter</span><span class="time">now</span></div><div class="content">Welcome to ${c.type === 'channel' ? '#' : '@'}${escapeHtml(c.name)} — this is the start of the conversation.</div></div>`;
  messagesEl.appendChild(div);

  loadMembers(c);
  renderConversations();
}

async function loadMembers(c) {
  const list = document.getElementById('membersList');
  if (!c.chatId) {
    // DMs: show a single member placeholder
    list.innerHTML = '';
    return;
  }
  try {
    const res = await fetch('/chat/members?chatId=' + encodeURIComponent(c.chatId), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error('members failed: ' + res.status);
    const members = await res.json();
    list.innerHTML = members.map(m => `
      <div class="member">
        <div class="avatar">${(m.userName || '?')[0]}<span class="dot ${String(m.status||'').toLowerCase()==='online'?'online':String(m.status||'').toLowerCase()==='away'?'away':'offline'}"></span></div>
        <div><div class="name">${escapeHtml(m.userName)}</div><div class="role">${escapeHtml(m.email || '')}</div></div>
      </div>`).join('');
    document.getElementById('onlineCount').textContent = members.filter(m => String(m.status||'').toLowerCase() === 'online').length;
  } catch (e) {
    console.warn('Load members failed:', e);
    showToast('Could not load members');
  }
}

async function joinChannel(idx) {
  const c = conversations[idx];
  if (!c.chatId || !currentUser) return;
  try {
    const res = await fetch('/chat/join?chatId=' + encodeURIComponent(c.chatId) + '&userId=' + encodeURIComponent(currentUser.userID), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error('join failed: ' + res.status);
    const updated = await res.json();
    c.joined = true;
    conversations[idx].joined = true;
    showToast('Joined #' + c.name);
    selectConversation(idx);
  } catch (e) {
    console.warn('Join failed:', e);
    showToast('Could not join channel');
  }
}

// ==========================================================================
// 5) RENDERING
// ==========================================================================
function renderMessage(msg) {
  const name = (msg.sender && (msg.sender.userName || msg.sender.name)) || 'Unknown';
  const mine = currentUser && msg.sender && (msg.sender.userID === currentUser.userID || msg.sender.userName === currentUser.userName);
  const div = document.createElement('div');
  div.className = 'msg';
  div.innerHTML = `
    <div class="avatar">${escapeHtml(name[0] || '?').toUpperCase()}</div>
    <div class="body">
      <div class="meta">
        <span class="name">${escapeHtml(name)}</span>
        <span class="time">${formatTime(msg.timestamp)}</span>
      </div>
      <div class="content">${escapeHtml(msg.content || '')}</div>
    </div>`;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function formatTime(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  catch (e) { return ''; }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ==========================================================================
// 6) PLACEHOLDERS
// ==========================================================================
function placeholder(feature) {
  console.log('[placeholder] not implemented:', feature);
  showToast(feature + ' is coming soon');
}
window.placeholder = placeholder;

// ==========================================================================
// 7) MEMBERS
// ==========================================================================
function renderMembers() {
  const members = [
    { name: 'Alice Johnson', role: 'Designer', status: 'online' },
    { name: 'Bob Smith', role: 'Engineer', status: 'away' },
    { name: 'Carol Lee', role: 'PM', status: 'online' },
    { name: 'Dan Park', role: 'Engineer', status: 'offline' },
  ];
  document.getElementById('membersList').innerHTML = members.map(m => `
    <div class="member">
      <div class="avatar">${m.name[0]}<span class="dot ${m.status}"></span></div>
      <div><div class="name">${escapeHtml(m.name)}</div><div class="role">${m.role}</div></div>
    </div>`).join('');
  document.getElementById('onlineCount').textContent = members.filter(m => m.status === 'online').length;
}

// ==========================================================================
// 8) TOAST
// ==========================================================================
let toastTimer = null;
function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}