import puppeteer, { Browser, Page, Protocol } from "puppeteer";
import { EventEmitter } from "events";
import * as fs from "fs/promises";
import * as path from "path";
import { TransactionDTO, ActivitiesResponseDTO } from "./dtos/TransactionDTO";

export interface MercadoPagoScrapperOptions {
  /**
   * Timeout in milliseconds to wait until user completes the login manually.
   * Default: 5 minutes (300000ms)
   */
  timeout?: number;
  /**
   * Whether to show the browser UI. Must be true for manual login.
   * Default: false (which means headless: false internally to allow user to type credentials)
   */
  headless?: boolean;
  /**
   * Carpeta opcional donde se cacheará la sesión (cookies, tokens).
   * Si las credenciales ya están guardadas, emitirá el evento "logged" sin abrir puppeteer.
   */
  cacheDir?: string;
}

export interface LoginData {
  cookies: any[];
  userAgent: string;
  csrfToken?: string;
}

// Interfaz para tipar los eventos del scrapper de forma fuerte.
export declare interface MercadoPagoScrapper {
  on(event: "logged", listener: (data: LoginData) => void): this;
  on(event: "login_error", listener: (error: Error) => void): this;
  on(event: "browser_closed", listener: () => void): this;
}

export class MercadoPagoScrapper extends EventEmitter {
  private browser: Browser | null = null;
  private options: MercadoPagoScrapperOptions;
  public sessionData: LoginData | null = null;

  constructor(options: MercadoPagoScrapperOptions = {}) {
    super();
    this.options = {
      timeout: options.timeout || 300000,
      headless: options.headless !== undefined ? options.headless : false,
      cacheDir: options.cacheDir,
    };
  }

  /**
   * Inicializa el proceso de login en MercadoPago.
   * Abre un navegador, permite al usuario autenticarse y cuando ingresa, extrae las cookies.
   */
  public async init(): Promise<void> {
    try {
      if (this.options.cacheDir) {
        const cacheFile = path.join(this.options.cacheDir, "session.json");
        try {
          const cacheContent = await fs.readFile(cacheFile, "utf-8");
          const cacheData = JSON.parse(cacheContent) as LoginData;
          this.sessionData = cacheData;
          this.emit("logged", cacheData);
          return; // Salimos temprano y evitamos abrir Chrome
        } catch (err) {
          // Si el archivo no existe o no se puede leer, continuamos con la navegación normal.
        }
      }

      // 1. Iniciar Puppeteer visible para el usuario al estar 'headless' desactivado.
      // Esta es la parte clave para permitir que un usuario navegue la etapa de 2FA y login.
      this.browser = await puppeteer.launch({
        headless: this.options.headless as boolean,
        defaultViewport: null, // Toma tamaño maximo de la ventana del navegador.
        args: ["--start-maximized", "--no-sandbox", "--disable-setuid-sandbox"],
      });

      const page = await this.browser.newPage();

      // Variable para almacenar el CSRF token capturado interceptando peticiones de red
      let csrfToken: string | undefined;

      // Escuchamos el trafico de red para 'robar' el token x-csrf-token que la propia web usa
      page.on("request", (request) => {
        const headers = request.headers();
        if (headers["x-csrf-token"]) {
          csrfToken = headers["x-csrf-token"];
        }
      });

      // 2. Navegar directamente a MercadoPago y permitir login
      await page.goto("https://www.mercadopago.com", {
        waitUntil: "networkidle2",
      });

      // Opcional: navegar a home y decirle al usuario que haga login manualmente.
      // Por practicidad de extracción, simplemente esperamos a detectar el ingreso final.
      await this.waitForLogin(page);

      // 3. Login Exitoso. Capturar cookies de sesión y User-Agent.
      // Es importante extraer cookies para todos los dominios de MP y ML.
      const cookies = await page.cookies();
      const userAgent = await page.browser().userAgent();

      // Intento final para extraer CSRF Token desde el DOM si no se capturó por red
      if (!csrfToken) {
        csrfToken = await page.evaluate(() => {
          const meta = document.querySelector(
            'meta[name="csrf-token"]',
          ) as HTMLMetaElement;
          return meta ? meta.content : undefined;
        });
      }

      // Emitimos el evento de éxito, entregando las cookies y datos necesarios
      // para hacer fetch/axios posteriores hacia las APIs internas (como listado de txts).
      const finalData: LoginData = { cookies, userAgent, csrfToken };

      // Guardado en caché si se habilitó un directorio
      if (this.options.cacheDir) {
        await fs.mkdir(this.options.cacheDir, { recursive: true });
        const cacheFile = path.join(this.options.cacheDir, "session.json");
        await fs.writeFile(
          cacheFile,
          JSON.stringify(finalData, null, 2),
          "utf-8",
        );
      }

      this.sessionData = finalData;
      this.emit("logged", finalData);
    } catch (error) {
      if (error instanceof Error) {
        this.emit("login_error", error);
      } else {
        this.emit("login_error", new Error(String(error)));
      }
    } finally {
      // 4. Cerrar el entorno adecuadamente para no dejar procesos Chromium zombis y proteger las sesiones.
      await this.close();
    }
  }

