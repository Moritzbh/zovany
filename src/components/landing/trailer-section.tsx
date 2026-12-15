"use client";

import { useRef, useState, useEffect } from "react";
import { useScrollReveal } from "./use-scroll-reveal";
import { Pause, Play } from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useLanguage, useT } from "./language-context";

/*
 * Rundgang durch die Software. Das Video kommt aus dem Remotion-Projekt in /video
 * und hat keinen Ton, deshalb gibt es nur Abspielen und Anhalten.
 */
export function TrailerSection() {
  const t = useT();
  const { lang } = useLanguage();
  const datei = lang === "en" ? "/zovany-tour-en" : "/zovany-rundgang";
  const ref = useScrollReveal();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [laeuft, setLaeuft] = useState(false);
  // Wer selbst angehalten hat, bekommt beim Scrollen kein erneutes Abspielen
  const angehalten = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !ruhig && !angehalten.current) {
          video.play().catch(() => {});
        } else if (!entry.isIntersecting) {
          video.pause();
        }
      },
      { threshold: 0.35 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [datei]);

  function umschalten() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      angehalten.current = false;
      video.play().catch(() => {});
    } else {
      angehalten.current = true;
      video.pause();
    }
  }

  return (
    <section id="rundgang" className="relative py-20 sm:py-32 overflow-hidden" ref={ref}>
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="text-center mb-10 sm:mb-14">
          <h2 className="reveal text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15] max-w-4xl mx-auto">
            {t(landingStrings.trailer.headline)}
          </h2>
        </div>

        <div className="reveal reveal-delay-1">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-slate-200/50">
            <video
              ref={videoRef}
              key={datei}
              className="block w-full aspect-video bg-slate-100"
              playsInline
              loop
              muted
              preload="metadata"
              poster={`${datei}-poster.jpg`}
              onPlay={() => setLaeuft(true)}
              onPause={() => setLaeuft(false)}
            >
              <source src={`${datei}.mp4`} type="video/mp4" />
            </video>

            <button
              type="button"
              onClick={umschalten}
              className="absolute bottom-4 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2"
              aria-label={laeuft ? t(landingStrings.trailer.pause) : t(landingStrings.trailer.play)}
            >
              {laeuft ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
