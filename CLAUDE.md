# SANO — contexto del proyecto

Sitio de pedidos de **SANO by 22 Bistro** (Ciudad Colón, Costa Rica): platos de chef listos
para retirar. El cliente arma el pedido y lo confirma **por WhatsApp**; no hay pasarela de pago.
El dueño gestiona todo desde `/admin`.

**Producción:** https://sano-pied.vercel.app — Vercel auto-despliega `main`.

---

## Stack
Next.js 15 (App Router) · React 19 · TypeScript · CSS plano (sin framework de UI).

## Reglas que no se rompen
- **No modificar el branding.** Usar los recursos oficiales: `lib/brand.tsx` (`Wordmark`, `Seal`)
  y `public/brand/*.svg`. Paleta: bordó `#921A1B`, crema `#FFF1B4` (tokens en `app/globals.css`).
- **Nunca inventar datos.** Las métricas y los cupos salen de pedidos reales.
- Español rioplatense/tico con voseo ("Elegí", "Sumá") en toda la UI.
- **El diseño actual se queda.** En octubre 2026 se prototipó el rediseño tipográfico que propone
  la skill `sano-visual-redesign` y el dueño lo descartó. No volver a proponerlo ni cargar esa
  skill: los cambios de UI van sobre el diseño que ya está.

## Arquitectura
- `app/page.tsx` — landing pública. Renderiza `components/Ordering.tsx`.
- `components/Ordering.tsx` — **todo el flujo de pedido del cliente** (hero, menú, Sano Market,
  "Tu retiro" con el día, checkout → WhatsApp). Tiene un **"modo evento"** (prop `event`) que reusa el
  mismo componente sin día de retiro, sin Market, sin tarjetas de Viaje Sano y sin countdown.
- **Hero** (centrado, compacto): título grande en mayúsculas (Oswald, acento crema en "Y CENAS.") y **dos tarjetas tocables**
  (`.tiles` en `Ordering.tsx`): **"Esta semana"** (plazo real con `tileDeadline` en `lib/hero.ts`, días de retiro y precio reales del ciclo;
  scroll al menú) y **"Viaje Sano"**. La de Viaje Sano depende de `ViajeSettings.estado` (ver sección Viaje Sano): *abierto* → enlace a
  `/viaje-sano`; *pronto* → tarjeta atenuada "Disponible pronto" que abre WhatsApp ("Avisame cuando abra", cuenta `viaje_alert`);
  *oculto* → no hay tarjeta. `destacar` ("semana" | "viaje") decide cuál de las dos va rellena en crema (temporada de viajes). Con pedidos
  cerrados la tarjeta de la semana pasa a "Cerrado · Avisarme ↓". Debajo: chips de datos (**"Retiro en 22 Bistro · Ciudad Colón"** y, si hay
  precio configurado, **"💪 Proteína Extra disponible · desde +₡X"**), una línea de marca (@sanoby22bistro · 4,8★ en Google · atención 1 a 1)
  y la **vitrina de platos en bucle** (`components/HeroStrip.tsx`, a todo el ancho). En **modo evento** no va la vitrina: el hero es el de
  siempre, texto a la izquierda y **sello** (`lib/brand · Seal`) a la derecha.
- **Contador del hero** ("Cierra en…" + cupos): lo gobierna `Settings.heroPillMode` (`auto` | `siempre` |
  `nunca`) y `heroPillHours`, editables en **Contenido → Contador del hero**. Por defecto `auto`: solo aparece
  cuando faltan **2 h o menos** para el cierre (y se esconde al cerrar); la pill flotante sigue la misma regla.
  Mientras está escondido, el plazo se ve en la tarjeta "Esta semana". Lógica y tests en `lib/hero.ts` / `scripts/test-hero.mts`.
- **Tarjeta de cliente frecuente**: ya no está en el hero; es un **pop-up** (`components/LoyaltyPopup.tsx`) que
  aparece al **volver de WhatsApp** tras crear un pedido (o a los ~3 s si la persona se queda en la página).
  "Ya la tengo" / descargar lo apagan en ese dispositivo (`lib/loyalty.ts`, localStorage). No aparece en el
  evento. El pie de página conserva su bloque "Ganá cortesías" con el enlace.
- **Proteína Extra visible**: si un plato del menú tiene el extra activo (precio en Contenido), su fila lleva la etiqueta
  "💪 Proteína Extra disponible" (y hay un chip en el hero) y, al agregarlo, aparece el selector del extra. Sin precio configurado no aparece nada.
- **Pedidos cerrados**: la tarjeta de pausa (y "Avisarme ↓" en el hero) ofrecen "Avisame cuando salga el menú" (abre WhatsApp al negocio,
  mensaje escrito; cuenta como evento `menu_alert`). La tarjeta muestra chips tocables: **"Esta semana tuvimos"** (el menú
  que acaba de cerrar, que sigue siendo `settings.menu` hasta publicar otro) y **"Los favoritos"** (top 10 de platos más
  pedidos de siempre, **solo el nombre**, sin cifras; `lib/favorites.ts` → `topDishes`, datos reales, sin eventos, unidos
  con `groupDishes` y sin repetir los del menú). Lo que la persona toca se agrega al mensaje de WhatsApp (`menuAlertMessage`).
  Llega en `PublicStatus.closed` solo cuando el sitio está pausado.
