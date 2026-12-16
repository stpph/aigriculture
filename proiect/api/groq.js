import { verifySupabaseUser } from './_auth.js';

const ALLOWED_MODELS = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant'
]);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await verifySupabaseUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Autentificare necesară.' });
  }

  if (!process.env.GROQ_KEY) {
    return res.status(500).json({ error: 'Lipsește configurarea GROQ_KEY.' });
  }

  const { model, max_tokens, messages } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Mesajele lipsesc sau sunt invalide.' });
  }

  const safeModel = ALLOWED_MODELS.has(model) ? model : 'llama-3.3-70b-versatile';
  const safeMaxTokens = Math.min(Math.max(parseInt(max_tokens, 10) || 1000, 50), 1500);
  const safeMessages = messages.slice(-22).map(m => ({
    role: ['system', 'user', 'assistant'].includes(m?.role) ? m.role : 'user',
    content: String(m?.content || '').slice(0, 4000)
  }));

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + process.env.GROQ_KEY
      },
      body: JSON.stringify({
        model: safeModel,
        max_tokens: safeMaxTokens,
        messages: safeMessages
      })
    });
    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data?.error?.message || 'Eroare Groq API.' });
    }
    return res.status(200).json(data);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
