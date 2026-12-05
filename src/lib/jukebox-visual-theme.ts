import type { CSSProperties } from "react";
import { jukeboxContrast, jukeboxTheme } from "./jukebox-appearance";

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
    "--jb-halo-a": "2% 14%", "--jb-halo-b": "87% 24%", "--jb-angle": "147deg",
    "--jb-halo-size": "55%", "--jb-midpoint": "30%", "--jb-disc-light": "16deg",
  },
  typography: {
    signature: typography(display, "clamp(2rem,7.5vw,7.4rem)", 700, "-.055em", 1.05),
    title: typography(display, "clamp(1.95rem,4.2vw,4.9rem)", 700, "-.055em", 1.05),
    artist: typography(display, "clamp(1rem,2.4vw,1.55rem)", 700, "-.015em", 1.2),
  },
  frame: {
    "--jb-feature-radius": "0px",
    "--jb-frame-radius": "0px", "--jb-disc-width": "58%",
    "--jb-disc-turn": "15s", "--jb-disc-direction": "normal", "--jb-cover-shadow": "5px 5px",
    "--jb-feature-depth": "5px", "--jb-signature-angle": "112deg",
    "--jb-scene-spacing": ".85rem",
    "--jb-label-font": mono, "--jb-label-tracking": ".035em", "--jb-credit-font": display,
    "--jb-status-font": mono, "--jb-verdict-font": display, "--jb-section-font": display,
    "--jb-card-radius": "0px", "--jb-tab-radius": "0px", "--jb-tab-depth": "3px",
    "--jb-divider-width": "1px",
  },
  reader: {
    "--jb-reader-radius": "0px",
    "--jb-reader-pad": ".85rem", "--jb-reader-rim": "3px",
    "--jb-play-radius": "0px", "--jb-play-size": "44px", "--jb-slider-height": "4px",
    "--jb-slider-radius": "0px", "--jb-thumb-radius": "0px", "--jb-volume-height": "3px",
    "--jb-meter-size": "2px", "--jb-meter-gap": "3px", "--jb-meter-height": "18px",
    "--jb-meter-peak": ".95", "--jb-meter-speed": "800ms",
    "--jb-meter-origin": "center",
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
    backdrop: { ...base.backdrop, "--jb-halo-a": "18% 82%", "--jb-halo-b": "75% 4%", "--jb-angle": "90deg" },
    typography: {
      signature: typography(mono, "clamp(1.95rem,7vw,6.6rem)", 500, "-.096em", 1.05),
      title: typography(display, "clamp(1.9rem,4.6vw,4.65rem)", 700, "-.07em", .99),
      artist: typography(mono, "clamp(.94rem,2vw,1.3rem)", 500, ".025em", 1.35),
    },
    frame: { ...base.frame, "--jb-disc-width": "54%", "--jb-cover-shadow": "8px 8px", "--jb-divider-width": "2px" },
    reader: { ...base.reader, "--jb-reader-rim": "1px", "--jb-meter-height": "13px", "--jb-meter-size": "9px", "--jb-meter-gap": "2px", "--jb-meter-origin": "bottom" },
    motion: { ...base.motion, close: 450, hide: 190, delay: 70, cover: 580, disc: 420, detail: 520, entry: "jb-cover-edit", signature: "jb-copy-edit", sweep: "jb-lateral-sweep", composition: "jb-lateral-sweep", distance: "25px", tilt: "-7deg" },
  },
  warm: {
    ...base, name: "Soleil analogique",
    backdrop: { ...base.backdrop, "--jb-halo-a": "16% 26%", "--jb-halo-b": "77% 3%", "--jb-angle": "116deg", "--jb-halo-size": "67%", "--jb-disc-light": "42deg" },
    typography: {
      signature: typography(serif, "clamp(2.15rem,8.35vw,8.4rem)", 700, "-.077em", 1, "italic"),
      title: typography(serif, "clamp(2.1rem,5vw,5.25rem)", 700, "-.06em", 1.02),
      artist: typography(display, "clamp(1rem,2.5vw,1.5rem)", 650, ".035em", 1.2),
    },
    frame: { ...base.frame, "--jb-feature-radius": "24px 24px 6px 6px", "--jb-frame-radius": "3px", "--jb-disc-width": "60%", "--jb-disc-turn": "20s", "--jb-signature-angle": "72deg", "--jb-card-radius": "13px", "--jb-tab-radius": "10px 10px 0 0", "--jb-section-font": serif },
    reader: { ...base.reader, "--jb-reader-radius": "19px 19px 6px 6px", "--jb-reader-pad": "1rem", "--jb-play-radius": "50%", "--jb-play-size": "48px", "--jb-slider-height": "5px", "--jb-slider-radius": "10px", "--jb-thumb-radius": "50%", "--jb-meter-size": "4px", "--jb-meter-speed": "1060ms" },
    motion: { ...base.motion, close: 680, hide: 295, delay: 125, cover: 900, disc: 600, detail: 800, ease: soft, entry: "jb-cover-rise", signature: "jb-copy-arc", sweep: "jb-arc-sweep", composition: "jb-arc-sweep", distance: "19px", tilt: "-29deg" },
  },
  night: {
    ...base, name: "Chambre nocturne",
    backdrop: { ...base.backdrop, "--jb-halo-a": "17% 48%", "--jb-halo-b": "90% 64%", "--jb-angle": "167deg", "--jb-halo-size": "40%", "--jb-midpoint": "45%", "--jb-disc-light": "95deg" },
    typography: {
      signature: typography(display, "clamp(2rem,8.2vw,8.5rem)", 700, "-.087em", .96),
      title: typography(display, "clamp(1.95rem,4.8vw,5.1rem)", 700, "-.081em", .99),
      artist: typography(serif, "clamp(1.13rem,2.8vw,1.7rem)", 600, ".007em", 1.15, "italic"),
    },
    frame: { ...base.frame, "--jb-feature-depth": "8px", "--jb-disc-turn": "18s", "--jb-cover-shadow": "3px 8px", "--jb-signature-angle": "142deg" },
    reader: { ...base.reader, "--jb-reader-rim": "1px", "--jb-play-radius": "5px", "--jb-play-size": "47px", "--jb-slider-height": "3px", "--jb-thumb-radius": "50%", "--jb-meter-size": "3px", "--jb-meter-gap": "4px", "--jb-meter-speed": "1440ms" },
    motion: { ...base.motion, close: 590, hide: 310, delay: 85, cover: 760, disc: 585, detail: 820, ease: soft, entry: "jb-cover-lens", signature: "jb-copy-lens", sweep: "jb-lens-sweep", composition: "jb-lens-sweep", distance: "9px", tilt: "-22deg" },
  },
  cool: {
    ...base, name: "Signal graphique",
    backdrop: { ...base.backdrop, "--jb-halo-a": "88% 16%", "--jb-halo-b": "11% 70%", "--jb-angle": "126deg", "--jb-halo-size": "46%", "--jb-disc-light": "66deg" },
    typography: {
      signature: typography(display, "clamp(2.05rem,7.8vw,7.8rem)", 650, "-.036em", 1.04),
      title: typography(display, "clamp(1.95rem,4.35vw,4.8rem)", 650, "-.041em", 1.04),
      artist: typography(mono, "clamp(.98rem,2.25vw,1.34rem)", 500, "-.025em", 1.22),
    },
    frame: { ...base.frame, "--jb-disc-width": "56%", "--jb-disc-direction": "reverse", "--jb-disc-turn": "12s", "--jb-signature-angle": "106deg", "--jb-tab-depth": "4px", "--jb-credit-font": mono },
    reader: { ...base.reader, "--jb-reader-rim": "5px", "--jb-play-radius": "11px 1px", "--jb-slider-height": "6px", "--jb-volume-height": "4px", "--jb-meter-height": "24px", "--jb-meter-speed": "620ms", "--jb-meter-origin": "bottom" },
    motion: { ...base.motion, close: 495, hide: 230, delay: 65, cover: 650, disc: 465, detail: 610, entry: "jb-cover-scan", signature: "jb-copy-edit", sweep: "jb-colour-arrive", composition: "jb-lateral-sweep", distance: "18px", tilt: "-11deg" },
  },
};

