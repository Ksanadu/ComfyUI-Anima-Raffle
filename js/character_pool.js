import { app } from "../../scripts/app.js";
import { createStyleCard } from "./browser_cards.js";
import { buildStyleList } from "./browser_renderers.js";
import { Data } from "./data.js";
import { injectCSS } from "./styles.js";
import { bindRemoteImagesToggle, thumbUrl } from "./utils.js";

const PAGE_SIZE = 60;
let openDialog;

function readPoolIds(value) {
    try {
        const ids = JSON.parse(value);
        if (Array.isArray(ids)) {
            return [...new Set(ids.filter((id) => typeof id === "string" && id))];
        }
    } catch { }
    return [];
}

function searchText(value) {
    return String(value || "").replace(/_/g, " ").replace(/\\([()])/g, "$1").toLowerCase().trim();
}

async function showCharacterPool(node, widget) {
    openDialog?.close();
    injectCSS();
    const ids = new Set(readPoolIds(widget.value));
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
                    <button type="button" class="hdr-btn-txt" data-page="next" disabled>Next</button>
                </div>
            </div>
        </div>
    `;

    let view = "character";
    let page = 0;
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

    function save() {
        const graph = node.graph;
        graph?.beforeChange?.();
        const oldValue = widget.value;
        const value = JSON.stringify([...ids]);
        widget.value = value;
        node.onWidgetChanged?.(widget.name, value, oldValue, widget);
        graph?.afterChange?.();
        node.setDirtyCanvas?.(true, true);
    }

    function render() {
        if (!characters || !dialog.open) return;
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
        const status = `${list.length.toLocaleString()} characters · Page ${page + 1} of ${pages}`;
        count.textContent = `${status} · ${ids.size} in pool`;
        body.replaceChildren();
        body.scrollTop = 0;
        if (!list.length) {
            const empty = document.createElement("div");
            empty.className = "anima-empty";
            empty.textContent = inPool && !ids.size ? "Open Character and use Add Pool to choose characters." : "No characters found.";
            body.appendChild(empty);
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
                            save();
                            render();
                        } else if (!ids.has(item.id)) {
                            ids.add(item.id);
                            save();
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
        body.appendChild(grid);
    }

    tabs.forEach((tab) => tab.addEventListener("click", () => {
        view = tab.dataset.view;
        page = 0;
        search.value = "";
        for (const button of tabs) {
            const active = button === tab;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        }
        render();
    }));
    search.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            page = 0;
            render();
        }, 120);
    });
    sort.addEventListener("change", () => {
        page = 0;
        render();
    });
    previous.addEventListener("click", () => { --page; render(); });
    next.addEventListener("click", () => { ++page; render(); });
    bindRemoteImagesToggle(dialog.querySelector("input[type=checkbox]"), render);
    dialog.querySelector(".hdr-close").addEventListener("click", () => dialog.close());
    dialog.querySelector(".backdrop").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
        clearTimeout(searchTimer);
        dialog.remove();
        if (openDialog === dialog) openDialog = null;
    }, { once: true });

    openDialog = dialog;
    document.body.appendChild(dialog);
    dialog.showModal();

    byId = new Map((await Data.animadex("character"))
        .filter((item) => typeof item.id === "string" && item.id)
        .map((item) => [item.id, item]));
    characters = [...byId.values()];
    render();
}

app.registerExtension({
    name: "AnimaRaffle.CharacterPool",
    getCustomWidgets() {
        return {
            ANIMA_CHARACTER_POOL(node, inputName) {
                const widget = node.addWidget("button", inputName, "[]", () => {
                    showCharacterPool(node, widget).catch((error) => {
                        console.error("[Character Pool] Could not load characters", error);
                        openDialog?.close();
                        app.ui.dialog.show("Could not open Character Pool. Check the local character index.");
                    });
                }, { socketless: true });
                widget.label = "Character Pool";
                return { widget };
            },
        };
    },
});
