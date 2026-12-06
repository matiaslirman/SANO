import { Seal } from "@/lib/brand";
import { FORK_MASK_URI } from "@/lib/menuArtFork";
import { crc } from "@/lib/format";
import { PORTIONS_PER_TRAY, VIAJE_CATS, VIAJE_HOURS, longDate } from "@/lib/viaje";
import { countdownLine, leadLine, type ViajeArtKind, type ViajeFacts } from "@/lib/viajePromo";
import type { ArtFormat } from "@/components/MenuArt";
import styles from "./ViajeArt.module.css";

/**
 * Artes de Viaje Sano para Instagram (feed 1080×1350 y story 1080×1920), con la misma plantilla de marca que el arte
 * del menú semanal (header bordó, sello, lámina crema y tenedor). Cuatro plantillas (`kind`); todo sale de `facts`
 * (catálogo y temporada reales), así que el arte nunca promete algo que la página no cumple.
 */
export function ViajeArt({ kind, format, facts }: { kind: ViajeArtKind; format: ArtFormat; facts: ViajeFacts }) {
  const head = HEADS[kind](facts);
  return (
    <div className={`${styles.art} ${styles[format]}`}>
      <div className={styles.header}>
        <div className={styles.title}>
          <span className={styles.cream}>Viaje Sano</span> {head.title}
        </div>
        <div className={styles.date}>
          {head.a} <span className={styles.cream}>/ {head.b}</span>
        </div>
        <Seal className={styles.seal} />
      </div>

      <div className={`${styles.sheet} ${styles[`k_${kind}`]}`}>
        {kind === "nadie" && <Nadie f={facts} />}
        {kind === "menu" && <Menu f={facts} story={format === "story"} />}
        {kind === "como" && <Como f={facts} />}
        {kind === "limite" && <Limite f={facts} />}
      </div>

      <div className={styles.foot}>
        Link en la bio <span className={styles.cream}>· pedí por WhatsApp</span>
      </div>
      <div
        className={styles.fork}
        style={{ WebkitMaskImage: `url("${FORK_MASK_URI}")`, maskImage: `url("${FORK_MASK_URI}")` }}
      />
    </div>
  );
}

const HEADS: Record<ViajeArtKind, (f: ViajeFacts) => { title: string; a: string; b: string }> = {
  nadie: () => ({ title: "para llevar", a: "Platos de chef", b: "para tu viaje" }),
  menu: (f) => ({ title: "menú de viaje", a: `Bandejas de ${PORTIONS_PER_TRAY} porciones`, b: f.fromTray ? `desde ${crc(f.fromTray)}` : "listas" }),
  como: (f) => ({ title: "cómo funciona", a: `Pedí con ${f.leadDays} ${f.leadDays === 1 ? "día" : "días"}`, b: "vos elegís el retiro" }),
  limite: () => ({ title: "fin de año", a: "Últimos días", b: "para pedir" }),
};

/** "de 8 a. m. a 12 md" sin cortar "a. m." en dos líneas. */
const HOURS = VIAJE_HOURS.replace("8 a. m.", "8\u00a0a.\u00a0m.").replace("12 md", "12\u00a0md");

const Check = () => (
  <svg className={styles.check} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#921a1b" />
    <path d="M6.5 12.5l3.6 3.6 7.4-7.6" fill="none" stroke="#fff1b4" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Trays({ n }: { n: number }) {
  return (
    <div className={styles.trays} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <span key={i}>
          <i /><i /><i /><i />
        </span>
      ))}
    </div>
  );
}

