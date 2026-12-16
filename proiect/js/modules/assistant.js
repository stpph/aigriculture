import { getAuthHeaders } from '../config.js';
import { state } from '../state.js';
import { escapeHTML } from '../utils/dom.js';

export function sugestieChat(text) {
  const input = document.getElementById('chat-input');
  if (!input) return;
  input.value = text;
  trimiteChat();
}

export function addChatMsg(text, role) {
  const cont = document.getElementById('chat-messages');
  if (!cont) return;
  const div = document.createElement('div');
  div.className = `chat-msg chat-${role}`;
  div.innerHTML = role === 'ai'
    ? `<div class="chat-avatar"><i class="ti ti-robot"></i></div><div class="chat-bubble">${escapeHTML(text).replace(/\n/g, '<br>')}</div>`
    : `<div class="chat-bubble chat-user-bubble">${escapeHTML(text)}</div>`;
  cont.appendChild(div);
  cont.scrollTop = cont.scrollHeight;
}

export async function trimiteChat() {
  const input = document.getElementById('chat-input');
  if (!input || !state.currentUser) return;
  const msg = input.value.trim();
  if (!msg) return;

  const userId = state.currentUser.id;
  const chatData = localStorage.getItem('chat_reset_' + userId);
  const azi = new Date().toDateString();

  if (chatData !== azi) {
    localStorage.setItem('chat_count_' + userId, '0');
    localStorage.setItem('chat_reset_' + userId, azi);
  }

  const countCurent = parseInt(localStorage.getItem('chat_count_' + userId) || '0', 10);
  if (state.userPlan === 'gratuit' && countCurent >= 3) {
    addChatMsg('Ai atins limita de 3 mesaje pe zi pentru planul gratuit. Revino mâine sau upgradează la Pro pentru mesaje nelimitate.', 'ai');
    return;
  }

  input.value = '';
  addChatMsg(msg, 'user');
  localStorage.setItem('chat_count_' + userId, String(countCurent + 1));

  const totalHa = state.parceleData.reduce((s, p) => s + (parseFloat(p.suprafata_ha) || 0), 0).toFixed(1);
  const culturi = [...new Set(state.parceleData.map(p => p.cultura).filter(Boolean))].join(', ') || 'nedefinite';
  const farmContext = `Fermierul are ${state.parceleData.length} parcele (${totalHa} ha total). Culturi: ${culturi}. Judetul: ${state.currentUser?.user_metadata?.judet || 'Romania'}.`;

  state.chatHistory.push({ role: 'user', content: msg });
  if (state.chatHistory.length > 20) state.chatHistory = state.chatHistory.slice(-20);

  const typingId = 'typing-' + Date.now();
  const cont = document.getElementById('chat-messages');
  cont.innerHTML += '<div class="chat-msg chat-ai" id="' + typingId + '"><div class="chat-avatar"><i class="ti ti-robot"></i></div><div class="chat-bubble"><i class="ti ti-dots" style="animation:spin 1s linear infinite"></i> Se gandeste...</div></div>';
  cont.scrollTop = cont.scrollHeight;

  try {
    const messages = [
      { role: 'system', content: 'Esti un asistent agronomic expert pentru fermieri romani. ' + farmContext + ' Raspunzi in romana, concis si practic.' }
    ];
    state.chatHistory.forEach(m => {
      if (m.role === 'user' || m.role === 'assistant') messages.push({ role: m.role, content: String(m.content || '') });
    });

    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch('/api/groq', {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: 'llama-3.3-70b-versatile', max_tokens: 1000, messages })
    });
    const data = await response.json();
    document.getElementById(typingId)?.remove();
    if (!response.ok) {
      addChatMsg(data.error || 'Eroare la generarea răspunsului.', 'ai');
      return;
    }
    const reply = data.choices?.[0]?.message?.content || 'Nu am putut genera un raspuns.';
    state.chatHistory.push({ role: 'assistant', content: reply });
    addChatMsg(reply, 'ai');
  } catch (e) {
    document.getElementById(typingId)?.remove();
    addChatMsg('Eroare de conexiune. Verificati conexiunea la internet.', 'ai');
    console.error('Groq error:', e);
  }
}
