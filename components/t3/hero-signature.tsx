"use client";

import Image from "next/image";
import {
  BadgeCheck, Calculator, ChartNoAxesCombined, ChevronRight, ClipboardList,
  Database, Handshake, Mail, Monitor, Network, Pause, Phone, Play, Server,
  Truck, Users, Workflow,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Locale } from "@/i18n/config";
import { heroProfiles, heroSignatureCopy } from "@/content/hero-signature";
import {
  createHeroController, initialHeroView, SLOT_COUNT, type MotionFrame,
} from "./hero-signature-motion";
import styles from "./hero-signature.module.css";

const icons = [
  ChartNoAxesCombined, Workflow, Server, Database, Calculator, Truck,
  Handshake, ClipboardList, BadgeCheck, Users, Monitor, Network,
] as const;

const positions = icons.map((_, i) => {
  const radians = (45 + i * 360 / SLOT_COUNT) * Math.PI / 180;
  return {
    "--node-x": `${(50 + 37.75 * Math.cos(radians)).toFixed(4)}%`,
    "--node-y": `${(50 + 37.75 * Math.sin(radians)).toFixed(4)}%`,
  } as CSSProperties;
});

type Controls = { toggle: () => void; next: () => void };

function applyFrame(orbit: HTMLDivElement, frame: MotionFrame) {
  orbit.style.setProperty("--turn", `${frame.angle}deg`);
  orbit.style.setProperty("--spread", frame.spread.toFixed(4));
  orbit.style.setProperty("--depth", `${frame.depth.toFixed(2)}px`);
  orbit.style.setProperty("--tilt-x", `${frame.tiltX.toFixed(2)}deg`);
  orbit.style.setProperty("--tilt-y", `${frame.tiltY.toFixed(2)}deg`);
  orbit.style.setProperty("--symbol-opacity", frame.opacity.toFixed(3));
  orbit.dataset.foreground = String(frame.foreground);
}

function questionText(index: number, locale: Locale) {
  const text = heroProfiles[index].question[locale];
  return locale === "fr" ? `« ${text} »` : `“${text}”`;
}

function QuestionContent({ index, locale }: { index: number; locale: Locale }) {
  const profile = heroProfiles[index];
  const ChannelIcon = profile.channel === "phone" ? Phone : Mail;

  return (
    <>
      <div className={styles.messageTop}>
        <span className={styles.role}>{profile.role[locale]}</span>
        <span className={styles.channel}>
          <ChannelIcon aria-hidden="true" />
          {heroSignatureCopy[locale][profile.channel]}
        </span>
      </div>
      <p className={styles.question}>{questionText(index, locale)}</p>
    </>
  );
}

export function HeroSignature({ locale }: { locale: Locale }) {
  const [view, setView] = useState(initialHeroView);
  const orbitRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<Controls | null>(null);
  const copy = heroSignatureCopy[locale];

  useEffect(() => {
    const element = orbitRef.current;
    if (!element) return;
    const orbit: HTMLDivElement = element;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const controller = createHeroController({
      now: () => performance.now(),
      requestFrame: (callback) => window.requestAnimationFrame(callback),
      cancelFrame: (id) => window.cancelAnimationFrame(id),
      setTimer: (callback, delay) => window.setTimeout(callback, delay),
      clearTimer: (id) => window.clearTimeout(id),
      isHidden: () => document.hidden,
      prefersReducedMotion: () => preference.matches,
    }, setView, (frame, depth) => {
      applyFrame(orbit, frame);
      orbit.dataset.depth = String(depth);
      orbit.dataset.ready = "true";
    });

    controlsRef.current = { toggle: controller.toggle, next: () => controller.next() };
    document.addEventListener("visibilitychange", controller.onVisibilityChange);
    preference.addEventListener("change", controller.onMotionPreference);
    controller.initialize();

    return () => {
      controller.dispose();
      controlsRef.current = null;
      document.removeEventListener("visibilitychange", controller.onVisibilityChange);
      preference.removeEventListener("change", controller.onMotionPreference);
    };
  }, [locale]);

  return (
    <div className={styles.visual}>
      <div ref={orbitRef} className={styles.orbit}>
        <div className={styles.aura} aria-hidden="true" />
        <div className={styles.orbitLine} aria-hidden="true" />
        <div className={styles.portraitRing}>
          <div className={styles.portraitMask}>
            <Image
              src="/images/portrait/mohamed-ben-yahmed-hero-signature.webp"
              alt={copy.alt}
              width={864}
              height={1254}
              sizes="(max-width: 345px) 128px, (max-width: 690px) 164px, 205px"
              priority
              className={styles.portraitImage}
            />
          </div>
        </div>
        <div className={styles.nodes} aria-hidden="true">
          {icons.map((Icon, index) => (
            <div className={styles.node} key={heroProfiles[index].id} style={positions[index]}>
              <div className={`${styles.nodeCore} ${view.phase !== "departing" && view.index === index ? styles.active : ""}`}>
                <Icon aria-hidden="true" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.messageWrap}>
        <div className={styles.messageStack}>
          {/* Invisible sizing copies reserve the largest natural card height in each locale. */}
          {heroProfiles.map((profile, index) => (
            <div className={`${styles.message} ${styles.measure}`} aria-hidden="true" key={profile.id}>
              <QuestionContent index={index} locale={locale} />
            </div>
          ))}
          <div
            key={view.revision}
            className={`${styles.message} ${view.phase === "departing" ? styles.departing : view.phase === "reveal" ? styles.reveal : ""}`}
          >
            <QuestionContent index={view.index} locale={locale} />
          </div>
        </div>
        <div className={styles.footer}>
          <span className={styles.caption}>{copy.caption}</span>
          <div className={styles.controls}>
            <button
              type="button"
              className={styles.pause}
              aria-label={view.reduced ? copy.reduced : view.paused ? copy.play : copy.pause}
              disabled={view.reduced}
              onClick={() => controlsRef.current?.toggle()}
            >
              {view.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </button>
            <button
              type="button"
              aria-label={copy.next}
              aria-disabled={view.phase === "departing"}
              onClick={() => controlsRef.current?.next()}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        </div>
        <span className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{view.announceIndex === null ? "" : `${heroProfiles[view.announceIndex].role[locale]}. ${heroProfiles[view.announceIndex].question[locale]}`}</span>
      </div>
    </div>
  );
}
