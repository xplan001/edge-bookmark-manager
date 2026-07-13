// Popup quick-view logic. Depends on lib/common.js (global `BM`).
(function () {
  "use strict";

  function $(s) {
    return document.querySelector(s);
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var bookmarks = [];
  var theme = "light";

  function defaultTheme() {
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    $("#themeToggle").textContent = t === "dark" ? "☀️" : "🌙";
  }
  function setTheme(t) {
    return new Promise(function (res) {
      chrome.storage.local.set({ bm_theme: t }, res);
    });
  }

  function render(q) {
    q = (q || "").toLowerCase();
    var list = bookmarks
      .filter(function (b) {
        return (
          (b.title || "").toLowerCase().indexOf(q) !== -1 ||
          (b.url || "").toLowerCase().indexOf(q) !== -1
        );
      })
      .sort(function (a, b) {
        return (b.dateAdded || 0) - (a.dateAdded || 0);
      })
      .slice(0, 12);

    var el = $("#list");
    if (!list.length) {
      el.innerHTML = '<div class="empty">没有匹配的收藏</div>';
      return;
    }
    el.innerHTML = list
      .map(function (b) {
        return (
          '<a class="row" href="' +
          esc(b.url) +
          '" target="_blank" rel="noopener">' +
          '<div class="row-title">' +
          esc(b.title) +
          "</div>" +
          '<div class="row-url">' +
          esc(b.url) +
          "</div></a>"
        );
      })
      .join("");
  }

  function init() {
    chrome.storage.local.get("bm_theme", function (r) {
      theme = r.bm_theme || defaultTheme();
      applyTheme(theme);
    });

    BM.getBookmarks().then(function (bm) {
      bookmarks = bm;
      render("");
    });

    $("#search").addEventListener("input", function (e) {
      render(e.target.value);
    });
    $("#themeToggle").addEventListener("click", function () {
      theme = theme === "dark" ? "light" : "dark";
      applyTheme(theme);
      setTheme(theme);
    });
    $("#openManager").addEventListener("click", function () {
      chrome.tabs.create({ url: chrome.runtime.getURL("manager.html") });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