type Signature = "none" | "stroke" | "offset" | "groove" | "wave" | "registration";
type Halo = "none" | "wide" | "beam";
type Texture = "none" | "grain" | "grid" | "grooves" | "lines";
type Highlight = "none" | "glow" | "edge";
type ArtistMark = "none" | "dash" | "pair" | "point";
type Reader = "none" | "grain" | "grooves" | "reflection";
type Meter = "none" | "bars" | "dots" | "steps";

type Decorations = {
  signature: Signature; halo: Halo; texture: Texture; highlight: Highlight;
  artist: ArtistMark; reader: Reader; meter: Meter;
};

const bare: Decorations = {
  signature: "none", halo: "none", texture: "none", highlight: "none",
  artist: "none", reader: "none", meter: "none",
};

const decorationsByFamily: Record<Colors["tone"], readonly Decorations[]> = {
  mono: [
    { ...bare },
    { ...bare, signature: "registration", texture: "grid", artist: "point", meter: "steps" },
    { ...bare, signature: "offset", texture: "grain", artist: "dash", reader: "grain" },
  ],
  warm: [
    { ...bare, halo: "wide", artist: "point", reader: "reflection" },
    { signature: "groove", halo: "none", texture: "grooves", highlight: "none", artist: "none", reader: "grooves", meter: "dots" },
    { signature: "wave", halo: "wide", texture: "none", highlight: "none", artist: "none", reader: "reflection", meter: "bars" },
    { signature: "offset", halo: "none", texture: "grain", highlight: "glow", artist: "pair", reader: "none", meter: "none" },
  ],
  night: [
    { ...bare, halo: "beam", reader: "grain", meter: "dots" },
    { signature: "stroke", halo: "none", texture: "grain", highlight: "glow", artist: "dash", reader: "none", meter: "bars" },
    { signature: "groove", halo: "beam", texture: "none", highlight: "none", artist: "none", reader: "reflection", meter: "none" },
    { signature: "wave", halo: "none", texture: "lines", highlight: "none", artist: "point", reader: "grain", meter: "bars" },
  ],
  cool: [
    { ...bare, texture: "grid", reader: "reflection", meter: "steps" },
    { signature: "registration", halo: "none", texture: "lines", highlight: "edge", artist: "pair", reader: "none", meter: "steps" },
    { signature: "offset", halo: "beam", texture: "none", highlight: "none", artist: "none", reader: "reflection", meter: "bars" },
    { signature: "stroke", halo: "none", texture: "grain", highlight: "edge", artist: "dash", reader: "grain", meter: "none" },
  ],
};

