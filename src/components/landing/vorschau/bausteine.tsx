import { useContext, type ReactNode } from "react";
import type { Anzeige } from "./daten";
import { SpracheKontext } from "./sprache";

/** Ordner der Creative-Bilder. Das Video setzt ihn auf staticFile("vorschau"). */
let bildBasis = "/vorschau";
export function setzeBildBasis(basis: string) {
  bildBasis = basis;
}

export function Creative({ a, klein = false }: { a: Anzeige; klein?: boolean }) {
  const sprache = useContext(SpracheKontext);
  if (a.bild) {
    return (
      <div className={`zvv-creative zvv-creative-bild${a.video ? " video" : ""}`} aria-hidden={klein || undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${bildBasis}/${a.kennung.toLowerCase()}.jpg`} alt="" />
        <b>{a.hook[sprache]}</b>
      </div>
    );
  }
  return (
    <div className={`zvv-creative ton-${a.ton}${a.video ? " video" : ""}`} aria-hidden={klein || undefined}>
      <b>{a.hook[sprache]}</b>
      <em>{a.zeile[sprache]}</em>
      <span className="dose" />
    </div>
  );
}

export function SeitenKopf({ titel, text, children }: { titel: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="zvv-seitenkopf">
      <div>
        <h1>{titel}</h1>
        <p>{text}</p>
      </div>
      {children ? <div className="zvv-zeile">{children}</div> : null}
    </div>
  );
}

export function Abschnitt({
  titel,
  text,
  aktion,
  children,
}: {
  titel: string;
  text?: string;
  aktion?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="zvv-abschnitt">
      <div className="zvv-abschnitt-kopf">
        <div>
          <h2>{titel}</h2>
          {text ? <p>{text}</p> : null}
        </div>
        {aktion}
      </div>
      {children}
    </section>
  );
}

/** `an` ist die Position des aktiven Werts, -1 für keinen */
export function Segment({ werte, an }: { werte: string[]; an: number }) {
  return (
    <span className="zvv-segment">
      {werte.map((w, i) => (
        <span key={w} className={i === an ? "an" : undefined}>
          {w}
        </span>
      ))}
    </span>
  );
}

export type Kennzahl = { name: string; wert: string; zusatz?: string; ton?: "gut" | "schlecht"; haupt?: boolean };

export function Kennzahlen({ werte }: { werte: Kennzahl[] }) {
  return (
    <dl className="zvv-kennzahlen" style={{ gridTemplateColumns: `repeat(${werte.length}, 1fr)` }}>
      {werte.map((k) => (
        <div key={k.name} className={k.haupt ? "haupt" : undefined}>
          <dt>{k.name}</dt>
          <dd className={k.ton}>{k.wert}</dd>
          {k.zusatz ? <small>{k.zusatz}</small> : null}
        </div>
      ))}
    </dl>
  );
}
