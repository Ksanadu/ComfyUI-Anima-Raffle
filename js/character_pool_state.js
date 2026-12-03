const IDS_PROPERTY = "anima_character_pool_ids";
const poolByNode = new WeakMap();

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

function poolWidgetIndex(node, widget) {
    return node.widgets.filter((candidate) => candidate.serialize !== false)
        .findIndex((candidate) => candidate.name === widget.name);
}

export function getPoolIds(node) {
    return [...(poolByNode.get(node) ?? [])];
}

function setPoolIds(node, widget, ids) {
    poolByNode.set(node, ids);
    node.setProperty(IDS_PROPERTY, [...ids]);
    widget.value = JSON.stringify(ids);
}

export function bindPoolIds(node, widget) {
    // Button values may be reset by the frontend. Queue the node's own selection.
    widget.serializeValue = () => JSON.stringify(getPoolIds(node));
    const onConfigure = node.onConfigure;
    node.onConfigure = function (info, ...args) {
        const saved = info?.properties?.[IDS_PROPERTY];
        const legacy = info?.widgets_values_named?.[widget.name]
            ?? info?.widgets_values?.[poolWidgetIndex(this, widget)];
        const ids = parsePoolIds(saved ?? legacy);
        const result = onConfigure?.call(this, info, ...args);
        setPoolIds(this, widget, ids);
        return result;
    };

    const onSerialize = node.onSerialize;
    node.onSerialize = function (data) {
        onSerialize?.call(this, data);
        const ids = getPoolIds(this);
        const value = JSON.stringify(ids);
        data.properties ??= {};
        data.properties[IDS_PROPERTY] = ids;
        if (data.widgets_values_named) data.widgets_values_named[widget.name] = value;
        const index = poolWidgetIndex(this, widget);
        if (data.widgets_values && index >= 0 && index < data.widgets_values.length) {
            data.widgets_values[index] = value;
        }
    };
}

export function savePoolIds(node, widget, ids) {
    const graph = node.graph;
    graph?.beforeChange?.();
    const oldValue = JSON.stringify(getPoolIds(node));
    setPoolIds(node, widget, parsePoolIds(ids));
    node.onWidgetChanged?.(widget.name, widget.value, oldValue, widget);
    graph?.afterChange?.();
    node.setDirtyCanvas?.(true, true);
}
