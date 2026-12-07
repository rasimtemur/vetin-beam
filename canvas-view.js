// canvas-view.js - Yapısal Model tuvalinde yakınlaştırma ve kaydırma (görünüm) etkileşimleri
//
// Görünüm durumu ve dönüşümler app.js'tedir (view, setView, zoomViewAt, panViewBy, fitViewToModel).
// Bu dosya yalnız kullanıcı girdilerini bağlar:
//  - Yakınlaştırma: Ctrl/⌘ + fare tekerleği (dokunmatik yüzeyde iki parmakla sıkıştırma da bu olayı
//    üretir), sağ alttaki − / % / + düğmeleri, dokunmatik ekranda iki parmakla sıkıştırma.
//    Tekerlek tek başına sayfayı kaydırmaya devam eder (diyagramlar tuvalin altındadır).
//  - Kaydırma: Boşluk tuşu basılıyken sürükleme, orta tuşla sürükleme (düzenleme aracında bir öğenin
//    üzerindeyken orta tuş öğeyi silmeye devam eder), imleç aracında boş alanı sürükleme, dokunmatik
//    ekranda iki parmakla sürükleme.
// Olaylar tuvalin kendi dinleyicilerinden ÖNCE (yakalama evresinde) işlenir; kaydırma başlarsa çizim ve
// düzenleme dinleyicilerine iletilmez.

