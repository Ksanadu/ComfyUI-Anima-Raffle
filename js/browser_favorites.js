import {
    favoriteKeyFromItem,
    normalizeTag,
    sortByDateDesc,
} from "./browser_helpers.js";

export function rebuildFavoriteMap(localFavorites = []) {
    const map = new Map();
    for (const item of localFavorites) {
        const key = favoriteKeyFromItem(item);
        if (!key) continue;
        map.set(key, item);
    }
    return map;
}

export async function loadLocalFavorites(api) {
    try {
        const r = await api.fetchApi("/anima/favorites");
        const data = await r.json().catch(() => ({}));
        return Array.isArray(data.items) ? data.items : [];
    } catch {
        return [];
    }
}

export async function mutateLocalFavorites(api, headers, payload) {
    try {
        const r = await api.fetchApi("/anima/favorites", {
            method: "POST",
            headers: {
                ...(headers || {}),
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload || {}),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) {
            return {
                ok: false,
                error: data?.error || `Favorite update failed (${r.status})`,
                status: r.status,
            };
        }
        return {
            ok: true,
            data,
            items: Array.isArray(data.items) ? data.items : [],
            status: r.status,
        };
    } catch (err) {
        return { ok: false, error: err?.message || "Favorite update failed", status: 0 };
    }
}

function mergeStyleFavoriteSnapshot(snapshot = {}, known = null) {
    const base = known && typeof known === "object" ? { ...known } : {};
    const merged = {
        ...base,
        ...snapshot,
        tag: normalizeTag(snapshot?.tag || known?.tag || ""),
        id: String(snapshot?.id ?? known?.id ?? "").trim(),
        p: Number(snapshot?.p ?? known?.p ?? 1) || 1,
        works: Number(snapshot?.works ?? known?.works ?? 0) || 0,
        uniqueness_score: Number(snapshot?.uniqueness_score ?? known?.uniqueness_score ?? 0) || 0,
        source: String(snapshot?.source || known?.source || "").trim(),
        source_kind: String(snapshot?.source_kind || known?.source_kind || "").trim(),
        slug: String(snapshot?.slug || known?.slug || "").trim(),
        thumb_url: String(snapshot?.thumb_url || known?.thumb_url || "").trim(),
        img_url: String(snapshot?.img_url || known?.img_url || "").trim(),
        addedAt: String(snapshot?.addedAt || ""),
        _kind: "style",
        _favoriteKey: String(snapshot?.key || favoriteKeyFromItem(snapshot)),
        _preferLocalThumb: !!snapshot?.localPreviewCached,
        localPreviewCached: !!snapshot?.localPreviewCached,
    };

    if (!merged._s) {
        merged._s = `${merged.tag || ""} ${merged.name || ""}`.trim().toLowerCase();
    }
    return merged;
}

export function buildFavoritesList({ artists = [], localFavorites = [], filter = "" }) {
    const byTag = new Map(artists.map((artist) => [normalizeTag(artist?.tag || ""), artist]));
    const list = [...rebuildFavoriteMap(localFavorites).values()].map((item) => {
        const tag = normalizeTag(item.tag);
        return mergeStyleFavoriteSnapshot({ ...item, tag }, byTag.get(tag));
    });
    const query = filter.toLowerCase();
    return sortByDateDesc(list.filter((item) => {
        return !query || String(item.tag || "").toLowerCase().includes(query)
            || String(item.name || "").toLowerCase().includes(query);
    }));
}
