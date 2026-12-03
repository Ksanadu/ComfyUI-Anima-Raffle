import assert from "node:assert/strict";
import { test } from "node:test";
import { bindPoolIds, getPoolIds, savePoolIds } from "../js/character_pool_state.js";

const IDS_PROPERTY = "anima_character_pool_ids";

function fixture() {
    const widget = { name: "pool_ids", value: "[]" };
    const changes = [];
    const node = {
        widgets: [widget],
        properties: {},
        graph: {
            beforeChange() { changes.push("before"); },
            afterChange() { changes.push("after"); },
        },
        onConfigure() { changes.push("configure"); },
        setProperty(name, value) { this.properties[name] = value; },
        onWidgetChanged() { changes.push("widget"); },
        setDirtyCanvas() {},
    };
    bindPoolIds(node, widget);
    return { node, widget, changes };
}

test("reopening and submitting a pool use the saved selection after the button value changes", () => {
    const { node, widget, changes } = fixture();
    savePoolIds(node, widget, ["reimu", "miku"]);
    assert.deepEqual(changes, ["before", "widget", "after"]);
    assert.equal(widget.value, '["reimu","miku"]');
    widget.value = false;
    assert.deepEqual(getPoolIds(node, widget), ["reimu", "miku"]);
    assert.equal(widget.serializeValue(), '["reimu","miku"]');
    savePoolIds(node, widget, []);
    assert.deepEqual(node.properties[IDS_PROPERTY], []);
    assert.equal(widget.serializeValue(), "[]");
});

test("old workflows restore named and positional pools even when the button value was reset", () => {
    for (const snapshot of [
        { widgets_values: ['["reimu","reimu","miku"]'] },
        { widgets_values_named: { pool_ids: '["reimu","miku"]' }, widgets_values: ["[]"] },
    ]) {
        const { node, widget, changes } = fixture();
        widget.value = false;
        node.onConfigure(snapshot);
        assert.deepEqual(changes, ["configure"]);
        assert.deepEqual(node.properties[IDS_PROPERTY], ["reimu", "miku"]);
        assert.equal(widget.value, '["reimu","miku"]');
    }
});

test("a saved empty pool stays empty even if the button slot still contains old characters", () => {
    const { node, widget } = fixture();
    node.properties[IDS_PROPERTY] = [];
    node.onConfigure({
        properties: { [IDS_PROPERTY]: [] },
        widgets_values: ['["reimu"]'],
    });
    assert.deepEqual(getPoolIds(node, widget), []);
    assert.equal(widget.value, "[]");
    assert.equal(widget.serializeValue(), "[]");
});
