export function getBrowserTemplate(siteBase) {
    return `
            <div class="backdrop"></div>
            <div class="window">
                <div class="hdr">
                    <span class="hdr-title" style="margin-right:4px">Anima Style Explorer</span>
                    <div class="hdr-tabs">
                        <button class="hdr-btn-txt active" id="anima-cat-animadex-styles">Animadex Styles</button>
                        <button class="hdr-btn-txt" id="anima-cat-animadex-characters" style="opacity:0.5;">Characters</button>
                        <button class="hdr-btn-txt" id="anima-cat-favorites" style="opacity:0.5;">Favorites</button>
                    </div>
                    <select class="hdr-select" id="anima-browser-sort-select" aria-label="Sort" style="margin-left:8px">
                        <option value="works">Popularity</option>
                        <option value="uniqueness">Uniqueness</option>
                        <option value="name">A - Z</option>
                    </select>
                    <select class="hdr-select" id="anima-browser-sex-select" aria-label="Character Sex" title="Character Sex" style="margin-left:8px;display:none">
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="others">Others</option>
                    </select>
                    <div class="hdr-gap"></div>
                    <div class="hdr-data-btns">
                        <div class="hdr-toggle-wrap" title="Enable internet access for remote preview images, including Animadex Styles and Characters">
                            <span class="hdr-toggle-label">Remote Images</span>
                            <label class="hdr-switch">
                                <input type="checkbox" id="anima-online-toggle"/>
                                <span class="hdr-slider"></span>
                            </label>
                        </div>
                        <div class="hdr-settings-wrap" title="Tools">
                            <button class="hdr-btn" id="anima-settings-gear" aria-label="Tools">&#9881;</button>
                            <div class="hdr-settings-menu">
                                <button class="hdr-btn-txt hdr-settings-item" id="anima-update-styles">Update Styles</button>
                                <button class="hdr-btn-txt hdr-settings-item" id="anima-dl-images">Download Previews</button>
                            </div>
                        </div>
                        <button class="hdr-btn" id="anima-refresh" title="Refresh Styles">&#8635;</button>
                    </div>
                    <button class="hdr-close" title="Close" style="margin-left:8px">&#10005;</button>
                </div>
                <div class="cycle-bar">
                    <span class="cycle-label">Auto Cycle</span>
                    <button class="anima-play-btn" id="anima-cycle-btn">
                        <span class="btn-icon">&#9654;</span>
                        <span class="btn-lbl">Play</span>
                    </button>
                    <div class="cycle-settings-wrap">
                        <button class="cycle-settings-btn" id="anima-cycle-settings" title="Auto Cycle settings" aria-label="Auto Cycle settings">&#9881;</button>
                        <div class="cycle-settings-panel hidden" id="anima-cycle-settings-panel">
                            <div class="cycle-settings-head">
                                <div>
                                    <strong>Auto Cycle Settings</strong>
                                    <span>Choose what rotates when Play queues the next prompt.</span>
                                </div>
                                <button type="button" id="anima-cycle-settings-close" title="Close">&#10005;</button>
                            </div>
                            <div class="cycle-settings-grid">
                                <label class="cycle-control">
                                    <span>Rotate</span>
                                    <select id="anima-cycle-source">
                                        <option value="styles">Styles only</option>
                                        <option value="characters">Characters only</option>
                                        <option value="all">Styles + Characters</option>
                                    </select>
                                </label>
                                <label class="cycle-control">
                                    <span>Character Insert</span>
                                    <select id="anima-cycle-character-mode">
                                        <option value="trigger">Trigger</option>
                                        <option value="trigger-tags">Trigger + tags</option>
                                    </select>
                                </label>
                                <label class="cycle-control">
                                    <span>Character Sex</span>
                                    <select id="anima-cycle-character-sex">
                                        <option value="female">Female</option>
                                        <option value="male">Male</option>
                                        <option value="others">Others</option>
                                    </select>
                                </label>
                                <label class="cycle-control cycle-control-small">
                                    <span>Artists</span>
                                    <div class="cycle-stepper">
                                        <button type="button" data-step-target="anima-cycle-artists" data-step-delta="-1" aria-label="Decrease artists">-</button>
                                        <input id="anima-cycle-artists" type="number" min="1" max="6" step="1" value="1"/>
                                        <button type="button" data-step-target="anima-cycle-artists" data-step-delta="1" aria-label="Increase artists">+</button>
                                    </div>
                                    <small>How many @style tags per cycle.</small>
                                </label>
                                <label class="cycle-control cycle-control-small">
                                    <span>Characters</span>
                                    <div class="cycle-stepper">
                                        <button type="button" data-step-target="anima-cycle-characters" data-step-delta="-1" aria-label="Decrease characters">-</button>
                                        <input id="anima-cycle-characters" type="number" min="1" max="6" step="1" value="1"/>
                                        <button type="button" data-step-target="anima-cycle-characters" data-step-delta="1" aria-label="Increase characters">+</button>
                                    </div>
                                    <small>How many character groups per cycle.</small>
                                </label>
                                <label class="cycle-control">
                                    <span>Subject Tag</span>
                                    <select id="anima-cycle-subject">
                                        <option value="keep">Keep prompt</option>
                                        <option value="1girl">1girl</option>
                                        <option value="1boy">1boy</option>
                                        <option value="2girls">2girls</option>
                                        <option value="2boys">2boys</option>
                                        <option value="1girl, 1boy">1girl + 1boy</option>
                                    </select>
                                </label>
                                <label class="cycle-control cycle-control-small">
                                    <span>Images</span>
                                    <div class="cycle-stepper">
                                        <button type="button" data-step-target="anima-cycle-repeats" data-step-delta="-1" aria-label="Decrease images">-</button>
                                        <input id="anima-cycle-repeats" type="number" min="1" max="24" step="1" value="1"/>
                                        <button type="button" data-step-target="anima-cycle-repeats" data-step-delta="1" aria-label="Increase images">+</button>
                                    </div>
                                    <small>Queue count before picking new tags.</small>
                                </label>
                                <label class="cycle-control">
                                    <span>Random</span>
                                    <select id="anima-cycle-random">
                                        <option value="uniform">Uniform</option>
                                        <option value="weighted">By image count</option>
                                    </select>
                                </label>
                                <label class="cycle-check">
                                    <input id="anima-cycle-resume" type="checkbox"/>
                                    <span>Resume after stop</span>
                                </label>
                            </div>
                        </div>
                    </div>
                    <span class="anima-cycle-status" id="anima-cycle-status">stopped</span>
                    <button class="anima-swipe-btn" id="anima-swipe-btn" title="Swipe through styles one by one">Swipe Mode</button>
                    <div class="cycle-search">
                        <i>@</i>
                        <input type="text" placeholder="Search artists or characters..." autocomplete="off" spellcheck="false"/>
                    </div>
                    <div class="cycle-gap"></div>
                    <span class="cycle-hint">Automatically queues prompts to test styles in a continuous loop</span>
                </div>
                <div class="anima-prompt-panel">
                    <div class="anima-prompt-head">
                        <span>Prompt Preview</span>
                        <small id="anima-prompt-status">editable</small>
                    </div>
                    <textarea id="anima-prompt-editor" spellcheck="false" placeholder="Active prompt text will appear here..."></textarea>
                </div>
                <div class="body">
                    <div class="anima-grid" id="anima-grid">
                        <div class="anima-empty"><div class="anima-spinner"></div><span>Loading styles...</span></div>
                    </div>
                </div>
                <div class="ftr">
                    <span class="ftr-count" id="anima-count"></span>
                    <span class="ftr-count"> | </span>
                    <span class="ftr-count">Node created by <a href="https://github.com/fulletLab" target="_blank" style="color:#d0d0e0;text-decoration:none;font-weight:600">fulletLab</a></span>
                    <div class="ftr-gap"></div>
                    <a class="ftr-link" href="${siteBase}" target="_blank" rel="noopener">Anima assets -&gt;</a>
                    <a class="ftr-link" href="https://animadex.net/?mode=artists" target="_blank" rel="noopener">Animadex styles -&gt;</a>
                    <a class="ftr-link" href="https://animadex.net/?mode=characters" target="_blank" rel="noopener">Characters -&gt;</a>
                </div>
            </div>
    `;
}

