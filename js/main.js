/* =========================================================
   GALHA — interações e animações
   GSAP + ScrollTrigger + SplitText + Lenis (com fallback)
   ========================================================= */
(() => {
  const html = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const hasGsap = !!(window.gsap && window.ScrollTrigger);
  const animate = hasGsap && !reduced;

  if (!animate) html.classList.add("no-anim");

  /* ---------------- Smooth scroll ---------------- */
  let lenis = null;
  if (animate && window.Lenis) {
    lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  if (hasGsap) gsap.registerPlugin(ScrollTrigger, ...(window.SplitText ? [SplitText] : []));

  const scrollToTarget = (target) => {
    const el = typeof target === "string" ? $(target) : target;
    if (!el) return;
    if (lenis) lenis.scrollTo(el, { offset: el.id === "top" ? 0 : -40, duration: 1.6 });
    else el.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  };
  $$('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => {
      const id = a.getAttribute("href");
      if (id.length < 2) return;
      const el = $(id);
      if (!el) return;
      e.preventDefault();
      closeMenu();
      scrollToTarget(el);
    })
  );

  // modal 3D aberto: pausa a rolagem suave da página
  window.addEventListener("galha:modal", (e) => lenis && (e.detail ? lenis.stop() : lenis.start()));

  /* ---------------- Mobile menu ---------------- */
  const burger = $(".nav__burger");
  function closeMenu() {
    if (!html.classList.contains("menu-open")) return;
    html.classList.remove("menu-open");
    burger.setAttribute("aria-expanded", "false");
    $(".menu").setAttribute("aria-hidden", "true");
    lenis && lenis.start();
  }
  burger.addEventListener("click", () => {
    const open = !html.classList.contains("menu-open");
    html.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    $(".menu").setAttribute("aria-hidden", String(!open));
    lenis && (open ? lenis.stop() : lenis.start());
  });

  /* ---------------- Animated waves (SVG) ---------------- */
  const waves = $$("svg.wave, svg.wave--hero").map((svg) => {
    const vb = svg.viewBox.baseVal;
    return {
      svg,
      W: vb.width,
      H: vb.height,
      visible: true,
      paths: $$("path[data-wave]", svg).map((p) => ({ el: p, o: JSON.parse(p.dataset.wave) })),
    };
  });
  const N = 28;
  function wavePath(o, W, H, t) {
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * W;
      const k = (x / W) * Math.PI * 2;
      const y =
        o.base +
        o.amp * Math.sin(k * o.freq + t * o.speed + o.phase) +
        o.amp * 0.32 * Math.sin(k * o.freq * 2.3 + t * o.speed * 1.4 + o.phase * 1.7);
      pts.push([x, y]);
    }
    let d = `M${pts[0][0]},${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` T${last[0]},${last[1].toFixed(1)}`;
    if (o.stroke) return d;
    return o.invert ? `${d} L${W},0 L0,0 Z` : `${d} L${W},${H} L0,${H} Z`;
  }
  const drawWaves = (t) => {
    for (const w of waves) {
      if (!w.visible) continue;
      for (const p of w.paths) p.el.setAttribute("d", wavePath(p.o, w.W, w.H, t));
    }
  };
  drawWaves(0);
  if (!reduced) {
    const io = new IntersectionObserver((ents) =>
      ents.forEach((e) => {
        const w = waves.find((w) => w.svg === e.target);
        if (w) w.visible = e.isIntersecting;
      })
    );
    waves.forEach((w) => io.observe(w.svg));
    const loop = (now) => {
      drawWaves(now / 1000);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* ---------------- Nav: solid / theme / hide ---------------- */
  const nav = $(".nav");
  const darkSections = $$("[data-theme='dark']");
  let lastY = 0;
  const onScrollNav = () => {
    const y = window.scrollY;
    nav.classList.toggle("is-solid", y > 60);
    nav.classList.toggle("is-hidden", y > lastY && y > 500 && !html.classList.contains("menu-open"));
    lastY = y;
    const probe = nav.offsetHeight / 2;
    const overDark = darkSections.some((s) => {
      const r = s.getBoundingClientRect();
      return r.top <= probe && r.bottom >= probe;
    });
    nav.classList.toggle("is-dark", overDark);
    const max = document.documentElement.scrollHeight - innerHeight;
    progressBar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
  };
  const progressBar = $(".progress span");
  addEventListener("scroll", onScrollNav, { passive: true });
  onScrollNav();

  // link ativo
  const sectionLinks = $$('.nav__links a[href^="#"]');
  const sectionIO = new IntersectionObserver(
    (ents) =>
      ents.forEach((e) => {
        if (!e.isIntersecting) return;
        sectionLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + e.target.id));
      }),
    { rootMargin: "-45% 0px -50% 0px" }
  );
  sectionLinks.forEach((a) => {
    const s = $(a.getAttribute("href"));
    s && sectionIO.observe(s);
  });

  /* ---------------- Tabs (plantas) ---------------- */
  const tabs = $$(".tabs [role=tab]");
  const ink = $(".tabs__ink");
  const placeInk = (btn) => {
    ink.style.width = btn.offsetWidth + "px";
    ink.style.transform = `translateX(${btn.offsetLeft}px)`;
    ink.style.top = btn.offsetTop + "px";
    ink.style.height = btn.offsetHeight + "px";
  };
  tabs.forEach((btn) =>
    btn.addEventListener("click", () => {
      tabs.forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
      $$(".plan").forEach((p) => p.classList.toggle("is-active", p.dataset.panel === btn.dataset.tab));
      placeInk(btn);
    })
  );
  const placeActiveInk = () => placeInk($(".tabs [aria-selected=true]"));
  placeActiveInk();
  addEventListener("resize", placeActiveInk);
  document.fonts && document.fonts.ready.then(placeActiveInk);

  /* ---------------- Cortes: técnico / ilustrado ---------------- */
  $$(".cut").forEach((cut) =>
    $$(".cut__switch button", cut).forEach((b) =>
      b.addEventListener("click", () => {
        $$(".cut__switch button", cut).forEach((x) => x.classList.toggle("is-on", x === b));
        $$(".cut__img", cut).forEach((img) => img.classList.toggle("is-on", img.dataset.view === b.dataset.view));
      })
    )
  );

  /* ---------------- Lightbox ---------------- */
  const lb = $(".lightbox");
  const lbImg = $("img", lb);
  const lbCap = $("figcaption", lb);
  let group = [], idx = 0, lastFocus = null;
  const show = (i) => {
    idx = (i + group.length) % group.length;
    const f = group[idx];
    const img = $("img", f);
    lbImg.src = img.currentSrc || img.src;
    lbImg.alt = img.alt;
    lbCap.textContent = f.dataset.caption || "";
    $$(".lightbox__nav", lb).forEach((b) => (b.hidden = group.length < 2));
  };
  const openLb = (fig) => {
    group = $$(`[data-lightbox="${fig.dataset.lightbox}"]`);
    lastFocus = document.activeElement;
    show(group.indexOf(fig));
    lb.hidden = false;
    requestAnimationFrame(() => lb.classList.add("is-open"));
    lenis && lenis.stop();
    $(".lightbox__close").focus();
  };
  const closeLb = () => {
    lb.classList.remove("is-open");
    setTimeout(() => (lb.hidden = true), 350);
    lenis && lenis.start();
    lastFocus && lastFocus.focus();
  };
  $$("[data-lightbox]").forEach((f) => {
    f.tabIndex = 0;
    f.setAttribute("role", "button");
    f.addEventListener("click", () => (f.dataset.v3d && window.GALHA3D ? window.GALHA3D.open(f.dataset.v3d, f) : openLb(f)));
    f.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openLb(f)));
  });
  $(".lightbox__close").addEventListener("click", closeLb);
  $(".lightbox__prev").addEventListener("click", () => show(idx - 1));
  $(".lightbox__next").addEventListener("click", () => show(idx + 1));
  lb.addEventListener("click", (e) => e.target === lb && closeLb());
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (!lb.hidden) closeLb(); closeMenu(); }
    if (lb.hidden) return;
    if (e.key === "ArrowRight") show(idx + 1);
    if (e.key === "ArrowLeft") show(idx - 1);
  });
  let tx = 0;
  lb.addEventListener("touchstart", (e) => (tx = e.touches[0].clientX), { passive: true });
  lb.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - tx;
    if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
  });

  /* ---------------- Detalhes: carrossel nativo + abrir em 3D ---------------- */
  (function details() {
    const track = $(".details__track");
    if (!track) return;
    const prev = $(".details__prev"), next = $(".details__next");
    const step = () => ($(".det", track).offsetWidth + 24) * (innerWidth > 1300 ? 2 : 1);
    const upd = () => {
      prev.disabled = track.scrollLeft < 8;
      next.disabled = track.scrollLeft > track.scrollWidth - track.clientWidth - 8;
    };
    prev.addEventListener("click", () => track.scrollBy({ left: -step(), behavior: "smooth" }));
    next.addEventListener("click", () => track.scrollBy({ left: step(), behavior: "smooth" }));
    track.addEventListener("scroll", upd, { passive: true });
    addEventListener("resize", upd);
    upd();
    // arrastar com o mouse
    let d = null;
    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse") return;
      d = { x: e.clientX, sl: track.scrollLeft, moved: 0 };
    });
    addEventListener("pointermove", (e) => {
      if (!d) return;
      const dx = e.clientX - d.x;
      d.moved = Math.max(d.moved, Math.abs(dx));
      if (d.moved > 5) { track.classList.add("is-drag"); track.scrollLeft = d.sl - dx; }
    });
    addEventListener("pointerup", () => {
      if (!d) return;
      const moved = d.moved;
      d = null;
      setTimeout(() => track.classList.remove("is-drag"), 0);
      if (moved > 5) track._justDragged = true, setTimeout(() => (track._justDragged = false), 50);
    });
    $$(".det", track).forEach((card) => {
      const open = () => !track._justDragged && window.GALHA3D && window.GALHA3D.open(card.dataset.v3d, card);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open()));
    });
  })();
  $$(".model__full").forEach((b) => b.addEventListener("click", () => window.GALHA3D && window.GALHA3D.open("building", b)));

  /* ---------------- Pavimentos: chips + maquete 3D ---------------- */
  // A maquete (js/model3d.js) escuta "galha:floor" e emite "galha:pick".
  const chips = $$(".floor-chips button");
  const desktopFloors = matchMedia("(min-width: 1101px)");
  let currentFloor = "all";
  const setFloor = (n, from) => {
    if (n === currentFloor) return;
    currentFloor = n;
    chips.forEach((b) => b.classList.toggle("is-active", b.dataset.floor === n));
    $$(".axon__floor").forEach((img) => img.classList.toggle("is-active", img.dataset.floor === n));
    $(".axon") && $(".axon").classList.toggle("has-active", n !== "all");
    if (from !== "model") window.dispatchEvent(new CustomEvent("galha:floor", { detail: n }));
  };
  const floorIO = new IntersectionObserver(
    (ents) => ents.forEach((e) => e.isIntersecting && desktopFloors.matches && setFloor(e.target.dataset.floor)),
    { rootMargin: "-45% 0px -45% 0px" }
  );
  $$(".floor").forEach((f) => floorIO.observe(f));
  chips.forEach((b) => b.addEventListener("click", () => {
    setFloor(b.dataset.floor);
    if (desktopFloors.matches && b.dataset.floor !== "all") scrollToTarget($(`.floor[data-floor="${b.dataset.floor}"]`));
  }));
  window.addEventListener("galha:pick", (e) => {
    const n = e.detail;
    setFloor(n, "model");
    if (desktopFloors.matches && n !== "all") scrollToTarget($(`.floor[data-floor="${n}"]`));
  });

  /* ---------------- Árvore do conceito (interativa) ---------------- */
  const tree = $("[data-tree]");
  if (tree) {
    const info = $(".tree__info");
    const tags = $$(".tree__tag", tree);
    const pick = (k) => {
      tags.forEach((t) => t.classList.toggle("is-on", t.dataset.k === k));
      $$(".tstem[data-k], .tdot", tree).forEach((el) => el.classList.toggle("is-on", el.dataset.k === k));
      const tag = tags.find((t) => t.dataset.k === k);
      if (!tag) return;
      $(".tree__info-k", info).textContent = tag.textContent;
      const t = $(".tree__info-t", info);
      t.textContent = tag.dataset.t;
      if (animate) gsap.fromTo([$(".tree__info-k", info), t], { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.06, ease: "power3.out" });
    };
    tags.forEach((t) => {
      t.addEventListener("click", () => pick(t.dataset.k));
      if (finePointer) t.addEventListener("pointerenter", () => pick(t.dataset.k));
    });
    $$(".tdot", tree).forEach((d) => d.addEventListener("click", () => pick(d.dataset.k)));
    tree._pick = pick;
  }

  /* ---------------- Flipbook (HQ) ---------------- */
  (function flipbook() {
    const book = $(".book");
    if (!book) return;
    const figs = $$(".comic__pages figure");
    const pages = figs.map((f) => ({ src: $("img", f).getAttribute("src"), alt: $("img", f).alt, cap: f.dataset.caption }));
    const btnPrev = $(".book__prev"), btnNext = $(".book__next"), count = $(".book__count");
    const chapterBtns = $$(".chapters button");
    const singleMQ = matchMedia("(max-width: 760px)");
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    let sheets = [], leaves = [], flipped = 0, busy = false, single = false;
    let loadedBook = false;

    const face = (side, p) => {
      const el = document.createElement("div");
      el.className = "face face--" + side;
      if (p === "back") {
        el.classList.add("face--blank");
        el.innerHTML = '<img src="assets/img/logo-galha-light.png" alt="" />';
      } else if (p === "paper") el.classList.add("face--paper");
      else {
        el.innerHTML = `<img ${loadedBook ? "src" : "data-src"}="${pages[p].src}" alt="${pages[p].alt}" decoding="async" />`;
        if (side === "front") el.insertAdjacentHTML("beforeend", '<span class="corner"></span>');
      }
      return el;
    };

    function build(keepPage = 0) {
      single = singleMQ.matches;
      book.classList.toggle("is-single", single);
      book.innerHTML = "";
      sheets = [];
      if (single) pages.forEach((_, i) => sheets.push([i, "paper"]));
      else for (let i = 0; i < pages.length; i += 2) sheets.push([i, i + 1 < pages.length ? i + 1 : "back"]);
      leaves = sheets.map(([f, b], k) => {
        const leaf = document.createElement("div");
        leaf.className = "sheet" + (k === 0 ? " is-cover" : "");
        leaf.append(face("front", f), face("back", b));
        leaf._a = 0;
        book.append(leaf);
        return leaf;
      });
      flipped = pageToFlipped(keepPage);
      leaves.forEach((l, k) => setAngle(l, k < flipped ? -180 : 0));
      layout();
    }

    const pageToFlipped = (p) => (single ? p : p % 2 === 0 ? p / 2 : (p + 1) / 2);
    const setAngle = (leaf, a) => {
      leaf._a = a;
      leaf.style.setProperty("--a", a);
      leaf.style.setProperty("--s", (Math.sin((Math.abs(a) * Math.PI) / 180) * 0.9).toFixed(3));
    };

    function visiblePages() {
      if (single) return [flipped < pages.length ? flipped : pages.length - 1];
      const out = [];
      if (flipped > 0) out.push(sheets[flipped - 1][1]);
      if (flipped < sheets.length) out.push(sheets[flipped][0]);
      return out.filter((p) => typeof p === "number");
    }

    function layout() {
      const S = sheets.length;
      leaves.forEach((l, k) => {
        l.style.zIndex = k < flipped ? k + 1 : 2 * S - k;
        l.classList.toggle("is-top", k === flipped);
        l.classList.toggle("is-gone", single && k < flipped);
      });
      book.classList.toggle("at-start", flipped === 0);
      book.classList.toggle("at-end", flipped === S);
      btnPrev.disabled = flipped === 0;
      btnNext.disabled = single ? flipped >= S - 1 : flipped === S;
      const vis = visiblePages();
      const label = (p) => (p === 0 ? "Capa" : p === pages.length - 1 ? "Fim" : String(p).padStart(2, "0"));
      count.innerHTML = vis.length
        ? `<b>${vis.map(label).join(" · ")}</b> &nbsp;/&nbsp; ${String(pages.length - 2).padStart(2, "0")} capítulos`
        : "<b>Contracapa</b>";
      chapterBtns.forEach((b) => b.classList.toggle("is-on", vis.includes(+b.dataset.page)));
    }

    function animateLeaf(k, to, dur = 900, z = 1000) {
      const leaf = leaves[k];
      const from = leaf._a;
      leaf.classList.remove("is-gone");
      leaf.style.zIndex = z;
      return new Promise((res) => {
        if (reduced) { setAngle(leaf, to); return res(); }
        const t0 = performance.now();
        const d = dur * (Math.abs(to - from) / 180 || 0.01);
        const step = (now) => {
          const t = Math.min(1, (now - t0) / d);
          setAngle(leaf, from + (to - from) * ease(t));
          t < 1 ? requestAnimationFrame(step) : res();
        };
        requestAnimationFrame(step);
      });
    }

    async function next() {
      const max = single ? sheets.length - 1 : sheets.length;
      if (busy || flipped >= max) return;
      busy = true;
      await animateLeaf(flipped, -180);
      flipped++; busy = false; layout();
    }
    async function prev() {
      if (busy || flipped <= 0) return;
      busy = true;
      await animateLeaf(flipped - 1, 0);
      flipped--; busy = false; layout();
    }
    async function goTo(p) {
      const target = pageToFlipped(p);
      if (busy || target === flipped) return;
      busy = true;
      const dir = target > flipped ? 1 : -1;
      const jobs = [];
      let i = 0;
      while (flipped !== target) {
        const k = dir > 0 ? flipped : flipped - 1;
        const delay = i++ * 110;
        jobs.push(new Promise((r) => setTimeout(() => animateLeaf(k, dir > 0 ? -180 : 0, 700, 1000 + i).then(r), delay)));
        flipped += dir;
      }
      await Promise.all(jobs);
      busy = false; layout();
    }

    /* arrastar / clicar */
    let drag = null;
    book.addEventListener("pointerdown", (e) => {
      if (busy || e.button !== 0) return;
      const r = book.getBoundingClientRect();
      const x = e.clientX - r.left;
      const forward = single ? x > r.width * 0.35 : x > r.width / 2;
      const max = single ? sheets.length - 1 : sheets.length;
      if (forward && flipped >= max) return;
      if (!forward && flipped <= 0) return;
      const k = forward ? flipped : flipped - 1;
      drag = { k, forward, x0: e.clientX, moved: 0, w: single ? r.width : r.width / 2, p: 0 };
      leaves[k].classList.add("is-drag");
      leaves[k].classList.remove("is-gone");
      leaves[k].style.zIndex = 1000;
      book.setPointerCapture(e.pointerId);
    });
    book.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x0;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      if (drag.moved < 6) return;
      drag.p = Math.min(1, Math.max(0, (drag.forward ? -dx : dx) / (drag.w * 1.3)));
      setAngle(leaves[drag.k], drag.forward ? -180 * drag.p : -180 * (1 - drag.p));
    });
    const endDrag = async () => {
      if (!drag) return;
      const { k, forward, moved, p } = drag;
      drag = null;
      leaves[k].classList.remove("is-drag");
      const complete = moved < 6 || p > 0.3;
      busy = true;
      if (forward) {
        await animateLeaf(k, complete ? -180 : 0, 750);
        if (complete) flipped++;
      } else {
        await animateLeaf(k, complete ? 0 : -180, 750);
        if (complete) flipped--;
      }
      busy = false; layout();
    };
    book.addEventListener("pointerup", endDrag);
    book.addEventListener("pointercancel", endDrag);

    btnNext.addEventListener("click", next);
    btnPrev.addEventListener("click", prev);
    chapterBtns.forEach((b) => b.addEventListener("click", () => goTo(+b.dataset.page)));
    book.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
      if (e.key === "Enter") zoom();
    });
    function zoom() {
      const vis = visiblePages();
      const p = vis.length ? vis[vis.length - 1] : pages.length - 1;
      openLb(figs[p]);
    }
    $(".book__zoom").addEventListener("click", zoom);

    // pré-carrega as páginas quando a seção se aproxima
    const pre = new IntersectionObserver((ents) => {
      if (!ents[0].isIntersecting) return;
      loadedBook = true;
      $$("img[data-src]", book).forEach((img) => { img.src = img.dataset.src; img.removeAttribute("data-src"); });
      pre.disconnect();
    }, { rootMargin: "800px" });
    pre.observe(book);

    singleMQ.addEventListener("change", () => build(visiblePages()[0] || 0));
    build(0);
  })();

  /* ---------------- Contadores ---------------- */
  const fmt =(v, el) => {
    const dec = +(el.dataset.dec || 0);
    return v.toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  };
  const counters = $$("[data-count]");
  if (!animate) counters.forEach((el) => (el.textContent = fmt(+el.dataset.count, el)));

  /* ---------------- Botões magnéticos + tilt (só mouse) ---------------- */
  if (animate && finePointer) {
    $$(".magnetic").forEach((m) => {
      const mx = gsap.quickTo(m, "x", { duration: 0.6, ease: "elastic.out(1, .4)" });
      const my = gsap.quickTo(m, "y", { duration: 0.6, ease: "elastic.out(1, .4)" });
      m.addEventListener("pointermove", (e) => {
        const r = m.getBoundingClientRect();
        mx((e.clientX - r.left - r.width / 2) * 0.3);
        my((e.clientY - r.top - r.height / 2) * 0.3);
      });
      m.addEventListener("pointerleave", () => { mx(0); my(0); });
    });
    $$(".det, .case__img, .partido__card, .cut").forEach((el) => {
      gsap.set(el, { transformPerspective: 900 });
      const rx = gsap.quickTo(el, "rotationX", { duration: 0.6, ease: "power3" });
      const ry = gsap.quickTo(el, "rotationY", { duration: 0.6, ease: "power3" });
      const k = el.classList.contains("partido__card") ? 3 : 6;
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        ry(((e.clientX - r.left) / r.width - 0.5) * k);
        rx(-((e.clientY - r.top) / r.height - 0.5) * k);
      });
      el.addEventListener("pointerleave", () => { rx(0); ry(0); });
    });
  }

  /* ---------------- Filme de apresentação (YouTube) ---------------- */
  (() => {
    const film = $(".film");
    if (!film) return;
    const frame = $(".film__frame", film), play = $(".film__play", film);
    const id = frame.dataset.yt;
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) film.classList.add("is-in"); }), { threshold: 0.35 });
    io.observe(frame);
    play.addEventListener("click", () => {
      const f = document.createElement("iframe");
      f.className = "film__yt";
      f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
      f.title = "Filme de apresentação do GALHA";
      f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      f.allowFullscreen = true;
      f.referrerPolicy = "strict-origin-when-cross-origin";
      frame.appendChild(f);
      film.classList.add("is-playing");
    });
  })();

  /* ========================================================
     A partir daqui: apenas com GSAP disponível
     ======================================================== */
  if (!animate) {
    $(".loader") && $(".loader").remove();
    return;
  }

  const Split = window.SplitText;

  /* ---------------- Preloader ---------------- */
  const loader = $(".loader");
  const countEl = $(".loader__count span");
  const bar = $(".loader__bar span");
  const critical = [$(".hero__media img"), ...$$(".loader img")];
  let loaded = 0;
  const prog = { v: 0 };
  lenis && lenis.stop();
  html.style.overflow = "hidden";

  const loadTween = gsap.to(prog, {
    v: 100,
    duration: 2.2,
    ease: "power2.inOut",
    paused: true,
    onUpdate: () => {
      countEl.textContent = Math.round(prog.v);
      bar.style.width = prog.v + "%";
    },
    onComplete: reveal,
  });
  gsap.from(".loader__logo", { y: 30, opacity: 0, scale: 0.9, duration: 1.1, ease: "expo.out" });
  const ready = Promise.all(
    critical.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; })))
  );
  Promise.race([ready, new Promise((r) => setTimeout(r, 4000))]).then(() => loadTween.play());
  setTimeout(() => loadTween.play(), 300);

  function reveal() {
    const tl = gsap.timeline({
      onComplete: () => {
        loader.remove();
        html.style.overflow = "";
        lenis && lenis.start();
        ScrollTrigger.refresh();
      },
    });
    tl.to(".loader__inner", { y: -40, opacity: 0, duration: 0.6, ease: "power3.in" })
      .to(loader, { yPercent: -100, duration: 1.1, ease: "expo.inOut" }, "-=.1")
      .add(heroIntro(), "-=.65");
  }

  /* ---------------- Hero ---------------- */
  let heroChars = $$(".hero__title-line");
  if (Split) {
    const st = new Split(".hero__title-line", { type: "chars", charsClass: "hc" });
    heroChars = st.chars;
  }
  gsap.set(heroChars, { yPercent: 110 });
  gsap.set([".hero__eyebrow", ".hero__sub", ".hero__meta", ".hero__scroll"], { opacity: 0, y: 30 });
  gsap.set(".nav", { yPercent: -100, opacity: 0 });

  function heroIntro() {
    return gsap
      .timeline()
      .fromTo(".hero__media img", { scale: 1.25 }, { scale: 1, duration: 2.4, ease: "expo.out" }, 0)
      .to(heroChars, { yPercent: 0, duration: 1.3, stagger: 0.07, ease: "expo.out" }, 0.2)
      .to(".hero__eyebrow", { opacity: 1, y: 0, duration: 1, ease: "expo.out" }, 0.4)
      .to(".hero__sub", { opacity: 1, y: 0, duration: 1.1, ease: "expo.out" }, 0.6)
      .to(".hero__meta", { opacity: 1, y: 0, duration: 1.1, ease: "expo.out" }, 0.75)
      .to(".hero__scroll", { opacity: 1, y: 0, duration: 1, ease: "expo.out" }, 0.9)
      .to(".nav", { yPercent: 0, opacity: 1, duration: 1, ease: "expo.out" }, 0.7)
      .from(".wave--hero", { yPercent: 60, duration: 1.6, ease: "expo.out" }, 0.1);
  }

  gsap.to(".hero__media img", {
    yPercent: 12,
    ease: "none",
    scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true },
  });
  gsap.to(".hero__content", {
    yPercent: -30,
    opacity: 0,
    ease: "none",
    scrollTrigger: { trigger: ".hero", start: "top top", end: "70% top", scrub: true },
  });

  /* ---------------- Section heads ---------------- */
  $$(".section-head").forEach((head) => {
    const h = $(".h-section", head);
    if (Split && h) {
      const s = new Split(h, { type: "chars", mask: "chars" });
      gsap.from(s.chars, {
        yPercent: 100,
        duration: 1,
        stagger: 0.03,
        ease: "expo.out",
        scrollTrigger: { trigger: head, start: "top 85%" },
      });
    }
    ScrollTrigger.create({ trigger: head, start: "top 85%", once: true, onEnter: () => head.classList.add("is-in") });
  });

  /* ---------------- Reveal genérico ---------------- */
  ScrollTrigger.batch("[data-reveal]:not(.section-head)", {
    start: "top 88%",
    once: true,
    onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1.2, stagger: 0.12, ease: "expo.out", overwrite: true }),
  });
  gsap.set(".section-head[data-reveal]", { opacity: 1, y: 0 });
  $$("[data-stagger]").forEach((list) =>
    gsap.to(list.children, {
      opacity: 1,
      y: 0,
      duration: 1,
      stagger: 0.1,
      ease: "expo.out",
      scrollTrigger: { trigger: list, start: "top 85%", once: true },
    })
  );

  /* ---------------- Manifesto: palavras acendem ---------------- */
  const manifesto = $("[data-words]");
  if (manifesto && Split) {
    const s = new Split(manifesto, { type: "words", wordsClass: "w" });
    gsap.to(s.words, {
      opacity: 1,
      stagger: 0.1,
      ease: "none",
      scrollTrigger: { trigger: manifesto, start: "top 80%", end: "bottom 45%", scrub: true },
    });
  } else if (manifesto) manifesto.style.opacity = 1;

  /* ---------------- Croqui do edifício (desenho) ---------------- */
  gsap.to(".intro__sketch img", {
    clipPath: "inset(0 0% 0 0)",
    ease: "none",
    scrollTrigger: { trigger: ".intro__sketch", start: "top 85%", end: "bottom 60%", scrub: 1 },
  });

  /* ---------------- Contadores ---------------- */
  counters.forEach((el) => {
    const end = +el.dataset.count;
    const o = { v: 0 };
    ScrollTrigger.create({
      trigger: el,
      start: "top 90%",
      once: true,
      onEnter: () =>
        gsap.to(o, { v: end, duration: 2, ease: "power3.out", onUpdate: () => (el.textContent = fmt(o.v, el)) }),
    });
  });

  /* ---------------- Marquee com velocidade do scroll ---------------- */
  const mq = gsap.to(".marquee__track", { xPercent: -50, repeat: -1, duration: 28, ease: "none" });
  let mqTo = null;
  ScrollTrigger.create({
    trigger: ".marquee",
    start: "top bottom",
    end: "bottom top",
    onUpdate: (self) => {
      const v = self.getVelocity() / 300;
      const ts = gsap.utils.clamp(-6, 6, 1 + Math.abs(v)) * (self.direction === -1 ? -1 : 1);
      mqTo && mqTo.kill();
      gsap.set(mq, { timeScale: ts });
      mqTo = gsap.to(mq, { timeScale: self.direction === -1 ? -1 : 1, duration: 1.2, ease: "power2.out" });
    },
  });

  /* ---------------- Árvore: cresce uma vez e permanece ---------------- */
  if (tree) {
    $$(".tstem", tree).forEach((p) => {
      const L = p.getTotalLength();
      gsap.set(p, { strokeDasharray: L, strokeDashoffset: L });
    });
    gsap.set(".tleaf", { scale: 0, transformOrigin: "0% 50%" });
    gsap.set(".tdot", { scale: 0, transformOrigin: "50% 50%" });
    gsap.set(".tree__tag", { opacity: 0, y: 10 });
    const grow = gsap.timeline({ paused: true });
    grow
      .to(".tstem--main", { strokeDashoffset: 0, duration: 1.6, ease: "power2.inOut" })
      .to(".tstem:not(.tstem--main)", { strokeDashoffset: 0, duration: 0.9, stagger: 0.12, ease: "power2.out" }, 0.5)
      .to(".tleaf", { scale: 1, duration: 0.6, stagger: 0.05, ease: "back.out(2.2)" }, 1)
      .to(".tdot", { scale: 1, duration: 0.45, stagger: 0.08, ease: "back.out(3)" }, 1.1)
      .to(".tree__tag", { opacity: 1, y: 0, duration: 0.6, stagger: 0.08, ease: "expo.out" }, 1.25)
      .add(() => { if (tree._pick && !$(".tree__tag.is-on")) tree._pick("pessoas"); }, 2.1);
    ScrollTrigger.create({ trigger: tree, start: "top 75%", once: true, onEnter: () => grow.play() });
    gsap.to(".tree__leaves .tleaf", {
      rotation: "+=7",
      duration: 2.8,
      yoyo: true,
      repeat: -1,
      ease: "sine.inOut",
      stagger: { each: 0.25, from: "random" },
      delay: 3,
    });
  }

  /* ---------------- Ícones: leve flutuação ---------------- */
  $$(".icons img").forEach((img, i) =>
    gsap.to(img, { y: -6, duration: 2.4 + (i % 3) * 0.4, yoyo: true, repeat: -1, ease: "sine.inOut", delay: i * 0.2 })
  );

  /* ---------------- Lugar ---------------- */
  gsap.from(".map-circle", {
    scale: 0.6,
    rotate: -25,
    opacity: 0,
    duration: 1.6,
    ease: "expo.out",
    scrollTrigger: { trigger: ".place__map", start: "top 80%" },
  });
  gsap.to(".map-circle img", {
    scale: 1.05,
    ease: "none",
    scrollTrigger: { trigger: ".place", start: "top bottom", end: "bottom top", scrub: true },
  });

  /* ---------------- Partido: parallax ---------------- */
  gsap.fromTo(
    ".partido__media img",
    { yPercent: -10 },
    { yPercent: 0, ease: "none", scrollTrigger: { trigger: ".partido", start: "top bottom", end: "bottom top", scrub: true } }
  );

  /* ---------------- Estudos de caso: imagens com clip ---------------- */
  $$(".case__img").forEach((c) =>
    gsap.fromTo(
      c,
      { clipPath: "inset(18% 10% 18% 10% round 22px)" },
      { clipPath: "inset(0% 0% 0% 0% round 22px)", ease: "none", scrollTrigger: { trigger: c, start: "top 95%", end: "top 45%", scrub: 1 } }
    )
  );

  const mm = gsap.matchMedia();

  /* ---------------- Galerias dos pavimentos ---------------- */
  $$(".floor__gallery figure").forEach((f) =>
    gsap.fromTo(
      f,
      { clipPath: "inset(100% 0% 0% 0% round 16px)" },
      {
        clipPath: "inset(0% 0% 0% 0% round 16px)",
        duration: 1.3,
        ease: "expo.out",
        scrollTrigger: { trigger: f, start: "top 92%", once: true },
      }
    )
  );

  /* ---------------- Fachadas: desenho revelado ---------------- */
  $$("[data-wipe] img").forEach((img) =>
    gsap.to(img, {
      clipPath: "inset(0 0% 0 0)",
      ease: "none",
      scrollTrigger: { trigger: img, start: "top 85%", end: "top 35%", scrub: 1 },
    })
  );

  /* ---------------- Galeria (masonry) ---------------- */
  ScrollTrigger.batch(".masonry figure", {
    start: "top 92%",
    once: true,
    onEnter: (els) => {
      gsap.fromTo(
        els,
        { clipPath: "inset(100% 0% 0% 0% round 18px)" },
        { clipPath: "inset(0% 0% 0% 0% round 18px)", duration: 1.4, stagger: 0.12, ease: "expo.out" }
      );
      gsap.fromTo(els.map((e) => $("img", e)), { scale: 1.3 }, { scale: 1, duration: 1.8, stagger: 0.12, ease: "expo.out", clearProps: "transform" });
    },
  });
  gsap.set(".masonry figure", { clipPath: "inset(100% 0% 0% 0% round 18px)" });

  /* ---------------- Créditos ---------------- */
  gsap.fromTo(
    ".credits__giant",
    { yPercent: 40, opacity: 0 },
    { yPercent: 0, opacity: 1, ease: "none", scrollTrigger: { trigger: ".credits", start: "top 70%", end: "bottom bottom", scrub: 1 } }
  );
  gsap.from(".credits__logo", {
    y: 40,
    opacity: 0,
    rotate: -6,
    duration: 1.4,
    ease: "expo.out",
    scrollTrigger: { trigger: ".credits", start: "top 70%" },
  });

  // atualiza medidas quando as imagens lazy carregam
  let rTo;
  $$("img[loading=lazy]").forEach((img) =>
    img.addEventListener("load", () => {
      clearTimeout(rTo);
      rTo = setTimeout(() => ScrollTrigger.refresh(), 200);
    })
  );
  addEventListener("load", () => ScrollTrigger.refresh());
})();
