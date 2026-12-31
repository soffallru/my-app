// ---------- Сплэш + PIN ----------
(function () {
  var splash = document.getElementById('splash');
  var pinScreen = document.getElementById('pinScreen');
  var dots = document.querySelectorAll('.pin-dot');
  var keys = document.querySelectorAll('.pin-key');
  var code = '';
  var PIN_HASH = 'd49cf7fc88dfb440638ea6e74ed8c528468ac73ba661ce612fe39e9cd701bfc1';
  var LOCKOUT_BASE = 180000;
  var locked = false;

  function getAttempts() {
    return parseInt(localStorage.getItem('pin_attempts') || '0', 10);
  }
  function setAttempts(n) {
    localStorage.setItem('pin_attempts', String(n));
  }
  function getLockoutLevel() {
    return parseInt(localStorage.getItem('pin_lockout_level') || '0', 10);
  }
  function setLockoutLevel(n) {
    localStorage.setItem('pin_lockout_level', String(n));
  }
  function getLockoutUntil() {
    return parseInt(localStorage.getItem('pin_lockout_until') || '0', 10);
  }
  function setLockoutUntil(ts) {
    localStorage.setItem('pin_lockout_until', String(ts));
  }
  function clearLockout() {
    localStorage.removeItem('pin_attempts');
    localStorage.removeItem('pin_lockout_until');
  }

  async function hashPin(pin) {
    var buf = new TextEncoder().encode(pin);
    var digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  setTimeout(function () {
    splash.classList.add('fade-out');
    setTimeout(function () {
      splash.hidden = true;
      pinScreen.hidden = false;
      checkResidualLockout();
    }, 400);
  }, 2000);

  function updateDots() {
    dots.forEach(function (d, i) {
      d.classList.toggle('filled', i < code.length);
    });
  }

  function unlockApp(offerBiometric) {
    clearLockout();
    setLockoutLevel(0);
    document.querySelector('.backdrop').style.display = '';
    document.querySelector('.notify').hidden = false;
    document.querySelector('main').hidden = false;
    document.querySelector('.tabbar').hidden = false;
    document.querySelector('main').classList.add('app-enter');
    document.querySelector('.tabbar').classList.add('app-enter');
    document.querySelector('.notify').classList.add('app-enter');
    pinScreen.classList.add('fade-out');
    setTimeout(function () {
      pinScreen.hidden = true;
      function recalcMarquee() {
        var container = document.querySelector('.marquee');
        if (container && container.children.length >= 2) {
          var w = container.children[0].offsetWidth;
          if (w > 0) {
            container.style.setProperty('--dur', (w / 38) + 's');
          }
        }
      }
      recalcMarquee();
      setTimeout(recalcMarquee, 500);
      if (offerBiometric && !localStorage.getItem('bio_cred')) {
        registerBiometric();
      }
    }, 400);
  }

  // --- Биометрия (Face ID / Touch ID) ---
  function biometricAvailable() {
    return window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable
      ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
      : Promise.resolve(false);
  }

  function registerBiometric() {
    biometricAvailable().then(function (ok) {
      if (!ok) return;
      var userId = crypto.getRandomValues(new Uint8Array(16));
      navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: location.hostname, id: location.hostname },
          user: { id: userId, name: 'user', displayName: 'User' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
          timeout: 60000
        }
      }).then(function (cred) {
        var rawId = btoa(String.fromCharCode.apply(null, new Uint8Array(cred.rawId)));
        localStorage.setItem('bio_cred', rawId);
      }).catch(function () {});
    });
  }

  function authBiometric() {
    var stored = localStorage.getItem('bio_cred');
    if (!stored) return;
    var rawId = Uint8Array.from(atob(stored), function (c) { return c.charCodeAt(0); });
    navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: rawId.buffer, transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60000
      }
    }).then(function () {
      unlockApp(false);
    }).catch(function () {});
  }

  function lockOut() {
    locked = true;
    var level = getLockoutLevel();
    var duration = LOCKOUT_BASE * Math.pow(2, level);
    setLockoutLevel(level + 1);
    setLockoutUntil(Date.now() + duration * 1000);
    setAttempts(0);
    runLockoutTimer(duration);
  }

  function formatTime(s) {
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (h > 0) return h + ' год ' + m + ' хв';
    if (m > 0) return m + ' хв ' + sec + ' с';
    return sec + ' с';
  }

  function runLockoutTimer(sec) {
    locked = true;
    var title = document.querySelector('.pin-title');
    var orig = 'Код для входу';
    title.textContent = 'Зачекайте ' + formatTime(sec);
    keys.forEach(function (b) { b.disabled = true; });
    var iv = setInterval(function () {
      sec--;
      if (sec <= 0) {
        clearInterval(iv);
        locked = false;
        setAttempts(0);
        title.textContent = orig;
        keys.forEach(function (b) { b.disabled = false; });
      } else {
        title.textContent = 'Зачекайте ' + formatTime(sec);
      }
    }, 1000);
  }

  function checkResidualLockout() {
    var until = getLockoutUntil();
    if (until > Date.now()) {
      var remaining = Math.ceil((until - Date.now()) / 1000);
      runLockoutTimer(remaining);
    }
  }

  keys.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (locked) return;
      var key = btn.dataset.key;
      if (key === 'face') {
        authBiometric();
        return;
      }
      if (key === 'delete') {
        code = code.slice(0, -1);
        updateDots();
        return;
      }
      if (code.length >= 4) return;
      code += key;
      updateDots();
      if (code.length === 4) {
        var entered = code;
        setTimeout(function () {
          hashPin(entered).then(function (hash) {
            if (hash === PIN_HASH) {
              unlockApp(true);
            } else {
              var att = getAttempts() + 1;
              setAttempts(att);
              pinScreen.classList.add('shake');
              dots.forEach(function (d) { d.classList.add('filled'); });
              setTimeout(function () {
                code = '';
                updateDots();
                pinScreen.classList.remove('shake');
                if (att >= 3) lockOut();
              }, 500);
            }
          });
        }, 200);
      }
    });
  });

  // --- Сброс блокировки по паролю ---
  var RESET_HASH = '02a8cb43269c2afdf62356f4cc98e448edc4fc12b71b1a61bacf193978197365';
  var resetScreen = document.getElementById('resetScreen');
  var resetInput = document.getElementById('resetInput');
  var resetError = document.getElementById('resetError');
  var resetSubmit = document.getElementById('resetSubmit');
  var resetBack = document.getElementById('resetBack');
  var forgotBtn = document.getElementById('pinForgotBtn');

  forgotBtn.addEventListener('click', function () {
    pinScreen.hidden = true;
    resetScreen.hidden = false;
    resetInput.value = '';
    resetError.hidden = true;
    resetInput.focus();
  });

  resetBack.addEventListener('click', function () {
    resetScreen.hidden = true;
    pinScreen.hidden = false;
  });

  resetSubmit.addEventListener('click', function () {
    var val = resetInput.value;
    if (!val) return;
    hashPin(val).then(function (hash) {
      if (hash === RESET_HASH) {
        clearLockout();
        setLockoutLevel(0);
        locked = false;
        code = '';
        updateDots();
        var title = document.querySelector('.pin-title');
        title.textContent = 'Код для входу';
        keys.forEach(function (b) { b.disabled = false; });
        resetScreen.hidden = true;
        pinScreen.hidden = false;
      } else {
        resetError.hidden = false;
        resetInput.value = '';
      }
    });
  });

  resetInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') resetSubmit.click();
  });
})();