- **Contadores de uso** (`lib/track.ts`, `POST /api/track`, `store.trackEvent/getTrack`, hash `sano:track`): pop-up de la
  tarjeta (visto / descargar / "Ya la tengo" / "Ahora no") y `menu_alert`. Sin datos personales; se ven en Analítica.
- **Menú semanal (portada)**: encabezado "Menú de la semana" + una línea de precio real (`menuPriceLine`); **una fila por plato**
  (número, nombre, etiqueta "Más pedido" si está en `status.popular` —`popularInMenu` en `lib/favorites.ts`, datos reales— y el botón
  **"+ Agregar"** sin relleno, `components/AddStepper.tsx`, 44 px). Sin fotos de platos. **Sano Market** es una tira deslizable con
  categorías y contadores (`components/MarketStrip.tsx`; "Sugeridos" usa la misma regla de siempre). El **día de retiro** se elige
  en **"Tu retiro"** (pills con cupos reales, por defecto el primero con cupos; `shortDeliveryLabel`). La comanda se edita ahí mismo
  (sumar/quitar). La **barra fija** muestra total + lo que falta para el próximo combo con una barra de progreso con marcas
  (`comboProgress` en `lib/pricing.ts`). iPhone primero: campos a 16 px (sin zoom), áreas táctiles de 44 px.

### Viaje Sano (`/viaje-sano`) — bandejas para llevar de viaje
Producto aparte del menú semanal, con su propia página, pedidos y panel. **1 bandeja = 4 porciones** (1 almuerzo o cena para 4); los
packs son solo platos fuertes (lasañas, pechugas rellenas, arroz chaufa); proteínas/acompañamientos/salsas son extras sueltos.
- **Flujo**: calculadora (personas, almuerzos, cenas → bandejas) → **recomendación de pack** (`recommendPack`, tolerancia ±1 bandeja)
  → packs o armado a gusto → "Tu retiro": **el cliente elige la fecha** (anticipación mínima `leadDays`, 7 por defecto, en hora CR) →
  confirma por **WhatsApp** (sin pasarela, sin cupos). El dueño confirma fecha y hora por WhatsApp. Las bandejas van **refrigeradas**
  (aviso de cadena de frío, `chainText`). Premios por monto (`rewards`, p. ej. "1 salsa de regalo"). Retiro **todos los días, de 8 a. m. a
  12 md** en 22 Bistro (`VIAJE_HOURS` / `VIAJE_PLACE`, confirmado por el dueño). En el resumen, **«Dividir entre N»** (`splitShare`; N arranca en
  las personas de la calculadora, 2–20) muestra cuánto pone cada uno; no cambia el total ni el pedido.
- **Temporada** (`ViajeSettings.lastPickup`, AAAA-MM-DD; **31/12/2026** por decisión del dueño; "" = sin límite; Contenido → Viaje Sano →
  «Último día de retiro»): el cliente no puede elegir después de ese día (400) y el último pedido entra `lastPickup − leadDays` (el 24/12).
  Pasado eso (`seasonOver`), **`effectiveEstado` convierte «abierto» en «pronto»** solo: la página muestra «Temporada cerrada» con «Avisame
  cuando abra», la portada la tarjeta atenuada y `POST /api/viaje/orders` responde 409. Nada se guarda: cambiar la fecha reabre.
- **Vista previa al compartir** (`app/viaje-sano/opengraph-image.tsx`, 1200×630): plantilla de marca con platos y precios **en vivo** (de a
  uno por categoría, máx. 7) o «Disponible pronto». Oswald OFL en `assets/og` (latin + latin-ext, que trae el ₡), incluida en el deploy con
  `outputFileTracingIncludes` en `next.config.mjs`. `metadataBase` en `app/layout.tsx` (`NEXT_PUBLIC_SITE_URL` o la URL de producción).
- **Estado** (`ViajeSettings.estado`, Contenido → Viaje Sano): `oculto` (404 para el público), `pronto` (por defecto: tarjeta atenuada
  + página "Disponible pronto") o `abierto`. El dueño logueado ve y prueba la página real aunque no esté abierta. Con estado distinto de
  `abierto`, `POST /api/viaje/orders` responde 409.
- **Lógica pura** en `lib/viaje.ts` (calculadora, packs, fechas en hora CR, `checkViajeOrder`, mensajes de WhatsApp, `normalizeViaje`).
  El **servidor es la autoridad de precios**: el cliente solo manda ids y cantidades.
- **Pedidos**: mismo contador `SANO-<n>` que el menú semanal, pero con `kind: "viaje"`, `pickupDate`, `pickupConfirmed`, `viaje` (líneas con precio del
  momento), `viajePack`, `viajeGift`, `windowId: "viaje"`. **Aislamiento**: `store.listOrders()` **excluye** los pedidos de viaje, así que
  cupos, Pedidos, Resumen cocina, Etiquetas, insights, ranking y clientes nunca los ven. `store.listViajeOrders()` / `listAllOrders()` son
  opt-in explícito. Lo único que los mezcla es el **ingreso por mes** de Analítica (y su tarjeta propia "Viaje Sano").
