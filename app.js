(() => {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const isScreenshotMode = params.get('screenshot') === '1';
  const forceReducedMotion = params.get('reducedMotion') === '1';
  const queryP = params.has('p') ? parseFloat(params.get('p')) : null;
  const mediaReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const portraitMedia = window.matchMedia('(max-aspect-ratio: 4/5)');
  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

  const isReducedMotion = () => forceReducedMotion || mediaReduced.matches;
  const isPortraitMobile = () => portraitMedia.matches;

  // DOM References
  const loader = document.getElementById('stage-loader');
  const header = document.getElementById('corner-header');
  const brandHomeBtn = document.getElementById('brand-home-btn');

  const scenes = {
    s1: document.getElementById('scene-1'),
    s2: document.getElementById('scene-2'),
    s3: document.getElementById('scene-3'),
    s4: document.getElementById('scene-4'),
    s5: document.getElementById('scene-5'),
  };

  const layers = {
    s1Scene: document.getElementById('s1-scene'),
    s1Title: document.getElementById('cover-title-plane'),
    s1Mid: document.getElementById('s1-mid'),
    s1Near: document.getElementById('s1-near'),
    s2Scene: document.getElementById('s2-scene'),
    s2Mid: document.getElementById('s2-mid'),
    s2Near: document.getElementById('s2-near'),
    s3Scene: document.getElementById('s3-scene'),
    s3Mid: document.getElementById('s3-mid'),
    s3Near: document.getElementById('s3-near'),
    s4Scene: document.getElementById('s4-scene'),
    s5Scene: document.getElementById('s5-scene'),
    s5Mid: document.getElementById('s5-mid'),
    s5Near: document.getElementById('s5-near'),
    wipe23: document.getElementById('wipe-2-3'),
    wipe34: document.getElementById('wipe-3-4'),
    wipe45L: document.getElementById('wipe-4-5-left'),
    wipe45R: document.getElementById('wipe-4-5-right'),
  };

  const beats = {
    b1: document.getElementById('beat-1'),
    b2: document.getElementById('beat-2'),
    b3: document.getElementById('beat-3'),
    b4: document.getElementById('beat-4'),
    b5: document.getElementById('beat-5'),
  };

  // Timeline Windows (strictly aligned with QA chapters & transition seams)
  // Chapters:
  //   0.00 : Cover Title (no chrome, monumental Z-sandwiched title)
  //   0.06 : Scene 1 subtitle beat (rice stalks & brick landmark drifting)
  //   T1->2: 0.14 .. 0.20 (zoom push-through opening into smokeless hall)
  //   0.22..0.35 : Scene 2 (downdraft smokeless BBQ)
  //   T2->3: 0.36 .. 0.42 (one-way right->left solid walnut column wipe)
  //   0.44..0.57 : Scene 3 (unlimited oysters & 3-door meat cooler)
  //   T3->4: 0.58 .. 0.64 (one-way bottom->top solid natural-oak slab tilt wipe)
  //   0.66..0.79 : Scene 4 (3-in-1 feast)
  //   T4->5: 0.80 .. 0.86 (symmetrical parting dark walnut sliding doors)
  //   0.88..1.00 : Scene 5 (golden-hour finale & latest pricing)
  const T = {
    t12Start: 0.14,
    t12End: 0.20,
    t23Start: 0.36,
    t23End: 0.42,
    t34Start: 0.58,
    t34End: 0.64,
    t45Start: 0.80,
    t45End: 0.86,
  };

  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const norm = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => t * t * (3 - 2 * t);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  let targetP = 0;
  let currentP = 0;
  let pointerX = 0;
  let pointerY = 0;
  let smoothPX = 0;
  let smoothPY = 0;
  let rafId = null;

  function setSceneVisibility(el, visible) {
    if (!el) return;
    if (visible) {
      el.style.visibility = 'visible';
    } else {
      el.style.visibility = 'hidden';
      el.style.clipPath = 'none';
      el.style.opacity = '1';
      el.style.filter = 'none';
    }
  }

  function setLayerTransform(el, txPct, tyPct, scale = 1, opacity = 1, blurPx = 0) {
    if (!el) return;
    el.style.transform = `translate3d(${txPct.toFixed(3)}%, ${tyPct.toFixed(3)}%, 0) scale(${scale.toFixed(4)})`;
    el.style.opacity = String(opacity);
    el.style.filter = blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
  }

  function setBeatState(el, opacity, tyPx = 0) {
    if (!el) return;
    const isVisible = opacity > 0.01;
    el.style.opacity = opacity.toFixed(4);
    el.style.visibility = isVisible ? 'visible' : 'hidden';
    el.setAttribute('aria-hidden', isVisible ? 'false' : 'true');
    el.classList.toggle('is-active', opacity > 0.45);
    const baseTranslate = el.classList.contains('beat--finale') && window.innerWidth > 820 ? 'translateX(-50%) ' : '';
    el.style.transform = `${baseTranslate}translate3d(0, ${tyPx.toFixed(2)}px, 0)`;
  }

  function render(p) {
    const rm = isReducedMotion();
    const mob = isPortraitMobile();
    const px = rm || isCoarsePointer ? 0 : smoothPX;
    const py = rm || isCoarsePointer ? 0 : smoothPY;

    // 1. Minimal Corner Header (strictly hidden & inert at p = 0)
    const showHeader = p >= 0.03;
    if (showHeader) {
      header.classList.add('is-visible');
      header.removeAttribute('inert');
    } else {
      header.classList.remove('is-visible');
      header.setAttribute('inert', '');
    }

    // 2. Determine Active Scenes (strict zero pre-wipe flash boundaries)
    const s1Active = p < T.t12End;
    const s2Active = p >= T.t12Start && p < T.t23End;
    const s3Active = p >= T.t23Start && p < T.t34End;
    const s4Active = p >= T.t34Start && p < (T.t45Start + T.t45End) / 2;
    const s5Active = p >= (T.t45Start + T.t45End) / 2;

    setSceneVisibility(scenes.s1, s1Active);
    setSceneVisibility(scenes.s2, s2Active);
    setSceneVisibility(scenes.s3, s3Active);
    setSceneVisibility(scenes.s4, s4Active);
    setSceneVisibility(scenes.s5, s5Active);

    // Z-order stacking so incoming scene reveals cleanly over outgoing during wipes
    scenes.s1.style.zIndex = '5';
    scenes.s2.style.zIndex = '4';
    scenes.s3.style.zIndex = '6';
    scenes.s4.style.zIndex = '7';
    scenes.s5.style.zIndex = '8';

    // ------------------------------------------------------------------
    // SCENE 1: Opening Cover (p: 0.00 .. 0.20)
    // ------------------------------------------------------------------
    if (s1Active) {
      const u1 = norm(p, 0, T.t12Start);
      const t12 = norm(p, T.t12Start, T.t12End);
      const t12E = smoothstep(t12);

      // Slow scene zoom + gentle upward drift
      const sc1 = rm ? 1.02 : lerp(1.02, 1.12, u1) + lerp(0, 0.22, t12E);
      const s1Tx = rm ? 0 : lerp(0, -1.2, u1) + px * -0.9;
      const s1Ty = rm ? 0 : lerp(0, -1.5, u1) + py * -0.6;
      setLayerTransform(layers.s1Scene, s1Tx, s1Ty, sc1, 1, 0);

      // Monumental Z-Sandwiched Cover Title (drifts & fades out cleanly by p = 0.045)
      const titleFade = 1 - smoothstep(norm(p, 0.012, 0.045));
      const titleTy = rm ? 0 : lerp(0, -8, norm(p, 0, 0.05));
      setLayerTransform(layers.s1Title, px * 0.45, titleTy + py * 0.35, 1, titleFade, 0);

      // Midground real brick landmark silhouette (drifts faster than sky, pushes past on T1->2)
      const midScale = rm ? 1.02 : lerp(1.02, 1.16, u1) + lerp(0, 0.35, t12E);
      const midTy = rm ? 0 : lerp(0, 1.8, u1) + lerp(0, 10, t12E) + py * 0.7;
      setLayerTransform(layers.s1Mid, s1Tx * 1.15 + px * 0.55, midTy, midScale, 1, 0);

      // Near-lens sunlit Yilan rice stalks (tucked low at outer corners so tour bus & storefront read wide open)
      const nearScale = rm ? 1.0 : lerp(1.0, 1.24, u1) + lerp(0, 0.72, t12E);
      const nearBaseStart = mob ? 3.5 : 12.5;
      const nearBaseEnd = mob ? 9.5 : 18.5;
      const nearTy = rm ? nearBaseStart : lerp(nearBaseStart, nearBaseEnd, u1) + lerp(0, 24, t12E) + py * 1.5;
      const nearBlur = rm ? 0 : lerp(0, 5.5, t12E);
      setLayerTransform(layers.s1Near, px * 1.9, nearTy, nearScale, 1 - t12E * 0.4, nearBlur);

      // Scene 1 pushes forward & clears to reveal Scene 2 inside T1->2
      scenes.s1.style.opacity = String(1 - t12E);
      if (t12 > 0) {
        scenes.s1.style.clipPath = 'none';
      }
    }

    // Beat 1 subtitle (calm upper-left sky between p = 0.040 and 0.13)
    const b1In = smoothstep(norm(p, 0.040, 0.058));
    const b1Out = 1 - smoothstep(norm(p, 0.115, 0.138));
    setBeatState(beats.b1, b1In * b1Out, rm ? 0 : lerp(14, 0, b1In));

    // ------------------------------------------------------------------
    // SCENE 2: Recessed Downdraft Smokeless BBQ Hall (p: 0.14 .. 0.42)
    // ------------------------------------------------------------------
    if (s2Active) {
      const u2 = norm(p, T.t12End, T.t23Start);
      const sc2 = rm ? 1.04 : lerp(1.08, 1.02, u2);
      const tx2 = rm ? 0 : lerp(1.2, -1.8, u2) + px * -0.9;
      const ty2 = rm ? 0 : lerp(0.8, -0.8, u2) + py * -0.6;
      setLayerTransform(layers.s2Scene, tx2, ty2, sc2, 1, 0);

      // Grounded foreground real wood table + round slotted stainless downdraft smokeless grill
      if (mob) {
        const mid2Ty = rm ? 2 : lerp(5.5, 0.5, u2);
        setLayerTransform(layers.s2Mid, 0, Math.max(0, mid2Ty), rm ? 1.02 : lerp(1.06, 1.02, u2), 1, 0);
        layers.s2Near.style.visibility = 'hidden';
      } else {
        layers.s2Near.style.visibility = 'visible';
        const mid2Tx = rm ? 0 : lerp(1.5, -1.0, u2) + px * 1.0;
        const mid2Ty = rm ? 18 : lerp(23.0, 13.5, u2) + py * 0.9;
        setLayerTransform(layers.s2Mid, mid2Tx, Math.max(10, mid2Ty), rm ? 1.03 : lerp(1.06, 1.03, u2), 1, 0);

        const near2Tx = rm ? -1.5 : lerp(0, -4.5, u2) + px * 1.9;
        setLayerTransform(layers.s2Near, Math.min(0, near2Tx), 0, 1.02, 1, 0);
      }
    }

    const b2In = smoothstep(norm(p, 0.198, 0.218));
    const b2Out = 1 - smoothstep(norm(p, 0.335, 0.358));
    setBeatState(beats.b2, b2In * b2Out, rm ? 0 : lerp(16, 0, b2In));

    // ------------------------------------------------------------------
    // TRANSITION 2 -> 3: One-Way Right-to-Left Solid Walnut Column Wipe (0.36 .. 0.42)
    // ------------------------------------------------------------------
    const inWipe23 = p >= T.t23Start && p < T.t23End;
    if (inWipe23) {
      const tw = smoothstep(norm(p, T.t23Start, T.t23End));
      // Column solid spine sits at 33%..67% (center 50%). Translate from +70% (off right) -> -70% (off left)
      const colTx = lerp(70, -70, tw);
      layers.wipe23.style.visibility = 'visible';
      setLayerTransform(layers.wipe23, colTx, 0, 1.02, 1, 0);

      // Clip incoming Scene 3 strictly along column center spine (50% + colTx)
      const revealLeftPct = clamp(50 + colTx, 0, 100);
      scenes.s3.style.clipPath = `inset(0 0 0 ${revealLeftPct.toFixed(3)}%)`;
    } else {
      layers.wipe23.style.visibility = 'hidden';
      if (s3Active) scenes.s3.style.clipPath = 'none';
    }

    // ------------------------------------------------------------------
    // SCENE 3: Fresh Oyster Ice Bar & 3-Door Meat Cooler (p: 0.36 .. 0.64)
    // ------------------------------------------------------------------
    if (s3Active) {
      const u3 = norm(p, T.t23End, T.t34Start);
      const sc3 = rm ? 1.04 : lerp(1.02, 1.09, u3);
      const tx3 = rm ? 0 : lerp(-1.5, 1.5, u3) + px * -0.9;
      const ty3 = rm ? 0 : lerp(0.5, -1.0, u3) + py * -0.6;
      setLayerTransform(layers.s3Scene, tx3, ty3, sc3, 1, 0);

      if (mob) {
        const mid3Tx = rm ? -2 : lerp(-5, -1, u3);
        const mid3Ty = rm ? 2 : lerp(5, 1, u3);
        setLayerTransform(layers.s3Mid, Math.min(0, mid3Tx), Math.max(0, mid3Ty), 1.02, 1, 0);
        const near3Tx = rm ? 2 : lerp(6, 1, u3);
        const near3Ty = rm ? 3 : lerp(6, 1, u3);
        setLayerTransform(layers.s3Near, Math.max(0, near3Tx), Math.max(0, near3Ty), 1.02, 1, 0);
      } else {
        // Grounded bottom-left oyster & Angus beef platter (tucked outward so background oyster ice bar stays wide open)
        const mid3Tx = rm ? -10 : lerp(-13.5, -5.5, u3) + px * 1.1;
        const mid3Ty = rm ? 11 : lerp(14.5, 8.0, u3) + py * 0.9;
        setLayerTransform(layers.s3Mid, Math.min(-3, mid3Tx), Math.max(5, mid3Ty), rm ? 0.98 : lerp(0.96, 1.01, u3), 1, 0);

        // Near-lens bottom-right wrapping lettuce & tongs (tucked outward well below copy pocket)
        const near3Tx = rm ? 12 : lerp(16, 7, u3) + px * 2.1;
        const near3Ty = rm ? 14 : lerp(18, 9, u3) + py * 1.6;
        setLayerTransform(layers.s3Near, Math.max(4, near3Tx), Math.max(6, near3Ty), 1.0, 1, 0);
      }
    }

    const b3In = smoothstep(norm(p, 0.420, 0.438));
    const b3Out = 1 - smoothstep(norm(p, 0.555, 0.578));
    setBeatState(beats.b3, b3In * b3Out, rm ? 0 : lerp(16, 0, b3In));

    // ------------------------------------------------------------------
    // TRANSITION 3 -> 4: One-Way Bottom-to-Top Solid Natural-Oak Slab Wipe (0.58 .. 0.64)
    // ------------------------------------------------------------------
    const inWipe34 = p >= T.t34Start && p < T.t34End;
    if (inWipe34) {
      const tw = smoothstep(norm(p, T.t34Start, T.t34End));
      // Solid horizontal band occupies 33%..67% Y (center 50%). Sweep +70% (below) -> -70% (above)
      const slabTy = lerp(70, -70, tw);
      layers.wipe34.style.visibility = 'visible';
      setLayerTransform(layers.wipe34, 0, slabTy, 1.02, 1, 0);

      // Clip incoming Scene 4 strictly below slab center line (50% + slabTy)
      const revealTopPct = clamp(50 + slabTy, 0, 100);
      scenes.s4.style.clipPath = `inset(${revealTopPct.toFixed(3)}% 0 0 0)`;
    } else {
      layers.wipe34.style.visibility = 'hidden';
      if (s4Active) scenes.s4.style.clipPath = 'none';
    }

    // ------------------------------------------------------------------
    // SCENE 4: Three-in-One Feast (Smokeless Grill + Hot Pot + Buffet, p: 0.58 .. 0.83)
    // ------------------------------------------------------------------
    if (s4Active) {
      const u4 = norm(p, T.t34End, T.t45Start);
      const sc4 = rm ? 1.04 : lerp(1.02, 1.1, u4);
      const tx4 = rm ? 0 : lerp(1.0, -1.8, u4) + px * -0.9;
      const ty4 = rm ? 0 : lerp(1.2, -1.2, u4) + py * -0.6;
      setLayerTransform(layers.s4Scene, tx4, ty4, sc4, 1, 0);
    }

    const b4In = smoothstep(norm(p, 0.640, 0.658));
    const b4Out = 1 - smoothstep(norm(p, 0.775, 0.798));
    setBeatState(beats.b4, b4In * b4Out, rm ? 0 : lerp(16, 0, b4In));

    // ------------------------------------------------------------------
    // TRANSITION 4 -> 5: Symmetrical Parting Dark-Walnut Sliding Doors (0.80 .. 0.86)
    // ------------------------------------------------------------------
    const inWipe45 = p >= T.t45Start && p < T.t45End;
    if (inWipe45) {
      const tDoor = norm(p, T.t45Start, T.t45End);
      // 0.00..0.42: doors slide closed from +/-54% -> 0%
      // 0.42..0.58: doors locked shut at 0% (Scene 4 swaps to Scene 5 cleanly at 0.50!)
      // 0.58..1.00: doors part cleanly from 0% -> +/-54%
      let offset = 0;
      if (tDoor < 0.42) {
        offset = lerp(54, 0, easeOutCubic(tDoor / 0.42));
      } else if (tDoor <= 0.58) {
        offset = 0;
      } else {
        offset = lerp(0, 54, smoothstep((tDoor - 0.58) / 0.42));
      }
      layers.wipe45L.style.visibility = 'visible';
      layers.wipe45R.style.visibility = 'visible';
      setLayerTransform(layers.wipe45L, -offset, 0, 1.02, 1, 0);
      setLayerTransform(layers.wipe45R, offset, 0, 1.02, 1, 0);
    } else {
      layers.wipe45L.style.visibility = 'hidden';
      layers.wipe45R.style.visibility = 'hidden';
    }

    // ------------------------------------------------------------------
    // SCENE 5: Golden-Hour Group Hall & Latest Pricing Finale (p: 0.83 .. 1.00)
    // ------------------------------------------------------------------
    if (s5Active) {
      const u5 = norm(p, T.t45End, 1.0);
      const sc5 = rm ? 1.03 : lerp(1.06, 1.025, u5);
      const tx5 = rm ? 0 : px * -0.6;
      const ty5 = rm ? 0 : lerp(-0.8, 0.4, u5) + py * -0.4;
      setLayerTransform(layers.s5Scene, tx5, ty5, sc5, 1, 0);

      if (mob) {
        // Native portrait IMG_6443.JPG already frames both tour buses & storefront cohesively;
        // s5Mid & s5Near act as outer doorway side reveals parting gently off outer edges
        const revealOut = rm ? 1.5 : lerp(0, 3.2, u5);
        setLayerTransform(layers.s5Mid, -revealOut, 0, 1.02, 1, 0);
        setLayerTransform(layers.s5Near, revealOut, 0, 1.02, 1, 0);
      } else {
        // Midground left white SCANIA tour bus (strict superset envelope over base plate, zero ghosting)
        const deltaS = rm ? 0.038 : lerp(0.085, 0.038, u5);
        const mid5Scale = sc5 + deltaS;
        const mid5Tx = tx5 + deltaS * 46 + px * 0.35;
        const mid5Ty = ty5 - deltaS * 30 + py * -0.2;
        setLayerTransform(layers.s5Mid, mid5Tx, mid5Ty, mid5Scale, 1, 0);

        // Near-lens right blue AMG tour bus (separated over pure Yilan blue sky, asymmetric edge-clamped)
        const near5Scale = rm ? 1.03 : lerp(1.12, 1.035, u5);
        const minInward = -(near5Scale - 1) * 48;
        const near5Tx = Math.max(minInward, (rm ? 0 : lerp(-2.2, 0, u5) + px * 1.35));
        const near5Ty = Math.max(minInward, (rm ? 0 : lerp(-1.6, 0.4, u5) + py * 0.85));
        setLayerTransform(layers.s5Near, near5Tx, near5Ty, near5Scale, 1, 0);
      }
    }

    const b5In = smoothstep(norm(p, 0.860, 0.878));
    setBeatState(beats.b5, b5In, rm ? 0 : lerp(14, 0, b5In));
  }

  function readScrollP() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    return clamp(window.scrollY / maxScroll, 0, 1);
  }

  function tick() {
    if (isScreenshotMode) {
      render(currentP);
      return;
    }

    const lerpRate = isReducedMotion() ? 1 : 0.14;
    currentP += (targetP - currentP) * lerpRate;
    if (Math.abs(targetP - currentP) < 0.00015) currentP = targetP;

    smoothPX += (pointerX - smoothPX) * 0.08;
    smoothPY += (pointerY - smoothPY) * 0.08;

    render(currentP);
    rafId = window.requestAnimationFrame(tick);
  }

  // Native Dialog Wiring
  document.querySelectorAll('[data-open-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-open-dialog');
      const dlg = id ? document.getElementById(id) : null;
      if (dlg && typeof dlg.showModal === 'function') {
        dlg.showModal();
      }
    });
  });

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = btn.closest('dialog');
      if (dlg) dlg.close();
    });
  });

  document.querySelectorAll('dialog.info-dialog').forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      const rect = dlg.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) dlg.close();
    });
  });

  if (brandHomeBtn) {
    brandHomeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: isReducedMotion() ? 'auto' : 'smooth' });
    });
  }

  // Scroll & Pointer Listeners
  window.addEventListener(
    'scroll',
    () => {
      if (!isScreenshotMode) targetP = readScrollP();
    },
    { passive: true },
  );

  window.addEventListener(
    'pointermove',
    (e) => {
      if (isCoarsePointer || isReducedMotion() || isScreenshotMode) return;
      pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
    },
    { passive: true },
  );

  window.addEventListener('resize', () => render(currentP));

  // Deterministic QA Text Box Extractor (consumed by qa_capture.mjs / check-contrast)
  function collectQaTextBoxes() {
    const boxes = [];
    const selectors = [
      '#cover-title',
      '#corner-header .corner-wordmark',
      '#corner-header .corner-btn',
      '.beat h2',
      '.beat p',
      '.beat .action-btn',
    ];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el) => {
        const cs = window.getComputedStyle(el);
        if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.25) return;
        // Also check parent beat/header opacity
        let parent = el.parentElement;
        while (parent && parent !== document.body) {
          const pcs = window.getComputedStyle(parent);
          if (pcs.visibility === 'hidden' || parseFloat(pcs.opacity) < 0.25) return;
          parent = parent.parentElement;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return;
        boxes.push({
          label: `${el.id || el.className.split(' ')[0]}:${el.textContent.trim().slice(0, 14)}`,
          color: cs.color,
          fontSize: parseFloat(cs.fontSize),
          fontWeight: parseInt(cs.fontWeight, 10) || 400,
          x0: Math.round(rect.left),
          y0: Math.round(rect.top),
          x1: Math.round(rect.right),
          y1: Math.round(rect.bottom),
        });
      });
    }
    window.__QA_TEXT_BOXES__ = boxes;
  }

  // Boot & Layer Warm-Decode
  function waitForImg(img, timeoutMs = 6000) {
    return new Promise((resolve) => {
      if (!img || (img.complete && img.naturalWidth > 0)) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      window.setTimeout(done, timeoutMs);
    });
  }

  async function boot() {
    if (queryP !== null && !Number.isNaN(queryP)) {
      currentP = clamp(queryP, 0, 1);
      targetP = currentP;
    } else {
      currentP = readScrollP();
      targetP = currentP;
    }

    if (isScreenshotMode) {
      // Immediately hide loader and render deterministic frame for Playwright QA
      loader.style.display = 'none';
      render(currentP);
      const allImgs = Array.from(document.querySelectorAll('img.layer')).filter((img) => {
        const sc = img.closest('.scene');
        return !sc || window.getComputedStyle(sc).visibility !== 'hidden';
      });
      await Promise.all([
        document.fonts ? document.fonts.ready : Promise.resolve(),
        ...allImgs.map((img) => waitForImg(img, 8000)),
      ]);
      render(currentP);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          collectQaTextBoxes();
          document.body.id = 'screenshot-ready';
        });
      });
      return;
    }

    // Normal interactive boot: gate strictly on Beat-0 layers
    render(currentP);
    await Promise.all([
      waitForImg(layers.s1Scene, 6000),
      waitForImg(layers.s1Mid, 6000),
      waitForImg(layers.s1Near, 6000),
    ]);
    loader.classList.add('is-ready');

    // Asynchronously warm-decode offscreen 4K layers after Beat 0 boots
    window.setTimeout(() => {
      document.querySelectorAll('img.layer').forEach((img) => {
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {});
        }
      });
    }, 300);

    rafId = window.requestAnimationFrame(tick);
  }

  boot();
})();
