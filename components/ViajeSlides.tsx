import { Seal, Wordmark } from "@/lib/brand";
import { crc } from "@/lib/format";
import { PORTIONS_PER_TRAY, VIAJE_CATS, VIAJE_HOURS, longDate } from "@/lib/viaje";
import { countdownLine, leadLine, shortLong, showDeadline, type ViajeFacts, type ViajeSlideId } from "@/lib/viajePromo";
import type { ArtFormat } from "@/components/MenuArt";
import styles from "./ViajeSlides.module.css";

/**
 * Slides de Viaje Sano para Instagram: carrusel del feed (1080×1350) y secuencia de historias (1080×1920).
 *
 * Se distinguen a propósito del arte del menú semanal (lámina crema sobre bordó): fondo crema a sangre con tipografía
 * bordó gigante, una ruta punteada que cruza el carrusel de slide en slide (invita a deslizar) y termina en el pin de
 * 22 Bistro, y la bandejita de 4 puntos de la página. Misma marca: bordó/crema, Oswald, wordmark y sello oficiales.
 * Todo sale de `facts` (catálogo y temporada reales), así que el arte nunca promete algo que la página no cumple.
 */
export interface SlideProps {
  id: ViajeSlideId;
  format: ArtFormat;
  facts: ViajeFacts;
  /** Posición en la secuencia (0 = portada) y cuántas hay. */
  index: number;
  count: number;
}

const CREAM = "#FFF1B4";
const BORDO = "#921A1B";

/** "de 8 a. m. a 12 md" sin cortar "a. m." en dos líneas. */
const HOURS = VIAJE_HOURS.replace("8 a. m.", "8 a. m.").replace("12 md", "12 md");

export function ViajeSlide({ id, format, facts, index, count }: SlideProps) {
  const dark = id === "pedir";
  const story = format === "story";
  const last = index === count - 1;
  return (
    <div className={`${styles.slide} ${styles[format]} ${dark ? styles.dark : ""}`}>
      <Route format={format} index={index} count={count} color={dark ? CREAM : BORDO} />

      <div className={styles.top}>
        <Wordmark className={styles.word} />
        <span className={styles.tag}>
          <i aria-hidden="true" />
          Viaje Sano
        </span>
      </div>

      <div className={`${styles.body} ${styles[`s_${id}`]}`}>
        {id === "portada" && <Portada f={facts} />}
        {id === "bandeja" && <Bandeja f={facts} withExample={story} />}
        {id === "cuantas" && <Cuantas f={facts} />}
        {id === "menu" && <Menu f={facts} story={story} />}
        {id === "pedir" && <Pedir f={facts} story={story} />}
      </div>

      {!last && (
        <div className={styles.next}>
          {story ? "Seguí" : "Deslizá"} <Arrow />
        </div>
      )}
    </div>
  );
}

// ── piezas ──────────────────────────────────────────────────

