/*
 AI Production Prep — v0.2
 Adobe Illustrator ExtendScript (.jsx)

 v0.2:
 - Removes a layer/sub-layer only if none of its artwork intersects ANY artboard.
 - Preserves the whole layer if even one item intersects an artboard.
 - Combines unlock + hidden-object cleanup into one reverse page-item pass.
 - Uses a single artboard snapshot and a single flattened item scan for layer bounds.
 - Attempts bulk text-frame selection, with a compatibility fallback.
 - Logs timings per stage so actual bottlenecks can be measured.

 Test on a duplicate first. The source file on disk is not overwritten.
*/

#target illustrator

(function () {
    if (!app.documents.length) { alert("AI Production Prep: No document is open."); return; }

    var doc = app.activeDocument, sourceFile;
    try { sourceFile = doc.fullName; } catch (e) { sourceFile = null; }
    if (!sourceFile || !sourceFile.exists) {
        alert("Please save the Illustrator document once before running AI Production Prep.");
        return;
    }

    var report = [], timings = {}, runStart = new Date().getTime();
    var counts = {
        unlockedLayers: 0, unlockedItems: 0, removedHiddenLayers: 0,
        removedHiddenItems: 0, removedOutsideLayers: 0,
        textBeforeExpand: 0, textBeforeOutline: 0, unusedSwatchesRemoved: 0
    };
    function log(s) { report.push(s); }
    function tick() { return new Date().getTime(); }
    function timeDone(name, start) {
        timings[name] = new Date().getTime() - start;
        log(name + " time: " + (timings[name] / 1000).toFixed(2) + " sec");
    }
    function safeName(o) { try { return o.name; } catch (e) { return "[unnamed]"; } }

    function unlockLayerTree(layer) {
        try { if (layer.locked) { layer.locked = false; counts.unlockedLayers++; } } catch (e) {}
        for (var i = layer.layers.length - 1; i >= 0; i--) unlockLayerTree(layer.layers[i]);
    }

    function removeHiddenLayers(container) {
        for (var i = container.layers.length - 1; i >= 0; i--) {
            var layer = container.layers[i], visible = true;
            try { visible = layer.visible; } catch (e) {}
            if (!visible) {
                try { layer.remove(); counts.removedHiddenLayers++; }
                catch (err) { log("WARNING: Could not remove hidden layer '" + safeName(layer) + "': " + err); }
            } else removeHiddenLayers(layer);
        }
    }

    function unlockAndRemoveHiddenItems() {
        for (var i = doc.pageItems.length - 1; i >= 0; i--) {
            var item;
            try { item = doc.pageItems[i]; } catch (e0) { continue; }
            try { if (item.locked) { item.locked = false; counts.unlockedItems++; } } catch (e1) {}
            var hidden = false;
            try { hidden = item.hidden; } catch (e2) {}
            if (hidden) {
                try { item.remove(); counts.removedHiddenItems++; } catch (e3) {}
            }
        }
    }

    function getArtboardRects() {
        var a = [];
        for (var i = 0; i < doc.artboards.length; i++) {
            try {
                var r = doc.artboards[i].artboardRect;
                a.push([Number(r[0]), Number(r[1]), Number(r[2]), Number(r[3])]);
            } catch (e) {}
        }
        return a;
    }

    function intersectsAnyArtboard(b, rects) {
        if (!b || !rects.length) return true; // fail-safe: preserve uncertain artwork
        var l = Number(b[0]), t = Number(b[1]), r = Number(b[2]), bt = Number(b[3]);
        if (isNaN(l) || isNaN(t) || isNaN(r) || isNaN(bt)) return true;
        for (var i = 0; i < rects.length; i++) {
            var a = rects[i];
            // Edge-touching counts as intersection, so edge objects are preserved.
            if (r >= a[0] && l <= a[2] && t >= a[3] && bt <= a[1]) return true;
        }
        return false;
    }

    function findRecord(records, layer) {
        for (var i = 0; i < records.length; i++) if (records[i].layer == layer) return records[i];
        var rec = { layer: layer, hasArtwork: false, intersects: false };
        records.push(rec);
        return rec;
    }

    function recordFor(records, layer) {
        for (var i = 0; i < records.length; i++) if (records[i].layer == layer) return records[i];
        return null;
    }

    function removeEntirelyOffArtboardLayers() {
        var rects = getArtboardRects();
        if (!rects.length) { log("Off-artboard cleanup skipped: no artboard rectangles could be read."); return; }

        var records = [];
        // doc.pageItems is flattened; walk once and mark the containing layer and its ancestors.
        // Group bounds are skipped because they can span empty gaps; child artwork is checked instead.
        for (var i = 0; i < doc.pageItems.length; i++) {
            var item;
            try { item = doc.pageItems[i]; } catch (e0) { continue; }
            try { if (item.typename == "GroupItem") continue; } catch (e1) {}

            var b = null;
            try { b = item.visibleBounds; } catch (e2) {
                try { b = item.geometricBounds; } catch (e3) {}
            }
            var hit = intersectsAnyArtboard(b, rects), p = null;
            try { p = item.parent; } catch (e4) {}
            while (p) {
                var type = "";
                try { type = p.typename; } catch (e5) { break; }
                if (type == "Layer") {
                    var rec = findRecord(records, p);
                    rec.hasArtwork = true;
                    if (hit) rec.intersects = true;
                }
                if (type == "Document") break;
                try { p = p.parent; } catch (e6) { break; }
            }
        }

        function prune(container) {
            for (var j = container.layers.length - 1; j >= 0; j--) {
                var layer = container.layers[j], rec = recordFor(records, layer);
                if (rec && rec.hasArtwork && !rec.intersects) {
                    var name = safeName(layer);
                    try { layer.remove(); counts.removedOutsideLayers++; }
                    catch (err) { log("WARNING: Could not remove off-artboard layer '" + name + "': " + err); }
                } else prune(layer);
            }
        }
        prune(doc);
        log("Artboards checked: " + rects.length + "; entirely off-artboard layers removed: " + counts.removedOutsideLayers + ".");
    }

    function selectAllTextFrames() {
        var frames = [];
        for (var i = 0; i < doc.textFrames.length; i++) {
            try { frames.push(doc.textFrames[i]); } catch (e) {}
        }
        doc.selection = null;
        if (!frames.length) return 0;
        try {
            doc.selection = frames;
            if (doc.selection && doc.selection.length) return doc.selection.length;
        } catch (bulkError) {}
        doc.selection = null;
        var selected = 0;
        for (var j = 0; j < frames.length; j++) {
            try { frames[j].selected = true; selected++; } catch (e2) {}
        }
        return selected;
    }

    function expandAppearance() {
        if (!doc.selection || !doc.selection.length) return;
        try { app.executeMenuCommand("expandStyle"); }
        catch (e) { log("WARNING: Expand Appearance failed: " + e); }
    }
    function createOutlines() {
        if (!doc.selection || !doc.selection.length) return;
        try { app.executeMenuCommand("outline"); }
        catch (e) { log("WARNING: Create Outlines failed: " + e); }
    }

    function deleteUnusedSwatches() {
        var before = 0;
        try { before = doc.swatches.length; } catch (e) {}
        try {
            doc.selection = null;
            app.executeMenuCommand("selectallunused");
            app.executeMenuCommand("deleteSwatch");
            var after = 0;
            try { after = doc.swatches.length; } catch (e2) {}
            counts.unusedSwatchesRemoved = Math.max(0, before - after);
            log("Unused swatches removed (reported count): " + counts.unusedSwatchesRemoved + ".");
        } catch (e3) { log("WARNING: Unused-swatch cleanup unavailable: " + e3); }
    }

    function getColorMode() {
        try {
            if (doc.documentColorSpace == DocumentColorSpace.CMYK) return "CMYK";
            if (doc.documentColorSpace == DocumentColorSpace.RGB) return "RGB";
        } catch (e) {}
        return "Unknown / unavailable";
    }
    function checkLinks() {
        var total = 0, missing = 0, embedded = 0, existing = 0;
        for (var i = 0; i < doc.placedItems.length; i++) {
            var p = doc.placedItems[i]; total++;
            var emb = false;
            try { emb = p.embedded; } catch (e) {}
            if (emb) embedded++;
            else {
                try { if (p.file && p.file.exists) existing++; else missing++; }
                catch (e2) { missing++; }
            }
        }
        log("Placed images: " + total + " total; " + embedded + " embedded; " + existing + " linked files found; " + missing + " missing/unresolved.");
    }
    function checkBleed() {
        var keys = ["bleedTop", "bleedBottom", "bleedLeft", "bleedRight"], vals = [], found = false;
        for (var i = 0; i < keys.length; i++) {
            try { if (typeof doc[keys[i]] != "undefined") { vals.push(keys[i] + "=" + doc[keys[i]]); found = true; } } catch (e) {}
        }
        log(found ? "Bleed values (points): " + vals.join(", ") + "." :
            "Bleed values unavailable through this Illustrator scripting DOM; verify in File > Document Setup.");
    }
    function checkOverprintAndTransparency() {
        var overprint = 0, transparency = 0;
        for (var i = 0; i < doc.pageItems.length; i++) {
            var it = doc.pageItems[i];
            try { if (it.overprintFill || it.overprintStroke) overprint++; } catch (e) {}
            try { if (it.opacity < 100 || it.blendingMode != BlendModes.NORMAL) transparency++; } catch (e2) {}
        }
        log("Objects with overprint: " + overprint + ".");
        log("Objects with opacity/blending settings: " + transparency + ".");
    }
    function checkSpotColors() {
        var names = [];
        try {
            for (var i = 0; i < doc.spots.length; i++)
                if (doc.spots[i].colorType == ColorModel.SPOT) names.push(doc.spots[i].name);
        } catch (e) {}
        log("Spot colors: " + (names.length ? names.join(", ") : "None detected") + ".");
    }
    function writeReport(outFile) {
        var f = new File(outFile.fsName.replace(/\.ai$/i, "") + "_Preflight.txt");
        if (!f.open("w")) return;
        f.encoding = "UTF-8";
        f.writeln("AI Production Prep v0.2 — Preflight Report");
        f.writeln("Document: " + outFile.name);
        f.writeln("Date: " + (new Date()).toString());
        f.writeln("----------------------------------------");
        for (var i = 0; i < report.length; i++) f.writeln(report[i]);
        f.writeln("Total processing time: " + ((new Date().getTime() - runStart) / 1000).toFixed(2) + " sec");
        f.close();
    }

    if (!confirm(
        "AI Production Prep v0.2 will modify the open document, then save an _Outline copy.\n\n" +
        "It removes hidden layers/objects and layers whose artwork is entirely outside every artboard.\n" +
        "A layer is preserved if even one item intersects an artboard.\n\nContinue?"
    )) return;

    var oldLevel = app.userInteractionLevel;
    try {
        app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
        log("Source file: " + sourceFile.fsName);

        var t = tick();
        for (var i = doc.layers.length - 1; i >= 0; i--) unlockLayerTree(doc.layers[i]);
        removeHiddenLayers(doc);
        unlockAndRemoveHiddenItems();
        timeDone("Unlock + hidden cleanup", t);
        log("Unlocked layers: " + counts.unlockedLayers + "; unlocked objects: " + counts.unlockedItems + ".");
        log("Removed hidden layers: " + counts.removedHiddenLayers + "; hidden objects: " + counts.removedHiddenItems + ".");

        t = tick(); removeEntirelyOffArtboardLayers(); timeDone("Off-artboard cleanup", t);

        t = tick();
        counts.textBeforeExpand = selectAllTextFrames();
        log("Text frames selected for Expand Appearance: " + counts.textBeforeExpand + ".");
        expandAppearance();
        timeDone("Expand Appearance", t);

        t = tick();
        counts.textBeforeOutline = selectAllTextFrames();
        log("Text frames remaining before Create Outlines: " + counts.textBeforeOutline + ".");
        createOutlines();
        try { doc.selection = null; } catch (e) {}
        timeDone("Create Outlines", t);

        t = tick(); deleteUnusedSwatches(); timeDone("Unused swatch cleanup", t);

        t = tick();
        log("Document color mode: " + getColorMode() + ".");
        checkLinks(); checkBleed(); checkOverprintAndTransparency(); checkSpotColors();
        timeDone("Preflight checks", t);

        var outName = sourceFile.name.replace(/\.ai$/i, "") + "_Outline.ai";
        var outFile = new File(sourceFile.parent.fsName + "/" + outName);
        if (outFile.exists && !confirm(outName + " already exists.\n\nOverwrite it?")) {
            alert("Processing completed, but the copy was not saved.");
            return;
        }

        var opts = new IllustratorSaveOptions();
        opts.compatibility = Compatibility.ILLUSTRATOR17;
        opts.pdfCompatible = true;
        opts.embedLinkedFiles = false;
        opts.embedICCProfile = true;
        doc.saveAs(outFile, opts);
        writeReport(outFile);
        alert("AI Production Prep v0.2 finished.\n\nSaved copy:\n" + outFile.fsName +
              "\n\nA _Preflight.txt report was also created beside it.\nReview the report and inspect the artwork before printing.");
    } catch (err) {
        alert("AI Production Prep stopped:\n" + err +
              "\n\nThe original file on disk has not been overwritten. Check the current document before continuing.");
    } finally {
        try { app.userInteractionLevel = oldLevel; } catch (restoreError) {}
    }
})();