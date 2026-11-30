/* ============================================================
   Голосовой помощник водителя — логика приложения
   ------------------------------------------------------------
   Состояния поездки: idle → active → idle
   Пока играет любое объявление — основные кнопки заблокированы.
   Тестовое воспроизведение можно остановить/повторить.
   ============================================================ */

(function () {
  "use strict";

  /* ---------- Состояние приложения ---------- */
  const STATE = {
    IDLE: "idle",
    ACTIVE: "active"
  };

  let tripState = STATE.IDLE;

  // Какое объявление сейчас воспроизводится: "start" | "soon" | "end" | "test" | null
  let currentPlaying = null;

  // Ссылка на активный объект Audio
  let currentAudio = null;

  /* ---------- DOM-элементы ---------- */
  const el = {
    tripStatus: document.getElementById("trip-status"),
    playbackStatus: document.getElementById("playback-status"),
    btnStart: document.getElementById("btn-start"),
    btnSoon: document.getElementById("btn-soon"),
    btnEnd: document.getElementById("btn-end"),
    btnTest: document.getElementById("btn-test"),
    testActions: document.getElementById("test-actions"),
    btnTestStop: document.getElementById("btn-test-stop"),
    btnTestRepeat: document.getElementById("btn-test-repeat")
  };

  /* ---------- Вспомогательные функции ---------- */

  function isPlaying() {
    return currentPlaying !== null;
  }

  // Обновляет видимость кнопок по состоянию поездки + воспроизведению
  function render() {
    const playing = isPlaying();
    const playingTest = currentPlaying === "test";

    // Индикатор поездки
    if (tripState === STATE.ACTIVE) {
      el.tripStatus.textContent = "Поездка активна";
      el.tripStatus.className = "trip-status trip-status--active";
    } else {
      el.tripStatus.textContent = "Ожидание поездки";
      el.tripStatus.className = "trip-status trip-status--idle";
    }

    // Основные кнопки: доступность зависит от состояния и воспроизведения
    el.btnStart.disabled = playing || tripState !== STATE.IDLE;
    el.btnSoon.disabled = playing || tripState !== STATE.ACTIVE;
    el.btnEnd.disabled = playing || tripState !== STATE.ACTIVE;

    // Тестовая кнопка: доступна, когда ничего не играет
    el.btnTest.disabled = playing;

    // Блок стоп/повтор — только во время тестового воспроизведения
    el.testActions.hidden = !playingTest;
    el.btnTestStop.disabled = !playingTest;
    el.btnTestRepeat.disabled = !playingTest;
  }

  function setPlaybackStatus(text, playing) {
    el.playbackStatus.textContent = text;
    el.playbackStatus.className = playing
      ? "playback-status playback-status--playing"
      : "playback-status";
  }

  /* ---------- Воспроизведение ---------- */

  /**
   * Запускает объявление по ключу конфига.
   * @param {string} key — "start" | "soon" | "end" | "test"
   * @param {function} onEnded — колбэк после окончания (не вызывается при stop)
   */
  function play(key, onEnded) {
    const cfg = AUDIO_CONFIG[key];
    if (!cfg) {
      console.error("Не найдена конфигурация аудио для ключа:", key);
      return;
    }

    // Останавливаем предыдущее, если вдруг играет
    stopCurrent();

    const audio = new Audio(cfg.src);
    audio.preload = "auto";

    currentAudio = audio;
    currentPlaying = key;
    setPlaybackStatus("Играет: " + cfg.label, true);
    render();

    audio.addEventListener("ended", function () {
      // Если за это время запустили другое — игнорируем
      if (currentAudio !== audio) return;

      const wasTest = currentPlaying === "test";
      currentAudio = null;
      currentPlaying = null;

      setPlaybackStatus("Готов к работе", false);

      if (wasTest) {
        // После теста просто возвращаемся в готовность
        render();
      } else if (typeof onEnded === "function") {
        onEnded();
      } else {
        render();
      }
    });

    audio.addEventListener("error", function () {
      if (currentAudio !== audio) return;
      console.error("Ошибка воспроизведения:", cfg.src);
      currentAudio = null;
      currentPlaying = null;
      setPlaybackStatus("Ошибка воспроизведения", false);
      render();
    });

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(function (err) {
        console.error("Не удалось запустить аудио:", err);
        if (currentAudio === audio) {
          currentAudio = null;
          currentPlaying = null;
          setPlaybackStatus("Не удалось воспроизвести", false);
          render();
        }
      });
    }
  }

  function stopCurrent() {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.currentTime = 0;
      currentAudio = null;
    }
    currentPlaying = null;
  }

  /* ---------- Обработчики кнопок ---------- */

  // «Начать поездку»
  el.btnStart.addEventListener("click", function () {
    if (tripState !== STATE.IDLE || isPlaying()) return;

    // Состояние переключаем сразу, чтобы кнопки корректно заблокировались
    tripState = STATE.ACTIVE;

    play("start", function () {
      // После приветствия — просто готовность, поездка уже активна
      render();
    });
  });

  // «Скоро прибудем»
  el.btnSoon.addEventListener("click", function () {
    if (tripState !== STATE.ACTIVE || isPlaying()) return;

    play("soon", function () {
      render();
    });
  });

  // «Завершить поездку»
  el.btnEnd.addEventListener("click", function () {
    if (tripState !== STATE.ACTIVE || isPlaying()) return;

    play("end", function () {
      // После финального аудио возвращаемся в ожидание
      tripState = STATE.IDLE;
      render();
    });
  });

  // «Проверить звук»
  el.btnTest.addEventListener("click", function () {
    if (isPlaying()) return;
    play("test");
  });

  // «Остановить» тестовое
  el.btnTestStop.addEventListener("click", function () {
    if (currentPlaying !== "test") return;
    stopCurrent();
    setPlaybackStatus("Готов к работе", false);
    render();
  });

  // «Повторить» тестовое
  el.btnTestRepeat.addEventListener("click", function () {
    if (currentPlaying !== "test") return;
    play("test");
  });

  /* ---------- Инициализация ---------- */
  render();

  /* ---------- Регистрация service worker (офлайн) ---------- */
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function (err) {
        console.warn("Service worker не зарегистрирован:", err);
      });
    });
  }
})();
