// Full manager page logic. Depends on lib/common.js (global `BM`).
(function () {
  "use strict";

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pad(n) {
    return n < 10 ? "0" + n : "" + n;
  }
  function stamp() {
    var d = new Date();
    return (
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      "-" +
      pad(d.getHours()) +
      pad(d.getMinutes())
    );
  }

  var state = {
    bookmarks: [],
    folders: {},
    tags: {},
    visits: {},
    search: "",
    sort: "date",
    tagFilter: "",
    dupOnly: false,
    deadLinks: {},
    deadChecking: false,
    cols: 3,
  };

  // ---- Theme ---------------------------------------------------------------

  function defaultTheme() {
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  function getTheme() {
    return new Promise(function (res) {
      chrome.storage.local.get("bm_theme", function (r) {
        res(r.bm_theme || defaultTheme());
      });
    });
  }
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    var btn = $("#themeToggle");
    if (btn) btn.textContent = t === "dark" ? "☀️" : "🌙";
  }
  function toggleTheme() {
    var next =
      document.documentElement.getAttribute("data-theme") === "dark"
        ? "light"
        : "dark";
    applyTheme(next);
    chrome.storage.local.set({ bm_theme: next });
  }

  // ---- Data ----------------------------------------------------------------

  function getVisits(id) {
    var b = state.bookmarks.find(function (x) {
      return x.id === id;
    });
    return b ? state.visits[b.url] || 0 : 0;
  }

  function buildTagOptions() {
    var sel = $("#tagFilter");
    var all = {};
    Object.keys(state.tags).forEach(function (id) {
      (state.tags[id].tags || []).forEach(function (t) {
        all[t] = true;
      });
    });
    var cur = sel.value;
    var opts = ['<option value="">全部标签</option>'];
    Object.keys(all)
      .sort(function (a, b) {
        return a.localeCompare(b, "zh");
      })
      .forEach(function (t) {
        opts.push('<option value="' + esc(t) + '">' + esc(t) + "</option>");
      });
    sel.innerHTML = opts.join("");
    if (all[cur]) sel.value = cur;
  }

  function getFiltered() {
    var list = state.bookmarks.slice();
    var q = state.search.trim().toLowerCase();
    if (q) {
      list = list.filter(function (b) {
        return (
          (b.title || "").toLowerCase().indexOf(q) !== -1 ||
          (b.url || "").toLowerCase().indexOf(q) !== -1
        );
      });
    }
    if (state.tagFilter) {
      list = list.filter(function (b) {
        return (state.tags[b.id] && state.tags[b.id].tags || []).indexOf(
          state.tagFilter
        ) !== -1;
      });
    }
    if (state.dupOnly) {
      var cnt = {};
      state.bookmarks.forEach(function (b) {
        var k = BM.normalizeUrl(b.url);
        cnt[k] = (cnt[k] || 0) + 1;
      });
      list = list.filter(function (b) {
        return cnt[BM.normalizeUrl(b.url)] > 1;
      });
    }

    var visits = state.visits;
    var cmp = {
      date: function (a, b) {
        return (b.dateAdded || 0) - (a.dateAdded || 0);
      },
      date_asc: function (a, b) {
        return (a.dateAdded || 0) - (b.dateAdded || 0);
      },
      title: function (a, b) {
        return (a.title || "").localeCompare(b.title || "", "zh");
      },
      title_desc: function (a, b) {
        return (b.title || "").localeCompare(a.title || "", "zh");
      },
      visits: function (a, b) {
        return (visits[b.url] || 0) - (visits[a.url] || 0);
      },
    }[state.sort];
    if (cmp) list.sort(cmp);
    return list;
  }

  function dupeIdSet() {
    var cnt = {};
    state.bookmarks.forEach(function (b) {
      var k = BM.normalizeUrl(b.url);
      cnt[k] = (cnt[k] || 0) + 1;
    });
    var set = {};
    state.bookmarks.forEach(function (b) {
      if (cnt[BM.normalizeUrl(b.url)] > 1) set[b.id] = true;
    });
    return set;
  }

  function cardHtml(b, isDupe) {
    var meta = state.tags[b.id] || {};
    var tags = meta.tags || [];
    var visits = state.visits[b.url] || 0;
    var date = b.dateAdded
      ? new Date(b.dateAdded).toLocaleString()
      : "未知时间";
    var tagHtml = tags
      .map(function (t) {
        return (
          '<span class="chip" data-tag-remove="' +
          esc(b.id) +
          '" data-tag="' +
          esc(t) +
          '">' +
          esc(t) +
          '<span class="x">×</span></span>'
        );
      })
      .join("");

    var descHtml = b.description
      ? '<div class="card-desc">' + esc(b.description) + "</div>"
      : "";

    var isDead = !!state.deadLinks[b.id];
    var deadBadge = isDead
      ? '<span class="badge-dead">失效</span>'
      : "";

    return (
      '<div class="card' +
      (isDupe ? " dupe" : "") +
      (isDead ? " dead" : "") +
      '" data-id="' +
      esc(b.id) +
      '">' +
      '<div class="card-main">' +
      deadBadge +
      '<a class="card-title" href="' +
      esc(b.url) +
      '" target="_blank" rel="noopener">' +
      esc(b.title) +
      "</a>" +
      '<div class="card-url">' +
      esc(b.url) +
      "</div>" +
      descHtml +
      '<div class="card-meta">📅 ' +
      esc(date) +
      " · 👁 " +
      visits +
      " 次 · 📁 " +
      esc(b.folder) +
      "</div>" +
      '<div class="card-tags">' +
      tagHtml +
      '<span class="tag-add"><input class="tag-input" placeholder="加标签" data-tag-input="' +
      esc(b.id) +
      '" /><button class="btn-mini add" data-add-tag="' +
      esc(b.id) +
      '">+</button></span>' +
      "</div>" +
      "</div>" +
      '<div class="card-actions">' +
      '<button class="btn" data-act="edit" data-id="' +
      esc(b.id) +
      '">编辑</button>' +
      '<button class="btn btn-danger" data-act="delete" data-id="' +
      esc(b.id) +
      '">删除</button>' +
      "</div>" +
      "</div>"
    );
  }

  // Group bookmarks by their folder path (preserving intra-group order
  // produced by getFiltered, i.e. the active sort). "未分类" is always last.
  function groupByFolder(list) {
    var groups = {};
    var order = [];
    list.forEach(function (b) {
      var key = b.pathStr || "";
      if (!groups[key]) {
        groups[key] = [];
        order.push(key);
      }
      groups[key].push(b);
    });
    order.sort(function (a, b) {
      if (a === "" && b === "") return 0;
      if (a === "") return 1; // uncategorized last
      if (b === "") return -1;
      return a.localeCompare(b, "zh");
    });
    return order.map(function (k) {
      return { name: k === "" ? "未分类" : k, key: k, items: groups[k] };
    });
  }

  function render() {
    var list = getFiltered();
    var dups = dupeIdSet();
    $("#count").textContent =
      list.length + " / " + state.bookmarks.length + " 个收藏";
    var container = $("#list");
    if (!list.length) {
      container.innerHTML = '<div class="empty">没有匹配的收藏</div>';
      return;
    }
    var groups = groupByFolder(list);
    container.innerHTML = groups
      .map(function (g) {
        var cards = g.items
          .map(function (b) {
            return cardHtml(b, !!dups[b.id]);
          })
          .join("");
        var fid = g.key ? (state.folders[g.key] && state.folders[g.key].id) || "" : "";
        var headerAttr = fid ? ' data-folder-id="' + esc(fid) + '"' : "";
        return (
          '<section class="group"' +
          headerAttr +
          ' data-folder-key="' +
          esc(g.key) +
          '">' +
          '<h2 class="group-title">' +
          esc(g.name) +
          ' <span class="group-count">' +
          g.items.length +
          "</span></h2>" +
          '<div class="group-grid cols-' +
          (state.cols || 1) +
          '">' +
          cards +
          "</div>" +
          "</section>"
        );
      })
      .join("");
  }

  function refresh(rebuildTagOptions) {
    return BM.getBookmarks()
      .then(function (bm) {
        state.bookmarks = bm;
        return BM.getFolders();
      })
      .then(function (folders) {
        state.folders = folders;
        return BM.getTags();
      })
      .then(function (tags) {
        state.tags = tags;
        return BM.getVisitCounts();
      })
      .then(function (visits) {
        state.visits = visits;
        if (rebuildTagOptions) buildTagOptions();
        render();
      });
  }

  // ---- Tag actions ---------------------------------------------------------

  function addTag(id, tag) {
    var map = state.tags;
    var m = map[id] || { tags: [], category: "" };
    if (m.tags.indexOf(tag) === -1) m.tags = m.tags.concat([tag]);
    map[id] = m;
    BM.saveTags(map).then(function () {
      buildTagOptions();
      render();
    });
  }

  function removeTag(id, tag) {
    var map = state.tags;
    var m = map[id];
    if (!m) return;
    m.tags = (m.tags || []).filter(function (t) {
      return t !== tag;
    });
    map[id] = m;
    BM.saveTags(map).then(function () {
      buildTagOptions();
      render();
    });
  }

  // ---- Edit / delete -------------------------------------------------------

  function openEdit(id) {
    var b = state.bookmarks.find(function (x) {
      return x.id === id;
    });
    if (!b) return;
    var meta = state.tags[id] || {};
    $("#editId").value = id;
    $("#editTitle").value = b.title;
    $("#editUrl").value = b.url;
    $("#editCategory").value = meta.category || "";
    $("#editor").classList.remove("hidden");
  }

  function saveEdit() {
    var id = $("#editId").value;
    var title = $("#editTitle").value.trim();
    var url = $("#editUrl").value.trim();
    var category = $("#editCategory").value.trim();
    if (!title || !url) {
      alert("标题和 URL 不能为空");
      return;
    }
    chrome.bookmarks.update(id, { title: title, url: url }, function () {
      if (chrome.runtime.lastError) {
        alert("更新失败：" + chrome.runtime.lastError.message);
        return;
      }
      var map = state.tags;
      var m = map[id] || { tags: [] };
      m.category = category;
      map[id] = m;
      BM.saveTags(map).then(function () {
        $("#editor").classList.add("hidden");
        refresh();
      });
    });
  }

  function deleteBm(id) {
    if (!confirm("确定删除该收藏？此操作不可撤销。")) return;
    chrome.bookmarks.remove(id, function () {
      if (chrome.runtime.lastError) {
        alert("删除失败：" + chrome.runtime.lastError.message);
        return;
      }
      refresh();
    });
  }

  // ---- Import / Export -----------------------------------------------------

  function onExport() {
    BM.exportJSON().then(function (json) {
      BM.download("edge-bookmarks-" + stamp() + ".json", json, "application/json");
    });
  }
  function onExportHtml() {
    BM.exportHTML().then(function (html) {
      BM.download("edge-bookmarks-" + stamp() + ".html", html, "text/html");
    });
  }
  function onFile(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    file.text().then(function (text) {
      var p;
      if (file.name.toLowerCase().endsWith(".json")) p = BM.importJSON(text);
      else p = BM.importHTML(text);
      p.then(
        function (res) {
          alert("导入完成：成功 " + res.created + " 个，失败 " + res.failed + " 个");
          e.target.value = "";
          refresh(true);
        },
        function (err) {
          alert("导入失败：" + (err && err.message ? err.message : err));
          e.target.value = "";
        }
      );
    });
  }

  // ---- Duplicate banner ----------------------------------------------------

  function onDup() {
    state.dupOnly = !state.dupOnly;
    $("#dupBtn").classList.toggle("active", state.dupOnly);
    var banner = $("#dupBanner");
    if (state.dupOnly) {
      var dups = BM.findDuplicates(state.bookmarks);
      var count = dups.reduce(function (s, g) {
        return s + g.length;
      }, 0);
      banner.innerHTML =
        "🔁 检测到 <b>" +
        dups.length +
        "</b> 组重复网址，共 <b>" +
        count +
        "</b> 个收藏项（已在列表中高亮）。";
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
    render();
  }

  // ---- Dead link detection -------------------------------------------------

  // HEAD a URL with a timeout. Dead = network/timeout failure or a clearly
  // broken HTTP status. Auth/blocked statuses (401/403/405/429...) mean the
  // server is alive, so they are treated as alive to avoid false positives.
  function checkUrl(url, timeoutMs) {
    return new Promise(function (resolve) {
      var hasCtrl = typeof AbortController !== "undefined";
      var ctrl = hasCtrl ? new AbortController() : null;
      var sig = ctrl ? ctrl.signal : undefined;
      var done = false;
      function settle(res) {
        if (done) return;
        done = true;
        clearTimeout(to);
        resolve(res);
      }
      var to = setTimeout(function () {
        if (ctrl) ctrl.abort();
        settle({ dead: true, reason: "timeout" });
      }, timeoutMs || 8000);
      fetch(url, { method: "HEAD", signal: sig, redirect: "follow", cache: "no-store" })
        .then(function (res) {
          var s = res.status;
          var deadSet = { 404: 1, 410: 1, 500: 1, 502: 1, 503: 1, 504: 1 };
          settle(deadSet[s] ? { dead: true, status: s } : { dead: false, status: s });
        })
        .catch(function () {
          settle({ dead: true, reason: "network" });
        });
    });
  }

  // Run checks with a bounded concurrency pool, reporting progress.
  function runPool(items, worker, concurrency, onProgress) {
    return new Promise(function (resolve) {
      var i = 0;
      var done = 0;
      var total = items.length;
      function next() {
        if (i >= total) {
          if (done === total) resolve();
          return;
        }
        var idx = i++;
        worker(items[idx], idx).then(function () {
          done++;
          if (onProgress) onProgress(done, total);
          next();
        });
      }
      var n = Math.min(concurrency, total);
      for (var k = 0; k < n; k++) next();
    });
  }

  function onDeadLink() {
    if (state.deadChecking) return;
    var list = getFiltered();
    if (!list.length) {
      alert("当前没有可检测的链接");
      return;
    }
    state.deadChecking = true;
    state.deadLinks = {};
    var btn = $("#deadLinkBtn");
    var origText = btn.textContent;
    btn.disabled = true;
    btn.classList.add("active");
    btn.textContent = "检测中…";

    runPool(
      list,
      function (b) {
        return checkUrl(b.url, 8000).then(function (r) {
          if (r.dead) state.deadLinks[b.id] = r;
        });
      },
      8,
      function (done, total) {
        btn.textContent = "检测中 " + done + "/" + total;
      }
    ).then(function () {
      state.deadChecking = false;
      btn.disabled = false;
      btn.classList.remove("active");
      btn.textContent = origText;
      var deadCount = Object.keys(state.deadLinks).length;
      var banner = $("#deadBanner");
      banner.innerHTML =
        "🔗 死链检测完成：共 <b>" +
        list.length +
        "</b> 个链接，其中 <b>" +
        deadCount +
        "</b> 个失效" +
        (deadCount ? "（已在列表中标红）" : "，全部正常 🎉") +
        ' <span class="banner-close" id="deadClear">清除</span>';
      banner.classList.remove("hidden");
      render();
      var clr = $("#deadClear");
      if (clr)
        clr.addEventListener("click", function () {
          state.deadLinks = {};
          banner.classList.add("hidden");
          render();
        });
    });
  }

  // ---- Drag & drop move ----------------------------------------------------

  var drag = {
    active: false,
    moved: false,
    justDragged: false,
    id: null,
    fromFolder: null,
    el: null,
    pointerType: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    longPress: null,
    armed: false,
    targetGroup: null,
    preview: null,
  };

  function ensurePreview() {
    if (drag.preview) return drag.preview;
    var p = document.createElement("div");
    p.className = "drag-preview";
    p.style.display = "none";
    document.body.appendChild(p);
    drag.preview = p;
    return p;
  }

  function positionPreview(x, y) {
    if (!drag.preview) return;
    drag.preview.style.left = x + "px";
    drag.preview.style.top = y + "px";
  }

  function clearDropTargets() {
    var els = document.querySelectorAll(".group.drop-target");
    for (var i = 0; i < els.length; i++) els[i].classList.remove("drop-target");
  }

  function highlightTarget(x, y) {
    clearDropTargets();
    var el = document.elementFromPoint(x, y);
    var header = el && el.closest ? el.closest(".group") : null;
    if (header && header.getAttribute("data-folder-id")) {
      header.classList.add("drop-target");
      drag.targetGroup = header;
    } else {
      drag.targetGroup = null;
    }
  }

  function startDragVisual(e) {
    if (drag.el) drag.el.classList.add("dragging");
    var p = ensurePreview();
    var title = drag.el && drag.el.querySelector(".card-title");
    p.textContent = title ? title.textContent : "收藏";
    p.style.display = "block";
    positionPreview(e.clientX, e.clientY);
    if (drag.pointerType === "touch" && drag.el) drag.el.style.touchAction = "none";
  }

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return; // left button only
    var card = e.target.closest ? e.target.closest(".card") : null;
    if (!card) return;
    // Let interactive controls behave normally (but allow grabbing the title link).
    if (e.target.closest && e.target.closest("button, input, .chip")) return;
    var id = card.getAttribute("data-id");
    if (!id) return;
    var bm = state.bookmarks.find(function (b) {
      return b.id === id;
    });
    drag.active = true;
    drag.moved = false;
    drag.justDragged = false;
    drag.id = id;
    drag.el = card;
    drag.fromFolder = bm ? bm.parentId : null;
    drag.pointerType = e.pointerType || "mouse";
    drag.pointerId = e.pointerId;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.armed = false;
    drag.targetGroup = null;
    // Touch needs a long-press before a drag can begin, so vertical scrolling
    // still works until the user holds the card.
    if (drag.pointerType === "touch") {
      drag.longPress = setTimeout(function () {
        drag.armed = true;
      }, 220);
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }

  function onPointerMove(e) {
    if (!drag.active) return;
    var canStart;
    if (drag.pointerType === "touch") {
      canStart = drag.armed;
    } else {
      canStart =
        Math.abs(e.clientX - drag.startX) > 6 ||
        Math.abs(e.clientY - drag.startY) > 6;
    }
    if (!drag.moved) {
      if (!canStart) return;
      drag.moved = true;
      if (drag.longPress) {
        clearTimeout(drag.longPress);
        drag.longPress = null;
      }
      startDragVisual(e);
    }
    e.preventDefault(); // stop text selection / page scroll while dragging
    positionPreview(e.clientX, e.clientY);
    highlightTarget(e.clientX, e.clientY);
  }

  function onPointerUp() {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    if (drag.longPress) {
      clearTimeout(drag.longPress);
      drag.longPress = null;
    }
    if (!drag.active) return;
    var wasDrag = drag.moved;
    if (drag.el) {
      drag.el.classList.remove("dragging");
      drag.el.style.touchAction = ""; // restore scrolling if drag was cancelled
    }
    if (drag.preview) drag.preview.style.display = "none";
    clearDropTargets();

    if (wasDrag) {
      drag.justDragged = true; // suppress the click that follows a drag
      var header = drag.targetGroup;
      if (header && header.getAttribute("data-folder-id")) {
        var targetId = header.getAttribute("data-folder-id");
        if (targetId !== drag.fromFolder) doMove(drag.id, targetId);
      }
      // No valid target (or dropped on source folder) -> cancel, no change.
    }

    drag.active = false;
    drag.moved = false;
    drag.id = null;
    drag.el = null;
    drag.fromFolder = null;
    drag.targetGroup = null;
    drag.armed = false;
  }

  function doMove(id, targetFolderId) {
    chrome.bookmarks.move(id, { parentId: targetFolderId }, function () {
      if (chrome.runtime.lastError) {
        alert("移动失败：" + chrome.runtime.lastError.message);
        return;
      }
      refresh(); // re-reads tree + folders, regroups consistently
    });
  }

  // ---- Events --------------------------------------------------------------

  function onListClick(e) {
    if (drag.justDragged) {
      // A drag just finished on this card; swallow the synthetic click so the
      // link doesn't open and edit/delete/buttons aren't triggered.
      drag.justDragged = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    var addBtn = e.target.closest("[data-add-tag]");
    if (addBtn) {
      var id = addBtn.getAttribute("data-add-tag");
      var input = document.querySelector('[data-tag-input="' + CSS.escape(id) + '"]');
      var val = (input.value || "").trim();
      if (val) addTag(id, val);
      input.value = "";
      return;
    }
    var tagRemove = e.target.closest("[data-tag-remove]");
    if (tagRemove) {
      removeTag(
        tagRemove.getAttribute("data-tag-remove"),
        tagRemove.getAttribute("data-tag")
      );
      return;
    }
    var actBtn = e.target.closest("[data-act]");
    if (actBtn) {
      var act = actBtn.getAttribute("data-act");
      var aid = actBtn.getAttribute("data-id");
      if (act === "edit") openEdit(aid);
      else if (act === "delete") deleteBm(aid);
    }
  }

  function bindEvents() {
    var t;
    $("#search").addEventListener("input", function (e) {
      clearTimeout(t);
      var v = e.target.value;
      t = setTimeout(function () {
        state.search = v;
        render();
      }, 150);
    });
    $("#sort").addEventListener("change", function (e) {
      state.sort = e.target.value;
      chrome.storage.local.set({ bm_sort: state.sort });
      render();
    });
    $("#tagFilter").addEventListener("change", function (e) {
      state.tagFilter = e.target.value;
      render();
    });
    $("#colCount").addEventListener("change", function (e) {
      state.cols = parseInt(e.target.value, 10) || 1;
      chrome.storage.local.set({ bm_cols: state.cols });
      render();
    });
    $("#list").addEventListener("click", onListClick);
    $("#list").addEventListener("pointerdown", onPointerDown);
    $("#themeToggle").addEventListener("click", toggleTheme);
    $("#exportBtn").addEventListener("click", onExport);
    $("#exportHtmlBtn").addEventListener("click", onExportHtml);
    $("#importBtn").addEventListener("click", function () {
      $("#fileInput").click();
    });
    $("#fileInput").addEventListener("change", onFile);
    $("#dupBtn").addEventListener("click", onDup);
    $("#deadLinkBtn").addEventListener("click", onDeadLink);
    $("#editSave").addEventListener("click", saveEdit);
    $("#editCancel").addEventListener("click", function () {
      $("#editor").classList.add("hidden");
    });
    $("#editor").addEventListener("click", function (e) {
      if (e.target.id === "editor") $("#editor").classList.add("hidden");
    });
  }

  // ---- Init ----------------------------------------------------------------

  function init() {
    getTheme().then(function (t) {
      applyTheme(t);
      state.sort = "date";
      state.cols = 3;
      chrome.storage.local.get(["bm_sort", "bm_cols"], function (r) {
        if (r.bm_sort) state.sort = r.bm_sort;
        if (r.bm_cols) state.cols = r.bm_cols;
        var selSort = $("#sort");
        if (selSort) selSort.value = state.sort;
        var selCols = $("#colCount");
        if (selCols) selCols.value = String(state.cols);
        bindEvents();
        refresh(true);
      });
    });

    // Live refresh when bookmarks change in another tab.
    if (chrome.bookmarks.onChanged)
      chrome.bookmarks.onChanged.addListener(function () {
        refresh();
      });
    if (chrome.bookmarks.onRemoved)
      chrome.bookmarks.onRemoved.addListener(function () {
        refresh();
      });
    if (chrome.bookmarks.onCreated)
      chrome.bookmarks.onCreated.addListener(function () {
        refresh();
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
