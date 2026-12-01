import { formatPrice } from '../utils/formatters.js';
import { buildWhatsAppUrl, openUrlSafe, redirectToWhatsApp } from '../utils/phone.js';
import { formatGrams, getItemSubtotal } from '../state/cart.state.js';
import { getSettings } from './settings.service.js';
import { CONFIG } from '../config.js';

/**
 * Builds a standardized plain text message for a cart order.
 * Supports both general store orders (`tienda`) and salon/event consignment orders (`eventos`).
 *
 * @param {Array<object>} items
 * @param {object} [options]
 * @param {'tienda'|'eventos'} [options.mode='tienda']
 * @param {string} [options.greeting]
 * @param {string} [options.closing]
 * @param {{ name?: string, fulfillment?: 'retiro'|'envio', address?: string, eventDate?: string, payment?: string, notes?: string }} [options.customerData]
 * @returns {string}
 */
export function buildOrderMessage(items, options = {}) {
  const s = getSettings();
  const negocio = CONFIG.NEGOCIO;
  const mode = options.mode === 'eventos' ? 'eventos' : 'tienda';
  const totalPrice = items.reduce((sum, item) => sum + getItemSubtotal(item), 0);

  const itemsText = items
    .map(i => {
      const subtotal = getItemSubtotal(i);
      const modeTag = mode === 'eventos'
        ? (i.salonMode === 'directa'
            ? ' [venta directa, sin consignación]'
            : i.salonMode === 'consignacion'
              ? ' [a consignación]'
              : i.salonMode === 'oferta'
                ? ' [pack/promo]'
                : '')
        : '';
      if (i.unit === 'kg') {
        return `• ${formatGrams(i.grams)} ${i.title}${modeTag} — ${formatPrice(subtotal)} (${formatPrice(i.price)}/kg)`;
      }
      return `• ${i.qty}x ${i.title}${modeTag} — ${formatPrice(subtotal)}`;
    })
    .join('\n');

  const defaultGreeting = mode === 'eventos'
    ? 'Hola {negocio}, te paso un pedido para Salón / Evento:'
    : (s.mensaje_pedido_saludo || CONFIG.MENSAJE_PEDIDO.saludo);

  const defaultClosing = mode === 'eventos'
    ? 'Aguardo confirmación de disponibilidad y coordinación. ¡Gracias!'
    : (s.mensaje_pedido_pie || CONFIG.MENSAJE_PEDIDO.pie);

  const greeting = (options.greeting || defaultGreeting)
    .replaceAll('{negocio}', negocio)
    .trim();
  const closing = (options.closing || defaultClosing)
    .replaceAll('{negocio}', negocio)
    .trim();

  const customerLines = [];
  if (mode === 'eventos') {
    const hasDirecta = items.some(i => i.salonMode === 'directa');
    const hasConsignacion = items.some(i => i.salonMode === 'consignacion');
    if (hasDirecta && !hasConsignacion) {
      customerLines.push('*Modalidad: Pedido para Salón / Evento (Venta directa)*');
    } else if (hasDirecta && hasConsignacion) {
      customerLines.push('*Modalidad: Pedido para Salón / Evento (Mixto: consignación y venta directa)*');
    } else {
      customerLines.push('*Modalidad: Pedido para Salón / Evento (A consignación)*');
    }
  }

  if (options.customerData) {
    const name = String(options.customerData.name || '').trim();
    const address = String(options.customerData.address || '').replace(/\s+/g, ' ').trim();
    const eventDate = String(options.customerData.eventDate || '').trim();
    const fulfillment = options.customerData.fulfillment === 'envio' ? 'envio' : 'retiro';
    const paymentLabel = options.customerData.payment === 'efectivo'
      ? 'Efectivo'
      : 'Transferencia / MercadoPago / Alias';
    const notes = String(options.customerData.notes || '').replace(/\s+/g, ' ').trim();

    if (mode === 'eventos') {
      if (name) customerLines.push(`Salón / Organizador: ${name}`);
      if (eventDate) customerLines.push(`Fecha del evento: ${eventDate}`);
      if (address) customerLines.push(`Dirección: ${address}`);
      customerLines.push(`Pago: ${paymentLabel}`);
    } else {
      if (name) customerLines.push(`Nombre: ${name}`);
      if (fulfillment === 'envio') {
        customerLines.push('Entrega: Envío a domicilio');
        if (address) customerLines.push(`Dirección: ${address}`);
      } else {
        customerLines.push('Entrega: Retiro en local');
      }
      customerLines.push(`Pago: ${paymentLabel}`);
    }

    if (notes) customerLines.push(`Aclaración: ${notes}`);
  }

  return [
    greeting,
    `${itemsText}\n*Total estimado: ${formatPrice(totalPrice)}*`,
    customerLines.join('\n'),
    closing
  ].filter(Boolean).join('\n\n');
}

/**
 * Builds a general inquiry message.
 * @param {string} [customGreeting]
 * @returns {string}
 */
export function buildInquiryMessage(customGreeting) {
  const s = getSettings();
  const negocio = CONFIG.NEGOCIO;
  const template = customGreeting || s.mensaje_consulta || CONFIG.MENSAJE_CONSULTA;
  return template.replaceAll('{negocio}', negocio);
}

/**
 * Generates direct wa.me inquiry link.
 * @param {string} [customGreeting]
 * @returns {string}
 */
export function getInquiryUrl(customGreeting) {
  const s = getSettings();
  const msg = buildInquiryMessage(customGreeting);
  return buildWhatsAppUrl(s.whatsapp_number, msg);
}

/**
 * Directly opens WhatsApp with the cart order, using safe fallback navigation.
 * @param {Array<object>} items
 * @param {object} [options]
 */
export function checkoutViaWhatsApp(items, options = {}) {
  const s = getSettings();
  const message = buildOrderMessage(items, options);
  const url = buildWhatsAppUrl(s.whatsapp_number, message);
  redirectToWhatsApp(url);
}

/**
 * Directly opens WhatsApp with a general inquiry.
 * @param {string} [customGreeting]
 */
export function openInquiryViaWhatsApp(customGreeting) {
  const url = getInquiryUrl(customGreeting);
  openUrlSafe(url);
}
