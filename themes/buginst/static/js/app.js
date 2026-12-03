/* 人型害虫观察站 · 交互：主题切换 / 搜索 / 刑种筛选 / 阅读进度 */
(function () {
  "use strict";

  /* ---------- 主题切换：auto → light → dark ---------- */
  var btn = document.getElementById("themeToggle");
  var icon = document.getElementById("themeIcon");
  var order = ["auto", "light", "dark"];
  function pref() {
    return document.documentElement.getAttribute("data-theme-pref") || "auto";
  }
  function apply(p) {
    var dark = p === "dark" || (p === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme-pref", p);
    try { localStorage.setItem("hi-theme", p); } catch (e) {}
    if (icon) icon.textContent = dark ? "☀" : "☾";
  }
  if (btn) {
    btn.addEventListener("click", function () {
      apply(order[(order.indexOf(pref()) + 1) % order.length]);
    });
  }
  apply(pref());

  /* ---------- 搜索 + 刑种筛选 + 罪名分类筛选（三维叠加） ---------- */
  var search = document.getElementById("search");
  var rows = Array.prototype.slice.call(document.querySelectorAll(".case-row"));
  var count = document.getElementById("count");
  var empty = document.getElementById("empty");
  var activeCat = "all";   // 刑种
  var activeChg = "all";   // 罪名分类

  // 绑定一组互斥筛选：每个维度各自维护 active
  function bindChips(groupId, attr, onChange) {
    var box = document.getElementById(groupId);
    if (!box) return;
    var list = Array.prototype.slice.call(box.querySelectorAll(".chip"));
    list.forEach(function (c) {
      c.addEventListener("click", function () {
        list.forEach(function (x) { x.classList.remove("active"); });
        c.classList.add("active");
        onChange(c.getAttribute(attr));
      });
    });
  }
  bindChips("filters", "data-cat", function (v) { activeCat = v; update(); });
  bindChips("chgFilters", "data-chg", function (v) { activeChg = v; update(); });

  function update() {
    var q = search ? search.value.trim().toLowerCase() : "";
    var n = 0;
    rows.forEach(function (r) {
      var okCat = activeCat === "all" || r.getAttribute("data-cat") === activeCat;
      var okChg = activeChg === "all" || r.getAttribute("data-chg") === activeChg;
      var okQ = !q || (r.getAttribute("data-search") || "").toLowerCase().indexOf(q) > -1;
      var show = okCat && okChg && okQ;
      r.style.display = show ? "" : "none";
      if (show) n++;
    });
    if (count) count.textContent = "共 " + n + " 条";
    if (empty) empty.hidden = n !== 0;
  }
  if (search) search.addEventListener("input", update);
  update();

  /* ---------- 建档数据增长曲线（内联 SVG，随主题变色） ---------- */
  function drawGrowth() {
    var svg = document.getElementById("growthSvg");
    var meta = document.getElementById("growthMeta");
    if (!svg) return;
    // 日期来源：分析页用预生成的 GROWTH_DATES，首页用表格 data-date
    var srcDates = window.GROWTH_DATES ? window.GROWTH_DATES.slice() : null;
    var byDate = {};
    if (srcDates) {
      srcDates.forEach(function (d) { byDate[d] = (byDate[d] || 0) + 1; });
    } else {
      var rows = document.querySelectorAll(".case-row");
      Array.prototype.forEach.call(rows, function (r) {
        var d = r.getAttribute("data-date");
        if (d) byDate[d] = (byDate[d] || 0) + 1;
      });
    }
    var dates = Object.keys(byDate).sort();
    if (!dates.length) return;
    var total = 0, pts = [];
    dates.forEach(function (d) { total += byDate[d]; pts.push({ d: d, n: total }); });

    var W = 1000, H = 260, padL = 46, padR = 18, padT = 18, padB = 34;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var maxN = Math.max(total, 1);
    var n = pts.length;
    function x(i) { return n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW; }
    function y(v) { return padT + plotH - (v / maxN) * plotH; }

    var ns = "http://www.w3.org/2000/svg";
    var parts = [];
    // 渐变 + 面积 + 折线（颜色用 CSS 变量，随亮/暗主题切换）
    parts.push('<defs><linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--red)" stop-opacity=".28"/>' +
      '<stop offset="100%" stop-color="var(--red)" stop-opacity="0"/>' +
      '</linearGradient></defs>');
    // 横向网格 + Y 轴刻度（4 等分）
    for (var g = 0; g <= 4; g++) {
      var gv = Math.round((maxN / 4) * g);
      var gy = y(gv);
      parts.push('<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" class="g-grid"/>');
      parts.push('<text x="' + (padL - 8) + '" y="' + (gy + 4) + '" class="g-axis" text-anchor="end">' + gv + '</text>');
    }
    // 面积路径
    var area = 'M' + x(0) + ',' + (padT + plotH);
    pts.forEach(function (p, i) { area += ' L' + x(i) + ',' + y(p.n); });
    area += ' L' + x(n - 1) + ',' + (padT + plotH) + ' Z';
    parts.push('<path d="' + area + '" fill="url(#growthFill)"/>');
    // 折线
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(i) + ',' + y(p.n); }).join(' ');
    parts.push('<path d="' + line + '" class="g-line"/>');
    // 数据点（节点少时全画，多时仅画首/末与拐点）
    pts.forEach(function (p, i) {
      if (n <= 24 || i === 0 || i === n - 1 || p.n !== pts[i - 1].n && p.n !== pts[i + 1].n) {
        parts.push('<circle cx="' + x(i) + '" cy="' + y(p.n) + '" r="' + (i === n - 1 ? 4.5 : 2.8) + '" class="g-dot"><title>' + p.d + '：累计 ' + p.n + ' 份</title></circle>');
      }
    });
    // X 轴日期标签：首、尾、中间均匀取 4 个
    var labelIdx = [0, Math.round((n - 1) / 3), Math.round(2 * (n - 1) / 3), n - 1];
    labelIdx.filter(function (v, i, a) { return a.indexOf(v) === i; }).forEach(function (i) {
      parts.push('<text x="' + x(i) + '" y="' + (H - 10) + '" class="g-axis" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '">' + pts[i].d + '</text>');
    });
    // 末端总数标注
    parts.push('<text x="' + (x(n - 1) - 8) + '" y="' + (y(total) - 12) + '" class="g-total" text-anchor="end">' + total + '</text>');
    svg.innerHTML = parts.join('');
    if (meta) {
      var first = dates[0], last = dates[dates.length - 1];
      meta.textContent = first + ' 起 · ' + last + ' 止 · 共 ' + n + ' 个建档节点';
    }
  }
  drawGrowth();

  /* ---------- 案件地理分布图（内联 SVG，hover 列人员） ---------- */
  function drawMap() {
    var svg = document.getElementById("geoSvg");
    if (!svg || !window.CHINA_MAP || !window.GEO_DATA) return;
    var NS = "http://www.w3.org/2000/svg";
    var map = window.CHINA_MAP, geo = window.GEO_DATA;
    var regionTitle = document.getElementById("geoRegionTitle");
    var regionCount = document.getElementById("geoRegionCount");
    var list = document.getElementById("geoList");
    var hint = document.getElementById("geoDefaultHint");

    // 按省份聚合人员
    var byProv = {};
    geo.forEach(function (p) { (byProv[p.prov] = byProv[p.prov] || []).push(p); });
    var provNames = Object.keys(byProv);

    // 侧栏渲染
    function showRegion(name) {
      var people = name === "__all__" ? geo : (byProv[name] || []);
      regionTitle.textContent = name === "__all__" ? "全部地区" : name;
      regionCount.textContent = people.length + " 人";
      if (hint) hint.style.display = "none";
      list.innerHTML = "";
      if (!people.length) return;
      people.forEach(function (p) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = "posts/" + p.no + "/";
        a.textContent = p.name;
        a.title = p.no;
        li.appendChild(a);
        var s = document.createElement("span");
        s.className = "geo-list-tag";
        s.textContent = p.prov;
        li.appendChild(s);
        list.appendChild(li);
      });
    }
    showRegion("__all__");

    // 绘制省份
    var parts = [];
    map.forEach(function (pr) {
      var has = byProv[pr.n] ? byProv[pr.n].length : 0;
      var cls = "geo-prov" + (has ? " geo-prov--has" : "");
      parts.push('<path d="' + pr.p + '" class="' + cls + '" data-prov="' + pr.n + '"><title>' + pr.n + (has ? "：" + has + " 人" : "") + '</title></path>');
    });
    // 人员圆点：按省份中心堆叠（境外单列）
    var placed = {};
    geo.forEach(function (p) {
      var key = p.prov;
      placed[key] = (placed[key] || 0) + 1;
      var off = (placed[key] - 1) * 0; // 同省复用一点，避免堆叠混乱
      var cx = p.xy[0], cy = p.xy[1];
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (p.prov === "境外" ? 7 : 6) + '" class="geo-dot' + (p.prov === "境外" ? " geo-dot--oversea" : "") + '" data-prov="' + p.prov + '"><title>' + p.name + "（" + p.prov + "）</title></circle>");
    });
    svg.innerHTML = parts.join("");

    // hover 交互
    var regions = Array.prototype.slice.call(svg.querySelectorAll("[data-prov]"));
    regions.forEach(function (el) {
      el.addEventListener("mouseenter", function () { showRegion(el.getAttribute("data-prov")); });
      el.addEventListener("focus", function () { showRegion(el.getAttribute("data-prov")); });
    });
    svg.addEventListener("mouseleave", function () { showRegion("__all__"); });
  }
  drawMap();

  /* ---------- 阅读进度条 ---------- */
  var bar = document.getElementById("progress");
  if (bar) {
    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var h = document.documentElement;
        var max = h.scrollHeight - h.clientHeight;
        bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + "%";
        ticking = false;
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
})();
