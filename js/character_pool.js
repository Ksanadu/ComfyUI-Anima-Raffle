import { app } from "../../scripts/app.js";
import { createStyleCard } from "./browser_cards.js";
import { buildStyleList } from "./browser_renderers.js";
import { bindPoolIds, getPoolIds, savePoolIds } from "./character_pool_state.js";
import { Data } from "./data.js";
import { injectCSS } from "./styles.js";
import { bindRemoteImagesToggle, thumbUrl } from "./utils.js";

const PAGE_SIZE = 60;
const VIEW_KEY = "anima_character_pool_view";
const recentViews = new WeakMap();
let closeOpenDialog;

function viewKey(node) {
    const graph = node.graph;
    const workflowId = graph?.rootGraph?.id ?? graph?.id;
    if (!workflowId || !graph?.id || node.id == null) return null;
    return `${VIEW_KEY}:${JSON.stringify([workflowId, graph.id, node.id])}`;
}

function normalizeTabView(saved) {
    return {
        page: Number.isInteger(saved?.page) && saved.page >= 0 ? saved.page : 0,
        scrollTop: Number.isFinite(saved?.scrollTop) && saved.scrollTop >= 0 ? saved.scrollTop : 0,
        query: typeof saved?.query === "string" ? saved.query : "",
        sort: typeof saved?.sort === "string" ? saved.sort : "works",
    };
}

function readView(node, key) {
    let saved = recentViews.get(node);
    if (!saved && key) {
        try { saved = JSON.parse(localStorage.getItem(key)); } catch { }
    }
    const view = saved?.view === "pool" ? "pool" : "character";
    const savedTabs = saved?.tabs ?? { [view]: saved };
    return {
        view,
        tabs: {
            character: normalizeTabView(savedTabs.character),
            pool: normalizeTabView(savedTabs.pool),
        },
    };
}

function searchText(value) {
    return String(value || "").replace(/_/g, " ").replace(/\\([()])/g, "$1").toLowerCase().trim();
}