- **Panel**: pestaña **Viaje Sano** (`/admin/viaje`, `components/admin/ViajeOrdersView.tsx`): pedidos por fecha de retiro, **"Qué cocinar"**
  (bandejas/porciones por plato y extras por unidad), mover fecha (queda "Por confirmar"), "Confirmar fecha" por WhatsApp, pagado/entregado,
  y **"Recordar retiro"** (`pickupReminderMessage`: «hoy/mañana», horario y hielera; guarda `pickupRemindedAt` → «Recordado ✓», que se borra si
  se mueve la fecha). Los que retiran hoy o mañana llevan la etiqueta y el botón resaltado.
  El editor vive en **Contenido → Viaje Sano** (`components/admin/ViajeEditor.tsx`): estado, textos, anticipación, catálogo con precios y
  "Activo", packs y premios. API: `/api/viaje/orders` (POST público si está abierto; GET admin), `/api/viaje/settings` (admin).
- **Argumentos de venta** (`lib/viajePromo.ts` → `viajeFacts`, todo de datos reales): hero «Este viaje, *nadie cocina.*» con chips
  «Desde ₡X por persona por comida» (bandeja más barata ÷ 4) y «Retiros todos los días hasta el…»; bloque **«Por qué Viaje Sano»** (4 tarjetas:
  Nadie cocina · Rinde para todos · Comida de chef · Directo a la hielera) y **Preguntas frecuentes** al final (solo datos confirmados). Sin packs
  a la venta, el **menú se ve de entrada** («Menú de viaje»); con packs, sigue el flujo de recomendación.
- **Cuánto se lleva** (siempre a la vista, sin bloques grandes): arriba de los platos fuertes, una franja crema «**Todos los precios son por
  bandeja.** Cada bandeja trae 4 porciones…»; en cada plato, «₡X la bandeja» y debajo una línea liviana (gris, sin caja) con bandejita de 4 puntos
  «₡Y por porción»; solo al agregar aparece la pastilla crema «2 bandejas = 8 porciones»; la barra fija dice «N bandejas = M porciones».
- **Artes y copys** (Contenido → Viaje Sano → «Artes y copys de Viaje Sano», `components/admin/ViajeStudio.tsx` + `components/ViajeSlides.tsx`):
  un **carrusel para el feed** (1080×1350, 5 slides: **Portada** «Este viaje, nadie cocina.» gigante con sol bordó «Desde ₡X por persona por
  comida» y «Pedidos hasta el …» · **Qué te llevás** 1 bandeja = 4 porciones y precio por bandeja/porción · **Cuántas llevo** ejemplo 4 personas ×
  6 comidas = 24 porciones = 6 bandejas · **Menú de viaje** · **Cómo pedir** en bordó: 3 pasos, retiro, hielera, último pedido y «Pedí en el link
  de la bio») y **4 historias** (1080×1920; la bandeja lleva el ejemplo; respetan las zonas que tapa Instagram; la última dice «Tocá el enlace ↓»
  y deja lugar para el sticker). `CAROUSEL` / `STORIES` en `lib/viajePromo.ts`. Look **distinto del arte del menú semanal** a propósito (crema
  a sangre, tipografía bordó gigante, una **ruta punteada que cruza el carrusel de slide en slide** y termina en el pin de 22 Bistro, bandejitas
  de 4 puntos), con la misma marca (bordó/crema, Oswald/Archivo, wordmark y sello oficiales). Sin fotos: las de `public/platos` son porciones
  del menú semanal, no bandejas. Usan lo que se está editando aunque no se haya guardado. «Descargar las N» (PNG con html-to-image), de a una,
  o **Compartir todas** (hoja del sistema en el celular; copia el texto del carrusel o el enlace para el sticker). Copys: texto del carrusel,
  enlace para el sticker de la última historia y **mensaje para WhatsApp** (con el enlace completo, que muestra la vista previa). Nunca nombran lo
  pendiente (vida útil, cómo se calientan, alérgenos): lo verifica `scripts/test-viaje-promo.mts`.
- **Pendientes del dueño** (no inventar): vida útil refrigerada de las bandejas, cómo se calientan, alérgenos/ingredientes.
- **Rediseño acordado (diciembre 2026, sin construir todavía)**: ~~menú visible al entrar~~ (hecho sin packs), encabezado compacto, calculadora en
  un botón chico con meta en la barra fija, extras en tira, fechas en botones, packs opcionales; ~~artes/copys en el panel~~ (hechos); catálogo con secciones editables y embudo en Analítica.
