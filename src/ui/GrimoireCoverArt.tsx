import React from "react";
import type { GrimoireConfig, GrimoireEmblem } from "../data/types";
import {
  IconBookOpen,
  IconCompass,
  IconCrown,
  IconEye,
  IconFeather,
  IconFlame,
  IconGem,
  IconMoon,
  IconShield,
  IconSkull,
  IconSparkles,
  IconSun,
  IconSword,
  IconZap,
} from "./icons";

const svgBase = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className,
  "aria-hidden": true,
});

export const GrimoireEmblemIcon: React.FC<{
  emblem: GrimoireEmblem;
  size?: number;
  className?: string;
}> = ({ emblem, size = 24, className }) => {
  switch (emblem) {
    case "sun":
      return <IconSun size={size} className={className} />;
    case "moon":
      return <IconMoon size={size} className={className} />;
    case "sword":
      return <IconSword size={size} className={className} />;
    case "crossed-swords":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
          <path d="m13 19 6-6" />
          <path d="m16 16 4 4" />
          <path d="M9.5 17.5 21 6V3h-3L6.5 14.5" />
          <path d="m11 19-6-6" />
          <path d="m8 16-4 4" />
        </svg>
      );
    case "axe":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M12 3v18" />
          <path d="M12 5c3.5 0 6.5-1.5 8-3 1 3 1 7 0 10-1.5-1.5-4.5-3-8-3" />
          <path d="M12 5C8.5 5 5.5 3.5 4 2c-1 3-1 7 0 10 1.5-1.5 4.5-3 8-3" />
          <path d="M10 21h4" />
        </svg>
      );
    case "dagger":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M19 3 9.5 12.5" />
          <path d="M19 3c-2.5 0-6.5 1.5-10.5 5.5L7 10l7 7 1.5-1.5C19.5 11.5 21 7.5 21 5l-2-2z" />
          <path d="m6 11 7 7" />
          <path d="m8 16-4 4" />
          <circle cx="3.5" cy="20.5" r="1" fill="currentColor" />
        </svg>
      );
    case "shield":
      return <IconShield size={size} className={className} />;
    case "helm":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M12 3c-4.5 0-7.5 3-7.5 7.5V16l3.5 4.5h8L19.5 16v-5.5C19.5 6 16.5 3 12 3z" />
          <path d="M12 3v13" />
          <path d="M5.5 11.5h13" />
          <path d="M8.5 14.5h7" />
        </svg>
      );
    case "chalice":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M6 4h12v4a6 6 0 0 1-12 0V4z" />
          <path d="M12 14v6" />
          <path d="M8 20h8" />
          <path d="M9.5 8.5 12 6l2.5 2.5" />
        </svg>
      );
    case "wings":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M12 18c-1.5-3-4-5-8.5-6C5 9 7.5 6.5 11 6c-1 2.5-1 5 1 7" />
          <path d="M12 18c1.5-3 4-5 8.5-6C19 9 16.5 6.5 13 6c1 2.5 1 5-1 7" />
          <path d="M6 15.5c2 0 3.5.8 5 2.5" />
          <path d="M18 15.5c-2 0-3.5.8-5 2.5" />
        </svg>
      );
    case "paw":
      return (
        <svg {...svgBase(size, className)}>
          <circle cx="6" cy="9.5" r="1.6" />
          <circle cx="10" cy="6.2" r="1.7" />
          <circle cx="14" cy="6.2" r="1.7" />
          <circle cx="18" cy="9.5" r="1.6" />
          <path d="M12 11c-3.2 0-5.8 2.4-5.5 5.2.2 1.8 1.6 2.8 3.3 2.6 1-.1 1.6-.4 2.2-.4s1.2.3 2.2.4c1.7.2 3.1-.8 3.3-2.6.3-2.8-2.3-5.2-5.5-5.2z" />
        </svg>
      );
    case "key":
      return (
        <svg {...svgBase(size, className)}>
          <circle cx="7.5" cy="12" r="4" />
          <path d="M11.5 12H21" />
          <path d="M17.5 12v3.5" />
          <path d="M20.5 12v2.5" />
        </svg>
      );
    case "hand":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M18 11V6a1.5 1.5 0 0 0-3 0v4" />
          <path d="M15 10V4.5a1.5 1.5 0 0 0-3 0V10" />
          <path d="M12 10V5.5a1.5 1.5 0 0 0-3 0V12" />
          <path d="M9 12.5 7.4 10.7a1.5 1.5 0 0 0-2.2 2l3.8 5.2A5 5 0 0 0 13 20h1a5 5 0 0 0 5-5v-4a1.5 1.5 0 0 0-3 0" />
          <path d="M4.5 5.5 5.5 4M19.5 4.5l1-1.5" />
        </svg>
      );
    case "flame":
      return <IconFlame size={size} className={className} />;
    case "lightning":
      return <IconZap size={size} className={className} />;
    case "snowflake":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1" />
          <path d="m9.5 4.5 2.5 2.5 2.5-2.5M9.5 19.5 12 17l2.5 2.5" />
          <path d="m4.5 9.5 2.5 2.5-2.5 2.5M19.5 9.5 17 12l2.5 2.5" />
        </svg>
      );
    case "rune":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M12 2.5v19" />
          <path d="m12 4.5 5.5 4.5-5.5 4.5-5.5-4.5L12 4.5z" />
          <path d="m12 13.5 5 4.5M12 13.5 7 18" />
          <path d="M7.5 6 5 4M16.5 6 19 4" />
        </svg>
      );
    case "star":
      return <IconSparkles size={size} className={className} />;
    case "eye":
      return <IconEye size={size} className={className} />;
    case "crystal":
      return <IconGem size={size} className={className} />;
    case "potion":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M9.5 3h5" />
          <path d="M10.5 3v4.2L5.8 14.8A4.2 4.2 0 0 0 9.3 21h5.4a4.2 4.2 0 0 0 3.5-6.2L13.5 7.2V3" />
          <path d="M7.2 15.5h9.6" />
          <circle cx="10.5" cy="18" r="0.8" fill="currentColor" />
          <circle cx="14" cy="17.3" r="0.6" fill="currentColor" />
        </svg>
      );
    case "kanohi-hau":
      return (
        <svg {...svgBase(size, className)}>
          {/* Iconic Bionicle Kanohi Hau silhouette: domed crown, angled visors, side vents, circular mouth grille */}
          <path d="M12 2.5c-4.8 0-8 2.8-8.2 7.8l.9 6.6c.4 2.6 2.9 4.6 7.3 4.6s6.9-2 7.3-4.6l.9-6.6C20 5.3 16.8 2.5 12 2.5z" />
          <path d="M12 2.5v4.8" />
          <path d="M6.8 9.2 10.6 10.6 10.1 12.2 6.8 11.4z" />
          <path d="M17.2 9.2 13.4 10.6 13.9 12.2 17.2 11.4z" />
          <circle cx="12" cy="16.4" r="2.2" />
          <path d="M5.2 13.8h2.2M5.5 16h2.1M16.6 13.8h2.2M16.4 16h2.1" />
        </svg>
      );
    case "crossandra":
      return (
        <svg {...svgBase(size, className)}>
          {/* Crossandra infundibuliformis: layered 5-lobed fan blossom with opposite pointed leaves */}
          <path d="M12 8.4c-1.5-2.4-2.1-5.2 0-6 2.1.8 1.5 3.6 0 6z" />
          <path d="M11 8.8C7.8 7.5 4.8 5.9 5.3 4.1c.9-1.4 3.7.4 5.9 3.9" />
          <path d="M13 8.8c3.2-1.3 6.2-2.9 5.7-4.7-.9-1.4-3.7.4-5.9 3.9" />
          <path d="M10.8 9.8C7.3 9.9 3.9 9.4 3.4 11.4c-.4 2 3.1 2.9 7.1.3" />
          <path d="M13.2 9.8c3.5.1 6.9-.4 7.4 1.6.4 2-3.1 2.9-7.1.3" />
          <path d="M10.3 11.5c-.8 2.4.2 4.3 1.7 4.3s2.5-1.9 1.7-4.3" />
          <circle cx="12" cy="9.6" r="1.4" />
          <circle cx="12" cy="9.6" r="0.45" fill="currentColor" />
          <path d="M12 15.8v5.7" />
          <path d="M12 19.6c-2.8-.2-5.1-1.7-6.5-3.8 2.5.2 4.9 1.5 6.5 3.8z" />
          <path d="M12 19.6c2.8-.2 5.1-1.7 6.5-3.8-2.5.2-4.9 1.5-6.5 3.8z" />
        </svg>
      );
    case "owl":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M6 4.5 8.5 7a7 7 0 0 1 7 0L18 4.5v5.8a6 6 0 0 1-12 0V4.5z" />
          <circle cx="9.5" cy="10.2" r="1.7" />
          <circle cx="14.5" cy="10.2" r="1.7" />
          <path d="m11 12.8 1 1.4 1-1.4" />
          <path d="M7.5 16.2c1.2 2.4 2.7 3.8 4.5 4.3 1.8-.5 3.3-1.9 4.5-4.3" />
        </svg>
      );
    case "dragon":
      return (
        <svg {...svgBase(size, className)}>
          <path d="M5 17c1.2-4.8 4.2-7.5 8-8.5l2.5-3 2 2 2.5-.5-1.5 3.2c1.2 1.2 1.5 2.8.8 4.3-1 2.2-3.4 2.5-5.3 1.8" />
          <path d="M5 17c2.5 2 6.5 2.8 10 1.2" />
          <path d="M9.5 6.5 7 3.5l4.2 1.3" />
          <circle cx="16.2" cy="10.2" r="0.8" fill="currentColor" />
        </svg>
      );
    case "d20":
      return (
        <svg {...svgBase(size, className)}>
          <polygon points="12 2 20.5 7 20.5 17 12 22 3.5 17 3.5 7 12 2" />
          <polygon points="12 6.2 17.4 15.2 6.6 15.2 12 6.2" />
          <path d="M12 2v4.2M3.5 7l8.5-.8M20.5 7l-8.5-.8M3.5 17l3.1-1.8M20.5 17l-3.1-1.8M12 22l-5.4-6.8M12 22l5.4-6.8" />
        </svg>
      );
    case "feather":
      return <IconFeather size={size} className={className} />;
    case "book":
      return <IconBookOpen size={size} className={className} />;
    case "crown":
      return <IconCrown size={size} className={className} />;
    case "skull":
      return <IconSkull size={size} className={className} />;
    case "compass":
    default:
      return <IconCompass size={size} className={className} />;
  }
};

