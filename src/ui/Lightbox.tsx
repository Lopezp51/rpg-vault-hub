import React, { useEffect } from "react";
import { IconChevronLeft, IconChevronRight, IconClose } from "./icons";
import { useHub } from "./HubContext";

function isVideoMediaUrl(src: string): boolean {
  return /\.(?:mp4|webm)(?:[?#]|$)/i.test(src);
}

interface LightboxProps {
  images: string[];
  activeIndex: number;
  title?: string;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

export const Lightbox: React.FC<LightboxProps> = ({
  images,
  activeIndex,
  title,
  onChangeIndex,
  onClose,
}) => {
  const { t } = useHub();
  const safeIndex = Math.max(0, Math.min(activeIndex, images.length - 1));
  const total = images.length;

  useEffect(() => {
    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.key === "Escape") {
        evt.preventDefault();
        onClose();
      } else if (evt.key === "ArrowLeft" && total > 1) {
        evt.preventDefault();
        onChangeIndex((safeIndex - 1 + total) % total);
      } else if (evt.key === "ArrowRight" && total > 1) {
        evt.preventDefault();
        onChangeIndex((safeIndex + 1) % total);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, onChangeIndex, safeIndex, total]);

  if (total === 0) return null;

  const currentSrc = images[safeIndex];

  return (
    <div
      className="rvh-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="rvh-lightbox-stage"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rvh-lightbox-header">
          <div className="rvh-lightbox-title">
            <span>{title || t("modal.gallery")}</span>
            {total > 1 && (
              <span className="rvh-lightbox-counter">
                {t("modal.galleryCount", { current: safeIndex + 1, total })}
              </span>
            )}
          </div>
          <button
            type="button"
            className="rvh-icon-btn rvh-lightbox-close"
            onClick={onClose}
            aria-label={t("action.close")}
          >
            <IconClose size={18} />
          </button>
        </div>

        <div className="rvh-lightbox-image-wrap">
          {total > 1 && (
            <button
              type="button"
              className="rvh-lightbox-nav rvh-lightbox-nav--prev"
              onClick={() => onChangeIndex((safeIndex - 1 + total) % total)}
              aria-label={t("action.prev")}
            >
              <IconChevronLeft size={22} />
            </button>
          )}
          {isVideoMediaUrl(currentSrc) ? (
            <video
              key={currentSrc}
              src={currentSrc}
              className="rvh-lightbox-img"
              autoPlay
              loop
              muted
              playsInline
              controls
            />
          ) : (
            <img
              src={currentSrc}
              alt={title || ""}
              className="rvh-lightbox-img"
            />
          )}
          {total > 1 && (
            <button
              type="button"
              className="rvh-lightbox-nav rvh-lightbox-nav--next"
              onClick={() => onChangeIndex((safeIndex + 1) % total)}
              aria-label={t("action.next")}
            >
              <IconChevronRight size={22} />
            </button>
          )}
        </div>

        {total > 1 && (
          <div className="rvh-lightbox-thumbs">
            {images.map((src, idx) => (
              <button
                key={`${src}-${idx}`}
                type="button"
                className={
                  idx === safeIndex
                    ? "rvh-lightbox-thumb rvh-lightbox-thumb--active"
                    : "rvh-lightbox-thumb"
                }
                onClick={() => onChangeIndex(idx)}
              >
                {isVideoMediaUrl(src) ? (
                  <video src={src} muted playsInline />
                ) : (
                  <img src={src} alt="" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