### Bistro Social Club (`/bistro-social-club`) — evento temporal con carta, promo y comanda
Noche **fuera de horario** en 22Bistro (jueves 19 de nov de 2026, desde las 7:30 p. m.). Es una sección aparte con **su propio look** (solo
esa pestaña): azul `#003BFF` + papel `#ECEBE6` + tinta `#1A1A1A`, **IBM Plex Mono autoalojada** (`public/bsc/fonts`, sin pedir nada a Google),
grano de papel, cruces de corte, encabezados `[ENTRE CORCHETES]`, tarjetas con foto y etiqueta superpuesta, sin degradados ni emojis, ticket de
confirmación con muescas ("ADMITE 1"). Estilos en `app/bistro-social-club/bsc.css` (todo bajo `.bsc`). **El logo son solo los archivos del
cliente** (`public/bsc/logos`): nunca escribir "Bistro Social Club" como texto con otra tipografía para hacer de logo. El resto del sitio no cambia.
- **Ventana** (`BscSettings.availableFrom/availableUntil`, hora CR, editable en el panel): se ve y recibe pedidos desde el **jueves 19/11 00:00**
  hasta el **viernes 20/11 08:00**. Antes de abrir → **404** (y no hay enlace); después → "ya terminó"; el enlace "Bistro Social Club" del encabezado
  de la portada **solo aparece dentro de la ventana** (`PublicStatus.bsc`). **El servidor es la autoridad**: `POST /api/bsc/orders` responde 409
  fuera de la ventana o con el interruptor apagado (`bscOpen`). El dueño con sesión ve la página siempre (vista previa) y puede probar pedidos.
- **Carta** (`DEFAULT_BSC` en `lib/defaults.ts`; guardada como `sano:bsc`): tragos ₡5.000 (Gin Tonic y Paloma con variante **obligatoria**), cerveza ₡2.000,
  vino (2 variantes: ₡3.500 / ₡4.000, **nombres pendientes**: hoy "Opción ₡3.500/₡4.000"), 5 platos para picar ₡3.000 (Papitas Pinterest, Fondue de queso,
  Guacamole, **Carpaccio de Salmón con Reducción Balsámica** —reemplazó al Platito mixto; `migrateItems` en `lib/bsc.ts` lo cambia solo en lo ya guardado,
  conservando posición, precio y visibilidad, y la primera edición sigue mostrando «Platito mixto»— y Hummus). Precios y variantes salen de la carta, nunca del cliente.
- **Cortesía** (desde la 2.ª edición; `courtesyOf` / `checkBscOrder` en `lib/bsc.ts`): **con el primer trago de la casa, una cortesía por persona** (`cortesia.tragos` = 1 por defecto; antes eran 2): la **Opción 1** o la
  **Opción 2**, que **da el restaurante**. No es un ítem de la carta: se guarda como una línea de **₡0** (`cat: "cortesia"`, `cortesia: "1" | "2"`, nombre
  «Cortesía · Opción N»), así que **no cambia ningún total**. **Etiqueta genérica para el staff**: la comanda, "Qué preparar" (bloque «Cortesías (las da el
  restaurante)»), el CSV y Ventas solo muestran «Opción 1» / «Opción 2»; el texto que describe cada opción (`BscSettings.cortesia.options[].desc`, opcional) es
  **solo para el cliente**. Cuentan los tragos con `promoTrigger` (los de la casa; **cerveza y vino no**), **sumados en todos los pedidos de la persona en la
  edición**; el mínimo es configurable (`cortesia.tragos`, 1 por defecto, 1–10, en Carta y edición). **El servidor valida**: sin los tragos, o si ya la recibió, o
  con una opción inexistente → 400; el cliente no le puede poner precio. El cliente la elige en su pedido (el celular recuerda sus tragos y si ya la recibió); el
  staff la registra en **Nueva comanda** (también como pedido aparte, cuando la cuenta ya calificó: la cuenta muestra «Cortesía disponible»). Ventas la cuenta
  aparte (`eventTotals().cortesias`: por opción, entregadas y por entregar) y **no la mezcla con los platos vendidos**. Cobertura del costo y reparto con el
  restaurante: decisión pendiente (ver "Reparto").
- **Promo por pares** (`BscSettings.combo` = `{enabled, qty: 2, price: 9000}`; `comboAmount` / `comboOf` en `lib/bsc.ts`): «1 trago ₡5.000 o **2 por ₡9.000**».
  Cada `qty` tragos de la casa (`promoTrigger`; **cerveza, vino y cortesía no**) de la cuenta de una persona valen `price`, **por cada par** (3 = ₡14.000, 4 = ₡18.000),
  mezclando tragos; se calcula sobre **todos sus pedidos de la edición**. **No cambia el precio de las líneas ni `order.total`** (siempre bruto): el descuento
  vive a nivel de cuenta (`BscAccount.combo`, `total = subtotal − promo vieja − combo`) y en `eventTotals` (`combos`, `comboMonto`; **bruto − promoMonto −
  comboMonto = ventas**; cae en la categoría «tragos» de `cats`). Cada pedido guarda la promo vigente (`bscCombo`) para que cambiarla después no reescriba lo
  anterior; los pedidos sin ella no descuentan. `checkBscOrder` devuelve `discount` (lo de ESTE pedido, contando los tragos que la persona ya tenía): la página
  del cliente y «Nueva comanda» lo muestran, y el comprobante usa el del servidor. Se edita en Carta y edición → «Promo de tragos». **No hay trago de
  bienvenida**: la invitación de la casa es la cortesía (Opción 1/2) por el primer trago.
