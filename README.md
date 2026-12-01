# CLON — máquina de clonación ficticia

## Local
1. Node.js 20+.
2. `export GEMINI_API_KEY="tu_clave"` (gratis en aistudio.google.com/apikey). Opcional: `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `PORT`.
3. `npm start` y abre http://localhost:3000

## Publicar (URL pública, ejemplo Render.com)
1. Sube esta carpeta a un repositorio de GitHub.
2. En Render: New > Blueprint (usa `render.yaml`) o New > Web Service (Build: vacío, Start: `npm start`).
3. En Environment añade `GEMINI_API_KEY` con tu clave. Nunca la pongas en `index.html`.
4. Render te da una URL `https://clon-xxxx.onrender.com`.

`/api/health` indica si la IA está configurada; la interfaz solo muestra «IA conectada» si es cierto.