const tabs = [...document.querySelectorAll('.tab')];
const screens = [...document.querySelectorAll('.screen')];
const bar = document.querySelector('.tabs');

function open(name) {
  tabs.forEach((tab, i) => {
    if (tab.dataset.screen === name) {
      tab.setAttribute('aria-current', 'page');
      bar.style.setProperty('--tab', i);
      document.title = tab.textContent.trim();
    } else {
      tab.removeAttribute('aria-current');
    }
  });
  screens.forEach((screen) => { screen.hidden = screen.id !== name; });
  var loader = document.querySelector('.service-loader');
  if (loader) {
    loader.hidden = true;
    var err = loader.querySelector('.service-error');
    if (err) err.remove();
    loader.querySelector('.spinner').style.display = '';
    if (typeof loaderTimeout !== 'undefined' && loaderTimeout) { clearTimeout(loaderTimeout); loaderTimeout = null; }
  }
  window.scrollTo(0, 0);
}

tabs.forEach((tab) => tab.addEventListener('click', () => open(tab.dataset.screen)));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// Бегущая строка — время фиксируется при открытии страницы
(function () {
  const now = new Date();
  const hh = '07';
  const mm = '48';
  const dd = String(now.getDate()).padStart(2, '0');
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const yy = now.getFullYear();
  const text = 'Документ оновлено о ' + hh + ':' + mm + ' | ' + dd + '.' + mo + '.' + yy + ' \u2022\u00a0\u00a0 ';
  document.querySelectorAll('.marquee span').forEach(function (s) { s.textContent = text; });
  function setDur() {
    var container = document.querySelector('.marquee');
    if (container && container.children.length >= 2) {
      var w = container.children[0].offsetWidth;
      var speed = 38;
      container.style.setProperty('--dur', (w / speed) + 's');
    }
  }
  setDur();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(setDur);
  }
})();