- **Apertura semanal automática** (`BscSettings.autoWeekly`, por defecto **sí**; `rollEdition` en `lib/bsc.ts`, aplicada al leer en `store.getBsc` y guardada):
  24 h después de que termina la ventana, la edición y la ventana avanzan de a 7 días (mismas horas) hasta la vigente; la carta, la promo y la cortesía se
  quedan como están. Abre sola el jueves a las 00:00. Entre el cierre y el siguiente jueves la página responde 404 (estado «todavía no abre»). Lo que se marcó
  *agotado* no se repone solo (es el mismo campo `active` que «Visible»). «Empezar la próxima edición (+7 días)» sigue sirviendo para adelantarla a mano.
- **Primera edición (19/11)**: la regla era «primer plato para picar incluido con el primer trago» (`applyPromo`, con `promoEligible`/`promoTrigger` guardados en cada
  línea). **Se conserva solo para leer esos pedidos** (sus totales no cambian); los pedidos nuevos ya no guardan `promoEligible` (`applyPromo` da ₡0 para ellos).
- **Cuenta por persona** (`accountKey`/`buildAccounts`): mismo teléfono (últimos 8 dígitos) = misma persona; sin teléfono, mismo nombre exacto
  (sin tildes ni mayúsculas). El celular recuerda nombre/teléfono/mesa (`sano:bsc:contact`) para que sus pedidos caigan en la misma cuenta.
  Cuenta pagada = todos sus pedidos pagados; un pedido nuevo la reabre sola.
- **Pedidos**: `kind: "bsc"`, `bsc` (líneas con precio del momento), `bscTable`, `bscPrep` (`recibido → preparando → entregado`), `bscEdition`, `bscBy` (`cliente` | `staff`;
  `staff` solo lo puede marcar quien tiene sesión del panel), `bscPay` (`efectivo` | `sinpe` | `tarjeta`) y `bscPaidAt`, `windowId: "bsc"`;
  numeración propia `BSC-<n>` (los de antes de diciembre 2026 nacieron como `SANO-<n>` y pasan a `BSC-` con la renumeración en cascada). **Aislamiento**: `store.listOrders()` los **excluye** (no tocan cupos, Pedidos, cocina, etiquetas, insights ni
  ranking); `store.listBscOrders()` es opt-in. **No suman al ingreso mensual de Analítica** (decisión pendiente del dueño).
- **Ediciones** (`BscSettings.editionId` = fecha CR del evento, p. ej. `2026-11-26`): cada jueves tiene su comanda y sus totales. Los pedidos llevan
  `bscEdition`; **los de la primera edición (19/11) no lo traen y cuentan como `2026-11-19`** (`LEGACY_EDITION`, `orderEdition`). El `editionId` solo
  cambia con el botón **"Empezar la próxima edición (+7 días)"** (mueve evento y ventana una semana, mismas horas; `nextEditionPatch`), no al editar
  fechas. La edición anterior queda consultable en el selector "Edición" y en la tabla de ediciones de Ventas.
- **Plataforma del staff** (`/admin/bsc`, pestaña "Bistro Social Club" mientras el interruptor esté encendido; `BscView.tsx` con tres vistas):
  - **Comanda** (`BscComanda.tsx`): una **barra fija** (`.bsc-sub`, queda pegada arriba al scrollear) con cuatro secciones que se muestran de a una, para no
    scrollear: **Pendientes** (por defecto; cola de **pedidos** sin entregar, del más viejo al más nuevo, con «hace N min», mesa, líneas y un botón grande
    «Empezar a preparar → / Marcar entregado ✓»; debajo, los totales por ítem para barra y cocina), **+ Nueva comanda** (`BscCaptura.tsx`: el equipo carga lo
    que pide cada persona; mismo servidor y mismos precios; la cortesía se mira sobre la cuenta completa; "+ Pedido" en una cuenta cambia a esta sección y la
    precarga; el carrito sigue montado aunque se cambie de sección), **Cuentas** (por persona, con estado de cada pedido; **Cobrar cuenta** pide el método:
    efectivo, SINPE o tarjeta; guarda método y hora; Reabrir, filtros, CSV e imprimir) y **Agotados** (un toque marca un ítem *agotado*; desaparece al instante
    de la página de los clientes). La sección activa se recuerda en el dispositivo (`localStorage sano:bsc:sec`). En celular el encabezado del panel se compacta
    (pestañas en una fila deslizable) para que la cola quede a la vista; el selector de edición solo aparece si hay más de una.
  - **Ventas** (`BscVentas.tsx`): **Facturado** (= suma de totales de las cuentas, ya con promos), Cobrado, Por cobrar, ticket promedio, **ventas por categoría**
    (`eventTotals().cats`: tragos / cerveza y vino / para picar, cada una con facturado, % del total, unidades, cobrado y por cobrar; la promo vieja de la primera
    edición se descuenta de «para picar»; **las tres suman siempre** facturado, cobrado y por cobrar; también va en el CSV), **cobrado por método**
    (para cuadrar la caja), tabla **"Lo vendido y lo que salió"** por ítem (pedidos / salió = entregado / falta / ingreso) que **cuadra siempre**:
    bruto − promos = facturado, y los métodos suman lo cobrado; ventas por hora (hora CR, cruza la medianoche); resumen por edición; CSV.
  - **Carta y edición** (`BscEditor.tsx`): **agregar, quitar y ordenar platos y bebidas** (categorías fijas: tragos, cerveza y vino, para picar), precios,
    variantes (con precio propio o el base), foto (de `public/bsc/fotos`), qué tragos cuentan para la cortesía; la **cortesía** (tragos necesarios y texto de cada opción para el cliente); fechas y ventana; nueva edición.
    Los ítems nuevos estrenan un id legible a partir del nombre; un ítem quitado no afecta los pedidos ya hechos (guardan su propia copia de la línea).
  Protegida por la sesión del panel; botones de 44 px; se actualiza sola cada 8 s. La comanda sigue accesible después de la ventana.
