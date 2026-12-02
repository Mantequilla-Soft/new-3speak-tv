import { useTranslation } from "react-i18next";
import { SkeletonCard } from "./GridSkeleton";
import "./Cards.scss";
import "./CardSkeleton.scss";

// A page of loading cards for feeds that have not drawn their first grid yet.
// The same grid and card shapes as Card3 (Cards.scss .card--skeleton), so the
// real cards replace them without anything jumping. `shorts`: the Shorts grid
// (Card3 shortsGrid) with its 9:16 thumbnails; `bare`: Card3 variant="bare".
function CardSkeleton({ count = 12, shorts = false, bare = false, className = "" }) {
  const { t } = useTranslation();
  return (
    <div
      className={`card-container${shorts ? " card-container--shorts" : ""}${bare ? " card-container--bare" : ""} feed-wrap-skeleton-in${className ? ` ${className}` : ""}`}
      aria-busy="true"
      aria-label={t("common.status.loading")}
    >
      {Array.from({ length: count }, (_, i) => <SkeletonCard key={i} short={shorts} />)}
    </div>
  );
}

export default CardSkeleton;