  /**
   * Cierra manualmente el navegador si se necesita, liberando la memoria.
   */
  public async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.emit("browser_closed");
    }
  }

  /**
   * Función interna que espera a que el usuario pase por el proceso de Múltiple Factor
   * y aterrice finalmente en la dashboard o entorno de inicio validado por Mercadopago.
   */
  private async waitForLogin(page: Page): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeoutTimer = setTimeout(() => {
        reject(
          new Error(
            `Timeout de confirmación de Login expirado (${this.options.timeout}ms). El usuario no se logueó a tiempo.`,
          ),
        );
      }, this.options.timeout);

      // Auditoría de rutas mediante eventos propios de Puppeteer
      const checkAndVerifyUrl = () => {
        const currentUrl = page.url();

        // Verifica si la URL pertenece de forma obvia a un área protegida ("home" o "dashboard").
        // Excluimos las del propio sub-frame de SSO o del Auth provider en sí para asegurar que logueó.
        if (
          (currentUrl.includes("/home") || currentUrl.includes("/dashboard")) &&
          !currentUrl.includes("/login") &&
          !currentUrl.includes("/auth/")
        ) {
          clearTimeout(timeoutTimer);
          page.off("framenavigated", checkAndVerifyUrl);

          // Damos unos segundos extra en caso de que MercadoPago inyecte cookies rezagadas.
          setTimeout(() => {
            resolve();
          }, 2000);
        }
      };

      // Inicia el monitoreo de qué rutas se procesan cada vez que el usuario navega o es redirigido.
      page.on("framenavigated", checkAndVerifyUrl);
    });
  }

  /**
   * Realiza una petición directamente a MercadoPago API utilizando la sesión actual de la librería,
   * y transforma la respuesta en un Array de DTO agnóstico.
   *
   * @param page Número de página a consultar de las actividades
   * @returns Un objeto `ActivitiesResponseDTO` con los datos transformados y el total de resultados para paginar recursivamente.
   */
  public async getActivities(page: number = 1): Promise<ActivitiesResponseDTO> {
    if (!this.sessionData) {
      throw new Error(
        "No hay una sesión activa. Se debe ejecutar init() o inicializar vía caché primero.",
      );
    }

    const { cookies, userAgent, csrfToken } = this.sessionData;
    const cookieHeader = cookies
      .map((c: any) => `${c.name}=${c.value}`)
      .join("; ");

    const response = await fetch(
      `https://www.mercadopago.com.ar/activities/api/activities/list?page=${page}&listing=activities&useEmbeddings=true`,
      {
        method: "GET",
        headers: {
          accept: "application/json, text/plain, */*",
          "accept-language": "en-US,en;q=0.9,es;q=0.8",
          cookie: cookieHeader,
          "device-memory": "8",
          downlink: "10",
          dpr: "1",
          ect: "4g",
          priority: "u=1, i",
          referer: "https://www.mercadopago.com.ar/activities/1",
          rtt: "50",
          "sec-ch-ua":
            '"Google Chrome";v="143", "Chromium";v="143", "Not A(Brand";v="24"',
          "sec-ch-ua-mobile": "?0",
          "sec-ch-ua-platform": '"Linux"',
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin",
          traceparent:
            "00-9321dca3f0b46ea5103426cad21df724-b073913b3778c897-00",
          "user-agent":
            userAgent ||
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
          "viewport-width": "1248",
          "x-csrf-token": csrfToken || "AaI31mW5-4jLJn6GEzrIo_GjOR-l41Cyhm3s",
          "x-newrelic-id": "XQ4OVF5VGwIJVVVUBAgBVA==",
        },
      },
    );

    if (!response.ok) {
      throw new Error(
        `La solicitud a la API de MercadoPago falló: HTTP ${response.status} ${response.statusText}`,
      );
    }

    const json = (await response.json()) as any;

    if (!json.results || !Array.isArray(json.results)) {
      return { results: [], totalResults: 0 };
    }

    const mappedResults = json.results.map((item: any): TransactionDTO => {
      // Normalizamos la cantidad
      // Ej entrada: fraction: "-20.320", cents: "21"
      const fractionStr = item.amount?.fraction?.toString() || "0";
      const cents = item.amount?.cents?.toString() || "00";
      const isNegative = fractionStr.startsWith("-");
      // Quitamos todos los puntos para evitar que 20.320 (veinte mil..) sea interpretado erróneamente en parseFloat
      const cleanFraction = fractionStr.replace(/[^0-9]/g, "");

      const parsedAmount = parseFloat(
        `${isNegative ? "-" : ""}${cleanFraction}.${cents}`,
      );

      return {
        id: item.id || "",
        title: item.title || "",
        counterparty: item.title || "",
        description: item.description || "",
        category: item.category || "",
        date: new Date(item.creationDate || item.date || Date.now()),
        amount: isNaN(parsedAmount) ? 0 : parsedAmount,
        currency: item.amount?.currency_id || "ARS",
        status: item.status?.text || item.status?.code || "Aprobado",
        paymentMethod: item.paymentMethod?.text || "",
      };
    });

    return {
      results: mappedResults,
      totalResults:
        typeof json.totalResults === "number"
          ? json.totalResults
          : mappedResults.length,
    };
  }
}