const CoverCornerFiligreeSvg: React.FC<{ className?: string }> = ({
  className,
}) => (
  <svg
    viewBox="0 0 40 40"
    className={className}
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M2 38V10C2 5.6 5.6 2 10 2H38"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <path
      d="M7 33V13C7 9.7 9.7 7 13 7H33"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeOpacity="0.82"
    />
    <path d="M2 2H14L2 14V2Z" fill="currentColor" fillOpacity="0.28" />
    <circle cx="11" cy="11" r="2.2" fill="currentColor" />
  </svg>
);

export interface GrimoireCoverArtProps {
  variant: "shelf" | "closed" | "swing";
  config: GrimoireConfig;
  coverImageUrl?: string;
  isChronicle?: boolean;
  eyebrow: string;
  title: string;
  titleId?: string;
  subtitle?: string;
  footer?: React.ReactNode;
  showPageEdges?: boolean;
}

/**
 * Single unified 3D cover artwork component shared across:
 * 1. BookShelfView (character journals & campaign chronicles)
 * 2. GrimoireBookView Screen 0 closed 3D book cover
 * 3. GrimoireBookView 3D animated hardcover front face (.rvh-cover-swing-face--front)
 *
 * Custom cover artwork always renders 100% pure & unobstructed (no title text,
 * artificial spine shadow, or plugin corner/clasp overlays). Standard leather
 * covers render with full customizable leather color, fittings, clasp, and RPG emblem.
 */
