/* Configuración editable: Apps Script, audio de voz y GIFs de poemas. */
const CONFIG = {
  appsScriptUrl: "https://script.google.com/macros/s/AKfycbzQQzrvU2hjSrixB8WmjcT0LeX0f0jUJVJ3LTUUiLmI-99FUPoAZ00AkeIFkWluK30bBw/exec",
  audioVoz: "public/audio/audioPeque.m4a",
  gifsPoemas: ["", "", ""],
  duracionFraseMs: 4500,
  // Video opcional aún no mostrado: public/videos/videoFloresHelado.mp4.
};

(() => {
  "use strict";

  const intro = document.querySelector("#intro");
  const openButton = document.querySelector("#openExperience");
  const skipButton = document.querySelector("#skipIntro");
  const mainContent = document.querySelector("#mainContent");
  const phaseLabel = document.querySelector("#phaseLabel");
  const music = document.querySelector("#backgroundMusic");
  const musicToggle = document.querySelector("#musicToggle");
  const voice = document.querySelector("#voiceAudio");
  const voiceToggle = document.querySelector("#voiceToggle");
  const voiceProgress = document.querySelector("#voiceProgress");
  const voiceCurrent = document.querySelector("#voiceCurrent");
  const voiceDuration = document.querySelector("#voiceDuration");
  const voiceStatus = document.querySelector("#voiceStatus");
  const mediaSection = document.querySelector("#media");
  const finalScreen = document.querySelector("#finalScreen");
  const finalTyped = document.querySelector("#finalTyped");
  const modal = document.querySelector("#serendipiaModal");
  const modalClose = document.querySelector("#closeModal");
  const envelope = document.querySelector("#envelope");
  const poemList = document.querySelector("#poemList");

  // Frases rotativas bajo las fotos; si no hay contenido válido, se oculta el espacio.
  const photoPhrase = document.querySelector("#fraseFotos");
  const photoPhrases = Array.isArray(window.FRASES_FOTOS)
    ? window.FRASES_FOTOS.filter((phrase) => typeof phrase === "string" && phrase.trim())
    : [];

  if (photoPhrases.length === 0) {
    photoPhrase.hidden = true;
  } else {
    photoPhrase.hidden = false;
    let phraseIndex = 0;
    photoPhrase.textContent = photoPhrases[phraseIndex];
    photoPhrase.classList.add("is-visible");

    if (photoPhrases.length > 1) {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const fadeDelay = reducedMotion ? 30 : 320;
      const phraseInterval = Number.isFinite(CONFIG.duracionFraseMs) && CONFIG.duracionFraseMs > 0
        ? CONFIG.duracionFraseMs
        : 4500;

      window.setInterval(() => {
        photoPhrase.classList.remove("is-visible");
        window.setTimeout(() => {
          phraseIndex = (phraseIndex + 1) % photoPhrases.length;
          photoPhrase.textContent = photoPhrases[phraseIndex];
          photoPhrase.classList.add("is-visible");
        }, fadeDelay);
      }, phraseInterval);
    }
  }

  // Música de fondo: inicia solo tras gesto, atenúa al llegar al audio y respeta el silencio manual.
  let musicUnlocked = false;
  let musicMutedManually = false;
  let voiceStarted = false;
  let musicFadeTimer = 0;
  let fadeToken = 0;
  let introStarted = false;
  let introFinished = false;
  let finalTimer = 0;
  let finalTypeTimer = 0;

  function fadeMusic(target, duration, pauseAtEnd = false) {
    window.clearInterval(musicFadeTimer);
    const token = ++fadeToken;
    const from = Number.isFinite(music.volume) ? music.volume : 0;
    const startedAt = performance.now();
    try {
      music.volume = from;
    } catch (_error) {
      if (pauseAtEnd || target === 0) music.pause();
      return;
    }
    musicFadeTimer = window.setInterval(() => {
      if (token !== fadeToken) return;
      const progress = Math.min(1, (performance.now() - startedAt) / duration);
      try {
        music.volume = from + (target - from) * progress;
      } catch (_error) {
        window.clearInterval(musicFadeTimer);
        if (pauseAtEnd || target === 0) music.pause();
        return;
      }
      if (progress >= 1) {
        window.clearInterval(musicFadeTimer);
        if (pauseAtEnd) music.pause();
      }
    }, 40);
  }

  function startMusicWithFade() {
    if (!musicUnlocked || musicMutedManually) return;
    try { music.volume = 0; } catch (_error) { /* Algunos WebView limitan el volumen por script. */ }
    const playResult = music.play();
    if (playResult && typeof playResult.then === "function") {
      playResult.then(() => fadeMusic(.45, 850)).catch(() => {
        // El gesto inicial desbloquea el audio; si el WebView lo rechaza, el resto sigue funcionando.
      });
    } else {
      fadeMusic(.45, 850);
    }
  }

  function pauseMusicForVoice() {
    window.clearInterval(musicFadeTimer);
    ++fadeToken;
    music.pause();
    try { music.volume = 0; } catch (_error) { /* La pausa directa es el respaldo para Android WebView. */ }
  }

  function reportVisit(evento) {
    let visitaNumero = 1;
    try {
      const previousVisit = Number(localStorage.getItem("visitaNumero"));
      visitaNumero = Number.isSafeInteger(previousVisit) && previousVisit >= 0 ? previousVisit + 1 : 1;
      localStorage.setItem("visitaNumero", String(visitaNumero));
    } catch (_error) {
      // El almacenamiento puede estar bloqueado; el aviso sigue siendo opcional.
    }

    if (!CONFIG.appsScriptUrl.trim()) return;
    const payload = {
      evento,
      fechaHora: new Date().toLocaleString("es-MX", { timeZone: "America/Mexico_City" }),
      visitaNumero,
      desdeInstagram: /Instagram/i.test(navigator.userAgent),
      dispositivo: navigator.userAgent,
    };
    try {
      fetch(CONFIG.appsScriptUrl, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      }).catch(() => { /* El registro es opcional; nunca bloquea la experiencia. */ });
    } catch (_error) {
      // Una URL incompleta o inválida tampoco debe interrumpir la apertura.
    }
  }

  reportVisit("pagina_abierta");

  // Fuegos artificiales ligeros en canvas, con límite de resolución para teléfonos modestos.
  const canvas = document.querySelector("#fireworks");
  const context = canvas.getContext("2d");
  let canvasWidth = 0;
  let canvasHeight = 0;
  let fireworksFrame = 0;
  let lastBurst = 0;
  const particles = [];
  const fireworkColors = ["#c8b6ff", "#fff6e8", "#e8c99a", "#d98593"];

  function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvasWidth = window.innerWidth;
    canvasHeight = window.innerHeight;
    canvas.width = Math.round(canvasWidth * ratio);
    canvas.height = Math.round(canvasHeight * ratio);
    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${canvasHeight}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function burst(now) {
    if (now - lastBurst < 560 || particles.length > 230) return;
    lastBurst = now;
    const x = canvasWidth * (.18 + Math.random() * .64);
    const y = canvasHeight * (.15 + Math.random() * .43);
    const color = fireworkColors[Math.floor(Math.random() * fireworkColors.length)];
    const count = 22 + Math.floor(Math.random() * 14);
    for (let index = 0; index < count; index += 1) {
      const angle = (Math.PI * 2 * index) / count;
      const speed = 0.45 + Math.random() * 1.45;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 52 + Math.random() * 23, maxLife: 75, color, size: 1 + Math.random() * 1.4 });
    }
  }

  function drawFireworks(now) {
    if (!introStarted || introFinished) return;
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    burst(now);
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += .009;
      particle.life -= 1;
      if (particle.life <= 0) {
        particles.splice(index, 1);
        continue;
      }
      context.globalAlpha = Math.min(1, particle.life / particle.maxLife);
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    fireworksFrame = window.requestAnimationFrame(drawFireworks);
  }

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas, { passive: true });

  function finishIntro() {
    if (introFinished) return;
    introFinished = true;
    window.cancelAnimationFrame(fireworksFrame);
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    window.clearTimeout(introTimerOne);
    window.clearTimeout(introTimerTwo);
    window.clearTimeout(introTimerEnd);
    intro.classList.remove("phase-city", "phase-tree", "is-playing");
    intro.classList.add("is-leaving");
    document.body.classList.remove("intro-active");
    mainContent.classList.add("is-visible");
    mainContent.setAttribute("aria-hidden", "false");
    musicToggle.hidden = false;
    window.setTimeout(() => { intro.hidden = true; }, 1350);
    startHeroTypewriter();
  }

  let introTimerOne = 0;
  let introTimerTwo = 0;
  let introTimerEnd = 0;

  function beginIntro() {
    if (introStarted) return;
    introStarted = true;
    openButton.hidden = true;
    skipButton.hidden = false;
    musicToggle.hidden = false;
    const tree = document.querySelector("#asciiTree");
    const treeWidth = 21;
    const center = Math.floor(treeWidth / 2);
    const foliageRadii = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 9, 8, 9, 8, 9];
    const ornamentColors = ["gold", "rose", "lavender", "warm"];
    const ornamentGlyphs = ["o", "✦", "·", "*", "o", "✦", "·", "*"];
    const rows = foliageRadii.map((radius, rowIndex) => {
      const cells = Array(treeWidth).fill(" ");
      for (let offset = -radius; offset <= radius; offset += 1) {
        const column = center + offset;
        const isEdge = Math.abs(offset) === radius && radius > 0;
        cells[column] = isEdge ? (offset < 0 ? "/" : "\\") : (radius === 0 ? "▲" : "*");
      }

      if (radius >= 2) {
        const ornamentOffset = Math.max(1, radius - (rowIndex % 3 === 0 ? 1 : 2));
        const color = ornamentColors[rowIndex % ornamentColors.length];
        const glyph = ornamentGlyphs[rowIndex % ornamentGlyphs.length];
        [-ornamentOffset, ornamentOffset].forEach((offset) => {
          const column = center + offset;
          cells[column] = `<span class="tree-light tree-light--${color}">${glyph}</span>`;
        });
      }

      return `<span class="tree-row">${cells.join("")}</span>`;
    });
    rows.push(`<span class="tree-row tree-row--trunk">${" ".repeat(center - 1)}|||</span>`);
    rows.push(`<span class="tree-row tree-row--trunk">${" ".repeat(center - 1)}|||</span>`);
    tree.innerHTML = rows.join("");
    intro.classList.add("is-playing");
    phaseLabel.textContent = "";
    musicUnlocked = true;
    music.loop = true;
    startMusicWithFade();
    fireworksFrame = window.requestAnimationFrame(drawFireworks);
    introTimerOne = window.setTimeout(() => {
      intro.classList.add("phase-city");
      phaseLabel.textContent = "La ciudad despierta";
    }, 3000);
    introTimerTwo = window.setTimeout(() => {
      intro.classList.remove("phase-city");
      intro.classList.add("phase-tree");
      phaseLabel.textContent = "Una luz para esta noche";
    }, 6200);
    introTimerEnd = window.setTimeout(finishIntro, 11100);
  }

  openButton.addEventListener("click", () => reportVisit("clic_abrir"));
  openButton.addEventListener("click", vibrarSutil);
  openButton.addEventListener("click", beginIntro);
  skipButton.addEventListener("click", finishIntro);

  // Máquina de escribir con la palabra interactiva disponible como botón accesible.
  function startHeroTypewriter() {
    const line = document.querySelector("#serendipiaLine");
    const phraseGroup = document.querySelector("#serendipiaPhrase");
    const cursor = phraseGroup.querySelector(".typing-cursor");
    const prefixText = document.createTextNode("");
    line.append(prefixText);

    const button = document.createElement("button");
    button.className = "serendipia-word";
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", "serendipiaModal");
    button.setAttribute("aria-label", "Abrir definición de serendipia");
    const wordText = document.createTextNode("");
    button.append(wordText);
    const sparkle = document.createElement("span");
    sparkle.className = "serendipia-sparkle";
    sparkle.setAttribute("aria-hidden", "true");
    sparkle.textContent = "✦";
    button.append(sparkle);

    function typeText(target, text, delay, onComplete) {
      let characterIndex = 0;
      function typeNext() {
        if (characterIndex < text.length) {
          target.data += text[characterIndex];
          characterIndex += 1;
          window.setTimeout(typeNext, delay);
        } else if (onComplete) {
          onComplete();
        }
      }
      typeNext();
    }

    typeText(prefixText, "Conocerte fue una ", 48, () => {
      phraseGroup.insertBefore(button, cursor);
      typeText(wordText, "serendipia", 92, () => {
        phraseGroup.insertBefore(document.createTextNode("."), cursor);
      });
    });
  }

  // Diálogo de definición: cierre por botón, fondo o Escape y retorno de foco.
  let modalReturnFocus = null;
  function openModal() {
    modalReturnFocus = document.activeElement;
    modal.hidden = false;
    modalClose.focus();
  }
  function closeModal() {
    modal.hidden = true;
    if (modalReturnFocus && typeof modalReturnFocus.focus === "function") modalReturnFocus.focus();
  }
  document.querySelector("#serendipiaPhrase").addEventListener("click", (event) => {
    if (event.target.closest(".serendipia-word")) openModal();
  });
  modalClose.addEventListener("click", closeModal);
  modal.querySelector(".modal-backdrop").addEventListener("click", closeModal);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) closeModal();
  });

  // Sobre: activa las tarjetas una sola vez y conserva el orden de lectura.
  envelope.addEventListener("click", () => {
    const isOpen = envelope.classList.toggle("is-open");
    envelope.setAttribute("aria-expanded", String(isOpen));
    poemList.classList.toggle("is-open", isOpen);
    poemList.setAttribute("aria-hidden", String(!isOpen));
    envelope.querySelector(".envelope-hint").textContent = isOpen ? "Con cariño" : "Toca para abrir";
  });

  // Si se configura un GIF o video corto, sustituye la ilustración SVG correspondiente.
  document.querySelectorAll("[data-poem-visual]").forEach((visual) => {
    const index = Number(visual.dataset.poemVisual);
    const mediaPath = CONFIG.gifsPoemas[index];
    if (typeof mediaPath !== "string" || !mediaPath.trim()) return;
    const normalizedPath = mediaPath.trim();
    const isVideo = /\.mp4(?:$|[?#])/i.test(normalizedPath);
    const media = document.createElement(isVideo ? "video" : "img");
    media.src = normalizedPath;
    media.alt = `Ilustración animada del poema ${index + 1}`;
    if (isVideo) {
      media.autoplay = true;
      media.loop = true;
      media.muted = true;
      media.playsInline = true;
      media.setAttribute("aria-hidden", "true");
    } else {
      media.loading = "lazy";
    }
    visual.replaceChildren(media);
  });

  // Entrada progresiva de tarjetas y activación de video al acercarse al viewport.
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      observer.unobserve(entry.target);
    });
  }, { threshold: .12, rootMargin: "0px 0px -35px 0px" });
  document.querySelectorAll(".reveal").forEach((item) => revealObserver.observe(item));

  const videoObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const video = entry.target;
      if (entry.isIntersecting) {
        const result = video.play();
        if (result && typeof result.catch === "function") result.catch(() => {});
      } else {
        video.pause();
      }
    });
  }, { threshold: .15 });
  document.querySelectorAll(".video-frame video").forEach((video) => videoObserver.observe(video));

  // Audio de voz: preparado con metadata, con estados entendibles si todavía no está disponible.
  voice.preload = "metadata";
  voice.src = CONFIG.audioVoz;
  voice.load();
  let voiceAvailable = true;
  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const minutes = Math.floor(seconds / 60);
    const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remainder}`;
  }
  voice.addEventListener("loadedmetadata", () => {
    voiceDuration.textContent = formatTime(voice.duration);
    voiceProgress.max = String(Math.max(1, Math.floor(voice.duration * 10)));
  });
  voice.addEventListener("timeupdate", () => {
    voiceCurrent.textContent = formatTime(voice.currentTime);
    if (Number.isFinite(voice.duration) && voice.duration > 0) {
      voiceProgress.value = String(Math.floor((voice.currentTime / voice.duration) * Number(voiceProgress.max)));
    }
  });
  voice.addEventListener("error", () => {
    voiceAvailable = false;
    if (voiceStarted) voiceStatus.textContent = "El audio de voz aún no está disponible.";
  });
  voiceToggle.addEventListener("click", () => {
    voiceStarted = true;
    pauseMusicForVoice();
    if (!voiceAvailable || voice.error) {
      voiceStatus.textContent = "El audio de voz aún no está disponible.";
      return;
    }
    if (voice.paused) {
      const result = voice.play();
      if (result && typeof result.then === "function") {
        result.then(() => {
          voiceToggle.textContent = "Ⅱ";
          voiceToggle.setAttribute("aria-label", "Pausar audio de voz");
          voiceStatus.textContent = "";
        }).catch(() => {
          voiceStatus.textContent = "No se pudo reproducir el audio en este momento.";
        });
      }
    } else {
      voice.pause();
      voiceToggle.textContent = "▶";
      voiceToggle.setAttribute("aria-label", "Reproducir audio de voz");
    }
  });
  voice.addEventListener("play", () => {
    voiceToggle.textContent = "Ⅱ";
    voiceToggle.setAttribute("aria-label", "Pausar audio de voz");
  });
  voice.addEventListener("pause", () => {
    voiceToggle.textContent = "▶";
    voiceToggle.setAttribute("aria-label", "Reproducir audio de voz");
  });
  voiceProgress.addEventListener("input", () => {
    if (Number.isFinite(voice.duration) && voice.duration > 0) {
      voice.currentTime = (Number(voiceProgress.value) / Number(voiceProgress.max)) * voice.duration;
    }
  });
  voice.addEventListener("ended", () => {
    voiceToggle.textContent = "▶";
    voiceToggle.setAttribute("aria-label", "Reproducir audio de voz");
    finalTimer = window.setTimeout(showFinalScreen, 1000);
  });

  // Atenuación y reanudación del fondo según visibilidad de la sección de audio.
  const mediaObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        fadeMusic(0, 1000, true);
      } else if (musicUnlocked && !voiceStarted && !musicMutedManually) {
        startMusicWithFade();
      }
    });
  }, { threshold: .22 });
  mediaObserver.observe(mediaSection);

  musicToggle.addEventListener("click", () => {
    const shouldMute = !musicMutedManually;
    musicMutedManually = shouldMute;
    musicToggle.classList.toggle("is-muted", shouldMute);
    musicToggle.setAttribute("aria-pressed", String(shouldMute));
    musicToggle.setAttribute("aria-label", shouldMute ? "Activar música" : "Silenciar música");
    if (shouldMute) {
      pauseMusicForVoice();
    } else if (musicUnlocked) {
      musicMutedManually = false;
      startMusicWithFade();
    }
  });

  // Cierre final y regreso al comienzo pastel sin repetir la intro cinematográfica.
  const finalPhrase = "Hay historias que apenas van empezando… y otras que simplemente se quedan en el mejor capítulo.";
  function vibrarFinal() {
    try {
      if ("vibrate" in navigator) navigator.vibrate([60, 80, 120]);
    } catch (_) {}
  }
  function vibrarSutil() {
    try {
      if ("vibrate" in navigator) navigator.vibrate(25);
    } catch (_) {}
  }
  function typeFinalPhrase() {
    window.clearTimeout(finalTypeTimer);
    finalTyped.textContent = "";
    let position = 0;
    function addCharacter() {
      if (position >= finalPhrase.length) return;
      finalTyped.textContent += finalPhrase[position];
      position += 1;
      finalTypeTimer = window.setTimeout(addCharacter, 64);
    }
    addCharacter();
  }
  function showFinalScreen() {
    finalScreen.classList.add("is-visible");
    finalScreen.setAttribute("aria-hidden", "false");
    vibrarFinal();
    typeFinalPhrase();
  }
  document.querySelector("#replayButton").addEventListener("click", () => {
    vibrarSutil();
    window.clearTimeout(finalTimer);
    window.clearTimeout(finalTypeTimer);
    finalScreen.classList.remove("is-visible");
    finalScreen.setAttribute("aria-hidden", "true");
    voice.pause();
    try { voice.currentTime = 0; } catch (_error) { /* Metadata puede no haber cargado todavía. */ }
    voiceProgress.value = "0";
    voiceCurrent.textContent = "0:00";
    voiceStatus.textContent = "";
    voiceStarted = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (!musicMutedManually && musicUnlocked) startMusicWithFade();
  });
})();
