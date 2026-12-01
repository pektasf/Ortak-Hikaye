import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function normalizeWord(value: string) {
  return value.normalize("NFC").trim().toLocaleLowerCase("tr-TR");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Sunucu yapılandırması eksik." }, 500);

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Giriş yapmalısın." }, 401);

  const authCheck = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authHeader },
  });
  if (!authCheck.ok) return json({ error: "Oturum doğrulanamadı." }, 401);

  let input: { word?: string };
  try { input = await req.json(); } catch { return json({ error: "Geçersiz istek." }, 400); }
  const raw = typeof input.word === "string" ? input.word.trim() : "";
  if (!raw || raw.length > 40 || !/^[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+$/u.test(raw)) {
    return json({ error: "Yalnızca tek bir Türkçe kelime (en fazla 40 harf) doğrulanabilir." }, 400);
  }

  const normalized = normalizeWord(raw);
  const restHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  const cacheUrl = `${supabaseUrl}/rest/v1/word_chain_dictionary_cache?normalized_word=eq.${encodeURIComponent(normalized)}&select=is_valid,expires_at`;
  try {
    const cached = await fetch(cacheUrl, { headers: restHeaders });
    if (cached.ok) {
      const rows = await cached.json();
      if (rows.length && new Date(rows[0].expires_at).getTime() > Date.now()) {
        return json({ valid: rows[0].is_valid, cached: true, provider: "TDK Güncel Türkçe Sözlük" });
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    let response: Response;
    try {
      response = await fetch(`https://sozluk.gov.tr/gts?ara=${encodeURIComponent(raw)}`, {
        signal: controller.signal,
        headers: { "Accept": "application/json", "User-Agent": "OrtakRoman-WordGame/1.0" },
      });
    } finally { clearTimeout(timeout); }

    if (response.status === 404) {
      const negativeCache = {
        normalized_word: normalized,
        is_valid: false,
        provider: "TDK Güncel Türkçe Sözlük",
        checked_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      await fetch(`${supabaseUrl}/rest/v1/word_chain_dictionary_cache?on_conflict=normalized_word`, {
        method: "POST",
        headers: { ...restHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(negativeCache),
      });
      return json({ valid: false, cached: false, provider: "TDK Güncel Türkçe Sözlük" });
    }
    if (!response.ok) {
      return json({ valid: null, retryable: true, error: "Türk Dil Kurumu sözlüğüne şu anda ulaşılamıyor." }, 503);
    }
    const payload = await response.json();
    if (!Array.isArray(payload)) {
      return json({ valid: null, retryable: true, error: "Sözlük yanıtı doğrulanamadı." }, 503);
    }

    const valid = payload.some((entry: Record<string, unknown>) => {
      const headword = typeof entry.madde_duz === "string" ? entry.madde_duz : entry.madde;
      return typeof headword === "string" && normalizeWord(headword) === normalized;
    });

    const cachePayload = {
      normalized_word: normalized,
      is_valid: valid,
      provider: "TDK Güncel Türkçe Sözlük",
      checked_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + (valid ? 7 : 1) * 24 * 60 * 60 * 1000).toISOString(),
    };
    await fetch(`${supabaseUrl}/rest/v1/word_chain_dictionary_cache?on_conflict=normalized_word`, {
      method: "POST",
      headers: { ...restHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(cachePayload),
    });

    return json({ valid, cached: false, provider: "TDK Güncel Türkçe Sözlük" });
  } catch {
    return json({ valid: null, retryable: true, error: "Sözlük bağlantısı kurulamadı. Kelime puanlanmadı; tekrar deneyebilirsin." }, 503);
  }
});