// 3D-переворот карточки
const cardFlip = document.getElementById('cardFlip');
if (cardFlip) {
  cardFlip.addEventListener('click', (e) => {
    if (e.target.closest('.photo-add, .add')) return;
    cardFlip.classList.toggle('flipped');
  });
}

// Дата на обратной стороне карточки (берём «Срок действия» с лицевой)
const factsDD = document.querySelectorAll('.facts dd');
const qrDateEl = document.querySelector('.qr-date');
if (factsDD.length >= 2 && qrDateEl) {
  const raw = factsDD[1].textContent.replace('До ', '').trim();
  const parts = raw.split('.');
  if (parts.length === 3) {
    const months = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня'];
    qrDateEl.textContent = parseInt(parts[0], 10) + ' ' + months[parseInt(parts[1], 10) - 1] + ' ' + parts[2];
  } else {
    qrDateEl.textContent = raw;
  }
}

var loaderTimeout = null;
document.querySelectorAll('.service-item').forEach(function (btn) {
  btn.addEventListener('click', function () {
    var loader = document.querySelector('.service-loader');
    if (loader) {
      loader.hidden = false;
      var err = loader.querySelector('.service-error');
      if (err) err.remove();
      loader.querySelector('.spinner').style.display = '';
      if (loaderTimeout) clearTimeout(loaderTimeout);
      loaderTimeout = setTimeout(function () {
        loader.querySelector('.spinner').style.display = 'none';
        var msg = document.createElement('p');
        msg.className = 'service-error';
        msg.textContent = 'Вибачте, нажаль сталася технічна помилка. Ми вже працюємо над цим.';
        loader.appendChild(msg);
      }, 15000);
    }
  });
});

// ---------- Bottom sheet ----------
(function () {
  var overlay = document.getElementById('sheetOverlay');
  var addBtn = document.querySelector('.add');
  if (!overlay || !addBtn) return;

  function openSheet() {
    overlay.hidden = false;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        overlay.classList.add('open');
      });
    });
  }

  function closeSheet() {
    overlay.classList.remove('open');
    overlay.addEventListener('transitionend', function handler() {
      overlay.hidden = true;
      overlay.removeEventListener('transitionend', handler);
    });
  }

  addBtn.addEventListener('click', openSheet);
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) closeSheet();
  });

  // Detail overlay
  var detailOverlay = document.getElementById('detailOverlay');
  var viewBtn = document.getElementById('sheetView');
  if (detailOverlay && viewBtn) {
    viewBtn.addEventListener('click', function () {
      closeSheet();
      setTimeout(function () {
        detailOverlay.hidden = false;
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            detailOverlay.classList.add('open');
          });
        });
      }, 300);
    });
    detailOverlay.querySelector('.detail-handle').addEventListener('click', function () {
      detailOverlay.classList.remove('open');
      detailOverlay.addEventListener('transitionend', function h() {
        detailOverlay.hidden = true;
        detailOverlay.scrollTop = 0;
        detailOverlay.removeEventListener('transitionend', h);
      });
    });
  }
})();

