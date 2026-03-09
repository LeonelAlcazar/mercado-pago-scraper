import { MercadoPagoScrapper } from "../src";

console.log("=========================================");
console.log("  MercadoPago Scrapper - Playground  ");
console.log("=========================================");
console.log("Iniciando ambiente interactivo...\n");

// Instancia de librería, con tiempo de timeout prudente para pasar Auth y 2FA si pide SMS.
// Se agregó cacheDir para guardar cookies y evitar repetir el login si ya existe sesión válida
const mps = new MercadoPagoScrapper({
  timeout: 300000,
  cacheDir: "./.mp_cache",
});

// Evento que se dispara al detectar ingreso exitoso.
mps.on("logged", async (data) => {
  console.log("\n✅ [LOGIN EXITOSO] -------------");
  console.log("UserAgent capturado:", data.userAgent);
  if (data.csrfToken) {
    console.log("CSRF Token capturado:", data.csrfToken);
  } else {
    console.log("⚠️ No se pudo capturar un CSRF Token de forma dinámica.");
  }
  console.log(
    `Se extrajeron exitosamente ${data.cookies.length} cookies para este contexto.`,
  );

  // Imprimir un par de cookies críticas para auditoría básica de que funcionó.
  console.log("\nEjemplo de cookies capturadas (Auditoría):");
  const sensitiveKeys = ["sid", "session", "mercadopago", "_d2id", "uid"];
  data.cookies.forEach((cookie) => {
    if (sensitiveKeys.some((sk) => cookie.name.toLowerCase().includes(sk))) {
      console.log(`  - ${cookie.name}`);
    }
  });

  console.log("\n---------------------------------\n");
  console.log(
    "Con esta información, ahora puedes armar el header de 'Cookie' para realizar peticiones.",
  );

  // Formato habitual para inyectar en headers:
  const cookieHeader = data.cookies
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  console.log(
    `Ejemplo del Header de cookie (Truncado): \n  -> ${cookieHeader.substring(0, 100)}...`,
  );

  console.log(
    "\n⏳ Realizando petición a la API de actividades de MercadoPago a través del Scrapper (getActivities)...",
  );
  try {
    const listado = await mps.getActivities(1);
    console.log(
      `\n=== RESULTADO DTO (Total página actual: ${listado.results.length} | Total listado histórico: ${listado.totalResults}) ===`,
    );
    console.table(
      listado.results.map((t) => ({
        ID: t.id.substring(0, 10) + "...",
        Contraparte: t.title,
        Detalle: t.description,
        Categoria: t.category,
        Monto: `$ ${t.amount} ${t.currency}`,
        MedioPago: t.paymentMethod || "N/A",
      })),
    );
  } catch (err) {
    console.error("❌ Error realizando la petición a la API:", err);
  }
});

// Evento de error
mps.on("login_error", (err) => {
  console.error("❌ [ERROR EN LOGIN]\n    Detalle:", err.message);
});

// Evento de cierre de navegador (sea post-login o erro/timeout).
mps.on("browser_closed", () => {
  console.log("🌐 Navegador Chromium cerrado correctamente. Proceso liberado.");
});

// Inicia un workflow manual. Empezamos la ejecución del Scrapper levantando Puppeteer con interfaz gráfica.
mps.init();
