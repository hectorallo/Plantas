// Worker de "Reconocedor de plantas".
// - Sirve la página (carpeta public/) como assets estáticos.
// - POST /api/identify: recibe hasta 5 fotos, las manda a Pl@ntNet con la clave
//   guardada como secreto (PLANTNET_KEY) y suma un resumen de Wikipedia en español.

const PLANTNET = "https://my-api.plantnet.org/v2/identify/all";
const ORGANOS = new Set(["auto", "leaf", "flower", "fruit", "bark"]);
const MAX_FOTOS = 5;
const MAX_BYTES = 8 * 1024 * 1024; // por foto
const UA = "ReconocedorDePlantas/1.0 (app educativa; Cloudflare Worker)";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/identify") {
      if (request.method !== "POST") return json({ error: "Usá POST." }, 405);
      return identificar(request, env);
    }

    // Cualquier otra ruta: archivos de public/
    return env.ASSETS.fetch(request);
  },
};

async function identificar(request, env) {
  if (!env.PLANTNET_KEY) {
    return json({ error: "Falta configurar la clave de Pl@ntNet (secreto PLANTNET_KEY)." }, 500);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "No llegaron las fotos." }, 400);
  }

  const fotos = form.getAll("images").filter((f) => f && typeof f === "object" && "arrayBuffer" in f);
  const organos = form.getAll("organs").map(String);

  if (!fotos.length) return json({ error: "Mandá al menos una foto." }, 400);
  if (fotos.length > MAX_FOTOS) return json({ error: `Máximo ${MAX_FOTOS} fotos por consulta.` }, 400);

  const salida = new FormData();
  for (let i = 0; i < fotos.length; i++) {
    const f = fotos[i];
    if (!/^image\/(jpeg|png)$/.test(f.type)) return json({ error: "Las fotos tienen que ser JPG o PNG." }, 400);
    if (f.size > MAX_BYTES) return json({ error: "Alguna foto es demasiado grande (máx. 8 MB)." }, 400);
    const organo = ORGANOS.has(organos[i]) ? organos[i] : "auto";
    salida.append("images", f, f.name || `foto${i + 1}.jpg`);
    salida.append("organs", organo);
  }

  const q = new URLSearchParams({
    "api-key": env.PLANTNET_KEY,
    lang: "es",
    "nb-results": "5",
    "include-related-images": "false",
  });

  let r;
  try {
    r = await fetch(`${PLANTNET}?${q}`, { method: "POST", body: salida });
  } catch {
    return json({ error: "No pude conectarme con Pl@ntNet. Probá de nuevo." }, 502);
  }

  if (r.status === 404) return json({ resultados: [], noEsPlanta: true });
  if (r.status === 429) return json({ error: "Se agotó el cupo diario de identificaciones. Mañana se renueva." }, 429);
  if (r.status === 401 || r.status === 403) return json({ error: "La clave de Pl@ntNet no es válida." }, 502);
  if (!r.ok) return json({ error: `Pl@ntNet respondió con un error (${r.status}).` }, 502);

  const data = await r.json();

  const resultados = (data.results || []).map((x) => ({
    score: Math.round((x.score || 0) * 100),
    cientifico: x.species?.scientificNameWithoutAuthor || "",
    autor: x.species?.scientificNameAuthorship || "",
    comunes: (x.species?.commonNames || []).slice(0, 4),
    genero: x.species?.genus?.scientificNameWithoutAuthor || "",
    familia: x.species?.family?.scientificNameWithoutAuthor || "",
    gbif: x.gbif?.id || null,
    powo: x.powo?.id || null,
  }));

  const organosDetectados = (data.predictedOrgans || []).map((o) => o.organ);

  let wiki = null;
  if (resultados[0]?.cientifico) wiki = await resumenWikipedia(resultados[0].cientifico);

  return json({
    resultados,
    organosDetectados,
    wiki,
    restantes: data.remainingIdentificationRequests ?? null,
  });
}

async function resumenWikipedia(nombre) {
  // Prueba primero en español y, si no hay artículo, en inglés.
  for (const lang of ["es", "en"]) {
    try {
      const r = await fetch(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(nombre.replace(/ /g, "_"))}`,
        { headers: { "user-agent": UA, accept: "application/json" }, cf: { cacheTtl: 86400 } }
      );
      if (!r.ok) continue;
      const w = await r.json();
      if (w.type === "disambiguation" || !w.extract) continue;
      return {
        lang,
        titulo: w.title || nombre,
        texto: w.extract,
        url: w.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(nombre)}`,
      };
    } catch {
      /* sigue con el próximo idioma */
    }
  }
  return null;
}
