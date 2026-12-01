import { normalizeProduct, normalizeSalonMode, isPicadaCategory } from '../services/products.service.js';

/**
 * Applies a percentage adjustment to a price and rounds to the nearest step (default $50).
 * @param {number} price
 * @param {number} percentChange - e.g. 10 for +10%, -5 for -5%
 * @param {number} [roundingStep=50]
 * @returns {number}
 */
export function applyBulkPercentage(price, percentChange, roundingStep = 50) {
  const base = Number(price || 0);
  const pct = Number(percentChange || 0);
  if (!Number.isFinite(base) || base <= 0) return 0;

  const raw = Math.max(0, base * (1 + (Number.isFinite(pct) ? pct : 0) / 100));
  const step = Number(roundingStep) || 1;
  if (step > 1) {
    return Math.round(raw / step) * step;
  }
  return Math.round(raw);
}

/**
 * Computes unit profit and margin percentage when cost and sale price are positive.
 * @param {number} salePrice
 * @param {number} costPrice
 * @returns {{ profit: number, marginPct: number }|null}
 */
export function calculateMarginInfo(salePrice, costPrice) {
  const sale = Number(salePrice);
  const cost = Number(costPrice);
  if (!Number.isFinite(sale) || !Number.isFinite(cost) || sale <= 0 || cost <= 0) {
    return null;
  }
  const profit = Math.round(sale - cost);
  const marginPct = Math.round(((sale - cost) / sale) * 100);
  return { profit, marginPct };
}

/**
 * Parses numeric or Argentine-formatted price strings such as "$3.500.-", "$3500.-", "4,500".
 * @param {string|number|null|undefined} raw
 * @returns {number|null}
 */
