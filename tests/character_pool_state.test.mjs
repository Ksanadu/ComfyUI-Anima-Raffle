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
    assert.deepEqual(getPoolIds(node), ["reimu", "miku"]);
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
    assert.deepEqual(getPoolIds(node), []);
    assert.equal(widget.value, "[]");
    assert.equal(widget.serializeValue(), "[]");
});

test("reconfiguring a reused node queues the new workflow's list and clears an unsaved empty list", () => {
    const { node, widget } = fixture();
    savePoolIds(node, widget, ["from-a"]);
    node.onConfigure({
        properties: { [IDS_PROPERTY]: ["from-b"] },
        widgets_values_named: { pool_ids: '["from-a"]' },
    });
    assert.deepEqual(getPoolIds(node), ["from-b"]);
    assert.deepEqual(node.properties[IDS_PROPERTY], ["from-b"]);
    assert.equal(widget.serializeValue(), '["from-b"]');
    node.onConfigure({ properties: {}, widgets_values: [null] });
    assert.deepEqual(node.properties[IDS_PROPERTY], []);
    assert.equal(widget.serializeValue(), "[]");
});

test("copied workflows with the same node and graph IDs keep independent selections", () => {
    const a = fixture();
    const b = fixture();
    a.node.id = b.node.id = 3;
    a.node.graph.id = b.node.graph.id = "copied-workflow";
    a.node.onConfigure({ properties: { [IDS_PROPERTY]: ["a"] } });
    b.node.onConfigure({ properties: { [IDS_PROPERTY]: ["b"] } });
    a.widget.value = b.widget.value;
    a.node.properties[IDS_PROPERTY] = b.node.properties[IDS_PROPERTY];
    assert.deepEqual(getPoolIds(a.node), ["a"]);
    assert.equal(a.widget.serializeValue(), '["a"]');
    savePoolIds(b.node, b.widget, ["b", "another-b"]);
    assert.equal(a.widget.serializeValue(), '["a"]');
    assert.equal(b.widget.serializeValue(), '["b","another-b"]');
});

test("saving reconciles node properties and both widget formats after the native button changes", () => {
    const { node, widget } = fixture();
    node.widgets.unshift({ name: "temporary", serialize: false });
    node.widgets.push({ name: "character_count", value: 2 });
    node.onConfigure({ widgets_values: ['["my-role"]', 2] });
    widget.value = null;
    const data = {
        properties: { [IDS_PROPERTY]: ["other-role"], unrelated: 4 },
        widgets_values: [null, 2],
        widgets_values_named: { character_count: 2 },
    };
    node.onSerialize(data);
    assert.deepEqual(data, {
        properties: { [IDS_PROPERTY]: ["my-role"], unrelated: 4 },
        widgets_values: ['["my-role"]', 2],
        widgets_values_named: { pool_ids: '["my-role"]', character_count: 2 },
    });
});
