import { loadState, saveState } from './storage.js';

export const getInitialState = () => ({
  appVersion: "0.2.0",
  mode: "quiz",
  viewMode: "map", // map or timeline
  username: "",
  logs: [],
  quizSettings: {
    scenarioId: "indonesia-proklamasi",
    clueCount: 10,
    mistakeType: "count", // "count", "percent", "unlimited"
    mistakeLimit: 5,
    lifeSystemEnabled: false,
    timerEnabled: false,
    timerLimit: 5
  },
  quizData: null, // holds the loaded scenario data
  currentScore: null,
  clues: [],
  locations: [],
  characters: [],
  redThreads: [],
  decorations: [], // texts, stickers, doodles
  sbData: {
    title: '',
    mapMode: 'default',
    customMapImage: null,
    areas: []
  },
  ui: {
    activeTool: null, // 'clue', 'eraser', etc.
    selectedClueId: null,
    isLocationSearchVisible: true
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
});

export let appState = getInitialState();

export const initAppState = async (mode = null) => {
  const loaded = await loadState(mode);
  
  // Create a clean initial state
  const cleanState = getInitialState();
  
  if (loaded) {
    // Apply defaults to loaded state for backward compatibility
    // We clear current keys to avoid leftover old state when switching modes
    for (const key in appState) {
      delete appState[key];
    }
    Object.assign(appState, cleanState, loaded, { ui: cleanState.ui });
  } else {
    for (const key in appState) {
      delete appState[key];
    }
    Object.assign(appState, cleanState);
  }
  
  if (mode) {
    appState.mode = mode;
  }
};

// Dispatcher or simple update and save
export const updateState = (updates, doSave = true) => {
  Object.assign(appState, updates);
  if (doSave) saveState(appState);
};

export const pushLog = (action) => {
  if (!appState.username) return;
  const logStr = `[${appState.username}]: ${action}`;
  appState.logs.push(logStr);
  if (appState.logs.length > 50) appState.logs.shift(); // keep last 50
  
  // Custom event to update UI
  window.dispatchEvent(new CustomEvent('logAdded', { detail: logStr }));
  saveState(appState);
};

export const handleMistake = () => {
    if (!appState.quizSettings.lifeSystemEnabled || appState.isEvaluated) return;
    if (appState.currentLife !== null) {
        appState.currentLife--;
        pushLog('KESALAHAN: Nyawa berkurang!');
        
        // Update UI explicitly for Nyawa indicator
        const nyawaCountEl = document.getElementById('nyawa-count');
        if (nyawaCountEl) nyawaCountEl.textContent = appState.currentLife;

        updateState({ currentLife: appState.currentLife });
        
        if (appState.currentLife <= 0) {
            if (window.evaluateQuiz) {
                window.evaluateQuiz();
            } else {
                // If the app is structured differently
                const checkAndEvaluate = () => {
                    if (window.evaluateQuiz) window.evaluateQuiz();
                    else setTimeout(checkAndEvaluate, 100);
                }
                checkAndEvaluate();
            }
        }
    }
};