export function parsePriceCell(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (raw === null || raw === undefined) return null;

  let text = String(raw).trim();
  if (!text) return null;

  text = text
    .replace(/\$/g, '')
    .replace(/\.-$/g, '')
    .replace(/-$/g, '')
    .replace(/\s+/g, '');

  if (!text || !/\d/.test(text)) return null;

  // Handle Argentine thousands separator (e.g., "3.500" or "25.000") vs decimals ("3500,50")
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) {
    text = text.replace(/,/g, '');
  } else if (text.includes(',') && !text.includes('.')) {
    text = text.replace(',', '.');
  }

  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function normalizeHeaderKey(key) {
  return String(key || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function pickCell(normalizedRow, candidates) {
  for (const cand of candidates) {
    if (Object.prototype.hasOwnProperty.call(normalizedRow, cand)) {
      const val = normalizedRow[cand];
      if (val !== '' && val !== null && val !== undefined) return val;
    }
  }
  return undefined;
}

function parseBoolCell(raw, defaultValue) {
  if (typeof raw === 'boolean') return raw;
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  const txt = normalizeHeaderKey(raw);
  if (['no', 'false', '0', 'agotado', 'sin stock', 'oculto'].includes(txt)) return false;
  if (['si', 'true', '1', 'en stock', 'stock', 'visible', 'disponible'].includes(txt)) return true;
  return defaultValue;
}

function parseSalonModeCell(value, categoria, fallbackMode = 'none') {
  if (value === undefined || value === null || value === '') return fallbackMode;
  const txt = normalizeHeaderKey(value);
  if (!txt) return fallbackMode;
  if (txt.includes('direct') || txt.includes('sin consig') || txt === 'picada') return 'directa';
  if (txt.includes('consig')) return 'consignacion';
  if (['si', 'true', '1', 'visible', 'habilitado'].includes(txt)) {
    return isPicadaCategory(categoria) ? 'directa' : 'consignacion';
  }
  if (['no', 'false', '0', 'oculto', 'ninguna', 'none'].includes(txt)) return 'none';
  return fallbackMode;
}

/**
 * Converts parsed spreadsheet rows into product upsert payloads matched against existing inventory.
 * Skips category divider rows that lack a valid price.
 *
 * @param {Array<object>} rows
 * @param {Array<object>} [existingProducts=[]]
 * @returns {{ toCreate: Array<object>, toUpdate: Array<object>, skipped: Array<object> }}
 */
export function parseSpreadsheetRowsToProducts(rows = [], existingProducts = []) {
  const byId = new Map();
  const byName = new Map();
  for (const prod of existingProducts) {
    if (prod?.id) byId.set(String(prod.id).trim(), prod);
    if (prod?.nombre) byName.set(String(prod.nombre).trim().toLowerCase(), prod);
  }

  const toCreate = [];
  const toUpdate = [];
  const skipped = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;

    const normalizedRow = {};
    for (const [k, v] of Object.entries(row)) {
      normalizedRow[normalizeHeaderKey(k)] = v;
    }

    const rawName = pickCell(normalizedRow, ['producto', 'productos', 'nombre', 'articulo']);
    const nombre = String(rawName || '').trim();
    const rawPrice = pickCell(normalizedRow, ['precio ($)', 'precio', 'precios', 'valor']);
    const precio = parsePriceCell(rawPrice);

    if (!nombre || precio === null) {
      skipped.push(row);
      continue;
    }

    const rawId = pickCell(normalizedRow, ['codigo', 'id']);
    const rawCat = pickCell(normalizedRow, ['categoria', 'rubro']);
    const rawUnit = pickCell(normalizedRow, ['unidad']);
    const rawStock = pickCell(normalizedRow, ['stock', 'disponible']);
    const rawStore = pickCell(normalizedRow, ['visible en tienda (/catalogo)', 'visible_tienda', 'tienda', 'visible en web (/catalogo)']);
    const rawSalon = pickCell(normalizedRow, ['modalidad salones (/eventos)', 'salon_modalidad', 'apto salones (/eventos)', 'apto_consignacion', 'salones', 'consignacion']);
    const rawSalonPrice = pickCell(normalizedRow, ['precio salon ($)', 'precio_consignacion', 'precio salon']);
    const rawDesc = pickCell(normalizedRow, ['descripcion', 'detalle']);

    const idLookup = rawId ? byId.get(String(rawId).trim()) : null;
    const matched = idLookup || byName.get(nombre.toLowerCase()) || null;

    const unitStr = normalizeHeaderKey(rawUnit);
    const unidad = unitStr.includes('kg') || unitStr.includes('kilo')
      ? 'kg'
      : (matched?.unidad || 'c/u');

    const categoria = rawCat
      ? String(rawCat).trim()
      : (matched?.categoria || 'Almacén');

    const disponible = parseBoolCell(rawStock, matched ? matched.disponible !== false : true);
    const visible_tienda = parseBoolCell(rawStore, matched ? matched.visible_tienda !== false : true);
    const matchedMode = matched ? normalizeSalonMode(matched.salon_modalidad, matched.apto_consignacion === true, categoria) : 'none';
    const salon_modalidad = parseSalonModeCell(rawSalon, categoria, matchedMode);
    const apto_consignacion = salon_modalidad !== 'none';
    const parsedSalonPrice = parsePriceCell(rawSalonPrice);
    const precio_consignacion = parsedSalonPrice && parsedSalonPrice > 0
      ? parsedSalonPrice
      : (matched?.precio_consignacion || null);

    const slug = nombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const payload = normalizeProduct({
      id: matched?.id || (rawId ? String(rawId).trim() : `${slug}-${Date.now().toString().slice(-4)}`),
      nombre,
      categoria,
      precio,
      unidad,
      descripcion: rawDesc !== undefined ? String(rawDesc).trim() : (matched?.descripcion || ''),
      disponible,
      visible_tienda,
      salon_modalidad,
      apto_consignacion,
      mostrar_en_precios: apto_consignacion,
      precio_consignacion
    });

    if (matched) {
      toUpdate.push(payload);
    } else {
      toCreate.push(payload);
    }
  }

  return { toCreate, toUpdate, skipped };
}