export const GrimoireCoverArt: React.FC<GrimoireCoverArtProps> = ({
  variant,
  config,
  coverImageUrl,
  isChronicle = false,
  eyebrow,
  title,
  titleId,
  subtitle,
  footer,
  showPageEdges = variant !== "swing",
}) => {
  const hasCustomImage = Boolean(coverImageUrl);
  const showText = !hasCustomImage;
  const showFittings = !hasCustomImage;

  const emblemSize =
    variant === "shelf" ? (isChronicle ? 26 : 28) : isChronicle ? 34 : 36;

  const classes = [
    "rvh-cover-art",
    `rvh-cover-art--${variant}`,
    `rvh-cover-corners--${config.cornerStyle}`,
    `rvh-cover-clasp--${config.claspStyle}`,
    isChronicle ? "rvh-cover-art--chronicle" : "",
    hasCustomImage ? "rvh-cover-art--custom-image" : "rvh-cover-art--leather",
  ]
    .filter(Boolean)
    .join(" ");

  const style = {
    "--rvh-grimoire-cover": config.coverColor,
  } as React.CSSProperties;

  return (
    <div
      className={classes}
      data-corners={config.cornerStyle}
      style={style}
    >
      {/* Clipped Surface Layer (Leather gradient OR Pure Full-Bleed Custom Cover Image) */}
      <div className="rvh-cover-art-surface">
        {hasCustomImage && coverImageUrl && (
          <img
            src={coverImageUrl}
            alt=""
            className="rvh-cover-art-img"
            draggable={false}
          />
        )}

        {variant === "swing" && (
          <div className="rvh-cover-swing-sheen" aria-hidden="true" />
        )}
      </div>

      {/* Raised Leather Spine with 4 Ribs (Default Leather Mode Only) */}
      {!hasCustomImage && (
        <div className="rvh-cover-art-spine" aria-hidden="true">
          <span className="rvh-cover-art-spine-rib" />
          <span className="rvh-cover-art-spine-rib" />
          <span className="rvh-cover-art-spine-rib" />
          <span className="rvh-cover-art-spine-rib" />
        </div>
      )}

      {/* Stacked Gilded Page Edges on Right (Standard Leather Only — Never on Custom Artwork) */}
      {!hasCustomImage && showPageEdges && (
        <div className="rvh-cover-art-page-edges" aria-hidden="true" />
      )}

      {/* Ribbon Bookmark Peeking from Bottom */}
      {showFittings && config.claspStyle === "ribbon" && (
        <div className="rvh-cover-art-ribbon" aria-hidden="true" />
      )}

      {/* Side Leather Buckle or Brass Lock */}
      {showFittings &&
        (config.claspStyle === "leather-buckle" ||
          config.claspStyle === "brass-lock") && (
          <div
            className={`rvh-cover-art-clasp rvh-cover-art-clasp--${config.claspStyle}`}
            aria-hidden="true"
          >
            <span className="rvh-cover-art-clasp-hardware" />
          </div>
        )}

      {/* Ornamental Metallic Corner Filigrees */}
      {showFittings && config.cornerStyle !== "none" && (
        <>
          <CoverCornerFiligreeSvg className="rvh-cover-art-corner rvh-cover-art-corner--tl" />
          <CoverCornerFiligreeSvg className="rvh-cover-art-corner rvh-cover-art-corner--tr" />
          <CoverCornerFiligreeSvg className="rvh-cover-art-corner rvh-cover-art-corner--bl" />
          <CoverCornerFiligreeSvg className="rvh-cover-art-corner rvh-cover-art-corner--br" />
        </>
      )}

      {/* Typography & Emblem (Standard Leather Mode Only) */}
      {showText ? (
        <div className="rvh-cover-art-front">
          <div className="rvh-cover-art-inner-frame">
            <div className="rvh-cover-art-eyebrow">{eyebrow}</div>

            <div className="rvh-cover-art-center">
              <div className="rvh-cover-art-medallion">
                {isChronicle ? (
                  <IconFeather size={emblemSize} />
                ) : (
                  <GrimoireEmblemIcon
                    emblem={config.emblem}
                    size={emblemSize}
                  />
                )}
              </div>

              <div className="rvh-cover-art-title-block">
                {variant === "swing" ? (
                  <span className="rvh-cover-art-title">{title}</span>
                ) : (
                  <h2 id={titleId} className="rvh-cover-art-title">
                    {title}
                  </h2>
                )}

                {subtitle && (
                  <p className="rvh-cover-art-subtitle">{subtitle}</p>
                )}
              </div>
            </div>

            {footer && <div className="rvh-cover-art-footer">{footer}</div>}
          </div>
        </div>
      ) : (
        variant !== "swing" &&
        titleId && (
          <h2 id={titleId} className="rvh-sr-only">
            {title}
          </h2>
        )
      )}
    </div>
  );
};