async function showCharacterPool(node, widget) {
    closeOpenDialog?.();
    injectCSS();
    const ids = new Set(getPoolIds(node, widget));
    const key = viewKey(node);
    const { view: initialView, tabs: tabViews } = readView(node, key);
    const dialog = document.createElement("dialog");
    dialog.id = "anima-character-pool";
    dialog.setAttribute("aria-label", "Character Pool");
    dialog.innerHTML = `
        <div class="backdrop" aria-hidden="true"></div>
        <div class="window">
            <div class="hdr">
                <strong class="hdr-title">Character Pool</strong>
                <div class="hdr-tabs">
                    <button type="button" class="hdr-btn-txt active" aria-pressed="true" data-view="character">Character</button>
                    <button type="button" class="hdr-btn-txt" aria-pressed="false" data-view="pool">Pool</button>
                </div>
                <select class="hdr-select" aria-label="Sort">
                    <option value="works">Popularity</option>
                    <option value="uniqueness">Uniqueness</option>
                    <option value="name">A - Z</option>
                </select>
                <div class="search-wrap">
                    <input class="search-input" type="search" aria-label="Search characters" placeholder="Search characters..." autofocus>
                </div>
                <div class="hdr-gap"></div>
                <label class="hdr-toggle-wrap">
                    <span class="hdr-toggle-label">Remote Images</span>
                    <span class="hdr-switch"><input type="checkbox"><span class="hdr-slider"></span></span>
                </label>
                <button type="button" class="hdr-close" aria-label="Close">&#10005;</button>
            </div>
            <div class="body">
                <div class="anima-empty" role="status">Loading characters...</div>
            </div>
            <div class="ftr">
                <span class="ftr-count" aria-live="polite"></span>
                <div class="ftr-gap"></div>
                <div class="anima-pool-pages">
                    <button type="button" class="hdr-btn-txt" data-page="previous" disabled>Previous</button>
                    <form class="anima-pool-jump">
                        <input type="number" aria-label="Go to page" min="1" step="1" required disabled>
                        <button type="submit" class="hdr-btn-txt" disabled>Go</button>
                    </form>
                    <button type="button" class="hdr-btn-txt" data-page="next" disabled>Next</button>
                </div>
            </div>
        </div>
    `;

    let view = initialView;
    let page;
    let initialScroll;
    let searchTimer;
    let characters;
    let byId;
    const tabs = [...dialog.querySelectorAll("[data-view]")];
    const body = dialog.querySelector(".body");
    const count = dialog.querySelector(".ftr-count");
    const search = dialog.querySelector("input[type=search]");
    const sort = dialog.querySelector("select");
    const previous = dialog.querySelector("[data-page=previous]");
    const next = dialog.querySelector("[data-page=next]");
    const jump = dialog.querySelector(".anima-pool-jump");
    const pageInput = jump.querySelector("input");
    const go = jump.querySelector("button");

    function restoreView() {
        clearTimeout(searchTimer);
        searchTimer = undefined;
        const saved = tabViews[view];
        page = saved.page;
        initialScroll = saved.scrollTop;
        search.value = saved.query;
        sort.value = saved.sort;
        if (!sort.value) sort.selectedIndex = 0;
        for (const button of tabs) {
            const active = button.dataset.view === view;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        }
        render(initialScroll);
    }

    function rememberView() {
        if (!dialog.open) return;
        tabViews[view] = {
            page, query: search.value, sort: sort.value,
            scrollTop: searchTimer === undefined && characters ? body.scrollTop : initialScroll,
        };
        const state = { view, tabs: tabViews };
        recentViews.set(node, state);
        if (key) {
            try { localStorage.setItem(key, JSON.stringify(state)); } catch { }
        }
    }

    function resetPage() {
        page = 0;
        initialScroll = 0;
    }

    function render(scrollTop = searchTimer === undefined ? body.scrollTop : 0) {
        if (!characters || !dialog.open) return;
        clearTimeout(searchTimer);
        searchTimer = undefined;
        const inPool = view === "pool";
        const items = inPool
            ? [...ids].map((id) => byId.get(id) ?? {
                id, tag: id, name: "Unavailable character", trigger: id, source_kind: "character",
            })
            : characters;
        const query = searchText(search.value);
        const matches = query ? items.filter((item) => searchText(
            `${item.name || ""} ${item.tag || ""} ${item.trigger || ""} ${item.copyright_name || ""}`,
        ).includes(query)) : items;
        const list = buildStyleList(matches, { sort: sort.value });
        const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
        page = Math.max(0, Math.min(page, pages - 1));
        previous.disabled = page === 0;
        next.disabled = page + 1 >= pages;
        pageInput.max = String(pages);
        pageInput.value = String(page + 1);
        pageInput.disabled = go.disabled = pages === 1;
        const status = `${list.length.toLocaleString()} characters · Page ${page + 1} of ${pages}`;
        count.textContent = `${status} · ${ids.size} in pool`;
        if (!list.length) {
            const empty = document.createElement("div");
            empty.className = "anima-empty";
            empty.textContent = inPool && !ids.size ? "Open Character and use Add Pool to choose characters." : "No characters found.";
            body.replaceChildren(empty);
            return;
        }

        const grid = document.createElement("div");
        grid.className = "anima-chunk";
        for (const item of list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
            const added = ids.has(item.id);
            const card = createStyleCard({
                artist: item,
                imageUrl: thumbUrl(item),
                action: {
                    label: inPool ? "Delete" : added ? "Added" : "Add Pool",
                    disabled: !inPool && added,
                    onClick(button) {
                        if (inPool) {
                            ids.delete(item.id);
                            savePoolIds(node, widget, [...ids]);
                            render();
                        } else if (!ids.has(item.id)) {
                            ids.add(item.id);
                            savePoolIds(node, widget, [...ids]);
                            button.textContent = "Added";
                            button.setAttribute("aria-label", `Added: ${item.name || item.tag}`);
                            button.disabled = true;
                            count.textContent = `${status} · ${ids.size} in pool`;
                        }
                    },
                },
            });
            grid.appendChild(card);
        }
        body.replaceChildren(grid);
        body.scrollTop = scrollTop;
    }

    function goToPage(index) {
        if (!Number.isInteger(index) || page === index) return;
        page = index;
        render(0);
    }

    function closeDialog() {
        rememberView();
        dialog.close();
    }

    tabs.forEach((tab) => tab.addEventListener("click", () => {
        if (tab.dataset.view === view) return;
        rememberView();
        view = tab.dataset.view;
        restoreView();
    }));
    search.addEventListener("input", () => {
        clearTimeout(searchTimer);
        resetPage();
        searchTimer = setTimeout(() => render(0), 120);
    });
    sort.addEventListener("change", () => {
        resetPage();
        render(0);
    });
    previous.addEventListener("click", () => goToPage(page - 1));
    next.addEventListener("click", () => goToPage(page + 1));
    jump.addEventListener("submit", (event) => {
        event.preventDefault();
        goToPage(pageInput.valueAsNumber - 1);
    });
    bindRemoteImagesToggle(dialog.querySelector("input[type=checkbox]"), () => render());
    dialog.querySelector(".hdr-close").addEventListener("click", closeDialog);
    dialog.querySelector(".backdrop").addEventListener("click", closeDialog);
    dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        closeDialog();
    });
    dialog.addEventListener("close", () => {
        clearTimeout(searchTimer);
        window.removeEventListener("pagehide", rememberView);
        dialog.remove();
        if (closeOpenDialog === closeDialog) closeOpenDialog = null;
    }, { once: true });

    closeOpenDialog = closeDialog;
    restoreView();
    document.body.appendChild(dialog);
    dialog.showModal();
    window.addEventListener("pagehide", rememberView);

    try {
        const items = await Data.animadex("character");
        if (!dialog.open) return;
        byId = new Map(items.filter((item) => typeof item.id === "string" && item.id).map((item) => [item.id, item]));
        characters = [...byId.values()];
        render(initialScroll);
    } catch (error) {
        if (!dialog.open) return;
        closeDialog();
        throw error;
    }
}

app.registerExtension({
    name: "AnimaRaffle.CharacterPool",
    getCustomWidgets() {
        return {
            ANIMA_CHARACTER_POOL(node, inputName) {
                const widget = node.addWidget("button", inputName, "[]", () => {
                    showCharacterPool(node, widget).catch((error) => {
                        console.error("[Character Pool] Could not load characters", error);
                        app.ui.dialog.show("Could not open Character Pool. Check the local character index.");
                    });
                }, { socketless: true });
                widget.label = "Character Pool";
                bindPoolIds(node, widget);
                return { widget };
            },
        };
    },
});
