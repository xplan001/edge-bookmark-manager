// Shared library for the Edge Bookmark Manager extension.
// Exposes a global `BM` namespace used by both popup.js and manager.js.
(function () {
  "use strict";

  var BM = {};
  var TAGS_KEY = "bm_tags";

  // ---- Bookmark reading ----------------------------------------------------

  BM.getTree = function () {
    return new Promise(function (resolve, reject) {
      chrome.bookmarks.getTree(function (tree) {
        if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
        resolve(tree);
      });
    });
  };

  // Flatten the bookmark tree into individual URL bookmark nodes.
  // `pathArr` is the chain of user-folder titles (root containers excluded),
  // so we can preserve the folder hierarchy for grouped display.
  // `depth` distinguishes root containers (depth 0, e.g. 书签栏 / 其他书签)
  // from real user subfolders (depth >= 1), which get appended to the path.
  BM.flatten = function (nodes, pathArr, depth) {
    var out = [];
    var path = pathArr || [];
    var d = depth || 0;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.url && /^https?:/i.test(n.url)) {
        var isUncategorized = path.length === 0;
        out.push({
          id: n.id,
          title: n.title || n.url,
          url: n.url,
          description: n.description || "",
          dateAdded: n.dateAdded || 0,
          parentId: n.parentId,
          folder: isUncategorized ? "未分类" : path[path.length - 1],
          path: path.slice(),
          pathStr: path.join(" / "),
        });
      }
      if (n.children && n.children.length) {
        // Root containers (depth 0) don't contribute to the folder path;
        // real subfolders (depth >= 1) append their own title.
        var childPath = d >= 1 ? path.concat([n.title]) : path.slice();
        out = out.concat(BM.flatten(n.children, childPath, d + 1));
      }
    }
    return out;
  };

  BM.getBookmarks = function () {
    return BM.getTree().then(function (tree) {
      // `tree` is the array of top-level containers (书签栏 / 其他书签 / 移动设备),
      // passed at depth 0 so they are not treated as user folders.
      return BM.flatten(tree, [], 0);
    });
  };

  // Build a map of folder pathStr -> { id, title, pathStr, parentId } so the
  // UI can resolve a drop target's chrome folder id for bookmarks.move().
  BM.getFolders = function () {
    return BM.getTree().then(function (tree) {
      var map = {};
      function walk(nodes, pathArr, depth) {
        var path = pathArr || [];
        var d = depth || 0;
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          if (n.children && n.children.length) {
            if (d >= 1) {
              // Real user folder (excludes root containers at depth 0).
              var fpath = path.concat([n.title]);
              var pstr = fpath.join(" / ");
              map[pstr] = {
                id: n.id,
                title: n.title,
                pathStr: pstr,
                parentId: n.parentId,
              };
              walk(n.children, fpath, d + 1);
            } else {
              walk(n.children, [], d + 1);
            }
          }
        }
      }
      walk(tree, [], 0);
      return map;
    });
  };

  // Normalize a URL for duplicate comparison (host + path, case-insensitive).
  BM.normalizeUrl = function (url) {
    try {
      var u = new URL(url);
      var host = u.host.toLowerCase();
      var path = u.pathname.toLowerCase();
      if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
      return host + path;
    } catch (e) {
      return String(url).toLowerCase().trim();
    }
  };

  // ---- Custom tags / categories (stored separately in storage) -------------

  BM.getTags = function () {
    return new Promise(function (resolve) {
      chrome.storage.local.get(TAGS_KEY, function (r) {
        resolve(r[TAGS_KEY] || {});
      });
    });
  };

  BM.saveTags = function (map) {
    return new Promise(function (resolve) {
      chrome.storage.local.set({ bm_tags: map }, resolve);
    });
  };

  BM.setBookmarkMeta = function (id, meta) {
    return BM.getTags().then(function (map) {
      var m = Object.assign({}, map[id] || { tags: [], category: "" }, meta);
      map[id] = m;
      return BM.saveTags(map).then(function () {
        return m;
      });
    });
  };

  // ---- Visit frequency (via history API, single batched call) --------------

  BM.getVisitCounts = function () {
    return new Promise(function (resolve) {
      if (!chrome.history) {
        resolve({});
        return;
      }
      chrome.history.search(
        { text: "", startTime: 0, maxResults: 100000 },
        function (items) {
          var counts = {};
          for (var i = 0; i < items.length; i++) {
            counts[items[i].url] = items[i].visitCount || 0;
          }
          resolve(counts);
        }
      );
    });
  };

  // ---- Duplicate detection -------------------------------------------------

  BM.findDuplicates = function (bookmarks) {
    var groups = {};
    for (var i = 0; i < bookmarks.length; i++) {
      var key = BM.normalizeUrl(bookmarks[i].url);
      if (!groups[key]) groups[key] = [];
      groups[key].push(bookmarks[i]);
    }
    var dups = [];
    for (var k in groups) {
      if (groups[k].length > 1) dups.push(groups[k]);
    }
    return dups;
  };

  // ---- Export --------------------------------------------------------------

  BM.exportJSON = function () {
    return Promise.all([BM.getBookmarks(), BM.getTags()]).then(function (res) {
      var data = {
        app: "Edge Bookmark Manager",
        version: 1,
        exportedAt: new Date().toISOString(),
        bookmarks: res[0],
        tags: res[1],
      };
      return JSON.stringify(data, null, 2);
    });
  };

  BM.exportHTML = function () {
    return BM.getBookmarks().then(function (bookmarks) {
      var html =
        '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n' +
        '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n' +
        "<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n";
      for (var i = 0; i < bookmarks.length; i++) {
        var b = bookmarks[i];
        var date = Math.floor((b.dateAdded || Date.now()) / 1000);
        var title = String(b.title || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        var url = String(b.url).replace(/"/g, "&quot;");
        html +=
          '    <DT><A HREF="' + url + '" ADD_DATE="' + date + '">' + title + "</A>\n";
      }
      html += "</DL><p>\n";
      return html;
    });
  };

  BM.download = function (filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  };

  // ---- Import --------------------------------------------------------------

  BM.createFolder = function (name) {
    return new Promise(function (resolve, reject) {
      chrome.bookmarks.create({ title: name }, function (node) {
        if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
        else resolve(node.id);
      });
    });
  };

  // Import a list of {title,url} bookmarks (and optional tags map keyed by url).
  BM.importBookmarks = function (bookmarks, importedTags) {
    return BM.createFolder("导入收藏 " + new Date().toLocaleString()).then(function (
      folderId
    ) {
      var tagsByUrl = {};
      if (importedTags) {
        for (var id in importedTags) {
          var t = importedTags[id];
          if (t && t.url) tagsByUrl[t.url] = t;
        }
      }
      var created = 0;
      var failed = 0;
      var queue = Promise.resolve();

      bookmarks.forEach(function (b) {
        if (!b.url || !/^https?:/i.test(b.url)) return;
        queue = queue.then(function () {
          return new Promise(function (resolve) {
            chrome.bookmarks.create(
              { parentId: folderId, title: b.title || b.url, url: b.url },
              function (node) {
                if (chrome.runtime.lastError) {
                  failed++;
                } else {
                  created++;
                  var t = tagsByUrl[b.url];
                  if (t) {
                    BM.setBookmarkMeta(node.id, {
                      tags: t.tags || [],
                      category: t.category || "",
                    });
                  }
                }
                resolve();
              }
            );
          });
        });
      });

      return queue.then(function () {
        return { created: created, failed: failed };
      });
    });
  };

  BM.parseHtmlBookmarks = function (text) {
    var out = [];
    var re = /<A\s+[^>]*HREF="([^"]*)"[^>]*>([^<]*)<\/A>/gi;
    var m;
    while ((m = re.exec(text)) !== null) {
      var url = m[1];
      var title = m[2]
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"');
      if (/^https?:/i.test(url)) out.push({ title: title || url, url: url });
    }
    return out;
  };

  BM.importJSON = function (text) {
    var data = JSON.parse(text);
    return BM.importBookmarks(data.bookmarks || [], data.tags || {});
  };

  BM.importHTML = function (text) {
    return BM.importBookmarks(BM.parseHtmlBookmarks(text), null);
  };

  window.BM = BM;
})();