- API: `/api/bsc/orders` (POST público en ventana, o del staff con `staff: true`; GET staff), `/api/bsc/settings` (staff), `/api/bsc/accounts` (staff: cobrar con método / reabrir).
- **Pendientes del dueño** (confirmar, no inventar): qué distingue los dos vinos, si el texto de las Opciones 1 y 2 se le muestra al cliente (hoy vacío = solo «Opción N»), cómo se reparte el costo de la cortesía con el restaurante, derechos de uso públicos de
  las fotos (algunas las aportó el cliente), cómo se cobra la cuenta (la página no dice nada al respecto), y los logos en SVG (los PNG son de baja resolución).
- `app/evento/page.tsx` — ventana privada protegida por código (`components/EventGate.tsx`).
- `app/admin/*` — panel: **Pedidos · Viaje Sano · Bistro Social Club (temporal) · Resumen cocina · Etiquetas · Analítica · Contenido**
  (pestañas en `components/admin/AdminShell.tsx`).
- `lib/store.ts` — **toda la persistencia**. Upstash Redis KV si hay credenciales (`kvEnv()`);
  si no, fallback a `.data/db.json` (efímero en Vercel).
- `lib/windows.ts` — ventanas de entrega. `lib/pricing.ts` — precios y combos.
- `lib/types.ts` / `lib/defaults.ts` — modelo y semillas.

### Ventanas de entrega (clave del negocio)
Dos cierres por semana: **jueves 12 md → entrega viernes** y **domingo a medianoche (lunes 12:00 a. m.) → entrega lunes**
(tabla `CUTOFFS` en `lib/windows.ts`, en hora CR = UTC-6). Hasta diciembre 2026 el del lunes cerraba el sábado 7:30 p. m.; el dueño lo pasó a
la medianoche del domingo para que el menú siga disponible el fin de semana. El `id` de la ventana del lunes **sigue siendo la fecha CR del
sábado** (así los pedidos viejos siguen en su ventana): cada fila de `CUTOFFS` dice cuántos días después del id cierra (`closeAfter`), a qué
hora y cuántos días después se entrega. Para mover una hora, tocá solo `CUTOFFS`. El texto lo dice «el domingo a medianoche» (no «lunes 12 a. m.»;
`cutoffDayLabel`/`cutoffTimeLabel` en `lib/hero.ts`). El ciclo está **atado al menú**: al guardar el menú en
Contenido se fija `Settings.menuPublishedAt` y eso congela las dos ventanas de esa semana: **el próximo viernes después de publicar y el lunes
siguiente a ese viernes** (`cycleFromAnchor`). Publicar un menú nuevo el domingo cierra el lunes del menú anterior (hay un solo menú): para
dejarlo abierto hasta la medianoche, publicar el lunes.
Un pedido que entra tarde cae en el **ciclo actual**, no en el siguiente.
Cuando el ciclo cierra y no se publicó menú nuevo, **los pedidos se pausan**
(`OrdersPausedError` en `lib/store.ts`); publicar un menú reabre.

### Pedidos
IDs `SANO-<n>` con piso 222 (`ORDER_SEQ_FLOOR`, solo para un contador nuevo) para todo lo de Sano (menú semanal, eventos y Viaje
Sano). **Bistro Social Club tiene su propio contador `BSC-<n>`** (`sano:bscseq`; arranca después de los pedidos del evento que ya
hay) y nunca consume números de Sano. **Renumeración en cascada** (`lib/numbering.ts` → `planRenumber`, `store.renumberCascade`,
`POST /api/orders/renumber` con `dryRun`): en Pedidos, tocar el N° de un pedido y poner el número real; el panel muestra qué cambiaría
y, si se acepta, todos los pedidos de Sano quedan seguidos en el mismo orden (por número) con ese pedido como ancla, los de Bistro
Social Club pasan a `BSC-1…` por orden de llegada y los dos contadores siguen desde ahí. «Cancelar» ofrece cambiar solo ese pedido
(como antes). Tests: `scripts/test-numbering.mts`. Estados: `pendiente` / `pagado`, más
`completed` (entregado). Los de evento llevan `eventId`. El teléfono (`whatsapp`) es opcional.
El **correo** (`email`, opcional, minúsculas; `lib/contact.ts`) vincula al cliente con su tarjeta de sellos: se pide en
"Tus datos" (no en eventos), se valida en cliente y servidor (400 si viene mal escrito) y **se recuerda en el celular**
(localStorage `sano:contact`: nombre, WhatsApp y correo) para escribirlo una sola vez.

