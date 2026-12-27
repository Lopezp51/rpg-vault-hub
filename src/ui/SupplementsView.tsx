import React, { useMemo, useState } from "react";
import { useHub } from "./HubContext";
import { EntityGrid } from "./EntityGrid";
import { IconPlus, IconSearch } from "./icons";

interface SupplementsViewProps {
  onCreateMonster: () => void;
}

export const SupplementsView: React.FC<SupplementsViewProps> = ({
  onCreateMonster,
}) => {
  const { index, settings, t, openEntity } = useHub();
  const [search, setSearch] = useState("");

  const filteredMonsters = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return index.monsters;
    return index.monsters.filter((m) =>
      [m.title, m.creatureType, m.system, m.cr, ...m.campaigns, ...m.tags]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [index.monsters, search]);

  return (
    <div className="rvh-global-section">
      <div className="rvh-global-header">
        <div>
          <h1>{t("supplements.title")}</h1>
          <p className="rvh-muted-copy">{t("supplements.subtitle")}</p>
        </div>

        <div className="rvh-toolbar-inline">
          <div className="rvh-search-box">
            <IconSearch size={14} />
            <input
              type="text"
              value={search}
              placeholder={t("workspace.searchPlaceholder")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="rvh-btn rvh-btn--primary"
            onClick={onCreateMonster}
          >
            <IconPlus size={14} />
            <span>{t("entityType.monster")}</span>
          </button>
        </div>
      </div>

      <EntityGrid
        entities={filteredMonsters}
        viewMode={settings.viewMode}
        cardWidth={settings.cardWidth}
        onSelect={openEntity}
        emptyMessage={t("supplements.empty", {
          folder: settings.supplementsFolder,
        })}
      />
    </div>
  );
};
