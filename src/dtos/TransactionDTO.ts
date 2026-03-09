export interface TransactionDTO {
  /**
   * Identificador único de la transacción
   */
  id: string;
  /**
   * Título original de la operación (ej: "Ingreso de dinero", "Mercado Libre")
   */
  title: string;
  /**
   * Nombre de la contraparte o destinatario/remitente (cuando Mercado Pago lo expone en el título o description).
   */
  counterparty: string;
  /**
   * Descripción más detallada ("Compra", "Pago automático", etc)
   */
  description: string;
  /**
   * Categoría general categorizada por MP ("in_money", "purchases", "pays", etc)
   */
  category: string;
  /**
   * Fecha y hora en la que se generó el movimiento
   */
  date: Date;
  /**
   * Monto total de la transacción como float numérico.
   * Valores positivos indican ingreso de dinero, valores negativos indican egreso.
   */
  amount: number;
  /**
   * Moneda (ej: "ARS")
   */
  currency: string;
  /**
   * Estado textual de la transacción (ej: "Rechazado" o vacío si está aprobado/completado)
   */
  status: string;
  /**
   * Medio de pago utilizado
   */
  paymentMethod: string;
}

export interface ActivitiesResponseDTO {
  /**
   * Lista de transacciones mapeadas a un DTO agnóstico
   */
  results: TransactionDTO[];
  /**
   * Cantidad total de resultados disponibles (sirve para paginar)
   */
  totalResults: number;
}
