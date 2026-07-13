// Background service worker (Manifest V3)
//
// IMPORTANT: Service workers run in a Worker scope and have NO `window` or
// `document` object, so DOM APIs like `window.matchMedia` are unavailable
// here. Theming (including system dark-mode detection) is handled by the
// extension pages (popup.js / manager.js), which fall back to the OS
// preference when no stored value exists. This worker only hosts the
// extension lifecycle and is a placeholder for future cross-page messaging.

chrome.runtime.onInstalled.addListener(function () {
  // Intentionally empty: theme defaulting is performed in the extension pages.
});