## Panel admin
- **Pedidos** — dropdown de día (`components/admin/DaySelect.tsx`), cupos, marcar pagado,
  completar, renumerar, mover de día, y **"Recordar pago"** (abre WhatsApp con el mensaje escrito;
  solo en pendientes que dejaron teléfono).
- **Resumen cocina** — checklist de producción por ítem, compartido entre pantallas; se reabre
  solo si entra un pedido que aumenta la cantidad.
- **Etiquetas** — resumen grande por cliente para escribir las etiquetas a mano, y pliego imprimible (una etiqueta por
  envase, `components/admin/LabelPrint.tsx`). En la etiqueta **manda el plato** (negrita) y el cliente va debajo, más
  chico; a la derecha va el **QR "volvé a pedir"** (`public/brand/qr-pedidos.svg` oficial → `https://sano-pied.vercel.app/`;
  `qr-pedidos-bn.svg` es el mismo en negro para la térmica de un solo color) con el wordmark debajo. Si el pedido tiene
  **nota/restricción**, esa nunca se corta: el QR baja 1,5 mm, se omite el wordmark y el plato se limita a 2 líneas.
  Verificado que el QR se lee en todos los formatos (también simulando 203 dpi).
- **Analítica** — ingreso proyectado / confirmado / por cobrar, tasa de pago, ticket promedio,
  producción por plato, platos y Market más vendidos, y el **ingreso por mes** (filtro por mes + histórico del negocio; incluye los pedidos pagados de Viaje Sano, que además tienen su tarjeta propia).
- **Contenido** — menú semanal (guardar = abrir la semana), cupos, precios y combos,
  Proteína Extra, Sano Market, Evento privado, **Viaje Sano** (estado, catálogo, packs) e **Ingreso histórico**.
  - **Historial de platos** en el editor del menú: chips "Volver a incluir" con los platos de semanas
    anteriores (pedidos reales, sin eventos, agrupados con `groupDishes` y ordenados por más pedidos; se calcula
    en `app/admin/contenido/page.tsx` y se pasa como `dishHistory`). Tocar un chip agrega el plato al menú en
    vivo; los que ya están en el menú no se ofrecen (match con `sameDish`). No inventa nada.
  - **Artes del menú (Instagram)**: genera 2 imágenes del menú para postear —**feed** 1080×1350 y **story**
    1080×1920— con la plantilla de marca (`components/MenuArt.tsx` + `MenuArt.module.css`): header bordó,
    sello (`lib/brand · Seal`), lámina crema con la lista numerada y el **tenedor** (`public/brand/icon-tenedor.svg`,
    incrustado como mask en `lib/menuArtFork.ts`) entrando desde el margen izquierdo. Usa los platos **en vivo** del
    editor; el rango de fechas se prefija del ciclo (`getCycleWindows`) y es editable. La descarga a PNG es
    client-side con **html-to-image** (`toPng`, `pixelRatio:2`). Para cambiar el tenedor, pisá el `.webp`/svg y
    regenerá `lib/menuArtFork.ts` (`base64 -w0 public/brand/icon-tenedor.svg`).
  - **Copys para Instagram**: debajo de los artes, dos textos listos para **copiar y pegar** (feed y story),
    generados del menú + rango de fechas (botón "Copiar", `navigator.clipboard`). Se actualizan solos al editar.

### Ingreso por mes (`lib/months.ts` + `Settings.history`)
En **Analítica** el ingreso de cada mes son los pedidos **pagados** agrupados por la **fecha del pedido
(`createdAt`) en hora de Costa Rica** (UTC-6; el cambio de mes es a las 06:00 UTC), así que el mes en curso se
actualiza solo y se corre solo al cambiar de mes. `Settings.history` es el consolidado manual del dueño
(meses anteriores a la plataforma o ventas fuera del sitio, seed en `lib/defaults.ts`). `reconcileMonths`
toma, **por mes, el mayor** entre lo que registra la plataforma y lo cargado a mano: no se duplica ni se
pierde nada. El **Total global** es la suma de esos ingresos mensuales. Hay un filtro por mes (mes actual,
todo el tiempo o un mes con pedidos) que escopa todas las métricas. Tests: `scripts/test-months.mts`.