export type SurfaceRole = "album" | "metadata" | "description" | "details" | "review" | "tracks"
  | "feature" | "information" | "reader" | "verdicts" | "programme" | "history" | "recap";
type SurfaceVariant = "grain" | "paper" | "dots" | "noise" | "grooves" | "lines" | "print" | "grid";
type SurfaceTexture = { variant: "none" } | {
  variant: SurfaceVariant; frequency: number; opacity: number; scale: number; density: number;
  angle: number; color: string; blend: "normal" | "soft-light";
};

const smooth: SurfaceTexture = { variant: "none" };
const surfaceFrequency: Record<SurfaceRole, number> = {
  album: .42, metadata: .36, description: .36, details: .32, review: .32, tracks: .28,
  feature: .43, information: .36, reader: .4, verdicts: .32, programme: .3, history: .39, recap: .42,
};

const surfaceFamilies: Record<Colors["tone"], { frequency: number; weights: Partial<Record<SurfaceVariant, number>> }> = {
  warm: { frequency: 1, weights: { paper: 5, grain: 3, grooves: 3, noise: 2, print: 1 } },
  cool: { frequency: .95, weights: { grid: 4, lines: 4, dots: 3, grain: 2, noise: 2 } },
  night: { frequency: .9, weights: { grain: 4, grooves: 3, noise: 3, lines: 2, dots: 1 } },
  mono: { frequency: .72, weights: { grain: 4, dots: 3, lines: 2, print: 1 } },
};

const surfaceLevels: Record<SurfaceVariant, { min: number; max: number; scale: number; density: number }> = {
  grain: { min: .035, max: .06, scale: 5, density: .55 },
  paper: { min: .025, max: .05, scale: 9, density: .65 },
  dots: { min: .03, max: .06, scale: 9, density: .7 },
  noise: { min: .035, max: .06, scale: 6, density: .55 },
  grooves: { min: .027, max: .05, scale: 11, density: .6 },
  lines: { min: .026, max: .05, scale: 8, density: .55 },
  print: { min: .024, max: .045, scale: 12, density: .65 },
  grid: { min: .023, max: .045, scale: 12, density: .55 },
};

