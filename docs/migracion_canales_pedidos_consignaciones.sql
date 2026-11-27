-- ==============================================================================
-- Migración: Canales Tienda / Salones (Consignación), Pedidos y Configuración
-- Despensa Quique
-- ==============================================================================

-- 1. CANALES Y PRECIO DE CONSIGNACIÓN EN PRODUCTOS
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS visible_tienda BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS apto_consignacion BOOLEAN,
  ADD COLUMN IF NOT EXISTS precio_consignacion NUMERIC CHECK (precio_consignacion IS NULL OR precio_consignacion >= 0);

-- Migrar productos existentes: quienes estaban visibles en el catálogo original (/precios)
-- quedan habilitados para salones/consignación.
UPDATE public.productos
SET apto_consignacion = COALESCE(mostrar_en_precios, false)
WHERE apto_consignacion IS NULL;

ALTER TABLE public.productos
  ALTER COLUMN apto_consignacion SET DEFAULT false,
  ALTER COLUMN apto_consignacion SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_productos_visible_tienda
  ON public.productos (visible_tienda)
  WHERE visible_tienda = true;

CREATE INDEX IF NOT EXISTS idx_productos_apto_consignacion
  ON public.productos (apto_consignacion)
  WHERE apto_consignacion = true;

-- Política pública: cualquier visitante puede leer productos habilitados en Tienda o en Salones
DROP POLICY IF EXISTS "Lectura pública de productos" ON public.productos;
CREATE POLICY "Lectura pública de productos"
ON public.productos
FOR SELECT
USING (visible_tienda = true OR apto_consignacion = true OR mostrar_en_precios = true);

-- 2. DATOS INTERNOS DE ADMINISTRACIÓN (COSTOS Y PROVEEDORES — SOLO AUTENTICADOS)
CREATE TABLE IF NOT EXISTS public.productos_admin (
  producto_id TEXT PRIMARY KEY REFERENCES public.productos(id) ON DELETE CASCADE,
  costo NUMERIC CHECK (costo IS NULL OR costo >= 0),
  proveedor TEXT,
  es_consignacion_proveedor BOOLEAN NOT NULL DEFAULT false,
  notas_internas TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.productos_admin ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Gestión privada de costos y proveedores" ON public.productos_admin;
CREATE POLICY "Gestión privada de costos y proveedores"
ON public.productos_admin
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 3. CONFIGURACIÓN GENERAL DEL LOCAL Y WHATSAPP
CREATE TABLE IF NOT EXISTS public.configuracion (
  id TEXT PRIMARY KEY,
  whatsapp_number TEXT,
  mensaje_consulta TEXT,
  mensaje_pedido_saludo TEXT,
  mensaje_pedido_pie TEXT,
  auto_reply TEXT,
  store_status_mode TEXT NOT NULL DEFAULT 'auto' CHECK (store_status_mode IN ('auto', 'force_open', 'force_closed')),
  store_notice TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.configuracion
  ADD COLUMN IF NOT EXISTS store_status_mode TEXT NOT NULL DEFAULT 'auto' CHECK (store_status_mode IN ('auto', 'force_open', 'force_closed')),
  ADD COLUMN IF NOT EXISTS store_notice TEXT DEFAULT '';

ALTER TABLE public.configuracion ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura pública de configuración" ON public.configuracion;
CREATE POLICY "Lectura pública de configuración"
ON public.configuracion
FOR SELECT
USING (true);

DROP POLICY IF EXISTS "Gestión de configuración para administradores" ON public.configuracion;
CREATE POLICY "Gestión de configuración para administradores"
ON public.configuracion
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 4. REGISTRO DE PEDIDOS ENVIADOS DESDE LA WEB
CREATE TABLE IF NOT EXISTS public.pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canal TEXT NOT NULL DEFAULT 'tienda' CHECK (canal IN ('tienda', 'ofertas', 'eventos')),
  cliente_nombre TEXT NOT NULL,
  modalidad_entrega TEXT NOT NULL DEFAULT 'retiro' CHECK (modalidad_entrega IN ('retiro', 'envio', 'consignacion')),
  direccion TEXT,
  fecha_evento DATE,
  medio_pago TEXT,
  notas TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total NUMERIC NOT NULL DEFAULT 0 CHECK (total >= 0),
  estado TEXT NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'preparando', 'listo', 'entregado', 'cancelado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_pedidos_created_at
  ON public.pedidos (created_at DESC);

ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Registro público de pedidos web" ON public.pedidos;
CREATE POLICY "Registro público de pedidos web"
ON public.pedidos
FOR INSERT
TO anon, authenticated
WITH CHECK (total >= 0 AND jsonb_typeof(items) = 'array');

DROP POLICY IF EXISTS "Gestión de pedidos para administradores" ON public.pedidos;
CREATE POLICY "Gestión de pedidos para administradores"
ON public.pedidos
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 5. CONTROL DE CONSIGNACIONES PARA SALONES Y EVENTOS
CREATE TABLE IF NOT EXISTS public.consignaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_nombre TEXT NOT NULL,
  fecha_evento DATE,
  contacto TEXT,
  estado TEXT NOT NULL DEFAULT 'entregado' CHECK (estado IN ('pendiente', 'entregado', 'liquidado', 'cancelado')),
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_estimado NUMERIC NOT NULL DEFAULT 0 CHECK (total_estimado >= 0),
  total_consumido NUMERIC NOT NULL DEFAULT 0 CHECK (total_consumido >= 0),
  notas TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.consignaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Gestión de consignaciones para administradores" ON public.consignaciones;
CREATE POLICY "Gestión de consignaciones para administradores"
ON public.consignaciones
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
