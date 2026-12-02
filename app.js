/* ===== 给妈妈的历史课 · 逻辑 ===== */
(function () {
  const DATA = window.HISTORY_DATA;
  const LS = {
    prog: "ht.progress",
    fs: "ht.fontsize",
    dark: "ht.dark",
    auto: "ht.autoplay"
  };

  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };

  /* ---------- 扁平化：全课程的播出顺序 ---------- */
  const all = [];
  DATA.seasons.forEach((s) => {
    s.episodes.forEach((e) => all.push(Object.assign({}, e, { seasonId: s.id, seasonName: s.name })));
  });
  const liveList = all.filter((e) => e.live);
  const byId = {};
  all.forEach((e) => (byId[e.id] = e));
  const nextLive = (id) => {
    const i = liveList.findIndex((e) => e.id === id);
    return i >= 0 && i + 1 < liveList.length ? liveList[i + 1] : null;
  };
  const prevLive = (id) => {
    const i = liveList.findIndex((e) => e.id === id);
    return i > 0 ? liveList[i - 1] : null;
  };

  /* ---------- 本地存储 ---------- */
  const memo = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    }
  };
  let progress = memo.get(LS.prog, {}); // { [epId]: seconds }
  let lastPlayed = memo.get("ht.last", "");

  /* ---------- 字号 / 深色 ---------- */
  const FS = [19, 21, 24];
  let fsIdx = memo.get(LS.fs, 1);
  const applyFs = () => {
    document.documentElement.style.setProperty("--fs", FS[fsIdx] + "px");
    memo.set(LS.fs, fsIdx);
  };
  const applyDark = () => {
    const on = memo.get(LS.dark, false);
    document.body.classList.toggle("dark", !!on);
    $("#btn-dark").classList.toggle("on", !!on);
  };

  /* ---------- 时长 ---------- */
  const fmt = (s) => {
    if (!isFinite(s) || s < 0) return "--:--";
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return m + ":" + String(r).padStart(2, "0");
  };
  const durOf = (id) => (window.AUDIO_DUR && window.AUDIO_DUR[id]) || 0;

  /* ---------- 首页渲染 ---------- */
  function renderList() {
    const wrap = $("#list");
    wrap.innerHTML = "";

    // 续听
    if (lastPlayed && byId[lastPlayed]) {
      const e = byId[lastPlayed];
      const p = progress[e.id] || 0;
      const btn = el("button", "resume");
      btn.innerHTML =
        '<div class="play-dot">▶</div><div><div class="r1">' +
        (p > 5 ? "接着上次听" : "从头开始听") +
        "</div><div class=\"r2\">" +
        e.title +
        "</div></div>";
      btn.onclick = () => openStory(e.id, true);
      wrap.appendChild(btn);
    }

    // 时间轴
    const tl = $("#timeline");
    tl.innerHTML = "";
    DATA.seasons.forEach((s) => {
      const b = el("button", "era", "<b>" + s.name + "</b>" + s.era);
      b.onclick = () => {
        const target = document.getElementById("season-" + s.id);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        document.querySelectorAll(".era").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      };
      tl.appendChild(b);
    });

    // 各季
    DATA.seasons.forEach((s) => {
      const sec = el("section", "season");
      sec.id = "season-" + s.id;
      const head = el("div", "season-head");
      head.innerHTML =
        "<h2>" + s.name + "</h2><span class=\"season-era\">" + (s.era || "") + "</span>";
      sec.appendChild(head);
      if (s.intro) sec.appendChild(el("p", "season-intro", s.intro));

      s.episodes.forEach((e) => {
        const ep = byId[e.id];
        const live = !!ep.live;
        const card = el("button", "card" + (live ? "" : " locked"));
        const d = durOf(ep.id);

        let thumb = "<span>" + ep.dynasty + "</span>";
        if (ep.image && live) thumb = '<img src="' + ep.image + '" alt="" loading="lazy">';
        card.innerHTML =
          '<div class="thumb">' + thumb + "</div>" +
          '<div class="body">' +
          '<div class="no">第 ' + ep.no + " 集" + (live && d ? " · " + fmt(d) : "") + "</div>" +
          "<h3>" + ep.title + "</h3>" +
          '<div class="sub">' + (ep.sub || ep.outline || "") + "</div>" +
          '<span class="tag">' + (live ? "可以听" : "录制中") + "</span>" +
          "</div>";
        card.onclick = () => openStory(ep.id, live);
        sec.appendChild(card);
      });
      wrap.appendChild(sec);
    });

    // 页脚
    const foot = el("div", "foot");
    let f =
      "一共 " +
      all.length +
      " 集，已经上线 " +
      liveList.length +
      " 集。<br>每天一集，慢慢听。";
    if (DATA.meta.familyPhone) {
      f += '<br><a class="call" href="tel:' + DATA.meta.familyPhone + '">☎ 给家里打电话</a>';
    }
    foot.innerHTML = f;
    wrap.appendChild(foot);
  }

  /* ---------- 播放器 ---------- */
  const audio = new Audio();
  audio.preload = "metadata";
  let cur = null; // 当前集
  let autoplay = memo.get("ht.auto", true);

  function setAutoplayUI() {
    const n = $("#autoplay");
    if (n) n.textContent = autoplay ? "连播 开" : "连播 关";
    const m = $("#autoplay2");
    if (m) m.classList.toggle("on", autoplay);
  }

  function openStory(id, play) {
    const e = byId[id];
    if (!e) return;
    cur = e;

    const view = $("#story");
    const inner = $("#story-inner");
    inner.innerHTML = "";

    const top = el("div", "story-top");
    const back = el("button", "back", "←");
    back.onclick = closeStory;
    top.appendChild(back);
    if (e.live) {
      const sp = el("button", "icon-btn", "✕");
      sp.style.marginLeft = "auto";
      sp.onclick = closeStory;
      top.appendChild(sp);
    }
    inner.appendChild(top);

    if (e.image && e.live) {
      const hero = el("img", "hero");
      hero.src = e.image;
      hero.alt = e.title;
      inner.appendChild(hero);
      if (e.caption) inner.appendChild(el("p", "caption", e.caption));
    }

    inner.appendChild(el("h2", "", e.title));
    const metaBits = [...new Set([e.dynasty, e.year, e.seasonName].filter(Boolean))];
    inner.appendChild(el("div", "meta", metaBits.join(" · ")));

    if (!e.live) {
      inner.appendChild(
        el("p", "paragraph", e.outline || "这一集正在录制。")
      );
      inner.appendChild(
        el("div", "note", "<b>还没上线</b>这一集还在录制中，很快就能听。")
      );
      const backBtn = el("button", "btn-next", "回去听已经有的");
      backBtn.onclick = closeStory;
      const nextBox = el("div", "next");
      nextBox.appendChild(backBtn);
      inner.appendChild(nextBox);
      view.classList.add("open");
      view.scrollTop = 0;
      return;
    }

    if (e.recap) {
      inner.appendChild(el("div", "note", "<b>上回说到</b>" + e.recap));
    }
    (e.paras || []).forEach((p) => inner.appendChild(el("p", "paragraph", p)));
    if (e.imageNote) {
      inner.appendChild(el("div", "note", "<b>看图</b>" + e.imageNote));
    }
    if (e.question) {
      inner.appendChild(el("div", "ask", "<b>想一想</b>" + e.question));
    }
    if (e.key) {
      inner.appendChild(el("div", "key", "◆ " + e.key));
    }
    if (e.next) {
      const nx = nextLive(e.id);
      const box = el("div", "next");
      box.innerHTML =
        "<b>下一集</b><br>" +
        e.next +
        (nx ? '<br><span class="btn-next" id="go-next">听下一集：' + nx.title + "</span>" : "");
      inner.appendChild(box);
      setTimeout(() => {
        const g = $("#go-next");
        if (g) g.onclick = () => openStory(nx.id, true);
      }, 0);
    }

    view.classList.add("open");
    view.scrollTop = 0;
    if (play) playEpisode(e);
    else loadEpisode(e);
  }

  function closeStory() {
    $("#story").classList.remove("open");
  }

  function loadEpisode(e) {
    audio.src = "audio/" + e.id + ".mp3";
    $("#player").classList.add("show");
    syncPlayerHeight();
    $("#p-title").textContent = e.title;
    const saved = progress[e.id] || 0;
    audio.addEventListener(
      "loadedmetadata",
      () => {
        if (saved > 3 && saved < audio.duration - 5) audio.currentTime = saved;
        updateBar();
      },
      { once: true }
    );
    updateBar();
    setMediaSession(e);
  }

  function playEpisode(e) {
    loadEpisode(e);
    audio.play().catch(() => {
      toast("点一下播放键就能听");
    });
    lastPlayed = e.id;
    memo.set("ht.last", e.id);
    $("#p-title").textContent = e.title;
  }

  function togglePlay() {
    if (!cur) return;
    if (!audio.src) loadEpisode(cur);
    if (audio.paused) {
      audio.play().catch(() => toast("点一下播放键就能听"));
      lastPlayed = cur.id;
      memo.set("ht.last", cur.id);
    } else audio.pause();
  }

  function updateBar() {
    const d = audio.duration || durOf(cur && cur.id) || 0;
    const t = audio.currentTime || 0;
    $("#bar-i").style.width = d ? Math.min(100, (t / d) * 100) + "%" : "0%";
    $("#p-time").textContent = fmt(t) + " / " + fmt(d);
    $("#btn-play").textContent = audio.paused ? "▶" : "❚❚";
  }

  function saveProgress() {
    if (!cur) return;
    const t = audio.currentTime;
    if (t > 2) {
      progress[cur.id] = t;
      memo.set(LS.prog, progress);
    }
  }

  /* 播放条实际多高，正文就留多少底边，免得挡住字 */
  function syncPlayerHeight() {
    const p = $("#player");
    const h = p && p.classList.contains("show") ? p.offsetHeight : 0;
    document.documentElement.style.setProperty("--player-h", (h ? h + 10 : 88) + "px");
  }
  window.addEventListener("resize", syncPlayerHeight);

  function setMediaSession(e) {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: e.title,
        artist: e.sub || "",
        album: DATA.meta.title,
        artwork: e.image ? [{ src: e.image, sizes: "512x512" }] : []
      });
      navigator.mediaSession.setActionHandler("play", () => audio.play());
      navigator.mediaSession.setActionHandler("pause", () => audio.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        const p = prevLive(cur.id);
        if (p) openStory(p.id, true);
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        const n = nextLive(cur.id);
        if (n) openStory(n.id, true);
      });
    } catch (err) {}
  }

  audio.addEventListener("timeupdate", () => {
    updateBar();
    if (Math.floor(audio.currentTime) % 5 === 0) saveProgress();
  });
  audio.addEventListener("play", updateBar);
  audio.addEventListener("pause", () => {
    updateBar();
    saveProgress();
  });
  audio.addEventListener("ended", () => {
    saveProgress();
    const n = nextLive(cur && cur.id);
    if (autoplay && n) {
      openStory(n.id, true);
    } else {
      updateBar();
    }
  });

  /* ---------- 提示 ---------- */  let toastTimer;
  function toast(msg) {
    let t = $("#toast");
    if (!t) {
      t = el("div", "toast");
      t.id = "toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $("#btn-play").onclick = togglePlay;
    $("#btn-prev").onclick = () => {
      if (!cur) return;
      const p = prevLive(cur.id);
      if (p) openStory(p.id, true);
      else toast("这是第一集");
    };
    $("#btn-next").onclick = () => {
      if (!cur) return;
      const n = nextLive(cur.id);
      if (n) openStory(n.id, true);
      else toast("已经是最后一集了");
    };
    $("#btn-back15").onclick = () => {
      audio.currentTime = Math.max(0, audio.currentTime - 15);
    };
    $("#speed").onclick = () => {
      const steps = [0.8, 1, 1.2];
      let i = steps.indexOf(audio.playbackRate || 1);
      i = (i + 1) % steps.length;
      audio.playbackRate = steps[i];
      $("#speed").textContent = steps[i] + " 倍速";
      memo.set("ht.speed", steps[i]);
    };
    $("#autoplay").onclick = () => {
      autoplay = !autoplay;
      memo.set("ht.auto", autoplay);
      setAutoplayUI();
      toast(autoplay ? "连着听：开" : "连着听：关");
    };
    $("#btn-a").onclick = () => {
      fsIdx = (fsIdx + 1) % FS.length;
      applyFs();
      toast("字号：" + (fsIdx === 0 ? "小" : fsIdx === 1 ? "中" : "大"));
    };
    $("#btn-dark").onclick = () => {
      memo.set(LS.dark, !memo.get(LS.dark, false));
      applyDark();
    };

    // 拖动进度
    const barWrap = $("#bar-wrap");
    let dragging = false;
    const seek = (ev) => {
      const r = barWrap.getBoundingClientRect();
      const x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      const p = Math.max(0, Math.min(1, x / r.width));
      if (audio.duration) {
        audio.currentTime = p * audio.duration;
        updateBar();
      }
    };
    barWrap.addEventListener("touchstart", (e) => {
      dragging = true;
      seek(e);
    });
    barWrap.addEventListener("touchmove", (e) => {
      if (dragging) {
        e.preventDefault();
        seek(e);
      }
    });
    barWrap.addEventListener("touchend", () => {
      dragging = false;
      saveProgress();
    });
    barWrap.addEventListener("click", seek);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeStory();
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      }
    });
  }

  /* ---------- 启动 ---------- */
  applyFs();
  applyDark();
  setAutoplayUI();
  renderList();
  bind();

  // 直接分享某一集：#s1e01
  const deep = (location.hash || "").replace("#", "").trim();
  if (deep && byId[deep]) setTimeout(() => openStory(deep, false), 60);

  // 离线：注册 Service Worker（放到服务器上才生效）
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
  const sp = memo.get("ht.speed", 1);
  audio.playbackRate = sp;
  $("#speed").textContent = sp + " 倍速";

  window.addEventListener("beforeunload", saveProgress);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveProgress();
  });
})();