function artworkHash(seed: string) {
  let hash = 2166136261;
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function composeSurfaces(colors: Colors | null, palette: string[], identity: string): Record<SurfaceRole, SurfaceTexture> {
  const seed = `${identity || palette.join(",")}:${colors?.tone ?? "dol"}`;
  const result = {} as Record<SurfaceRole, SurfaceTexture>;
  const roles = Object.keys(surfaceFrequency) as SurfaceRole[];
  const quiet = !colors || palette.every(color => jukeboxContrast(palette[0], color) < 1.65)
    || artworkHash(`${seed}:smooth-page`) % 100 < 21;
  for (const role of roles) {
    result[role] = smooth;
    const parent = role === "reader" || role === "information" ? "feature"
      : role === "metadata" ? "album" : role === "details" ? "description" : null;
    if (quiet || !colors || (parent && result[parent].variant !== "none")) continue;
    const family = surfaceFamilies[colors.tone];
    const frequency = surfaceFrequency[role] * family.frequency;
    const key = `${seed}:${role}`;
    if (artworkHash(`${key}:enabled`) % 1000 >= frequency * 1000) continue;
    const options = Object.entries(family.weights) as [SurfaceVariant, number][];
    let choice = artworkHash(`${key}:variant`) % options.reduce((total, [, weight]) => total + weight, 0);
    const variant = options.find(([, weight]) => (choice -= weight) < 0)?.[0];
    if (!variant) continue;
    const { min, max, scale, density } = surfaceLevels[variant];
    const variation = artworkHash(`${key}:finish`);
    result[role] = {
      variant, frequency, opacity: min + (max - min) * (variation % 31 / 30),
      scale: scale + variation % 5, density: density + variation % 4 * .1,
      angle: [16, 29, 48, 73, 104, 132][variation % 6],
      color: variation % 3 === 0 ? colors.accent : colors.text,
      blend: variant === "paper" || variant === "print" ? "soft-light" : "normal",
    };
  }
  return result;
}

export function surfaceTextureProps(theme: JukeboxVisualTheme, role: SurfaceRole, enabled = true) {
  const texture = theme.surfaces[role];
  if (!enabled || texture.variant === "none") return {};
  return {
    "data-surface-texture": texture.variant,
    style: {
      "--surface-grain-opacity": texture.opacity.toFixed(3),
      "--surface-grain-scale": `${texture.scale}px`,
      "--surface-grain-density": `${texture.density}px`,
      "--surface-grain-angle": `${texture.angle}deg`,
      "--surface-grain-color": texture.color,
      "--surface-grain-blend": texture.blend,
    } as CSSProperties,
  };
}

function chooseDecorations(colors: Colors | null, palette: string[], identity: string): Decorations {
  if (!colors) return bare;
  const seed = identity || palette.join(",");
  const hash = artworkHash(seed);
  const variants = decorationsByFamily[colors.tone];
  const quietPalette = palette.every(color => jukeboxContrast(palette[0], color) < 1.65);
  return variants[quietPalette ? 0 : (hash >>> 0) % variants.length];
}

const signatureMarks: Record<Signature, [art: string, width: string, height: string, animation: string, time: string]> = {
  none: ["none", "0px", "0px", "none", "0ms"],
  stroke: ["linear-gradient(currentColor,currentColor) left center / 100% 1px no-repeat", "28%", ".05em", "jb-ornament-scale", "520ms"],
  offset: ["linear-gradient(currentColor,currentColor) left top / 100% 1px no-repeat, linear-gradient(currentColor,currentColor) right bottom / 34% 1px no-repeat", "42%", ".105em", "jb-ornament-scale", "660ms"],
  groove: ["repeating-radial-gradient(ellipse at 50% 140%,transparent 0 3px,currentColor 4px 5px,transparent 6px 9px)", "32%", ".24em", "jb-ornament-rise", "760ms"],
  wave: ["var(--jb-wave-art)", "49%", ".19em", "jb-ornament-wave", "780ms"],
  registration: ["var(--jb-registration) left center / 100% 2px no-repeat", "44%", ".075em", "none", "0ms"],
};

const textures: Record<Texture, [art: string, size: string, opacity: string]> = {
  none: ["none", "auto", "0"],
  grain: ["var(--jb-grain)", "5px 5px", ".18"],
  grid: ["var(--jb-paper-grid)", "19px 19px", ".16"],
  grooves: ["var(--jb-grooves)", "auto", ".21"],
  lines: ["var(--jb-lines)", "auto", ".11"],
};

const halos: Record<Halo, [opacity: string, drift: string, speed: string]> = {
  none: ["0", "none", "0ms"],
  wide: [".18", "jb-light-drift", "26s"],
  beam: [".12", "none", "0ms"],
};

const artistMarks: Record<ArtistMark, [art: string, width: string, height: string, radius: string, motion: string]> = {
  none: ["none", "0px", "0px", "0px", "none"],
  dash: ["currentColor", "1.25rem", "1px", "0px", "none"],
  pair: ["linear-gradient(90deg,currentColor 0 58%,transparent 58% 76%,currentColor 76%)", "1.35rem", "2px", "0px", "jb-track-pulse"],
  point: ["currentColor", ".31rem", ".31rem", "50%", "none"],
};

function decorationVars(decor: Decorations, reader: Vars): Vars {
  const [signature, width, height, reveal, duration] = signatureMarks[decor.signature];
  const [texture, textureSize, textureOpacity] = textures[decor.texture];
  const [haloOpacity, drift, driftSpeed] = halos[decor.halo];
  const [artistArt, artistWidth, artistHeight, artistRadius, artistMotion] = artistMarks[decor.artist];
  const meterMotion = decor.meter === "dots" ? "jb-meter-dots" : decor.meter === "steps" ? "jb-register" : "jb-level";
  return {
    "--jb-ornament-content": decor.signature === "none" ? "none" : '""',
    "--jb-ornament-art": signature, "--jb-rule-width": width, "--jb-rule-height": height,
    "--jb-ornament-reveal": reveal, "--jb-ornament-duration": duration,
    "--jb-ornament-delay": decor.signature === "wave" ? "460ms" : "540ms",
    "--jb-texture-content": decor.texture === "none" ? "none" : '""',
    "--jb-texture": texture, "--jb-texture-size": textureSize, "--jb-texture-opacity": textureOpacity,
    "--jb-halo-content": decor.halo === "none" ? "none" : '""',
    "--jb-halo-opacity": haloOpacity, "--jb-halo-drift": drift, "--jb-halo-speed": driftSpeed,
    "--jb-signature-outline": decor.highlight === "edge" ? ".4px" : "0px",
    "--jb-signature-glow": decor.highlight === "glow"
      ? "drop-shadow(0 .07em .12em color-mix(in srgb,var(--jb-title-accent) 32%,transparent))" : "none",
    "--jb-artist-content": decor.artist === "none" ? "none" : '""',
    "--jb-artist-art": artistArt, "--jb-artist-mark": artistWidth, "--jb-artist-rule": artistHeight,
    "--jb-artist-radius": artistRadius, "--jb-artist-motion": artistMotion, "--jb-artist-tempo": "3100ms",
    "--jb-reader-active-shadow": decor.reader === "reflection"
      ? "0 0 .8rem color-mix(in srgb,var(--jb-reader-accent) 32%,transparent)" : "none",
    "--jb-meter-display": decor.meter === "none" ? "none" : "flex",
    "--jb-meter-radius": decor.meter === "dots" ? "100%" : "0px",
    "--jb-meter-rest": decor.meter === "dots" ? ".32" : decor.meter === "steps" ? ".45" : ".23",
    "--jb-meter-mark-height": decor.meter === "dots" ? reader["--jb-meter-size"] : "100%",
    "--jb-meter-motion": meterMotion,
    "--jb-meter-extra": decor.meter === "bars" ? "block" : "none",
  };
}

function textVars(role: string, style: TypeStyle): Vars {
  return {
    [`--jb-${role}-font`]: style.font, [`--jb-${role}-size`]: style.size, [`--jb-${role}-weight`]: String(style.weight),
    [`--jb-${role}-tracking`]: style.tracking, [`--jb-${role}-leading`]: String(style.leading), [`--jb-${role}-slant`]: style.slant,
  };
}

export type JukeboxVisualTheme = ReturnType<typeof composeTheme>;

function composeTheme(colors: Colors | null, palette: string[], identity = "", surfaceId = identity) {
  const family = colors?.tone ?? "dol";
  const {name, backdrop, typography, frame, reader, motion: timing} = directions[family];
  const motion = {
    ...timing,
    close: Math.max(1130,Math.round(timing.close * 2.2)), hide: Math.max(520,Math.round(timing.hide * 2.2)),
    delay: Math.max(150,timing.delay * 2), cover: Math.max(1700,Math.round(timing.cover * 2.2)), disc: Math.max(1100,Math.round(timing.disc * 2.1)),
  };
  const decorations = chooseDecorations(colors, palette, identity);
  const decorativeVars = decorationVars(decorations, reader);
  const backdropVars = { ...backdrop };
  for (const property of ["--jb-texture-content", "--jb-texture", "--jb-texture-size", "--jb-texture-opacity",
    "--jb-halo-content", "--jb-halo-opacity", "--jb-halo-drift", "--jb-halo-speed"] as const) {
    backdropVars[property] = decorativeVars[property];
  }
  const outgoing = motion.close + motion.hide + 90;
  const incoming = motion.delay + motion.cover + motion.disc + 350;
  const backdropFade = Math.round(motion.cover + motion.disc * .62);
  const contrast: Vars = colors ? {
    "--jb-reader-accent": colors.accent, "--jb-reader-track": colors.border, "--jb-volume-accent": colors.alternate,
    "--jb-proposer-ink": colors.artist, "--jb-status-ink": colors.text, "--jb-countdown-ink": colors.alternate,
    "--jb-section-ink": colors.title, "--jb-meta-ink": colors.muted, "--jb-tab-ink": colors.onAccent,
    "--jb-card-shadow": colors.shadow, "--jb-verdict-ink": colors.onAccent,
    "--jb-meter-ink": colors.signature, "--jb-title-accent": colors.signature,
  } : {};
  const vars: Vars = {
    ...backdrop, ...frame, ...reader, ...decorativeVars, ...contrast,
    ...textVars("signature", typography.signature), ...textVars("title", typography.title), ...textVars("artist", typography.artist),
    "--jb-sleeve-close-duration": `${motion.close}ms`, "--jb-cover-fade-duration": `${motion.hide}ms`,
    "--jb-cover-in-delay": `${motion.delay}ms`, "--jb-cover-in-duration": `${motion.cover}ms`,
    "--jb-disc-in-duration": `${motion.disc}ms`, "--jb-outgoing-duration": `${outgoing}ms`,
    "--jb-incoming-duration": `${incoming}ms`, "--jb-detail-duration": `${motion.detail}ms`,
    "--jb-exit-copy-duration": `${motion.close + Math.round(motion.hide / 2)}ms`,
    "--jb-enter-copy-duration": `${Math.round(motion.cover * .8)}ms`,
    "--jb-enter-title-delay": `${motion.delay + Math.round(motion.cover * .43)}ms`,
    "--jb-enter-artist-delay": `${motion.delay + Math.round(motion.cover * .64)}ms`,
    "--jb-motion-ease": motion.ease, "--jb-cover-motion": motion.entry, "--jb-signature-motion": motion.signature,
    "--jb-sweep-motion": motion.sweep, "--jb-composition-motion": motion.composition,
    "--jb-motion-distance": motion.distance, "--jb-disc-tilt": motion.tilt,
    "--jb-sunday-duration": `${jukeboxSceneTiming.sunday}ms`, "--jb-history-delay": `${jukeboxSceneTiming.history}ms`,
    "--jb-sunday-sleeve-time": `${jukeboxSceneTiming.sundaySleeve}ms`,
    "--jb-sunday-sleeve-lag": `${jukeboxSceneTiming.sundayLag}ms`,
  };
  return { family, name, colors, palette, vars, decorations, surfaces: composeSurfaces(colors, palette, surfaceId), backdrop: backdropVars, motion: { ...motion, outgoing, incoming, backdropFade } };
}

export const jukeboxSceneTiming = { history: 160, sunday: 6_400, sundaySleeve: 4_900, sundayLag: 270 };
const defaultTheme = composeTheme(null, []);
const cache = new Map<string, JukeboxVisualTheme>();

export function jukeboxVisualTheme(input?: string[], artworkId?: number | string, surfaceId?: string): JukeboxVisualTheme {
  if (!input?.length) return defaultTheme;
  const palette = [...new Set(input.filter(value => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value)).map(value => value.toLowerCase()))].slice(0, 8);
  if (!palette.length) return defaultTheme;
  const identity = artworkId === undefined ? "" : String(artworkId);
  const paletteKey = palette.join(",");
  const key = surfaceId ? `${paletteKey}:${identity}:surface:${surfaceId}` : identity ? `${paletteKey}:${identity}` : paletteKey;
  const cached = cache.get(key);
  if (cached) return cached;
  const theme = composeTheme(cache.get(paletteKey)?.colors ?? jukeboxTheme(palette), palette, identity, surfaceId);
  if (cache.size >= 48) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, theme);
  return theme;
}
