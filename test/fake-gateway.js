// Imitates the Sprites connector gateway for GitHub and Slack, for tests and local runs.
//   const gw = await startFakeGateway({ commits: { 'acme/shop': [commitJson, ...newestFirst] } });
//   process.env.SPRITE_GATEWAY_URL = gw.url;  gw.posted is every Slack message;  gw.push(repo, json) adds a commit
import http from 'node:http';

export async function startFakeGateway({ commits = {}, compares = {}, port = 0, github = true, slack = true, restricted = [] } = {}) {
  const posted = [];
  const seen = [];
  const next = []; // answers to give Slack posts before the normal one: { status, headers, body }
  let origin = '';
  const conn = (provider, id) => ({ provider, id, gateway_base_url: `${origin}/v1/gateway/${provider}/${id}`, usage_snippet: `curl ${origin}/v1/gateway/${provider}/${id}/` });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, origin);
    let body = '';
    for await (const c of req) body += c;
    seen.push({ method: req.method, path: url.pathname + url.search, headers: req.headers });
    const send = (status, json, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(json)); };
    if (req.headers.authorization) return send(400, { error: 'the gateway adds the credential; send no Authorization header' });
    const p = url.pathname;
    if (p === '/v1/gateway/list') return send(200, { connections: [...(github ? [conn('github', 'conn_gh1')] : []), ...(slack ? [conn('slack', 'conn_sl1')] : [])], restricted, available: [] });
    let m;
    if ((m = /^\/v1\/gateway\/github\/conn_gh1\/repos\/([^/]+\/[^/]+)\/(.*)$/.exec(p)) && github) {
      const list = commits[m[1]];
      if (!list) return send(404, { message: 'Not Found' });
      if (m[2] === 'commits' && !list.length) return send(409, { message: 'Git Repository is empty.' }); // as GitHub does
      if (m[2] === 'commits') return send(200, list.slice(0, Number(url.searchParams.get('per_page')) || 30).map(({ files, ...c }) => c));
      const one = /^commits\/(.+)$/.exec(m[2]);
      if (one) { const c = list.find((x) => x.sha.startsWith(one[1])); return c ? send(200, c) : send(422, { message: 'No commit found for SHA' }); }
      const cmp = /^compare\/(.+)\.\.\.(.+)$/.exec(m[2]);
      if (cmp) {
        if (compares[`${cmp[1]}...${cmp[2]}`]) return send(200, compares[`${cmp[1]}...${cmp[2]}`]);
        const from = list.findIndex((x) => x.sha === cmp[1]);
        const to = list.findIndex((x) => x.sha === cmp[2]);
        if (from < 0 || to < 0) return send(404, { message: 'Not Found' });
        const between = list.slice(to, from).reverse();
        return send(200, { status: 'ahead', total_commits: between.length, base_commit: list[from], commits: between.map(({ files, ...c }) => c), files: between.flatMap((c) => c.files || []) });
      }
      return send(404, { message: 'Not Found' });
    }
    if (p === '/v1/gateway/slack/conn_sl1/chat.postMessage' && slack && req.method === 'POST') {
      const canned = next.shift();
      if (canned) return send(canned.status ?? 200, canned.body ?? { ok: false, error: 'unknown' }, canned.headers);
      const msg = JSON.parse(body);
      posted.push(msg);
      return send(200, { ok: true, channel: msg.channel, ts: `${posted.length}.000100` });
    }
    return send(403, { error: 'connection denies all sprites by default' });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  origin = `http://127.0.0.1:${server.address().port}`;
  return { url: `${origin}/v1/gateway`, posted, seen, next, push(repo, json) { (commits[repo] ||= []).unshift(json); }, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}
