import { verifySupabaseUser } from './_auth.js';

let cachedToken = null;
let tokenExpiresAt = 0;

/* ---------- EVALSCRIPTS PENTRU FIECARE INDICE ---------- */
const EVALSCRIPTS = {
  ndvi: `
  //VERSION=3
  function setup() {
    return { input: ["B04", "B08", "dataMask"], output: { bands: 4 } };
  }
  function evaluatePixel(sample) {
    if (sample.dataMask === 0) return [0, 0, 0, 0];
    let v = (sample.B08 - sample.B04) / (sample.B08 + sample.B04);
    if (v < 0.1) return [0.45, 0.26, 0.12, 1];
    if (v < 0.3) return [0.90, 0.75, 0.25, 1];
    if (v < 0.5) return [0.55, 0.78, 0.25, 1];
    if (v < 0.7) return [0.20, 0.65, 0.25, 1];
    return [0.05, 0.40, 0.15, 1];
  }`,

  ndre: `
  //VERSION=3
  function setup() {
    return { input: ["B05", "B08", "dataMask"], output: { bands: 4 } };
  }
  function evaluatePixel(sample) {
    if (sample.dataMask === 0) return [0, 0, 0, 0];
    let v = (sample.B08 - sample.B05) / (sample.B08 + sample.B05);
    if (v < 0.1) return [0.80, 0.25, 0.15, 1];
    if (v < 0.2) return [0.95, 0.60, 0.10, 1];
    if (v < 0.3) return [0.90, 0.90, 0.20, 1];
    if (v < 0.4) return [0.40, 0.75, 0.25, 1];
    return [0.10, 0.50, 0.15, 1];
  }`,

  ndmi: `
  //VERSION=3
  function setup() {
    return { input: ["B08", "B11", "dataMask"], output: { bands: 4 } };
  }
  function evaluatePixel(sample) {
    if (sample.dataMask === 0) return [0, 0, 0, 0];
    let v = (sample.B08 - sample.B11) / (sample.B08 + sample.B11);
    if (v < -0.2) return [0.65, 0.25, 0.05, 1];
    if (v < 0.0)  return [0.90, 0.75, 0.40, 1];
    if (v < 0.2)  return [0.90, 0.90, 0.50, 1];
    if (v < 0.4)  return [0.25, 0.65, 0.55, 1];
    return [0.05, 0.30, 0.60, 1];
  }`,

  rgb: `
  //VERSION=3
  function setup() {
    return { input: ["B02", "B03", "B04", "dataMask"], output: { bands: 4 } };
  }
  function evaluatePixel(sample) {
    if (sample.dataMask === 0) return [0, 0, 0, 0];
    return [sample.B04 * 2.5, sample.B03 * 2.5, sample.B02 * 2.5, 1];
  }`
};

const STATS_EVALSCRIPT = `
  //VERSION=3
  function setup() {
    return {
      input: [{ bands: ["B04", "B08", "dataMask"] }],
      output: [
        { id: "ndvi", bands: 1 },
        { id: "dataMask", bands: 1 }
      ]
    };
  }
  function evaluatePixel(sample) {
    const denom = sample.B08 + sample.B04;
    const val = denom > 0 ? (sample.B08 - sample.B04) / denom : 0;
    return {
      ndvi: [val],
      dataMask: [sample.dataMask]
    };
  }`;