const Arrow = () => (
  <svg className={styles.arrow} viewBox="0 0 48 24" aria-hidden="true">
    <path d="M2 12h40M32 3l10 9-10 9" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** La bandejita de la página: bandeja vista desde arriba con 4 porciones. */
function Tray({ className, fill = BORDO, bg = "transparent" }: { className?: string; fill?: string; bg?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 112" aria-hidden="true">
      <rect x="5" y="5" width="150" height="102" rx="22" fill={bg} stroke={fill} strokeWidth="9" />
      <circle cx="56" cy="38" r="12" fill={fill} />
      <circle cx="104" cy="38" r="12" fill={fill} />
      <circle cx="56" cy="74" r="12" fill={fill} />
      <circle cx="104" cy="74" r="12" fill={fill} />
    </svg>
  );
}

/** Sol de 24 puntas como el del sello, en bordó, para el precio de la portada. */
function Burst({ className, children }: { className?: string; children: React.ReactNode }) {
  const pts = Array.from({ length: 48 }, (_, i) => {
    const r = i % 2 === 0 ? 50 : 44;
    const a = (Math.PI * i) / 24 - Math.PI / 2;
    return `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
  return (
    <div className={className}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <polygon points={pts} fill={BORDO} />
      </svg>
      <div>{children}</div>
    </div>
  );
}

/**
 * Ruta punteada. En el carrusel es un solo trazo que corre por las cinco slides (cada una muestra su tramo) y termina
 * en el pin de 22 Bistro; en las historias cada una tiene su tramo, y la última termina en el pin.
 */
function Route({ format, index, count, color }: { format: ArtFormat; index: number; count: number; color: string }) {
  const W = 1080;
  const H = format === "post" ? 1350 : 1920;
  const story = format === "story";
  const base = story ? 1740 : 1248;
  const amp = story ? 22 : 30;
  // carrusel: coordenadas de todo el recorrido; historias: cada una por separado
  const off = story ? 0 : index * W;
  const last = index === count - 1;
  const endX = last ? off + (story ? 760 : 790) : off + W + 60;
  const startX = story ? -60 : -60;
  const y = (x: number) => base + amp * Math.sin((x / W) * Math.PI * 2.2);
  const pts: string[] = [];
  for (let x = Math.max(startX, off - 80); x <= endX; x += 10) pts.push(`${x - off},${y(x).toFixed(1)}`);
  const pinX = endX - off;
  const pinY = y(endX);
  return (
    <svg className={styles.route} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray="1 26" opacity="0.9" />
      {last && (
        <g transform={`translate(${pinX} ${pinY})`}>
          <path d="M0 0c-6-16-34-34-34-60a34 34 0 0 1 68 0c0 26-28 44-34 60z" fill={color} />
          <circle cx="0" cy="-60" r="13" fill={color === CREAM ? BORDO : CREAM} />
        </g>
      )}
    </svg>
  );
}

// ── slides ──────────────────────────────────────────────────

function Portada({ f }: { f: ViajeFacts }) {
  return (
    <>
      <div className={styles.hookA}>Este viaje,</div>
      <div className={styles.hookB}>
        Nadie
        <br />
        cocina.
      </div>
      {f.fromPortion > 0 && (
        <Burst className={styles.burst}>
          <small>Desde</small>
          <b>{crc(f.fromPortion)}</b>
          <small>
            por persona
            <br />
            por comida
          </small>
        </Burst>
      )}
      <div className={styles.lower}>
        <div className={styles.pitch}>
          <p>
            Platos de chef en bandejas
            <br />
            de {PORTIONS_PER_TRAY}&nbsp;porciones, <b>listos para</b>
            <br />
            <b>llevar de viaje.</b>
          </p>
          {showDeadline(f) && <span className={styles.chip}>Pedidos hasta el {shortLong(f.lastOrder)}</span>}
        </div>
        <div className={styles.stack}>
          <Tray className={styles.t1} bg={CREAM} />
          <Tray className={styles.t2} bg={CREAM} />
          <Tray className={styles.t3} bg={CREAM} />
        </div>
      </div>
    </>
  );
}

function Bandeja({ f, withExample }: { f: ViajeFacts; withExample: boolean }) {
  const cats = f.catsPhrase;
  return (
    <>
      <div className={styles.kicker}>¿Qué te llevás?</div>
      <div className={styles.eq}>
        1 bandeja
        <br />
        <span>= {PORTIONS_PER_TRAY} porciones</span>
      </div>
      <div className={styles.trayRow}>
        <Tray className={styles.bigTray} />
        <p>
          <b>1 almuerzo o cena</b> para {PORTIONS_PER_TRAY}&nbsp;personas
        </p>
      </div>
      <div className={styles.prices}>
        <div>
          <small>Desde</small>
          <b>{crc(f.fromTray)}</b>
          <small>la bandeja</small>
        </div>
        <span className={styles.equals}>=</span>
        <div className={styles.hl}>
          <small>Desde</small>
          <b>{crc(f.fromPortion)}</b>
          <small>por porción</small>
        </div>
      </div>
      {cats && <div className={styles.note}>Platos de chef: {cats}.</div>}
      {withExample && <Example f={f} compact />}
    </>
  );
}

function Example({ f, compact = false, head = true }: { f: ViajeFacts; compact?: boolean; head?: boolean }) {
  const ex = f.example;
  if (!ex.trays || !ex.from) return null;
  return (
    <div className={`${styles.example} ${compact ? styles.compact : ""} ${head ? "" : styles.noHead}`}>
      <div className={styles.exHead}>
        Ejemplo: {ex.people} personas · {ex.lunches} almuerzos y {ex.dinners}&nbsp;cenas
      </div>
      <div className={styles.exTrays}>
        {Array.from({ length: ex.trays }, (_, i) => (
          <Tray key={i} className={styles.exTray} />
        ))}
      </div>
      <div className={styles.exFoot}>
        <b>
          {ex.trays} bandejas = {ex.portions} porciones
        </b>
        <span>desde {crc(ex.from)}</span>
      </div>
    </div>
  );
}

function Cuantas({ f }: { f: ViajeFacts }) {
  const ex = f.example;
  const meals = ex.lunches + ex.dinners;
  return (
    <>
      <div className={styles.kicker}>¿Cuántas llevo?</div>
      <div className={styles.title}>Una familia de {ex.people}, un fin de semana largo</div>
      <div className={styles.math}>
        <div>
          <b>{ex.people}</b>
          <small>personas</small>
        </div>
        <span>×</span>
        <div>
          <b>{meals}</b>
          <small>
            comidas
            <br />
            <em>
              {ex.lunches} almuerzos + {ex.dinners} cenas
            </em>
          </small>
        </div>
        <span>=</span>
        <div>
          <b>{ex.portions}</b>
          <small>porciones</small>
        </div>
      </div>
      <Example f={f} head={false} />
      <div className={styles.note}>En la página, la calculadora lo saca por vos.</div>
    </>
  );
}

function Menu({ f, story }: { f: ViajeFacts; story: boolean }) {
  const groups = VIAJE_CATS.filter((c) => c.tray)
    .map((c) => ({ c, rows: f.mains.filter((i) => i.cat === c.id) }))
    .filter((g) => g.rows.length);
  const n = f.mains.length + groups.length;
  // con muchos platos la lista se compacta para que siempre entre
  const dense = n > (story ? 16 : 10) ? styles.dense : "";
  return (
    <>
      <div className={styles.menuHead}>
        <div className={styles.title}>Menú de viaje</div>
        <div className={styles.perTray}>
          <Tray className={styles.miniTray} />
          Precios por bandeja de {PORTIONS_PER_TRAY}&nbsp;porciones
        </div>
      </div>
      <div className={`${styles.menu} ${dense}`}>
        {groups.map((g) => (
          <div className={styles.grp} key={g.c.id}>
            <div className={styles.cat}>{g.c.name}</div>
            {g.rows.map((i) => (
              <div className={styles.row} key={i.id}>
                <span className={styles.name}>{i.name}</span>
                <span className={styles.dots} />
                <span className={styles.price}>{crc(i.price)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {f.hasExtras && <div className={styles.extras}>+ Sumá proteínas, acompañamientos y salsas</div>}
    </>
  );
}

function Pedir({ f, story }: { f: ViajeFacts; story: boolean }) {
  const cd = countdownLine(f);
  return (
    <>
      <div className={styles.kicker}>Así de fácil</div>
      <ol className={styles.steps}>
        <li>
          <b>1</b>
          <span>Calculá cuántas bandejas llevar</span>
        </li>
        <li>
          <b>2</b>
          <span>Elegí tus platos y el día de retiro</span>
        </li>
        <li>
          <b>3</b>
          <span>Confirmá por WhatsApp</span>
        </li>
      </ol>
      <ul className={styles.facts}>
        <li>
          Retirás en <b>22 Bistro · Ciudad Colón</b>
        </li>
        <li>Todos los días, {HOURS}.</li>
        <li>Van refrigeradas: llevá una hielera.</li>
        <li>{leadLine(f)}.</li>
      </ul>
      {showDeadline(f) && (
        <div className={styles.ticket}>
          <small>Último pedido</small>
          <b>{longDate(f.lastOrder)}</b>
          {cd && <span>{cd}</span>}
        </div>
      )}
      <div className={styles.cta}>
        {story ? (
          <>
            Tocá el enlace <Arrow />
          </>
        ) : (
          "Pedí en el link de la bio"
        )}
      </div>
      <Seal className={styles.seal} />
    </>
  );
}
