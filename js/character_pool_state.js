const IDS_PROPERTY = "anima_character_pool_ids";

function parsePoolIds(value) {
    if (typeof value === "string") {
        try {
            value = JSON.parse(value);
        } catch {
            return [];
        }
    }
    return Array.isArray(value)
        ? [...new Set(value.filter((id) => typeof id === "string" && id))]
        : [];
}

export function getPoolIds(node, widget) {
    return parsePoolIds(node.properties?.[IDS_PROPERTY] ?? widget.value);
}

export function bindPoolIds(node, widget) {
    // The node owns the selection. The widget still supplies the existing backend input.
    widget.serializeValue = () => JSON.stringify(getPoolIds(node, widget));
    const onConfigure = node.onConfigure;
    node.onConfigure = function (info) {
        onConfigure?.call(this, info);
        const saved = info?.properties?.[IDS_PROPERTY];
        const legacy = info?.widgets_values_named?.[widget.name]
            ?? info?.widgets_values?.[this.widgets.indexOf(widget)];
        const ids = parsePoolIds(saved ?? legacy);
        if (saved == null && (ids.length || this.properties?.[IDS_PROPERTY])) {
            this.setProperty(IDS_PROPERTY, ids);
        }
        widget.value = JSON.stringify(ids);
    };
}

export function savePoolIds(node, widget, ids) {
    const graph = node.graph;
    graph?.beforeChange?.();
    const oldValue = widget.value;
    const value = JSON.stringify(ids);
    node.setProperty(IDS_PROPERTY, ids);
    widget.value = value;
    node.onWidgetChanged?.(widget.name, value, oldValue, widget);
    graph?.afterChange?.();
    node.setDirtyCanvas?.(true, true);
}
