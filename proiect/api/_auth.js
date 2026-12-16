const SUPA_URL = process.env.SUPABASE_URL || 'https://fgbmyveuixrunftivciu.supabase.co';
const SUPA_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZnYm15dmV1aXhydW5mdGl2Y2l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0Mzg5MTMsImV4cCI6MjA5NTAxNDkxM30.2oKCF6kHiVMSadJIpFRlzOhZ0pqwPBcwfuHaLVpj3Ak';

export async function verifySupabaseUser(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const res = await fetch(`${SUPA_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPA_ANON_KEY
      }
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user && user.id ? user : null;
  } catch (e) {
    return null;
  }
}
