import { bindRemoteImagesToggle } from "./utils.js";

export function attachBrowserEvents({
    el,
    api,
    localHeaders,
    ensureLocalToken,
    getCategory,
    render,
    close,
    dataReset,
    setFilter,
    setSort,
    setCharacterSex,
    setCategory,
    setCategoryTabs,
    setObserver,
    openSwipeFromHighlighted,
}) {
    bindRemoteImagesToggle(el.querySelector("#anima-online-toggle"), render);

    const updateStylesUrl = () => {
        const category = getCategory();
        if (category === "animadex-styles") return "/anima/update?animadex=1&animadex_modes=artists";
        if (category === "animadex-characters") return "/anima/update?animadex=1&animadex_modes=characters";
        return "/anima/update";
    };

    const ensureHeadersReady = async () => {
        if (!await ensureLocalToken()) throw new Error("Could not obtain the local request token.");
        return localHeaders();
    };

    const dlBtn = el.querySelector("#anima-dl-images");
    dlBtn.addEventListener("click", async () => {
        if (dlBtn.classList.contains("disabled")) return;
        const ok = confirm(
            "This will download preview images for up to 20,000 styles.\n\n"
            + "It can take a long time and may use hundreds of MB.\n\n"
            + "Continue?"
        );
        if (!ok) return;

        try {
            const r = await api.fetchApi("/anima/download_images", { method: "POST", headers: await ensureHeadersReady() });
            const res = await r.json();
            if (res.success) {
                const pollDownload = async () => {
                    dlBtn.classList.add("disabled");
                    const statusResponse = await api.fetchApi("/anima/download_status");
                    const s = await statusResponse.json();
                    if (s.active) {
                        dlBtn.textContent = `Downloading ${s.done}/${s.total}...`;
                        setTimeout(pollDownload, 1000);
                    } else {
                        dlBtn.textContent = "Download Complete!";
                        dlBtn.classList.remove("disabled");
                        setTimeout(() => { dlBtn.textContent = "Download Previews"; }, 3000);
                        dataReset();
                        render();
                    }
                };
                pollDownload();
            } else {
                alert("Download already in progress or failed to start.");
            }
        } catch { }
    });

    el.querySelector(".backdrop").addEventListener("click", close);
    el.querySelector(".hdr-close").addEventListener("click", close);
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !el.classList.contains("hidden")) close();
    });

    el.querySelector("#anima-refresh").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        const oldHtml = btn.innerHTML;
        btn.innerHTML = `<div class="anima-spinner" style="width:14px;height:14px;border-width:2px"></div>`;
        btn.style.pointerEvents = "none";
        try {
            const resp = await api.fetchApi(updateStylesUrl(), { method: "POST", headers: await ensureHeadersReady() });
            const res = await resp.json();
            if (res.success) {
                dataReset();
                await render();
            }
        } catch { }
        btn.innerHTML = oldHtml;
        btn.style.pointerEvents = "auto";
    });

    let searchTo;
    el.querySelector(".cycle-search input").addEventListener("input", (e) => {
        clearTimeout(searchTo);
        searchTo = setTimeout(() => {
            setFilter(e.target.value.replace(/^@/, ""));
            render();
        }, 150);
    });

    const updateBtn = el.querySelector("#anima-update-styles");
    updateBtn.addEventListener("click", async () => {
        if (updateBtn.classList.contains("disabled")) return;
        const category = getCategory?.();
        const indexingAnimadex = category === "animadex-styles" || category === "animadex-characters";
        updateBtn.innerHTML = indexingAnimadex ? "Indexing..." : "Updating...";
        updateBtn.classList.add("disabled");
        try {
            const resp = await api.fetchApi(updateStylesUrl(), { method: "POST", headers: await ensureHeadersReady() });
            const res = await resp.json();
            if (res.success) {
                dataReset();
                render();
                updateBtn.innerHTML = "Success!";
            } else {
                updateBtn.innerHTML = "Failed!";
            }
        } catch {
            updateBtn.innerHTML = "Error!";
        }
        setTimeout(() => {
            updateBtn.innerHTML = "Update Styles";
            updateBtn.classList.remove("disabled");
        }, 2000);
    });

    el.querySelector("#anima-browser-sort-select").addEventListener("change", (e) => {
        setSort(e.target.value);
        render();
    });

    el.querySelector("#anima-browser-sex-select").addEventListener("change", (e) => {
        setCharacterSex(e.target.value);
        render();
    });

    const swipeBtn = el.querySelector("#anima-swipe-btn");
    swipeBtn?.addEventListener("click", async () => {
        await openSwipeFromHighlighted();
    });

    el.querySelector("#anima-cat-animadex-styles").addEventListener("click", () => {
        setCategory("animadex-styles");
        setCategoryTabs();
        render();
    });

    el.querySelector("#anima-cat-animadex-characters").addEventListener("click", () => {
        setCategory("animadex-characters");
        setCategoryTabs();
        render();
    });

    el.querySelector("#anima-cat-favorites").addEventListener("click", async () => {
        setCategory("favorites");
        setCategoryTabs();
        await render();
    });

    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) entry.target._mount?.();
            else entry.target._unmount?.();
        });
    }, { root: el.querySelector(".body"), rootMargin: "400px" });
    setObserver(observer);

    setCategoryTabs();
}
