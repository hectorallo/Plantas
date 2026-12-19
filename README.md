# Reconocedor de plantas

App web que identifica plantas a partir de fotos usando la API de **Pl@ntNet**, con un resumen de **Wikipedia**. Corre en **Cloudflare Workers**: el Worker sirve la página y llama a Pl@ntNet con tu clave guardada como secreto, así la clave nunca llega al navegador.

```
public/index.html   → la página (fotos, resultados, historial)
src/worker.js       → POST /api/identify → Pl@ntNet + Wikipedia
wrangler.jsonc      → configuración del Worker
```

## 1. Conseguir la clave de Pl@ntNet

1. Creá una cuenta en https://my.plantnet.org
2. En tu panel, copiá tu **API key** privada.
   El plan gratuito tiene un cupo diario de identificaciones (la app te avisa cuando se agota).

## 2. Subir a GitHub

Creá un repo nuevo (por ejemplo `reconocedor-plantas`) y subí todos estos archivos.

## 3. Conectarlo en Cloudflare

En el panel de Cloudflare: **Workers & Pages → Create → Import a repository**, elegí el repo.
- Build command: dejalo vacío
- Deploy command: `npx wrangler deploy`

Cada vez que hagas push a GitHub se vuelve a publicar solo.

## 4. Cargar la clave como secreto

En el Worker: **Settings → Variables and Secrets → Add**
- Tipo: **Secret**
- Nombre: `PLANTNET_KEY`
- Valor: tu API key de Pl@ntNet

Guardá y volvé a desplegar. Listo: la app queda en `https://reconocedor-plantas.<tu-subdominio>.workers.dev`.

> Alternativa por terminal: `npm install`, `npx wrangler secret put PLANTNET_KEY` y `npx wrangler deploy`.

## Probar en tu compu

Creá un archivo `.dev.vars` (no lo subas a GitHub) con:

```
PLANTNET_KEY=tu_clave
```

y corré `npm install` y `npm run dev`. Abrí http://localhost:8787

## Notas

- Se pueden mandar hasta 5 fotos de la misma planta e indicar qué parte es cada una (hoja, flor, fruto, corteza o "detectar").
- El historial se guarda solo en el navegador de cada persona.
- Cualquiera que tenga el link usa tu cupo diario. Si la compartís mucho y se agota, se puede agregar un límite por persona o una contraseña simple.
