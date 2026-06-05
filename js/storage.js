import localforage from 'localforage';

export const STORAGE_KEY = 'jejak_in_state_v1';

export const saveState = async (state) => {
  try {
    state.updatedAt = new Date().toISOString();
    const key = state.mode ? `${STORAGE_KEY}_${state.mode}` : STORAGE_KEY;
    
    // Omit large redundant keys to prevent even localforage from getting unnecessarily bloated
    const { quizData, locations, characters, ...stateToSave } = state;
    
    await localforage.setItem(key, stateToSave);
  } catch (err) {
    console.error("Failed to save state:", err);
  }
};

export const loadState = async (mode) => {
  try {
    const key = mode ? `${STORAGE_KEY}_${mode}` : STORAGE_KEY;
    let data = await localforage.getItem(key);
    
    // Migration for older saves without mode suffix
    if (!data && mode) {
      const legacyData = await localforage.getItem(STORAGE_KEY);
      if (legacyData) {
        const legacyMode = legacyData.mode || 'mystery';
        if (legacyMode === mode) {
          data = legacyData;
          await localforage.setItem(key, legacyData);
        }
      } else {
        // Also try migrating from localStorage for initial load after update!
        const lsData = localStorage.getItem(key);
        if (lsData) {
          data = JSON.parse(lsData);
          await localforage.setItem(key, data);
        } else {
          const lsLegacy = localStorage.getItem(STORAGE_KEY);
          if (lsLegacy) {
            const parsed = JSON.parse(lsLegacy);
            if ((parsed.mode || 'mystery') === mode) {
               data = parsed;
               await localforage.setItem(key, parsed);
            }
          }
        }
      }
    }
    
    return data;
  } catch (err) {
    console.error("Failed to load state:", err);
    return null;
  }
};
