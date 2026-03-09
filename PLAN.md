# MercadoPago Scrapper - Plan and Context

## Contexto

El objetivo de este proyecto es crear una librería en Node.js utilizando TypeScript que facilite la extracción de cookies de autenticación de una sesión de MercadoPago. Esto es fundamental para poder automatizar tareas de conciliación al realizar peticiones a la API interna de MercadoPago (por ejemplo, el listado de transacciones). Para ello, la librería controlará un navegador (mediante Puppeteer) permitiendo al usuario iniciar sesión de manera manual y posteriormente, una vez logueado, capturará las cookies y cerrará el entorno del navegador, retornando las cookies necesarias para su uso en consultas directas.

El sistema se basa en un diseño manejado por eventos (Event-driven design), haciendo que el ciclo de vida del scrapper sea transparente, y el código esté enfocado en la claridad, permitiendo una fácil auditoría del uso de las cookies de sesión.

## Requerimientos y Tecnologías Necesarias

- **Lenguaje:** TypeScript / Node.js
- **Navegador Automático:** Puppeteer (Permite abrir una instancia de Chromium, mostrarla al usuario, y extraer las cookies una vez detectado el inicio de sesión exitoso).
- **Manejo de Eventos:** Node.js `EventEmitter` nativo.
- **Tipado Fuerte:** Toda la extracción de cookies y configuración deberá ser fuertemente tipada para robustez técnica (Interfaces `MercadoPagoScrapperOptions`, eventos extendidos).
- **Entorno de Pruebas (Playground):** Un script aparte que consuma la librería para poder realizar una prueba interactiva (e.g. `playground/index.ts`) usando `ts-node`.

## Definición de Tareas

1. [x] **Setup del Proyecto:**
   - Inicializar Node.js y Typescript (`package.json`, `tsconfig.json`).
   - Instalar dependencias necesarias (`puppeteer`, `typescript`, `@types/node`, `ts-node`).

2. [ ] **Estructura Base de la Librería:**
   - Crear la clase principal `MercadoPagoScrapper` que extienda de `EventEmitter`.
   - Definir interfaces de los datos (`Cookie`, `ScrapperOptions`, `LoginData`).
   - Tipar adecuadamente los eventos soportados como `"logged"`, `"login_error"`, `"browser_closed"`.

3. [ ] **Lógica de Puppeteer (Método `init()`):**
   - Lanzar el navegador con GUI visible (`headless: false`).
   - Ir a la página de login de MercadoPago.
   - Esperar a que el usuario complete el inicio de sesión. Esto se puede hacer monitoreando un elemento de la interfaz post-login o supervisando las URLs (por ejemplo, redirigiendo al dashboard).
   - Extraer todas o las cookies necesarias de la sesión (ej. las de dominios `mercadopago.com` o `mercadolibre.com`).
   - Empezar a emitir el evento `"logged"` con la data.
   - Cerrar el navegador de manera segura.

4. [ ] **Seguridad y Auditoría:**
   - Escribir comentarios claros explicando cada parte de la inicialización de Puppeteer y extracción.
   - Asegurar que no se guarde ningún dato personal en disco; todo debe vivir en memoria y proporcionarse mediante la respuesta del evento `"logged"`.

5. [ ] **Entorno de Pruebas (Playground):**
   - Crear un `playground/index.ts` que importe la librería e implemente los listeners (`mps.on(...)`), levantando el proceso con la función de autenticación.
   - Configurar scripts en el `package.json` para ejecutar fácilmente el playground.
