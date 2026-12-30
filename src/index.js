const REPO = 'aiden12910-12910/the-website';
const FILE_PATH = 'public/js/allowed-emails.json';
const API_BASE = 'https://api.github.com';

function ghHeaders(env, extra) {
  return {
    'Authorization': `Bearer ${env.MY_GITHUB_TOKEN}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'the-website-worker',
    ...(extra || {})
  };
}

function b64ToUtf8(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function readAllowedEmails(env) {
  const res = await fetch(`${API_BASE}/repos/${REPO}/contents/${FILE_PATH}`, {
    headers: ghHeaders(env)
  });
  if (!res.ok) throw new Error('Failed to read allowed-emails.json');
  const data = await res.json();
  const content = JSON.parse(b64ToUtf8(data.content));
  return { content, sha: data.sha };
}

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json' }
  });
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

function isSameOriginRequest(request, url) {
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (secFetchSite && !['same-origin', 'same-site', 'none'].includes(secFetchSite)) {
    return false;
  }

  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) {
    return false;
  }

  return true;
}

async function handleCheckEmail(request, env) {
  let body;
  try { body = await request.json(); } catch (e) { return jsonResponse({ error: 'Invalid JSON' }, 400); }
  const email = String(body && body.email || '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    return jsonResponse({ error: 'Invalid email format' }, 400);
  }
  if (!env.MY_GITHUB_TOKEN) return jsonResponse({ error: 'Service not configured' }, 500);

  try {
    const { content, sha } = await readAllowedEmails(env);
    const developers = (content.developers || []).map(e => String(e).toLowerCase());
    const users = (content.users || []).map(e => String(e).toLowerCase());

    if (developers.includes(email)) return jsonResponse({ ok: true, role: 'developer', email });
    if (users.includes(email)) return jsonResponse({ ok: true, role: 'user', email });

    content.users = content.users || [];
    if (!content.users.map(e => String(e).toLowerCase()).includes(email)) {
      content.users.push(email);
    }
    const newB64 = utf8ToB64(JSON.stringify(content, null, 2));

    const putRes = await fetch(`${API_BASE}/repos/${REPO}/contents/${FILE_PATH}`, {
      method: 'PUT',
      headers: ghHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        message: `auto-add user: ${email}`,
        content: newB64,
        sha
      })
    });

    if (!putRes.ok) {
      return jsonResponse({ ok: true, role: 'user', email, warning: 'auto-add failed' });
    }
    return jsonResponse({ ok: true, role: 'user', email, added: true });
  } catch (err) {
    return jsonResponse({ error: 'Internal error' }, 500);
  }
}

async function isIssueReportsEnabled(env) {
  const res = await fetch(`${API_BASE}/repos/${REPO}/contents/issue-reports.json`, {
    headers: ghHeaders(env)
  });
  if (!res.ok) throw new Error('Failed to read issue-reports.json');
  const data = await res.json();
  const config = JSON.parse(b64ToUtf8(data.content));
  return config.enabled === true;
}

async function handleLogIssue(request, env) {
  let body;
  try { body = await request.json(); } catch (e) { return jsonResponse({ error: 'Invalid JSON' }, 400); }

  const rawTitle = body && body.title;
  const rawBody = body && body.body;
  const type = typeof (body && body.type) === 'string' ? body.type : 'log';
  const rawEmail = (body && body.email) || '';

  if (typeof rawTitle !== 'string' || !rawTitle.trim() || typeof rawBody !== 'string' || !rawBody.trim()) {
    return jsonResponse({ error: 'Missing title or body' }, 400);
  }

  const title = rawTitle.trim().slice(0, 256);
  const issueBody = rawBody.slice(0, 60000);
  const email = String(rawEmail).trim().toLowerCase().slice(0, 254);
  if (email && !isValidEmail(email)) {
    return jsonResponse({ error: 'Invalid email format' }, 400);
  }

  if (!env.MY_GITHUB_TOKEN) return jsonResponse({ error: 'Service not configured' }, 500);

  try {
    if (!(await isIssueReportsEnabled(env))) {
      return jsonResponse({ error: 'Issue reports are currently disabled' }, 503);
    }
  } catch (err) {
    return jsonResponse({ error: 'Unable to verify issue report status; submissions are blocked' }, 503);
  }

  const labelsByType = {
    log: ['User-Log'],
    comment: ['comment'],
    message: ['message'],
    error: ['error']
  };
  const labels = labelsByType[type] || ['no-name'];
  const issue = {
    title,
    body: email ? `**Reporter Email:** ${email}\n\n---\n\n${issueBody}` : issueBody,
    labels
  };

  const post = (payload) => fetch(`${API_BASE}/repos/${REPO}/issues`, {
    method: 'POST',
    headers: ghHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });

  try {
    let res = await post(issue);
    let text = await res.text();

    if (res.status === 422 && /label/i.test(text)) {
      res = await post({ title: issue.title, body: issue.body });
      text = await res.text();
    }

    if (!res.ok) return jsonResponse({ error: 'GitHub API error' }, res.status);

    let data;
    try { data = JSON.parse(text); } catch (e) { return jsonResponse({ error: 'Invalid response from GitHub' }, 502); }
    return jsonResponse({ ok: true, data: { number: data.number, url: data.html_url } });
  } catch (err) {
    return jsonResponse({ error: 'Internal error' }, 500);
  }
}

async function handleTriggerClearIssues(request, env) {
  let body;
  try { body = await request.json(); } catch (e) { return jsonResponse({ error: 'Invalid JSON' }, 400); }
  const email = String(body && body.email || '').trim().toLowerCase();
  if (!env.MY_GITHUB_TOKEN) return jsonResponse({ error: 'Service not configured' }, 500);

  try {
    const { content } = await readAllowedEmails(env);
    const developers = (content.developers || []).map(e => String(e).toLowerCase());
    if (!isValidEmail(email) || !developers.includes(email)) return jsonResponse({ error: 'Forbidden' }, 403);

    const res = await fetch(`${API_BASE}/repos/${REPO}/dispatches`, {
      method: 'POST',
      headers: ghHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ event_type: 'clear-issues' })
    });
    if (!res.ok) {
      return jsonResponse({ error: 'GitHub API error' }, res.status);
    }
    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ error: 'Internal error' }, 500);
  }
}



export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }
      if (!isSameOriginRequest(request, url)) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
    }

    if (url.pathname === '/api/check-email' && request.method === 'POST') return handleCheckEmail(request, env);
    if (url.pathname === '/api/log-issue' && request.method === 'POST') return handleLogIssue(request, env);
    if (url.pathname === '/api/trigger-clear-issues' && request.method === 'POST') return handleTriggerClearIssues(request, env);

    const response = await env.ASSETS.fetch(request);
    if (response.status === 404) {
      const notFound = await env.ASSETS.fetch(new Request(new URL('/404.html', url), request));
      if (notFound.ok) {
        return new Response(notFound.body, {
          status: 404,
          headers: notFound.headers
        });
      }
    }
    return response;
  }
};
