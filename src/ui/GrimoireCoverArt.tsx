import React from "react";
import type { GrimoireConfig, GrimoireEmblem } from "../data/types";
import {
  IconBookOpen,
  IconCompass,
  IconCrown,
  IconFeather,
  IconMoon,
  IconShield,
  IconSkull,
  IconSun,
  IconSword,
} from "./icons";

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
    case "shield":
      return <IconShield size={size} className={className} />;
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
 * 1. BookShelfView (character journals & campaign notebooks/chronicles)
 * 2. GrimoireBookView Screen 0 closed 3D book cover
 * 3. GrimoireBookView 3D animated hardcover front face (.rvh-cover-swing-face--front)
 *
 * Guarantees 100% visual continuity during open/close animations and supports
 * full-bleed custom cover artwork (e.g., Nano Banana) with independent toggles.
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
  const showText = !hasCustomImage || config.coverImageShowText !== false;
  const showImageSpine = hasCustomImage && config.coverImageShowSpine !== false;
  const showFittings = !hasCustomImage || config.coverImageShowFittings === true;

  const emblemSize = variant === "shelf" ? (isChronicle ? 26 : 28) : isChronicle ? 34 : 36;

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
      {/* Clipped Surface Layer (Leather gradient OR Full-bleed Custom Cover Image) */}
      <div className="rvh-cover-art-surface">
        {hasCustomImage && coverImageUrl && (
          <img
            src={coverImageUrl}
            alt=""
            className="rvh-cover-art-img"
            draggable={false}
          />
        )}

        {showImageSpine && (
          <div className="rvh-cover-art-img-spine-crease" aria-hidden="true" />
        )}

        {hasCustomImage && showText && (
          <div className="rvh-cover-art-img-scrim" aria-hidden="true" />
        )}

        {variant === "swing" && (
          <div className="rvh-cover-swing-sheen" aria-hidden="true" />
        )}
      </div>

      {/* Raised Leather Spine with 4 Ribs (Default Leather Mode — Identical Across All 3 Variants) */}
      {!hasCustomImage && (
        <div className="rvh-cover-art-spine" aria-hidden="true">
          <span className="rvh-cover-art-spine-rib" />
          <span className="rvh-cover-art-spine-rib" />
          <span className="rvh-cover-art-spine-rib" />
          <span className="rvh-cover-art-spine-rib" />
        </div>
      )}

      {/* Stacked Gilded Page Edges on Right (Shelf & Closed Cover) */}
      {showPageEdges && (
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

      {/* Typography & Emblem Overlay */}
      {showText ? (
        <div
          className={
            hasCustomImage
              ? "rvh-cover-art-front rvh-cover-art-front--overlay"
              : "rvh-cover-art-front"
          }
        >
          <div
            className={
              hasCustomImage
                ? "rvh-cover-art-inner-frame rvh-cover-art-inner-frame--overlay"
                : "rvh-cover-art-inner-frame"
            }
          >
            <div className="rvh-cover-art-eyebrow">{eyebrow}</div>

            <div className="rvh-cover-art-center">
              {!hasCustomImage && (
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
              )}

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

            {footer && (
              <div className="rvh-cover-art-footer">{footer}</div>
            )}
          </div>
        </div>
      ) : (
        /* Accessible visually-hidden heading so aria-labelledby never breaks or shows dark tooltips */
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
