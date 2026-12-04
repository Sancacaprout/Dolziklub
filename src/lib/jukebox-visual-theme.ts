import { jukeboxTheme } from "./jukebox-appearance";

type Colors = NonNullable<ReturnType<typeof jukeboxTheme>>;
type Family = Colors["tone"] | "dol";
type Vars = Record<`--jb-${string}`, string>;

const display = "var(--font-display), sans-serif";
const mono = "var(--font-mono), monospace";
const serif = "Georgia, serif";
const precise = "cubic-bezier(.18,.72,.24,1)";
const soft = "cubic-bezier(.25,.55,.3,1)";

type TypeStyle = {
  font: string; size: string; weight: number; tracking: string; leading: number; slant: "normal" | "italic";
};
const typography = (font: string, size: string, weight: number, tracking: string, leading: number, slant: TypeStyle["slant"] = "normal"): TypeStyle =>
  ({ font, size, weight, tracking, leading, slant });

type Direction = {
  name: string;
  backdrop: Vars;
  typography: { signature: TypeStyle; title: TypeStyle; artist: TypeStyle };
  frame: Vars;
  reader: Vars;
  motion: {
    close: number; hide: number; delay: number; cover: number; disc: number; detail: number; ease: string;
    entry: string; signature: string; sweep: string; composition: string; distance: string; tilt: string;
  };
};

const base: Direction = {
  name: "DOL ZIKLUB",
  backdrop: {
    "--jb-texture": "var(--jb-grain)", "--jb-texture-size": "5px 5px", "--jb-texture-opacity": ".14",
    "--jb-halo-a": "2% 14%", "--jb-halo-b": "87% 24%", "--jb-angle": "147deg",
    "--jb-halo-size": "55%", "--jb-midpoint": "30%", "--jb-disc-light": "16deg",
  },
  typography: {
    signature: typography(display, "clamp(2rem,7.5vw,7.4rem)", 700, "-.055em", 1.05),
    title: typography(display, "clamp(1.95rem,4.2vw,4.9rem)", 700, "-.055em", 1.05),
    artist: typography(display, "clamp(1rem,2.4vw,1.55rem)", 700, "-.015em", 1.2),
  },
  frame: {
    "--jb-feature-columns": "minmax(0,1.15fr) minmax(0,1fr)", "--jb-feature-radius": "0px",
    "--jb-frame-radius": "0px", "--jb-frame-size": "490px", "--jb-cover-width": "65%", "--jb-disc-width": "58%",
    "--jb-disc-turn": "15s", "--jb-disc-direction": "normal", "--jb-cover-shadow": "5px 5px",
    "--jb-feature-depth": "5px", "--jb-signature-angle": "112deg", "--jb-signature-outline": "0px",
    "--jb-signature-glow": "26%", "--jb-rule-width": "33%", "--jb-rule-height": "6px",
    "--jb-rule-style": "solid", "--jb-rule-offset": ".16em", "--jb-scene-spacing": ".85rem",
    "--jb-label-font": mono, "--jb-label-tracking": ".035em", "--jb-credit-font": display,
    "--jb-status-font": mono, "--jb-verdict-font": display, "--jb-section-font": display,
    "--jb-card-radius": "0px", "--jb-tab-radius": "0px", "--jb-tab-depth": "3px",
    "--jb-divider-width": "1px", "--jb-artist-mark": "1.15rem", "--jb-artist-rule": "2px",
    "--jb-heading-decoration": "none",
  },
  reader: {
    "--jb-reader-texture": "var(--jb-lines)", "--jb-reader-texture-size": "auto",
    "--jb-reader-opacity": ".06", "--jb-reader-pulse": ".14", "--jb-reader-radius": "0px",
    "--jb-reader-pad": ".85rem", "--jb-reader-depth": "2px", "--jb-reader-rim": "3px",
    "--jb-play-radius": "0px", "--jb-play-size": "44px", "--jb-slider-height": "4px",
    "--jb-slider-radius": "0px", "--jb-thumb-radius": "0px", "--jb-volume-height": "3px",
    "--jb-meter-size": "2px", "--jb-meter-gap": "3px", "--jb-meter-height": "18px",
    "--jb-meter-rest": ".23", "--jb-meter-peak": ".95", "--jb-meter-speed": "800ms",
    "--jb-meter-origin": "center", "--jb-meter-radius": "0px", "--jb-reader-tempo": "2800ms",
    "--jb-meter-motion": "jb-level", "--jb-meter-extra": "none",
  },
  motion: {
    close: 550, hide: 280, delay: 100, cover: 740, disc: 520, detail: 740, ease: precise,
    entry: "jb-cover-rise", signature: "jb-press-in", sweep: "jb-colour-arrive",
    composition: "jb-colour-sweep", distance: "12px", tilt: "-18deg",
  },
};