function Nadie({ f }: { f: ViajeFacts }) {
  const rows: [string, string][] = [
    ["Platos de chef, listos", f.catsPhrase ? `${f.catsPhrase.charAt(0).toUpperCase()}${f.catsPhrase.slice(1)}` : "Hechos en 22 Bistro"],
    [`1 bandeja = ${PORTIONS_PER_TRAY} porciones`, `1 almuerzo o cena para ${PORTIONS_PER_TRAY} personas`],
  ];
  if (f.fromPortion) rows.push([`Desde ${crc(f.fromPortion)} por persona`, "Por comida, con platos de chef"]);
  rows.push(["Solo calentás y servís", f.lastPickup ? `Retirás refrigerado · hasta el ${longDate(f.lastPickup)}` : "Retirás refrigerado en 22 Bistro"]);
  return (
    <>
      <div className={styles.hook}>
        Este viaje,
        <br />
        nadie cocina.
      </div>
      <ul className={styles.benefits}>
        {rows.map(([t, s]) => (
          <li key={t}>
            <Check />
            <div>
              <b>{t}</b>
              <span>{s}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Menu({ f, story }: { f: ViajeFacts; story: boolean }) {
  const groups = VIAJE_CATS.filter((c) => c.tray)
    .map((c) => ({ c, rows: f.mains.filter((i) => i.cat === c.id) }))
    .filter((g) => g.rows.length);
  const n = f.mains.length + groups.length;
  // con muchos platos la lista se compacta para que siempre entre en la lámina
  const dense = n > (story ? 17 : 13) ? styles.dense : "";
  return (
    <>
      <div className={`${styles.menu} ${dense}`}>
        {groups.map((g) => (
          <div className={styles.grp} key={g.c.id}>
            <div className={styles.cat}>{g.c.name}</div>
            {g.rows.map((i) => (
              <div className={styles.row} key={i.id}>
                <span className={styles.name}>{i.name}</span>
                <span className={styles.price}>{crc(i.price)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.menuFoot}>
        <span>Cada bandeja: {PORTIONS_PER_TRAY} porciones</span>
        {f.hasExtras && <span>+ proteínas, acompañamientos y salsas</span>}
      </div>
    </>
  );
}

function Como({ f }: { f: ViajeFacts }) {
  const ex = f.example;
  return (
    <>
      <div className={styles.big}>
        1 bandeja
        <br />= {PORTIONS_PER_TRAY} porciones
      </div>
      <div className={styles.sub}>
        1 almuerzo o cena para {PORTIONS_PER_TRAY} personas{f.fromPortion ? ` · desde ${crc(f.fromPortion)} por porción` : ""}
      </div>
      <Trays n={4} />
      {ex.trays > 0 && ex.from > 0 && (
        <div className={styles.example}>
          <span className={styles.exTag}>Ejemplo</span>
          <b>
            {ex.people} personas · {ex.lunches} almuerzos y {ex.dinners}&nbsp;cenas = {ex.trays}&nbsp;bandejas
          </b>
          <span>desde {crc(ex.from)}</span>
        </div>
      )}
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
          <span>Confirmá por WhatsApp y retirá {HOURS}</span>
        </li>
      </ol>
    </>
  );
}

function Limite({ f }: { f: ViajeFacts }) {
  const [dow, rest] = f.lastOrder ? splitLong(longDate(f.lastOrder)) : ["", ""];
  const [num, month] = splitLong(rest); // "24", "de diciembre"
  const cd = countdownLine(f);
  return (
    <>
      {cd && <div className={styles.countdown}>{cd}</div>}
      <div className={styles.label}>Último día para pedir</div>
      {f.lastOrder && (
        <>
          <div className={styles.dow}>{dow}</div>
          <div className={styles.day}>{num}</div>
          <div className={styles.month}>{month}</div>
        </>
      )}
      <div className={styles.rule} />
      <div className={styles.lines}>
        {f.lastPickup && (
          <p>
            Retiros todos los días hasta el <b>{longDate(f.lastPickup)}</b>, {HOURS}.
          </p>
        )}
        <p>{leadLine(f)}.</p>
      </div>
      <div className={styles.tagline}>Este viaje, nadie cocina.</div>
    </>
  );
}

/** "jueves 24 de diciembre" → ["jueves", "24 de diciembre"] */
function splitLong(s: string): [string, string] {
  const i = s.indexOf(" ");
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)];
}