### Ranking de platos e insights (`lib/dishes.ts`, `lib/insights.ts`)
- **Ranking "Platos más vendidos"**: cuenta **todos los pedidos** (pagados y pendientes) con un dropdown de
  tiempo propio (`inRange` en `lib/months.ts`). `groupDishes` une platos casi idénticos (tildes, mayúsculas,
  typos de ~2 letras); es **conservador**: no une palabras distintas ni partes de más ("Pasta Corta
  Carbonara" ≠ "Pasta Carbonara"). Manda el nombre del menú actual.
- **Insights del negocio**: reglas deterministas sobre pedidos reales (combo más vendido, tamaño sin combo,
  pedidos a 1 plato de un combo, plato más/menos pedido, paquetes, Market, Proteína Extra, viernes vs lunes,
  clientes que repiten). Mínimo `MIN_ORDERS` pedidos; los de evento no cuentan. **No inventar insights**:
  cada uno muestra el dato que lo respalda.
- **Clientes** (`lib/customers.ts`, sección en Analítica): pedidos por cliente real. El **correo** manda (mismo correo =
  mismo cliente; correos distintos nunca se unen); luego el teléfono (mismos últimos
  8 dígitos = mismo cliente; teléfonos distintos nunca se unen); sin teléfono solo se unen nombres casi idénticos
  (tildes, mayúsculas, ~2 letras en nombres largos; "Ana" ≠ "Ana María"). Eventos no cuentan. Alimenta el insight de
  clientes que repiten.
- Tests: `node --experimental-strip-types --import ./scripts/ts-extensionless.mjs scripts/test-<x>.mts`
  (`windows`, `months`, `dishes`, `insights`, `hero`, `customers`, `favorites`, `viaje`, `viaje-promo`, `weekly`, `bsc`, `numbering`).

## Desarrollo
```bash
npm run build                 # incluye typecheck + lint; que pase SIEMPRE antes de subir
rm -rf .data && PORT=3111 npm start   # preview local con estado limpio
```
Login del panel en local: contraseña `sano-2bistro` (env `ADMIN_PASSWORD`).

### Capturas (verificación visual, sin instalar nada)
Playwright ya está en la máquina:
```js
import pw from "/opt/node22/lib/node_modules/playwright/node_modules/playwright-core/index.js";
const browser = await pw.chromium.launch({
  executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  args: ["--no-sandbox"],
});
```
Verificar **siempre** en desktop (1280) y móvil (390) antes de subir. Para que las pantallas
tengan contenido, sembrar vía API: `POST /api/auth/login` → `PATCH /api/settings` (publica el
menú y abre el ciclo) → `POST /api/orders`.

> En capturas `fullPage` la barra fija del carrito aparece a mitad de página: es un artefacto
> de la captura, no un bug.

## Git y PRs
- **Una rama + PR por feature** (`claude/<slug>`), base `main`. El dueño mergea.
- **Los commits directos a `main` los bloquea el clasificador de seguridad** → siempre rama + PR.
- CI = solo deploys de Vercel (no hay test suite). Esperar verde antes de mergear.

## Convenciones de UI
- Ritmo vertical: escala 32/16 en encabezados, 40 entre secciones grandes.
- La lámina crema (`.sheet`) se monta sobre el hero con `margin-top` negativo para que las
  esquinas redondeadas caigan sobre el bordó oscuro (sin franja clara). No romper eso.
- Estilos públicos en `app/globals.css`; panel en `app/admin/admin.css`.

## Backlog (acordado, sin construir todavía)
Orden: primero cerrar lo de "Avisame cuando salga el menú" con platos del historial; después lo de abajo.

### Fidelización: tarjeta de 5 sellos (próximo tema)
Hoy la tarjeta es un wallet-pass de **add2wallet** (`LOYALTY_URL` en `lib/loyalty.ts`) y los sellos los pone el dueño **a
mano**; desde que los pedidos entran por la plataforma se le olvida sellar. Plan por fases:
1. **Contador + recordatorio manual (sin API)**: sellos por cliente (reusar `lib/customers.ts`: teléfono manda, nombres
   casi idénticos se unen), "Falta sellar" en Pedidos al marcar pagado/entregado, marca "sello puesto" por pedido y
   columna de sellos (x/5) en Analítica → Clientes. Eventos no cuentan.
2. **Botón "Sellar" que llama a la API de add2wallet** (la plataforma es Basetime a2w; su SDK expone `updatePass` y
   `redeem`). Server-side (ruta API), con la llave en variable de entorno de Vercel (`ADD2WALLET_API_KEY`, **nunca** en el
   código ni en el chat). Bloqueo conocido: el link de descarga es genérico, así que hay que poder **vincular cada pase con
   un cliente** (teléfono/correo/ID de pase) antes de automatizar.
3. **Automático al marcar pagado**, solo cuando 2 esté probado.
Reglas por confirmar con el dueño: cuándo suma un sello (¿pagado o entregado? ¿monto mínimo?), qué se gana al completar 5
y si la tarjeta se reinicia. Necesito: documentación/permisos de la API y cómo identifica la plataforma a cada cliente.

### Otras ideas pendientes de decisión
- **Combos clickeables** en el menú (meta con barra de progreso "llevás 3 de 10", sin pre-llenar el carrito).
- **Placeholder de platos** en "Avisame cuando salga el menú": chips con los platos más pedidos del historial real
  (`groupDishes` sobre pedidos; nunca inventar), que arman el mensaje de WhatsApp.

## Pendientes del dueño (no son código)
- Renumerar el pedido de Diego (tocar el N° en Pedidos → 222).
- **Configurar el store KV (Upstash) en producción**: sin eso los pedidos no persisten y el panel
  muestra el aviso "Base de datos no configurada".
