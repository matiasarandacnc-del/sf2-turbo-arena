# 🥊 SF2 TURBO ARENA — Tu Foto, Tu Poder, 1v1 PC & Móvil

Juego de pelea 2D Arcade estilo **Street Fighter II Turbo** con multijugador cross-play **PC vs. Celular** por WebSockets:
- Creás tu **personaje único** a partir de una foto de cuerpo completo (7 formas de cuerpo con y sin músculos + adaptación automática de altura, contextura y colores de ropa).
- Describís tu **poder especial en español** y el motor lo compila en un ataque balanceado con efectos 2D (proyectil, embestida aérea, erupción de suelo, teletransporte o explosión de área).
- **Serial de usuario (`SF-XXXX`)** + portal **`/agente`** listo para conectar un agente como **Instinct** o cargar hojas de 6 poses generadas con Gemini Web.

## Ejecutar en local
```bash
npm install
npm start
```
- Juego: `http://localhost:3000`
- Portal de cola para agente: `http://localhost:3000/agente`

## Desplegar en la nube (Render.com)
1. Subí este repositorio a GitHub.
2. En [render.com](https://render.com), elegí **New → Blueprint** (o **Web Service**) y conectá tu repo.
3. Render detectará `render.yaml` (`npm install` / `npm start`) y te dará una URL pública HTTPS (soporta WebSockets 1v1 y `/agente` para Instinct).