const directions: Record<Family, Direction> = {
  dol: base,
  mono: {
    ...base, name: "Épreuve argentique",
    backdrop: { ...base.backdrop, "--jb-texture": "var(--jb-paper-grid)", "--jb-texture-size": "19px 19px", "--jb-texture-opacity": ".24", "--jb-halo-a": "18% 82%", "--jb-halo-b": "75% 4%", "--jb-angle": "90deg" },
    typography: {
      signature: typography(mono, "clamp(1.95rem,7vw,6.6rem)", 500, "-.096em", 1.05),
      title: typography(display, "clamp(1.9rem,4.6vw,4.65rem)", 700, "-.07em", .99),
      artist: typography(mono, "clamp(.94rem,2vw,1.3rem)", 500, ".025em", 1.35),
    },
    frame: { ...base.frame, "--jb-feature-columns": "minmax(0,.92fr) minmax(0,1.08fr)", "--jb-frame-size": "410px", "--jb-cover-width": "61%", "--jb-disc-width": "54%", "--jb-cover-shadow": "8px 8px", "--jb-signature-glow": "0%", "--jb-rule-width": "64%", "--jb-rule-height": "3px", "--jb-divider-width": "2px", "--jb-artist-mark": "1.8rem", "--jb-artist-rule": "1px", "--jb-heading-decoration": "var(--jb-registration)" },
    reader: { ...base.reader, "--jb-reader-texture": "var(--jb-paper-grid)", "--jb-reader-texture-size": "12px 12px", "--jb-reader-opacity": ".12", "--jb-reader-rim": "1px", "--jb-reader-depth": "4px", "--jb-meter-height": "13px", "--jb-meter-size": "9px", "--jb-meter-gap": "2px", "--jb-meter-origin": "bottom", "--jb-meter-motion": "jb-register" },
    motion: { ...base.motion, close: 450, hide: 190, delay: 70, cover: 580, disc: 420, detail: 520, entry: "jb-cover-edit", signature: "jb-copy-edit", sweep: "jb-lateral-sweep", composition: "jb-lateral-sweep", distance: "25px", tilt: "-7deg" },
  },
  warm: {
    ...base, name: "Soleil analogique",
    backdrop: { ...base.backdrop, "--jb-texture": "var(--jb-grooves)", "--jb-texture-size": "auto", "--jb-texture-opacity": ".23", "--jb-halo-a": "16% 26%", "--jb-halo-b": "77% 3%", "--jb-angle": "116deg", "--jb-halo-size": "67%", "--jb-disc-light": "42deg" },
    typography: {
      signature: typography(serif, "clamp(2.15rem,8.35vw,8.4rem)", 700, "-.077em", 1, "italic"),
      title: typography(serif, "clamp(2.1rem,5vw,5.25rem)", 700, "-.06em", 1.02),
      artist: typography(display, "clamp(1rem,2.5vw,1.5rem)", 650, ".035em", 1.2),
    },
    frame: { ...base.frame, "--jb-feature-radius": "24px 24px 6px 6px", "--jb-frame-radius": "3px", "--jb-frame-size": "530px", "--jb-cover-width": "68%", "--jb-disc-width": "60%", "--jb-disc-turn": "20s", "--jb-signature-angle": "72deg", "--jb-signature-glow": "33%", "--jb-rule-width": "51%", "--jb-rule-height": "10px", "--jb-rule-style": "double", "--jb-rule-offset": ".21em", "--jb-card-radius": "13px", "--jb-tab-radius": "10px 10px 0 0", "--jb-section-font": serif, "--jb-artist-mark": ".75rem", "--jb-heading-decoration": "var(--jb-sunline)" },
    reader: { ...base.reader, "--jb-reader-texture": "var(--jb-grooves)", "--jb-reader-opacity": ".13", "--jb-reader-pulse": ".22", "--jb-reader-radius": "19px 19px 6px 6px", "--jb-reader-pad": "1rem", "--jb-play-radius": "50%", "--jb-play-size": "48px", "--jb-slider-height": "5px", "--jb-slider-radius": "10px", "--jb-thumb-radius": "50%", "--jb-meter-size": "4px", "--jb-meter-radius": "8px", "--jb-meter-extra": "block", "--jb-meter-speed": "1060ms", "--jb-reader-tempo": "3300ms" },
    motion: { ...base.motion, close: 680, hide: 295, delay: 125, cover: 900, disc: 600, detail: 800, ease: soft, entry: "jb-cover-rise", signature: "jb-copy-arc", sweep: "jb-arc-sweep", composition: "jb-arc-sweep", distance: "19px", tilt: "-29deg" },
  },
  night: {
    ...base, name: "Chambre nocturne",
    backdrop: { ...base.backdrop, "--jb-texture": "var(--jb-grain)", "--jb-texture-size": "4px 4px", "--jb-texture-opacity": ".21", "--jb-halo-a": "17% 48%", "--jb-halo-b": "90% 64%", "--jb-angle": "167deg", "--jb-halo-size": "40%", "--jb-midpoint": "45%", "--jb-disc-light": "95deg" },
    typography: {
      signature: typography(display, "clamp(2rem,8.2vw,8.5rem)", 700, "-.087em", .96),
      title: typography(display, "clamp(1.95rem,4.8vw,5.1rem)", 700, "-.081em", .99),
      artist: typography(serif, "clamp(1.13rem,2.8vw,1.7rem)", 600, ".007em", 1.15, "italic"),
    },
    frame: { ...base.frame, "--jb-feature-columns": "minmax(0,1.24fr) minmax(0,1fr)", "--jb-feature-depth": "8px", "--jb-frame-size": "550px", "--jb-cover-width": "64%", "--jb-disc-turn": "18s", "--jb-cover-shadow": "3px 8px", "--jb-signature-angle": "142deg", "--jb-signature-glow": "47%", "--jb-rule-width": "22%", "--jb-rule-height": "3px", "--jb-artist-mark": ".56rem", "--jb-heading-decoration": "var(--jb-lunar)" },
    reader: { ...base.reader, "--jb-reader-texture": "var(--jb-grain)", "--jb-reader-texture-size": "4px 4px", "--jb-reader-opacity": ".08", "--jb-reader-pulse": ".18", "--jb-reader-depth": "6px", "--jb-reader-rim": "1px", "--jb-play-radius": "5px", "--jb-play-size": "47px", "--jb-slider-height": "3px", "--jb-thumb-radius": "50%", "--jb-meter-size": "3px", "--jb-meter-gap": "4px", "--jb-meter-speed": "1440ms", "--jb-reader-tempo": "3700ms" },
    motion: { ...base.motion, close: 590, hide: 310, delay: 85, cover: 760, disc: 585, detail: 820, ease: soft, entry: "jb-cover-lens", signature: "jb-copy-lens", sweep: "jb-lens-sweep", composition: "jb-lens-sweep", distance: "9px", tilt: "-22deg" },
  },
  cool: {
    ...base, name: "Signal graphique",
    backdrop: { ...base.backdrop, "--jb-texture": "var(--jb-lines)", "--jb-texture-size": "auto", "--jb-texture-opacity": ".12", "--jb-halo-a": "88% 16%", "--jb-halo-b": "11% 70%", "--jb-angle": "126deg", "--jb-halo-size": "46%", "--jb-disc-light": "66deg" },
    typography: {
      signature: typography(display, "clamp(2.05rem,7.8vw,7.8rem)", 650, "-.036em", 1.04),
      title: typography(display, "clamp(1.95rem,4.35vw,4.8rem)", 650, "-.041em", 1.04),
      artist: typography(mono, "clamp(.98rem,2.25vw,1.34rem)", 500, "-.025em", 1.22),
    },
    frame: { ...base.frame, "--jb-feature-columns": "minmax(0,1fr) minmax(0,1.13fr)", "--jb-frame-size": "460px", "--jb-cover-width": "64%", "--jb-disc-width": "56%", "--jb-disc-direction": "reverse", "--jb-disc-turn": "12s", "--jb-signature-outline": ".4px", "--jb-signature-angle": "106deg", "--jb-rule-width": "40%", "--jb-rule-style": "dashed", "--jb-heading-decoration": "var(--jb-registration)", "--jb-tab-depth": "4px", "--jb-credit-font": mono },
    reader: { ...base.reader, "--jb-reader-texture": "var(--jb-lines)", "--jb-reader-rim": "5px", "--jb-play-radius": "11px 1px", "--jb-slider-height": "6px", "--jb-volume-height": "4px", "--jb-meter-height": "24px", "--jb-meter-extra": "block", "--jb-meter-speed": "620ms", "--jb-meter-origin": "bottom" },
    motion: { ...base.motion, close: 495, hide: 230, delay: 65, cover: 650, disc: 465, detail: 610, entry: "jb-cover-scan", signature: "jb-copy-edit", sweep: "jb-colour-arrive", composition: "jb-lateral-sweep", distance: "18px", tilt: "-11deg" },
  },
};

