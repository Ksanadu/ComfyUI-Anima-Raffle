import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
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

function customCard(character) {
    return { ...character, tag: character.trigger, source_kind: "character", source: "pool-custom" };
}

async function loadCustomCharacters() {
    try {
        const response = await api.fetchApi("/anima/custom_characters");
        if (!response.ok) throw new Error("Could not load custom_character.json.");
        return (await response.json()).map(customCard);
    } catch (error) {
        console.error("[Character Pool] Could not load custom characters", error);
        return [];
    }
}

async function saveCustomCharacter(trigger, tags) {
    const tokenResponse = await api.fetchApi("/anima/local_token");
    if (!tokenResponse.ok) throw new Error("Could not obtain the local request token.");
    const { localToken } = await tokenResponse.json();
    if (!localToken) throw new Error("Missing local request token.");

    const response = await api.fetchApi("/anima/custom_characters", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-anima-local-token": localToken },
        body: JSON.stringify({ trigger, tags }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.id) throw new Error(data.error || "Could not save custom character.");
    return customCard(data);
}

async function showCharacterPool(node, widget) {
    closeOpenDialog?.();
    injectCSS();
    const ids = new Set(getPoolIds(node));
    const graph = node.graph;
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
                <button type="button" class="hdr-btn-txt anima-pool-custom-button" hidden disabled>Custom</button>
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
        <dialog class="anima-pool-editor" aria-labelledby="anima-pool-editor-title">
            <form>
                <h2 id="anima-pool-editor-title">Custom character</h2>
                <div class="anima-pool-editor-field">
                    <label for="anima-pool-custom-tags">Tags</label>
                    <textarea id="anima-pool-custom-tags" rows="5" required autofocus spellcheck="false"
                        aria-describedby="anima-pool-custom-tags-help"></textarea>
                    <small id="anima-pool-custom-tags-help">Separate tags with commas or new lines.</small>
                </div>
                <div class="anima-pool-editor-field">
                    <label for="anima-pool-custom-trigger">Trigger (optional)</label>
                    <input id="anima-pool-custom-trigger" type="text" spellcheck="false"
                        aria-describedby="anima-pool-custom-trigger-help">
                    <small id="anima-pool-custom-trigger-help">Leave blank to use the first tag.</small>
                </div>
                <p class="anima-pool-editor-error" role="alert" hidden></p>
                <div class="anima-pool-editor-actions">
                    <button type="button" class="hdr-btn-txt">Cancel</button>
                    <button type="submit" class="hdr-btn-txt anima-pool-editor-save">Save</button>
                </div>
            </form>
        </dialog>
    `;

    let view = initialView;
    let page;
    let initialScroll;
    let searchTimer;
    let characters;
    let byId;
    let savingCustom = false;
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
    const customButton = dialog.querySelector(".anima-pool-custom-button");
    const editor = dialog.querySelector(".anima-pool-editor");
    const customForm = editor.querySelector("form");
    const customTags = editor.querySelector("textarea");
    const customTrigger = editor.querySelector("input");
    const customError = editor.querySelector("[role=alert]");
    const cancelCustom = editor.querySelector("button[type=button]");
    const submitCustom = editor.querySelector("button[type=submit]");

    function isCurrentPicker() {
        return dialog.open && node.graph === graph
            && (!graph?.getNodeById || graph.getNodeById(node.id) === node);
    }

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
        customButton.hidden = view !== "pool";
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

    function render(scrollTop = searchTimer === undefined ? body.scrollTop : 0, revealId) {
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
        let matches = query ? items.filter((item) => searchText(
            `${item.name || ""} ${item.tag || ""} ${item.trigger || ""} ${item.copyright_name || ""} ${item.source === "pool-custom" ? "custom" : ""}`,
        ).includes(query)) : items;
        if (revealId && query && !matches.some((item) => item.id === revealId)) {
            search.value = "";
            matches = items;
        }
        const list = buildStyleList(matches, { sort: sort.value });
        if (revealId) {
            const index = list.findIndex((item) => item.id === revealId);
            if (index >= 0) page = Math.floor(index / PAGE_SIZE);
        }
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
            empty.textContent = inPool && !ids.size
                ? "Use Add Pool in Character or create one with Custom." : "No characters found.";
            body.replaceChildren(empty);
            return;
        }

        const grid = document.createElement("div");
        grid.className = "anima-chunk";
        let cardToReveal;
        for (const item of list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
            const added = ids.has(item.id);
            const card = createStyleCard({
                artist: item,
                imageUrl: item.source === "pool-custom" ? "" : thumbUrl(item),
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
            if (item.id === revealId) cardToReveal = card;
        }
        body.replaceChildren(grid);
        body.scrollTop = scrollTop;
        cardToReveal?.scrollIntoView({ block: "nearest" });
    }

    function goToPage(index) {
        if (!Number.isInteger(index) || page === index) return;
        page = index;
        render(0);
    }

    function closeDialog() {
        rememberView();
        if (editor.open) editor.close();
        dialog.close();
    }

    customButton.addEventListener("click", () => {
        customForm.reset();
        customError.hidden = true;
        editor.showModal();
    });
    cancelCustom.addEventListener("click", () => editor.close());
    editor.addEventListener("cancel", (event) => {
        if (savingCustom) event.preventDefault();
    });
    customForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (savingCustom) return;
        savingCustom = cancelCustom.disabled = submitCustom.disabled = true;
        submitCustom.textContent = "Saving…";
        customError.hidden = true;
        try {
            const item = await saveCustomCharacter(customTrigger.value, customTags.value);
            if (!isCurrentPicker()) return;
            byId.set(item.id, item);
            characters.push(item);
            ids.add(item.id);
            savePoolIds(node, widget, [...ids]);
            editor.close();
            render(0, item.id);
        } catch (error) {
            customError.textContent = error.message;
            customError.hidden = false;
        } finally {
            savingCustom = cancelCustom.disabled = submitCustom.disabled = false;
            submitCustom.textContent = "Save";
        }
    });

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
        if (event.target !== dialog) return;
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
        const [items, customItems] = await Promise.all([Data.animadex("character"), loadCustomCharacters()]);
        if (!isCurrentPicker()) return;
        byId = new Map([...items, ...customItems]
            .filter((item) => typeof item.id === "string" && item.id)
            .map((item) => [item.id, item]));
        characters = [...byId.values()];
        customButton.disabled = false;
        render(initialScroll);
    } catch (error) {
        if (!dialog.open) return;
        closeDialog();
        throw error;
    }
}

app.registerExtension({
    name: "AnimaRaffle.CharacterPool",
    beforeConfigureGraph() {
        closeOpenDialog?.();
    },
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
