import { api } from "../../scripts/api.js";
import { SITE_BASE } from "./config.js";
import { Data } from "./data.js";
import { CHARACTER_SEX_OPTIONS, getCharacterSexCategory } from "./character_filters.js";
import { favoriteKeyFromItem, localFavoriteFromStyle } from "./browser_helpers.js";
import {
    buildFavoritesList,
    loadLocalFavorites as fetchLocalFavorites,
    mutateLocalFavorites as sendLocalFavoriteMutation,
    rebuildFavoriteMap,
} from "./browser_favorites.js";
import { createStyleCard } from "./browser_cards.js";
import { buildStyleList, renderChunkedGrid } from "./browser_renderers.js";
import { attachBrowserEvents } from "./browser_events.js";
import { getBrowserTemplate } from "./browser_template.js";
import { Swipe } from "./swipe.js";
import { getPromptWidget, getStylePromptSlots, remoteImagesEnabled, setPromptValue, syncPromptTagState, thumbUrl } from "./utils.js";
import { showToast } from "./toast.js";

export const Browser = (() => {
    let el, grid, countEl, promptEditor, promptStatus, onPick, activeNode = null;
    let _promptPollTimer = null;
    let filter = "", sort = "works", category = "animadex-styles", _renderId = 0, _observer, _lastList = [], _lastHighlightedTag = "";
    let characterSex = "female";
    let _localFavorites = [], _localFavoritesLoaded = false;
    let _favoriteMap = new Map();
    let _localApiToken = "";

    function _refreshPromptPreview(message = "") {
        if (!promptEditor) return;
        const widget = activeNode ? getPromptWidget(activeNode) : null;
        if (activeNode && widget) {
            syncPromptTagState(activeNode, String(widget.value || ""));
        }
        if (document.activeElement !== promptEditor) {
            promptEditor.value = widget ? String(widget.value || "") : "";
        }
        if (promptStatus && message) {
            promptStatus.textContent = message;
            setTimeout(() => {
                if (promptStatus?.isConnected && promptStatus.textContent === message) {
                    promptStatus.textContent = "editable";
                }
            }, 1200);
        }
    }

    function _writePromptPreview() {
        if (!activeNode || !promptEditor) return;
        const widget = getPromptWidget(activeNode);
        if (!widget) {
            if (promptStatus) promptStatus.textContent = "no prompt widget";
            return;
        }
        setPromptValue(
            activeNode,
            widget,
            promptEditor.value,
            String(activeNode?._currentTag || ""),
            String(activeNode?._currentTagKind || "")
        );
        if (promptStatus) promptStatus.textContent = "updated";
    }

    function _localHeaders() {
        if (!_localApiToken) return {};
        return { "x-anima-local-token": _localApiToken };
    }

    function _rebuildFavoriteMap() {
        _favoriteMap = rebuildFavoriteMap(_localFavorites);
    }

    function _animadexKindForCategory(value = category) {
        if (value === "animadex-styles") return "artist";
        if (value === "animadex-characters") return "character";
        return "";
    }

    function _setCategoryTabs() {
        if (!el) return;
        const tabs = [
            ["#anima-cat-animadex-styles", "animadex-styles"],
            ["#anima-cat-animadex-characters", "animadex-characters"],
            ["#anima-cat-favorites", "favorites"],
        ];
        for (const [selector, value] of tabs) {
            const btn = el.querySelector(selector);
            if (!btn) continue;
            const active = category === value;
            btn.classList.toggle("active", active);
            btn.style.opacity = active ? "1" : "0.72";
        }
        const sortSelect = el.querySelector("#anima-browser-sort-select");
        if (sortSelect) sortSelect.disabled = category === "favorites";
        const sexSelect = el.querySelector("#anima-browser-sex-select");
        if (sexSelect) {
            sexSelect.style.display = category === "animadex-characters" ? "" : "none";
            sexSelect.value = characterSex;
        }
    }

    async function _ensureLocalToken() {
        if (_localApiToken) return true;
        try {
            const response = await api.fetchApi("/anima/local_token");
            if (response.ok) {
                const { localToken } = await response.json();
                _localApiToken = localToken || "";
            }
        } catch { }
        return !!_localApiToken;
    }

    async function _loadLocalFavorites() {
        if (!_localFavoritesLoaded) {
            _localFavorites = await fetchLocalFavorites(api);
            _localFavoritesLoaded = true;
            _rebuildFavoriteMap();
        }
        return _localFavorites;
    }

    async function _mutateLocalFavorites(payload) {
        const ok = await _ensureLocalToken();
        if (!ok) {
            return { ok: false, error: "Local security token not available. Reopen the browser and try again." };
        }

        const result = await sendLocalFavoriteMutation(api, _localHeaders(), payload);
        if (!result.ok) {
            return { ok: false, error: result.error || "Favorite update failed" };
        }

        _localFavorites = Array.isArray(result.items) ? result.items : _localFavorites;
        _localFavoritesLoaded = true;
        _rebuildFavoriteMap();
        return { ok: true, data: result.data };
    }

    function _isFavorited(item) {
        const key = favoriteKeyFromItem(item);
        return key ? _favoriteMap.has(key) : false;
    }

    async function _toggleStyleFavorite(artist, anchorEl = null) {
        const entry = localFavoriteFromStyle(artist);
        if (!entry) {
            alert("Invalid style favorite payload.");
            return { ok: false };
        }

        const already = _favoriteMap.has(entry.key);
        const nextState = !already;
        const result = already
            ? await _mutateLocalFavorites({ action: "remove", key: entry.key })
            : await _mutateLocalFavorites({ action: "upsert", item: entry });

        if (!result.ok) {
            alert(result.error || "Could not update favorite.");
            return { ok: false };
        }

        showToast(nextState ? "Added to favorites" : "Removed from favorites", "success", 1500, { anchor: anchorEl });

        if (category === "favorites") {
            await _renderFavorites();
        }
        return { ok: true, favorited: nextState };
    }

    function _build() {
        if (document.getElementById("anima-browser")) {
            el = document.getElementById("anima-browser");
            grid = el?.querySelector("#anima-grid") || null;
            countEl = el?.querySelector("#anima-count") || null;
            promptEditor = el?.querySelector("#anima-prompt-editor") || null;
            promptStatus = el?.querySelector("#anima-prompt-status") || null;
            return;
        }

        el = document.createElement("div");
        el.id = "anima-browser";
        el.className = "hidden";
        el.innerHTML = getBrowserTemplate(SITE_BASE);

        document.body.appendChild(el);
        grid = el.querySelector("#anima-grid");
        countEl = el.querySelector("#anima-count");
        promptEditor = el.querySelector("#anima-prompt-editor");
        promptStatus = el.querySelector("#anima-prompt-status");
        promptEditor?.addEventListener("input", _writePromptPreview);

        attachBrowserEvents({
            el,
            api,
            localHeaders: _localHeaders,
            ensureLocalToken: _ensureLocalToken,
            getCategory: () => category,
            render: _render,
            close,
            dataReset: () => Data.reset(),
            setFilter: (value) => {
                filter = value;
            },
            setSort: (value) => {
                sort = value;
            },
            setCharacterSex: (value) => {
                characterSex = CHARACTER_SEX_OPTIONS.has(value) ? value : "female";
            },
            setCategory: (value) => {
                category = value;
            },
            setCategoryTabs: _setCategoryTabs,
            setObserver: (observer) => {
                _observer = observer;
            },
            openSwipeFromHighlighted: async () => {
                if (!_lastList.length) await _render();
                if (!_lastList.length) return;

                let startIndex = 0;
                if (_lastHighlightedTag) {
                    const idx = _lastList.findIndex((a) => String(a?.tag || "") === _lastHighlightedTag);
                    if (idx >= 0) startIndex = idx;
                }
                await _openSwipe(startIndex);
            },
        });
    }

    async function _openSwipe(startIndex) {
        if (!_lastList.length) await _render();
        if (!_lastList.length) return;

        const list = _lastList;
        const boundedStart = Math.max(0, Math.min(Number(startIndex) || 0, list.length - 1));

        Swipe.open({
            list,
            startIndex: boundedStart,
            onApply: async (item) => {
                const result = await onPick?.(item);
                if (result?.ok === false) return;
                _refreshPromptPreview("Prompt updated");
                if (String(item?.source_kind || "").toLowerCase() === "character") return;
                highlight(item?.tag || "");
            },
            getImageUrl: (item) => {
                if (item?.img_url && remoteImagesEnabled()) return String(item.img_url || "");
                return thumbUrl(item, false);
            },
            getTitle: (item) => {
                return String(item?.tag || "").replace(/_/g, " ");
            },
        });
    }

    async function _renderFavorites() {
        const id = ++_renderId;
        grid.innerHTML = `<div class="anima-empty"><div class="anima-spinner"></div><span>Loading favorites...</span></div>`;

        await _loadLocalFavorites();
        if (id !== _renderId) return;

        const artists = await Data.all({ includeAnimadex: true });
        if (id !== _renderId) return;

        const list = buildFavoritesList({
            artists,
            localFavorites: _localFavorites,
            filter,
        });

        countEl.textContent = `${list.length} favorites`;
        _lastList = list;

        el.querySelector(".body").scrollTop = 0;

        if (!list.length) {
            if (_observer) _observer.disconnect();
            grid.innerHTML = `<div class="anima-empty"><span>No favorites yet.</span></div>`;
            return;
        }

        renderChunkedGrid({
            grid,
            observer: _observer,
            items: _lastList,
            chunkSize: 60,
            minHeight: "420px",
            renderItem: (item) => _card(item),
        });
    }

    async function _render() {
        if (category === "favorites") return _renderFavorites();

        const id = ++_renderId;
        grid.innerHTML = `<div class="anima-empty"><div class="anima-spinner"></div><span>Loading styles...</span></div>`;
        const full = await Data.animadex(_animadexKindForCategory());
        if (id !== _renderId) return;

        const characters = category === "animadex-characters"
            ? full.filter((item) => getCharacterSexCategory(item) === characterSex)
            : full;
        const list = buildStyleList(characters, { sort, filter });
        const countLabel = category === "animadex-characters" ? "characters" : "Animadex styles";
        countEl.textContent = `${list.length} ${countLabel}`;
        _lastList = list;

        el.querySelector(".body").scrollTop = 0;

        renderChunkedGrid({
            grid,
            observer: _observer,
            items: list,
            chunkSize: 100,
            minHeight: "400px",
            renderItem: (item) => _card(item),
        });

        if (!remoteImagesEnabled()) {
            const notice = document.createElement("div");
            notice.className = "anima-remote-notice";
            notice.innerHTML = `
                <strong>Remote Images are disabled.</strong>
                <span>Turn on <b>Remote Images</b> in the top bar to see preview images. Triggers and tags still work offline.</span>
            `;
            grid.prepend(notice);
        }
    }

    function _card(artist) {
        const url = thumbUrl(artist, false);
        const isUniq = sort === "uniqueness";
        const isFav = _isFavorited({ kind: "style", tag: artist.tag });

        return createStyleCard({
            artist,
            imageUrl: url,
            isUniq,
            isFav,
            onApply: async (selectedArtist, anchorEl = null, mode = "style", actionOptions = {}) => {
                const result = await onPick?.(selectedArtist, { mode, ...actionOptions });
                if (result?.ok === false) return;
                _refreshPromptPreview("Prompt updated");

                const kind = String(selectedArtist?.source_kind || "").toLowerCase() === "character"
                    ? "CHARACTER"
                    : "STYLE";
                const displayTag = String(selectedArtist?.tag || "").replace(/_/g, " ");

                if (kind === "CHARACTER") {
                    const label = result?.action === "trigger-tags" ? "Trigger + tags" : "Trigger";
                    showToast(`Added ${label}: ${displayTag}`, "success", 1500, { anchor: anchorEl });
                    return;
                }

                highlight(selectedArtist.tag);
                showToast(`Applied ${kind} @${displayTag}`, "success", 1500, { anchor: anchorEl });
            },
            onToggleFavorite: async (selectedArtist, _btn, anchorEl = null) => {
                return await _toggleStyleFavorite(selectedArtist, anchorEl);
            },
            onOpenSwipe: (selectedArtist) => {
                const idx = _lastList.findIndex((x) => x.tag === selectedArtist.tag);
                _openSwipe(idx >= 0 ? idx : 0);
            },
            getStyleSlots: () => getStylePromptSlots(activeNode),
        });
    }

    function highlight(tag) {
        _lastHighlightedTag = tag || "";
        grid.querySelectorAll(".anima-card.selected").forEach((card) => card.classList.remove("selected"));
        if (!tag) return;
        const escaped = CSS.escape(tag);
        grid.querySelector(`.anima-card[data-tag="${escaped}"]`)?.classList.add("selected");
    }

    function _hasCachedGrid() {
        if (!grid || !_lastList.length || !grid.children.length) return false;
        return !grid.querySelector(".anima-spinner");
    }

    async function open(cb, node = null) {
        _build();
        onPick = cb;
        activeNode = node || null;
        const onlineToggle = el.querySelector("#anima-online-toggle");
        const online = remoteImagesEnabled();
        const hasCachedGrid = onlineToggle.checked === online && _hasCachedGrid();
        onlineToggle.checked = online;
        el.classList.remove("hidden");
        _refreshPromptPreview();
        clearInterval(_promptPollTimer);
        _promptPollTimer = setInterval(() => _refreshPromptPreview(), 350);
        el.querySelector(".cycle-search input").focus();
        await _loadLocalFavorites();
        if (hasCachedGrid) {
            _setCategoryTabs();
            highlight(_lastHighlightedTag);
            return;
        }
        await _render();
    }

    function close() {
        Swipe.close();
        clearInterval(_promptPollTimer);
        _promptPollTimer = null;
        el?.classList.add("hidden");
    }

    function cycleBtn() { return document.getElementById("anima-cycle-btn"); }
    function cycleStatus() { return document.getElementById("anima-cycle-status"); }

    return { open, close, cycleBtn, cycleStatus, highlight };
})();
