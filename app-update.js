// app-update.js - Service worker kaydı ve uygulama güncellemeleri
//
// Yeni bir sürüm yayımlandığında (sunucudaki sw.js değiştiğinde) yeni service worker dosyaları arka
// planda kendiliğinden indirip önbelleğe alır ve açık sayfaları devralır (sw.js: skipWaiting + claim).
// Bu dosya sayfayı yeni sürüme geçirir ve kullanıcıya bildirir:
//  - Ekranda model yoksa (kaybolacak bir çalışma yoksa) sayfa kendiliğinden yenilenir; yenilemeden sonra
//    "Uygulama güncellendi" mesajı gösterilir.
//  - Ekranda model varsa sayfa yenilenmez: "Yeni sürüm hazır" mesajı ve "Şimdi güncelle" düğmesi çıkar.
//    Düğmeye basılınca model oturum deposunda (sessionStorage) saklanır, sayfa yenilenir ve model aynen
//    geri yüklenir. Alıştırma kipinde model saklanmaz: alıştırma bağlantıdan (#p=…) yeniden kurulur.
// Açık kalan sekmeler için yeni sürüm denetimi: sayfa açıldığında, her 30 dakikada bir ve sekmeye
// dönüldüğünde (en sık 5 dakikada bir).

(function () {
    const RESTORE_KEY = 'vetin-beam-update-restore';   // yenilemeden sonra geri yüklenecek model
    const NOTICE_KEY = 'vetin-beam-updated';           // yenilemeden sonra "güncellendi" mesajı
    const CHECK_INTERVAL = 30 * 60 * 1000, MIN_CHECK_GAP = 5 * 60 * 1000;

    const store = {
        get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { sessionStorage.setItem(k, v); return true; } catch (e) { return false; } },
        del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* depolama kapalı */ } }
    };
    const text = (key, fallback) => {
        if (typeof tFormat === 'function') { const s = tFormat(key); if (s && s !== key) return s; }
        return fallback;
    };

    // Galeri bu bayrağa bakar: geri yüklenecek model varsa açılış galerisi gösterilmez
    window.__pendingUpdateRestore = !!store.get(RESTORE_KEY);

    // --- Bildirim ---
    let toastEl = null;
    function hideToast() { if (toastEl) { toastEl.remove(); toastEl = null; } }
    function showToast(message, actions = [], autoHideMs = 0) {
        hideToast();
        const el = document.createElement('div');
        el.className = 'app-update-toast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        const msg = document.createElement('span');
        msg.className = 'app-update-text';
        msg.textContent = message;
        el.appendChild(msg);
        actions.forEach(({ label, primary, onClick }) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = primary ? 'app-update-btn primary' : 'app-update-btn';
            b.textContent = label;
            b.addEventListener('click', onClick);
            el.appendChild(b);
        });
        document.body.appendChild(el);
        toastEl = el;
        if (autoHideMs) setTimeout(() => { if (toastEl === el) hideToast(); }, autoHideMs);
    }

    // --- Yeni sürüme geçiş ---
    let reloading = false;
    const inPractice = () => document.body.classList.contains('practice-mode');
    const hasWork = () => typeof isModelEmpty === 'function' && !isModelEmpty();

    function applyUpdate() {
        if (reloading) return;
        reloading = true;
        store.set(NOTICE_KEY, '1');
        if (hasWork() && !inPractice() && typeof getModelSnapshot === 'function') {
            const model = getModelSnapshot();
            // Kaydedilmiş ve değişmemiş model geri yüklendikten sonra da "kaydedilmiş" sayılır
            const clean = !!window.__lastSavedHash && window.__lastSavedHash === getCurrentModelHash();
            store.set(RESTORE_KEY, JSON.stringify({ model, clean }));
        }
        window.location.reload();
    }

    function onNewVersion() {
        if (reloading) return;
        // Kaybolacak çalışma yoksa hemen yenilenir; varsa kullanıcıya sorulur
        if (!hasWork()) { applyUpdate(); return; }
        showToast(text('updateReadyText', 'A new version is ready.'), [
            { label: text('updateNow', 'Update now'), primary: true, onClick: applyUpdate },
            { label: text('updateLater', 'Later'), onClick: hideToast }
        ]);
    }

    // Yenilemeden sonra: modeli geri yükle ve mesajı göster (main.js ve galeri DOMContentLoaded'da kurulur)
    function afterReload() {
        const raw = store.get(RESTORE_KEY);
        const notice = store.get(NOTICE_KEY);
        store.del(RESTORE_KEY); store.del(NOTICE_KEY);
        window.__pendingUpdateRestore = false;
        let kept = false;
        if (raw && typeof loadModelIntoApp === 'function') {
            try {
                const { model, clean } = JSON.parse(raw);
                if (model && loadModelIntoApp(model)) {
                    kept = true;
                    if (!clean) window.__lastSavedHash = null;
                }
            } catch (e) { console.warn('Güncelleme öncesi model geri yüklenemedi:', e); }
        }
        if (notice) {
            const msg = text('updateDoneText', 'The application has been updated to the latest version.')
                + (kept ? ' ' + text('updateDoneKept', 'Your work has been kept.') : '');
            showToast(msg, [{ label: '×', onClick: hideToast }], 8000);
        }
    }

    // Ertelenmiş (defer) betik çalışırken readyState zaten 'interactive' olur ve main.js'in DOMContentLoaded
    // kurulumu (dil, tuval) henüz yapılmamıştır; bu yüzden sayfa tamamen yüklendikten sonra çalışılır
    if (document.readyState === 'complete') setTimeout(afterReload, 0);
    else window.addEventListener('load', () => setTimeout(afterReload, 0), { once: true });

    // --- Service worker ---
    if (!('serviceWorker' in navigator)) return;
    // İlk ziyarette (sayfa henüz bir service worker'ın denetiminde değilken) devralma bir güncelleme değildir
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) onNewVersion();
    });

    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
            .then((reg) => {
                let lastCheck = Date.now();
                const check = () => { lastCheck = Date.now(); reg.update().catch(() => { /* çevrimdışı */ }); };
                check();
                setInterval(check, CHECK_INTERVAL);
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible' && Date.now() - lastCheck > MIN_CHECK_GAP) check();
                });
            })
            .catch((err) => console.log('Service Worker registration failed: ', err));
    });

    // Testler için
    window.__appUpdate = { onNewVersion, applyUpdate, showToast };
})();