async function getCopernicusToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const clientId = process.env.COPERNICUS_CLIENT_ID;
  const clientSecret = process.env.COPERNICUS_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('Lipsește COPERNICUS_CLIENT_ID sau COPERNICUS_CLIENT_SECRET.');
  }

  const res = await fetch('https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret
    })
  });

  const data = await res.json();
  if (!res.ok) throw new Error('Eroare autentificare CDSE');

  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + ((data.expires_in || 3600) - 60) * 1000;
  return cachedToken;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await verifySupabaseUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Autentificare necesară.' });
  }

  try {
    const { bbox, data, indice, geometry, mode, from, to } = req.query;
    if (!bbox) {
      return res.status(400).json({ error: 'Lipsește bbox.' });
    }

    const bboxArray = String(bbox).split(',').map(Number);
    if (bboxArray.length !== 4 || bboxArray.some(n => !Number.isFinite(n))) {
      return res.status(400).json({ error: 'Format bbox invalid.' });
    }

    const boundsObj = {
      bbox: bboxArray,
      properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/4326' }
    };

    if (geometry) {
      try {
        boundsObj.geometry = JSON.parse(geometry);
      } catch (e) {
        console.warn('Geometria trimisă nu este un JSON valid, se folosește doar bbox.');
      }
    }

    const token = await getCopernicusToken();

    if (mode === 'dates') {
      if (!from || !to || Number.isNaN(new Date(from).getTime()) || Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: 'Interval from/to invalid.' });
      }
      const maxCloud = Math.min(100, Math.max(0, Number(req.query.maxCloud ?? 40)));
      const fromIso = new Date(from).toISOString().split('T')[0] + 'T00:00:00Z';
      const toIso = new Date(to).toISOString().split('T')[0] + 'T23:59:59Z';

      const dateMap = new Map();
      let nextToken = null;
      for (let page = 0; page < 2; page++) {
        const body = {
          bbox: bboxArray,
          datetime: `${fromIso}/${toIso}`,
          collections: ['sentinel-2-l2a'],
          limit: 100,
          fields: {
            include: ['id', 'properties.datetime', 'properties.eo:cloud_cover'],
            exclude: ['geometry', 'assets', 'links']
          }
        };
        if (nextToken !== null) body.next = nextToken;

        const catRes = await fetch('https://sh.dataspace.copernicus.eu/api/v1/catalog/1.0.0/search', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body)
        });

        if (!catRes.ok) {
          if (page === 0) {
            return res.status(catRes.status).json({ error: 'Nu s-au putut căuta datele Sentinel-2.' });
          }
          break;
        }

        const catJson = await catRes.json();
        const features = Array.isArray(catJson.features) ? catJson.features : [];
        for (const f of features) {
          const dt = f?.properties?.datetime;
          const cc = f?.properties?.['eo:cloud_cover'];
          if (!dt || (typeof cc === 'number' && cc > maxCloud)) continue;
          const day = String(dt).slice(0, 10);
          const cloudVal = typeof cc === 'number' ? Number(cc.toFixed(1)) : null;
          const prev = dateMap.get(day);
          if (!prev || (cloudVal !== null && (prev.cloudCover === null || cloudVal < prev.cloudCover))) {
            dateMap.set(day, { data: day, cloudCover: cloudVal });
          }
        }

        nextToken = catJson?.context?.next ?? null;
        if (nextToken === null) break;
      }

      const dates = [...dateMap.values()].sort((a, b) => b.data.localeCompare(a.data));
      return res.status(200).json(dates);
    }

    if (mode === 'stats') {
      if (!from || !to || Number.isNaN(new Date(from).getTime()) || Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: 'Interval from/to invalid.' });
      }
      const statsRes = await fetch('https://sh.dataspace.copernicus.eu/api/v1/statistics', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          input: {
            bounds: boundsObj,
            data: [{
              type: 'sentinel-2-l2a',
              dataFilter: {
                mosaickingOrder: 'leastCC',
                maxCloudCoverage: 50
              }
            }]
          },
          aggregation: {
            timeRange: {
              from: new Date(from).toISOString().split('T')[0] + 'T00:00:00Z',
              to: new Date(to).toISOString().split('T')[0] + 'T23:59:59Z'
            },
            aggregationInterval: { of: 'P10D' },
            evalscript: STATS_EVALSCRIPT,
            resx: 20,
            resy: 20
          }
        })
      });

      if (!statsRes.ok) {
        return res.status(statsRes.status).json({ error: 'Nu s-au putut prelua statisticile NDVI.' });
      }
      const statsJson = await statsRes.json();
      const series = (statsJson.data || [])
        .map(item => {
          const stats = item?.outputs?.ndvi?.bands?.B0?.stats;
          const mean = stats?.mean;
          const sampleCount = stats?.sampleCount || 0;
          const noDataCount = stats?.noDataCount || 0;
          if (typeof mean !== 'number' || !Number.isFinite(mean) || sampleCount <= noDataCount) return null;
          return {
            data: String(item.interval?.from || '').slice(0, 10),
            ndvi: Number(Math.max(-0.2, Math.min(1, mean)).toFixed(3))
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.data.localeCompare(b.data));

      return res.status(200).json(series);
    }

    if (!data) {
      return res.status(400).json({ error: 'Lipsește data.' });
    }

    const targetDate = new Date(data);
    if (Number.isNaN(targetDate.getTime())) {
      return res.status(400).json({ error: 'Format data invalid.' });
    }

    const indiceKey = String(indice || 'ndvi').toLowerCase();
    const evalscript = EVALSCRIPTS[indiceKey] || EVALSCRIPTS.ndvi;

    const startDate = new Date(targetDate);
    startDate.setDate(startDate.getDate() - 3);
    const endDate = new Date(targetDate);
    endDate.setDate(endDate.getDate() + 3);

    const fromIso = startDate.toISOString().split('T')[0] + 'T00:00:00Z';
    const toIso = endDate.toISOString().split('T')[0] + 'T23:59:59Z';

    const copernicusRes = await fetch('https://sh.dataspace.copernicus.eu/api/v1/process', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        input: {
          bounds: boundsObj,
          data: [{
            type: 'sentinel-2-l2a',
            dataFilter: {
              timeRange: { from: fromIso, to: toIso },
              maxCloudCoverage: 50,
              mosaickingOrder: 'mostRecent'
            },
            processing: {
              upsampling: 'BICUBIC',
              downsampling: 'BICUBIC'
            }
          }]
        },
        output: {
          width: 1024,
          height: 1024,
          responses: [{ identifier: 'default', format: { type: 'image/png' } }]
        },
        evalscript
      })
    });

    if (!copernicusRes.ok) {
      return res.status(404).json({ error: 'Nu există imagini curate (sub 50% nori) pentru perioada respectivă.' });
    }

    const arrayBuffer = await copernicusRes.arrayBuffer();
    const base64Image = `data:image/png;base64,${Buffer.from(arrayBuffer).toString('base64')}`;

    return res.status(200).json({
      url: base64Image,
      bounds: [[bboxArray[1], bboxArray[0]], [bboxArray[3], bboxArray[2]]]
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
