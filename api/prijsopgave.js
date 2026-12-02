// Opslag voor de interne prijsopgave-tool (AK Kozijntechniek).
// Bereikbaar via /prijsopgave/api (zie vercel.json). Controleert zelf het wachtwoord,
// ook als de middleware om wat voor reden dan ook niet draait.
// Benodigde variabelen in Vercel: PRIJSOPGAVE_WACHTWOORD, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
const KEY = 'ak:prijsopgave:state';
const REV = 'ak:prijsopgave:rev';
const HIST = 'ak:prijsopgave:history';

function authorized(req) {
  const pass = process.env.PRIJSOPGAVE_WACHTWOORD;
  const auth = req.headers['authorization'] || '';
  if (!pass || !auth.startsWith('Basic ')) return false;
  try {
    const dec = Buffer.from(auth.slice(6), 'base64').toString('utf8');
    return dec.slice(dec.indexOf(':') + 1) === pass;
  } catch (e) { return false; }
}

async function redis(cmds) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  const r = await fetch(url.replace(/\/$/, '') + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error('Upstash ' + r.status);
  const out = await r.json();
  return out.map(function (x) { if (x.error) throw new Error(x.error); return x.result; });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (!authorized(req)) {
    res.setHeader('WWW-Authenticate', 'Basic realm="AK Kozijntechniek prijsopgave", charset="UTF-8"');
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) ||
      !(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)) {
    return res.status(503).json({ error: 'not_configured' });
  }
  try {
    if (req.method === 'GET') {
      const [state, rev] = await redis([['GET', KEY], ['GET', REV]]);
      return res.status(200).json({ state: state ? JSON.parse(state) : null, rev: Number(rev || 0) });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      if (!body || typeof body.state !== 'object' || !body.state || !Array.isArray(body.state.items)) {
        return res.status(400).json({ error: 'bad_request' });
      }
      const [current, curRev] = await redis([['GET', KEY], ['GET', REV]]);
      const rev = Number(curRev || 0);
      if (Number(body.baseRev || 0) !== rev) {
        return res.status(409).json({ error: 'conflict', state: current ? JSON.parse(current) : null, rev: rev });
      }
      const next = rev + 1;
      const cmds = [['SET', KEY, JSON.stringify(body.state)], ['SET', REV, String(next)]];
      if (current) cmds.push(['LPUSH', HIST, current], ['LTRIM', HIST, '0', '19']);
      await redis(cmds);
      return res.status(200).json({ rev: next });
    }
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) {
    return res.status(502).json({ error: 'storage_error' });
  }
};
