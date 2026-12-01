import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const normalizeWord = (value: string) =>
  value.normalize("NFC").toLocaleLowerCase("tr-TR");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Sunucu yapılandırması eksik." }, 500);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Giriş yapmalısın." }, 401);
  const authCheck = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!authCheck.ok) return json({ error: "Oturum doğrulanamadı." }, 401);

  let body: { word?: string };
  try { body = await req.json(); } catch { return json({ error: "Geçersiz istek." }, 400); }
  const word = typeof body.word === "string" ? body.word.trim() : "";
  if (!word || word.length > 40 || !/^\p{L}+$/u.test(word)) {
    return json({ error: "Yalnızca tek bir kelime (en fazla 40 harf) doğrulanabilir." }, 400);
  }

  const normalized = normalizeWord(word);
  const serviceHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };
  const cacheUrl = `${url}/rest/v1/word_chain_dictionary_cache?normalized_word=eq.${encodeURIComponent(normalized)}&select=is_valid,expires_at`;

  try {
    const cacheResponse = await fetch(cacheUrl, { headers: serviceHeaders });
    if (cacheResponse.ok) {
      const rows = await cacheResponse.json();
      if (rows.length && new Date(rows[0].expires_at).getTime() > Date.now()) {
        return json({ valid: rows[0].is_valid, cached: true, provider: "TDK Güncel Türkçe Sözlük" });
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    let dictionaryResponse: Response;
    try {
      dictionaryResponse = await fetch(`https://sozluk.gov.tr/gts?ara=${encodeURIComponent(word)}`, {
        signal: controller.signal,
        headers: { Accept: "application/json", "User-Agent": "OrtakRoman-WordGame/1.0" },
      });
    } finally { clearTimeout(timeout); }

    let valid = false;
    if (dictionaryResponse.status === 404) {
      valid = false;
    } else if (dictionaryResponse.ok) {
      const data = await dictionaryResponse.json();
      if (!Array.isArray(data)) {
        return json({ valid: null, retryable: true, error: "Sözlük yanıtı doğrulanamadı." }, 503);
      }
      valid = data.some((entry: Record<string, unknown>) => {
        const headword = typeof entry.madde_duz === "string" ? entry.madde_duz : entry.madde;
        return typeof headword === "string" && normalizeWord(headword) === normalized;
      });
    } else {
      return json({ valid: null, retryable: true, error: "Türk Dil Kurumu sözlüğüne şu anda ulaşılamıyor." }, 503);
    }

    const cache = {
      normalized_word: normalized,
      is_valid: valid,
      provider: "TDK Güncel Türkçe Sözlük",
      checked_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + (valid ? 7 : 1) * 86400000).toISOString(),
    };
    const cacheWrite = await fetch(`${url}/rest/v1/word_chain_dictionary_cache?on_conflict=normalized_word`, {
      method: "POST",
      headers: { ...serviceHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(cache),
    });
    if (!cacheWrite.ok) {
      return json({ valid: null, retryable: true, error: "Sözlük doğrulama kaydı oluşturulamadı." }, 503);
    }
    return json({ valid, cached: false, provider: "TDK Güncel Türkçe Sözlük" });
  } catch {
    return json({ valid: null, retryable: true, error: "Sözlük bağlantısı kurulamadı. Kelime puanlanmadı; tekrar deneyebilirsin." }, 503);
  }
});
