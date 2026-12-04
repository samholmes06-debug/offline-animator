// ExtendScript (ES3) that rebuilds the project in After Effects from OA_DATA.
export const AE_RUNTIME = String.raw`
(function () {
  var D = OA_DATA;
  var here = new File($.fileName).parent;
  function hex(c) {
    if (!c) return [1, 1, 1];
    var m = /^#?([0-9a-f]{6})/i.exec(c);
    if (m) { var n = parseInt(m[1], 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
    m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(c);
    if (m) return [m[1] / 255, m[2] / 255, m[3] / 255];
    return [1, 1, 1];
  }
  var footageCache = {};
  function importFootage(rel, sequence, folder) {
    if (footageCache[rel]) return footageCache[rel];
    var f = new File(here.fsName + '/' + rel);
    if (!f.exists) { alert('Missing file: ' + rel); return null; }
    var io = new ImportOptions(f);
    if (sequence) { io.sequence = true; io.forceAlphabetical = true; }
    var item = app.project.importFile(io);
    if (sequence) item.mainSource.conformFrameRate = D.fps;
    item.parentFolder = folder;
    footageCache[rel] = item;
    return item;
  }
  function clampInf(v) { return Math.max(0.1, Math.min(100, v)); }
  // Apply keys {t, v, e}. v may be a number or an array. e = cubic-bezier [x1,y1,x2,y2] for the segment that starts at this key, or null = hold.
  function setKeys(prop, keys) {
    if (!keys || !keys.length) return;
    var i, k;
    var pv = prop.value;
    if (pv instanceof Array) {
      for (i = 0; i < keys.length; i++) {
        var vv = keys[i].v instanceof Array ? keys[i].v.slice(0) : [keys[i].v];
        while (vv.length < pv.length) vv.push(pv.length === 3 && vv.length === 2 ? 100 : vv[vv.length - 1]);
        keys[i].v = vv;
      }
    }
    for (i = 0; i < keys.length; i++) prop.setValueAtTime(keys[i].t, keys[i].v);
    var dims = (keys[0].v instanceof Array) ? keys[0].v.length : 1;
    for (i = 0; i < keys.length; i++) {
      var idx = prop.nearestKeyIndex(keys[i].t);
      var inE = [], outE = [], d;
      var prev = i > 0 ? keys[i - 1] : null, next = i < keys.length - 1 ? keys[i + 1] : null;
      for (d = 0; d < dims; d++) {
        var inSpeed = 0, inInf = 33.33, outSpeed = 0, outInf = 33.33;
        if (prev && prev.e) {
          var T = keys[i].t - prev.t, dv = (dims > 1 ? keys[i].v[d] - prev.v[d] : keys[i].v - prev.v) / (T || 1);
          var x2 = prev.e[2], y2 = prev.e[3];
          inInf = clampInf((1 - x2) * 100);
          inSpeed = (1 - x2) > 0.001 ? ((1 - y2) / (1 - x2)) * dv : 0;
        }
        if (next && keys[i].e) {
          var T2 = next.t - keys[i].t, dv2 = (dims > 1 ? next.v[d] - keys[i].v[d] : next.v - keys[i].v) / (T2 || 1);
          var x1 = keys[i].e[0], y1 = keys[i].e[1];
          outInf = clampInf(x1 * 100);
          outSpeed = x1 > 0.001 ? (y1 / x1) * dv2 : 0;
        }
        inE.push(new KeyframeEase(inSpeed, inInf));
        outE.push(new KeyframeEase(outSpeed, outInf));
      }
      try {
        var inType = prev && !prev.e ? KeyframeInterpolationType.HOLD : KeyframeInterpolationType.BEZIER;
        var outType = keys[i].e ? KeyframeInterpolationType.BEZIER : KeyframeInterpolationType.HOLD;
        prop.setInterpolationTypeAtKey(idx, inType, outType);
        if (inType === KeyframeInterpolationType.BEZIER || outType === KeyframeInterpolationType.BEZIER) prop.setTemporalEaseAtKey(idx, inE, outE);
      } catch (err) { }
    }
  }
  function quote(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }

  function buildComp(C, folder) {
    var comp = app.project.items.addComp(C.name, D.width, D.height, 1, C.duration, D.fps);
    comp.parentFolder = folder;
    var made = {};
    var i, L, layer;
    for (i = 0; i < C.layers.length; i++) {
      L = C.layers[i];
      if (L.type === 'null') {
        layer = comp.layers.addNull(C.duration);
        layer.source.name = L.name;
      } else if (L.type === 'text') {
        layer = comp.layers.addText(L.text.str);
        var tp = layer.property('ADBE Text Properties').property('ADBE Text Document');
        var td = tp.value;
        try { td.resetCharStyle(); td.resetParagraphStyle(); } catch (e0) { }
        try { td.font = L.text.font; } catch (e1) { }
        td.fontSize = L.text.size;
        td.applyFill = true;
        td.fillColor = hex(L.text.color);
        td.applyStroke = false;
        td.tracking = L.text.tracking;
        try { td.autoLeading = false; td.leading = L.text.leading; } catch (e2) { }
        td.justification = L.text.justify === 'center' ? ParagraphJustification.CENTER_JUSTIFY : L.text.justify === 'right' ? ParagraphJustification.RIGHT_JUSTIFY : ParagraphJustification.LEFT_JUSTIFY;
        try {
          for (var h = 0; h < L.text.highlights.length; h++) {
            var r = td.characterRange(L.text.highlights[h][0], L.text.highlights[h][0] + L.text.highlights[h][1]);
            r.fillColor = hex(L.text.highlight);
          }
        } catch (e3) { }
        tp.setValue(td);
      } else {
        var item = importFootage(L.file, L.type === 'sequence', footFolder);
        if (!item) continue;
        layer = comp.layers.add(item);
        if (L.type === 'sequence') {
          layer.startTime = 0;
          layer.timeRemapEnabled = true;
          layer.property('ADBE Time Remapping').expression = 'Math.min(Math.max(time - ' + L.seqStart + ', 0), ' + (L.seqDur - 1 / D.fps) + ')';
        }
      }
      layer.name = L.name;
      made[L.name] = layer;
      L._layer = layer;
    }
    // Parenting first (no keys yet, so nothing jumps), then transforms and keys in parent space.
    for (i = 0; i < C.layers.length; i++) {
      L = C.layers[i];
      if (!L._layer) continue;
      if (L.parent && made[L.parent]) L._layer.setParentWithJump(made[L.parent]);
    }
    for (i = 0; i < C.layers.length; i++) {
      L = C.layers[i];
      layer = L._layer;
      if (!layer) continue;
      var tr = layer.property('ADBE Transform Group');
      tr.property('ADBE Anchor Point').setValue(L.anchorPt || [0, 0]);
      var pos = tr.property('ADBE Position');
      pos.dimensionsSeparated = true;
      var px = tr.property('ADBE Position_0'), py = tr.property('ADBE Position_1');
      px.setValue(L.pos[0]); py.setValue(L.pos[1]);
      setKeys(px, L.anim.x); setKeys(py, L.anim.y);
      var scv = L.scale.slice(0); if (tr.property('ADBE Scale').value.length === 3) scv.push(100);
      tr.property('ADBE Scale').setValue(scv);
      setKeys(tr.property('ADBE Scale'), L.anim.scale);
      tr.property('ADBE Rotate Z').setValue(L.rot || 0);
      setKeys(tr.property('ADBE Rotate Z'), L.anim.rot);
      if (L.type === 'null') {
        if (L.opacitySlider && (L.opacitySlider.keys || L.opacitySlider.v !== 100)) {
          var os = layer.property('ADBE Effect Parade').addProperty('ADBE Slider Control'); os.name = 'Opacity';
          os.property(1).setValue(L.opacitySlider.v); setKeys(os.property(1), L.opacitySlider.keys);
        }
        if (L.blurSlider && (L.blurSlider.keys || L.blurSlider.v > 0)) {
          var bs = layer.property('ADBE Effect Parade').addProperty('ADBE Slider Control'); bs.name = 'Blur';
          bs.property(1).setValue(L.blurSlider.v); setKeys(bs.property(1), L.blurSlider.keys);
        }
        layer.enabled = false; // nulls are invisible anyway; hide the guide box in renders
        continue;
      }
      var op = tr.property('ADBE Opacity');
      op.setValue(L.opacity);
      setKeys(op, L.anim.opacity);
      if (L.opacityFrom && L.opacityFrom.length) {
        var ex = 'var o = value;';
        for (var a = 0; a < L.opacityFrom.length; a++) ex += ' try { o *= thisComp.layer(' + quote(L.opacityFrom[a]) + ').effect("Opacity")("Slider") / 100; } catch (e) {}';
        op.expression = ex + ' o;';
      }
      if (L.anim.blur || L.blur > 0 || (L.blurFrom && L.blurFrom.length)) {
        var gb = layer.property('ADBE Effect Parade').addProperty('ADBE Gaussian Blur 2');
        var bp = gb.property('ADBE Gaussian Blur 2-0001');
        bp.setValue(L.blur || 0);
        setKeys(bp, L.anim.blur);
        if (L.blurFrom && L.blurFrom.length) {
          var bx = 'var b = value;';
          for (var c = 0; c < L.blurFrom.length; c++) bx += ' try { b += thisComp.layer(' + quote(L.blurFrom[c]) + ').effect("Blur")("Slider"); } catch (e) {}';
          bp.expression = bx + ' b;';
        }
      }
      if (L.wipe) {
        var lw = layer.property('ADBE Effect Parade').addProperty('ADBE Linear Wipe');
        lw.property('ADBE Linear Wipe-0002').setValue(L.wipe.angle);
        setKeys(lw.property('ADBE Linear Wipe-0001'), L.wipe.keys);
      }
      if (L.reveal) {
        var anims = layer.property('ADBE Text Properties').property('ADBE Text Animators');
        var an = anims.addProperty('ADBE Text Animator');
        an.name = 'Reveal';
        an.property('ADBE Text Animator Properties').addProperty('ADBE Text Opacity').setValue(0);
        var sel = an.property('ADBE Text Selectors').addProperty('ADBE Text Selector');
        try { sel.property('ADBE Text Range Advanced').property('ADBE Text Range Type2').setValue(L.reveal.basedOn); } catch (e5) { }
        setKeys(sel.property('ADBE Text Percent Start'), L.reveal.keys);
      }
    }
    for (i = 0; i < C.layers.length; i++) {
      L = C.layers[i];
      if (!L._layer) continue;
      try { L._layer.inPoint = L.inP; L._layer.outPoint = Math.max(L.inP + 1 / D.fps, L.outP); } catch (e6) { }
    }
    return comp;
  }

  app.beginUndoGroup('Offline Animator import');
  var root = app.project.items.addFolder(D.name);
  var compFolder = app.project.items.addFolder('Scenes'); compFolder.parentFolder = root;
  var footFolder = app.project.items.addFolder('Artwork'); footFolder.parentFolder = root;
  var built = [], chromeComp = null, i;
  for (i = 0; i < D.comps.length; i++) {
    var c = buildComp(D.comps[i], compFolder);
    if (D.comps[i].chrome) chromeComp = c; else built.push(c);
  }
  var total = 0;
  for (i = 0; i < built.length; i++) total += built[i].duration;
  var master = app.project.items.addComp('MASTER - ' + D.name, D.width, D.height, 1, Math.max(total, 1 / D.fps), D.fps);
  master.parentFolder = root;
  var t = 0;
  for (i = 0; i < built.length; i++) {
    var ly = master.layers.add(built[i]);
    ly.startTime = t;
    var tr = D.transitions[i];
    if (i > 0 && tr && tr.type !== 'cut') {
      // Hold the previous scene's last frame under the incoming one.
      var prev = master.layer(2);
      prev.timeRemapEnabled = true;
      prev.property('ADBE Time Remapping').expression = 'Math.min(time - startTime, source.duration - source.frameDuration)';
      prev.outPoint = t + tr.duration;
      var op = ly.property('ADBE Transform Group').property('ADBE Opacity');
      op.setValueAtTime(t, 0); op.setValueAtTime(t + tr.duration, 100);
    }
    t += built[i].duration;
  }
  if (chromeComp) { var cl = master.layers.add(chromeComp); cl.startTime = 0; }
  if (D.audio) {
    var au = importFootage(D.audio, false, footFolder);
    if (au) { var al = master.layers.add(au); al.startTime = D.audioOffset || 0; al.moveToEnd(); }
  }
  app.endUndoGroup();
  master.openInViewer();
  alert('Offline Animator: built ' + built.length + ' scene comps and a MASTER comp.');
})();
`;
