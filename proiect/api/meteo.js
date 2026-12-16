export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { lat, lng, startDate, endDate } = req.query;

    if (!lat || !lng || !startDate || !endDate) {
      return res.status(400).json({ error: 'Lipsește lat, lng, startDate sau endDate.' });
    }

    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      return res.status(400).json({ error: 'Coordonate invalide.' });
    }
    if (Number.isNaN(new Date(startDate).getTime()) || Number.isNaN(new Date(endDate).getTime())) {
      return res.status(400).json({ error: 'Interval de date invalid.' });
    }

    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${encodeURIComponent(latNum)}&longitude=${encodeURIComponent(lngNum)}&start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}&daily=precipitation_sum&timezone=auto`;

    const r = await fetch(url);
    if (!r.ok) throw new Error('Eroare la preluarea datelor meteo.');

    const data = await r.json();
    const times = data?.daily?.time || [];
    const precip = data?.daily?.precipitation_sum || [];

    const rezultate = times.map((d, index) => ({
      data: d,
      precipitatii: precip[index] || 0
    }));

    return res.status(200).json(rezultate);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