(function () {
    const ZOOM_STEP = 1.25;          // düğmelerle her adımda
    let spaceDown = false;
    let pointerOver = false;          // Boşluk tuşu yalnız fare tuvalin üzerindeyken kaydırma kipine geçer
    let pan = null;                  // { x, y } son fare konumu (ekran)
    let pinch = null;                // { d, mx, my } iki parmak: uzaklık ve orta nokta (tuvale göre)

    const local = (clientX, clientY) => { const r = canvas.getBoundingClientRect(); return { x: clientX - r.left, y: clientY - r.top }; };

    function updateZoomIndicator() {
        const label = document.getElementById('zoom-level-btn');
        if (label) label.textContent = `${Math.round(view.s * 100)}%`;
        const wrap = document.getElementById('canvas-wrapper');
        if (wrap) wrap.classList.toggle('view-zoomed', !isViewIdentity());
    }
    window.updateZoomIndicator = updateZoomIndicator;

    function zoomCenter(factor) {
        zoomViewAt(canvas.clientWidth / 2, canvas.clientHeight / 2, factor);
        redrawCanvas();
    }

    // Kaydırma: orta tuş, Boşluk + sol tuş ya da imleç aracında boş alanda sol tuş
    function isOverModelItem(pos) {
        return !!beam && (getHandleAtPos(pos) || getDistLoadHandleAtPos(pos) || getTrapLoadHandleAtPos(pos)
            || getSupportAtPos(pos) !== null || getHingeAtPos(pos) !== null || getConcentratedLoadAtPos(pos) !== null
            || getDistLoadAtPos(pos) !== null || getTrapLoadAtPos(pos) !== null || getConcentratedMomentAtPos(pos) !== null
            || getTorsionMomentAtPos(pos) !== null);
    }
    function wantsPan(e) {
        if (e.button === 1) return !(currentTool === 'edit' && isOverModelItem(getRawMousePos(e)));
        if (e.button !== 0) return false;
        if (spaceDown) return true;
        // Çizim sürerken (ör. yayılı yükün ikinci tıklaması) imleç aracına geçilemez; yine de denetlenir
        return currentTool === 'cursor' && !isDrawing && drawingStage === 0;
    }

    function onMouseDown(e) {
        if (!wantsPan(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        pan = { x: e.clientX, y: e.clientY };
        canvas.classList.add('view-panning');
        window.addEventListener('mousemove', onMouseMove, true);
        window.addEventListener('mouseup', onMouseUp, true);
    }
    function onMouseMove(e) {
        if (!pan) return;
        e.stopImmediatePropagation();
        panViewBy(e.clientX - pan.x, e.clientY - pan.y);
        pan = { x: e.clientX, y: e.clientY };
        redrawCanvas();
    }
    function onMouseUp(e) {
        if (!pan) return;
        e.stopImmediatePropagation();
        pan = null;
        canvas.classList.remove('view-panning');
        window.removeEventListener('mousemove', onMouseMove, true);
        window.removeEventListener('mouseup', onMouseUp, true);
    }

    function onWheel(e) {
        if (!(e.ctrlKey || e.metaKey)) return;      // tekerlek tek başına sayfayı kaydırır
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 300 : 1;
        const p = local(e.clientX, e.clientY);
        zoomViewAt(p.x, p.y, Math.exp(-e.deltaY * unit * 0.002));
        redrawCanvas();
    }

    // İki parmak: sıkıştırma ve kaydırma. İlk parmakla başlayan çizim/sürükleme iptal edilir ve parmaklar
    // kalkana kadar tek parmak dinleyicilerine olay iletilmez.
    function pinchState(t) {
        const a = local(t[0].clientX, t[0].clientY), b = local(t[1].clientX, t[1].clientY);
        return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
    function onTouchStart(e) {
        if (e.touches.length >= 2) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (typeof resetInteractionState === 'function') resetInteractionState();
            pinch = pinchState(e.touches);
            redrawCanvas();
        } else if (pinch) {
            e.stopImmediatePropagation();
        }
    }
    function onTouchMove(e) {
        if (!pinch) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.touches.length < 2) return;
        const p = pinchState(e.touches);
        if (pinch.d > 0 && p.d > 0) zoomViewAt(pinch.mx, pinch.my, p.d / pinch.d);
        panViewBy(p.mx - pinch.mx, p.my - pinch.my);
        pinch = p;
        redrawCanvas();
    }
    function onTouchEnd(e) {
        if (!pinch) return;
        e.stopImmediatePropagation();
        if (e.touches.length >= 2) { pinch = pinchState(e.touches); return; }
        if (e.touches.length === 0) {
            pinch = null;
            document.documentElement.classList.remove('no-scroll');
            document.body.classList.remove('no-scroll');
        }
    }

    function isTypingTarget(t) {
        return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    }

    // main.js çağırır (canvas o noktada atanmıştır; platform dinleyicilerinden sonra)
    function initializeCanvasView() {
        if (typeof canvas === 'undefined' || !canvas) return;
        // Tuvalin CSS boyutu değişince (tam ekran, pencere boyutu, tam ekranda alt panellerin seçimi) tarayıcı
        // eski bit eşlemi yeni boyuta gererek gösterir. ResizeObserver yerleşimden sonra, ekrana basılmadan
        // önce çalışır: tuval aynı karede yeni boyutunda yeniden çizilir, gerilmiş ara görüntü oluşmaz.
        // (Çözüm ve diyagramlar eskisi gibi gecikmeli tazelenir: actions.js resize işleyicisi.)
        if (typeof ResizeObserver === 'function') {
            let last = { w: canvas.clientWidth, h: canvas.clientHeight };
            new ResizeObserver(() => {
                const w = canvas.clientWidth, h = canvas.clientHeight;
                if (w === last.w && h === last.h) return;
                last = { w, h };
                if (w > 0 && h > 0) redrawCanvas();
            }).observe(canvas);
        }
        canvas.addEventListener('mouseenter', () => { pointerOver = true; });
        canvas.addEventListener('mouseleave', () => { pointerOver = false; });
        canvas.addEventListener('mousedown', onMouseDown, true);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
        canvas.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
        canvas.addEventListener('touchend', onTouchEnd, true);
        canvas.addEventListener('touchcancel', onTouchEnd, true);

        // Boşluk tuşu: fare tuvalin üzerindeyken basılı tutulursa kaydırma kipi (o sırada sayfa kaymaz)
        window.addEventListener('keydown', (e) => {
            if (e.code !== 'Space' || !pointerOver || isTypingTarget(e.target) || e.target.closest?.('[role="dialog"]')) return;
            e.preventDefault();
            if (!spaceDown) { spaceDown = true; canvas.classList.add('view-pan-ready'); }
        });
        window.addEventListener('keyup', (e) => {
            if (e.code !== 'Space') return;
            spaceDown = false;
            canvas.classList.remove('view-pan-ready');
        });
        window.addEventListener('blur', () => { spaceDown = false; canvas.classList.remove('view-pan-ready'); });

        document.getElementById('zoom-in-btn')?.addEventListener('click', () => zoomCenter(ZOOM_STEP));
        document.getElementById('zoom-out-btn')?.addEventListener('click', () => zoomCenter(1 / ZOOM_STEP));
        // %100: SCD ve diyagramlarla hizalı görünüm
        document.getElementById('zoom-level-btn')?.addEventListener('click', () => { resetView(); redrawCanvas(); });
        updateZoomIndicator();
    }

    window.initializeCanvasView = initializeCanvasView;
})();
