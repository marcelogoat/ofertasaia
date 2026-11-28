/* Bloqueia zoom em todo o site: pinça (iOS/Android), duplo toque e Ctrl+scroll/Ctrl+ +/- no desktop. */
(function () {
  "use strict";

  // Mantém o scroll normal, mas desativa pinça e duplo-toque.
  try {
    document.documentElement.style.touchAction = "pan-x pan-y";
  } catch (e) {}

  // iOS Safari: eventos de gesto (pinça).
  ["gesturestart", "gesturechange", "gestureend"].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      e.preventDefault();
    }, { passive: false });
  });

  // Pinça com dois dedos (Android e iOS).
  document.addEventListener("touchmove", function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // Duplo-toque para dar zoom.
  var lastTouch = 0;
  document.addEventListener("touchend", function (e) {
    var now = Date.now();
    if (now - lastTouch <= 300) e.preventDefault();
    lastTouch = now;
  }, { passive: false });

  // Desktop: Ctrl + roda do mouse.
  window.addEventListener("wheel", function (e) {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  // Desktop: Ctrl/Cmd + (+ / - / 0).
  window.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && ["+", "-", "=", "0"].indexOf(e.key) !== -1) {
      e.preventDefault();
    }
  });
})();
