/**
 * Cloudflare Worker reverse proxy for Supabase.
 * Routes Auth, REST, Storage, and Realtime requests through Cloudflare's edge
 * so clients on networks that block/throttle *.supabase.co can connect directly.
 */
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '*';
    const corsHeaders = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        request.headers.get('Access-Control-Request-Headers') ||
        'authorization, x-client-info, apikey, content-type, range, prefer',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Max-Age': '86400',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const upstreamBase = env.SUPABASE_URL;
    if (!upstreamBase) {
      return new Response(
        JSON.stringify({ error: 'SUPABASE_URL secret/var is not configured on this Worker.' }),
        { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, upstreamBase);

    // Pass WebSocket upgrades (Supabase Realtime) straight through without wrapping Response
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const wsHeaders = new Headers(request.headers);
      wsHeaders.set('Host', target.host);
      return fetch(target.toString(), {
        headers: wsHeaders,
      });
    }

    const headers = new Headers(request.headers);
    headers.set('Host', target.host);
    headers.delete('cf-connecting-ip');
    headers.delete('cf-ipcountry');
    headers.delete('cf-ray');
    headers.delete('cf-visitor');

    const upstreamResp = await fetch(target.toString(), {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });

    const respHeaders = new Headers(upstreamResp.headers);
    for (const [k, v] of Object.entries(corsHeaders)) {
      respHeaders.set(k, v);
    }
    respHeaders.set('Cache-Control', 'no-store');

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      statusText: upstreamResp.statusText,
      headers: respHeaders,
    });
  },
};