function textVars(role: string, style: TypeStyle): Vars {
  return {
    [`--jb-${role}-font`]: style.font, [`--jb-${role}-size`]: style.size, [`--jb-${role}-weight`]: String(style.weight),
    [`--jb-${role}-tracking`]: style.tracking, [`--jb-${role}-leading`]: String(style.leading), [`--jb-${role}-slant`]: style.slant,
  };
}

export type JukeboxVisualTheme = ReturnType<typeof composeTheme>;

function composeTheme(colors: Colors | null, palette: string[]) {
  const family = colors?.tone ?? "dol";
  const {name, backdrop, typography, frame, reader, motion} = directions[family];
  const outgoing = motion.close + motion.hide + 40;
  const incoming = motion.delay + motion.cover + motion.disc + 190;
  const contrast: Vars = colors ? {
    "--jb-reader-accent": colors.accent, "--jb-reader-track": colors.border, "--jb-volume-accent": colors.alternate,
    "--jb-proposer-ink": colors.artist, "--jb-status-ink": colors.text, "--jb-countdown-ink": colors.alternate,
    "--jb-section-ink": colors.title, "--jb-meta-ink": colors.muted, "--jb-tab-ink": colors.onAccent,
    "--jb-card-shadow": colors.shadow, "--jb-verdict-ink": colors.onAccent,
    "--jb-meter-ink": colors.signature, "--jb-title-accent": colors.signature,
  } : {};
  const vars: Vars = {
    ...backdrop, ...frame, ...reader, ...contrast,
    ...textVars("signature", typography.signature), ...textVars("title", typography.title), ...textVars("artist", typography.artist),
    "--jb-sleeve-close-duration": `${motion.close}ms`, "--jb-cover-fade-duration": `${motion.hide}ms`,
    "--jb-cover-in-delay": `${motion.delay}ms`, "--jb-cover-in-duration": `${motion.cover}ms`,
    "--jb-disc-in-duration": `${motion.disc}ms`, "--jb-outgoing-duration": `${outgoing}ms`,
    "--jb-incoming-duration": `${incoming}ms`, "--jb-detail-duration": `${motion.detail}ms`,
    "--jb-motion-ease": motion.ease, "--jb-cover-motion": motion.entry, "--jb-signature-motion": motion.signature,
    "--jb-sweep-motion": motion.sweep, "--jb-composition-motion": motion.composition,
    "--jb-motion-distance": motion.distance, "--jb-disc-tilt": motion.tilt,
    "--jb-sunday-duration": `${jukeboxSceneTiming.sunday}ms`, "--jb-history-delay": `${jukeboxSceneTiming.history}ms`,
  };
  return { family, name, colors, palette, vars, backdrop, motion: { ...motion, outgoing, incoming } };
}

export const jukeboxSceneTiming = { history: 160, sunday: 2_280, backdrop: 1_450 };
const defaultTheme = composeTheme(null, []);
const cache = new Map<string, JukeboxVisualTheme>();

export function jukeboxVisualTheme(input?: string[]): JukeboxVisualTheme {
  if (!input?.length) return defaultTheme;
  const palette = [...new Set(input.filter(value => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value)).map(value => value.toLowerCase()))].slice(0, 8);
  const key = palette.join(",");
  if (!key) return defaultTheme;
  const cached = cache.get(key);
  if (cached) return cached;
  const theme = composeTheme(jukeboxTheme(palette), palette);
  if (cache.size >= 48) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, theme);
  return theme;
}
