import { appState, initAppState, updateState } from './state.js';
import { generateId, requestBrowserFullscreen } from './utils.js';
import { initMap, updateMapSize, refreshMapMarkers, clearAllMarkers } from './map.js';
import { renderTimeline } from './timeline.js';
import { renderThreads } from './thread.js';
import { onClueClickEvent } from './clue.js';
import { initDecorations, renderDecorations } from './decorations.js';
import { openModal, closeAllModals, customAlert, customConfirm } from './modal.js';
import { setupScreenshot } from './screenshot.js';
import { setupArchive } from './import-export.js';
import { setupGuide } from './guide.js';
import { setupSB } from './sb.js';

let listType = null; // 'location' or 'character'
let timerInterval = null;
let remainingSeconds = 0;

const formatTime = (totalSeconds) => {
  const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const s = (totalSeconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

const applyModeState = () => {
  // Setup Log Box
  const logsBox = document.getElementById('live-logs-box');
  const logsContent = document.getElementById('logs-content');
  if (appState.mode === 'quiz' || appState.mode === 'scenario-builder') {
      logsBox.classList.remove('hidden');
      logsContent.innerHTML = '';
      appState.logs.forEach(log => {
        const div = document.createElement('div');
        div.textContent = log;
        logsContent.appendChild(div);
      });
      logsBox.scrollTop = logsBox.scrollHeight;
  } else {
      logsBox.classList.add('hidden');
  }

  // Handle SB mode css class globally
  if (appState.mode === 'scenario-builder') {
      document.body.classList.add('sb-mode');
      document.getElementById('sb-clue-widget').classList.remove('hidden');
      document.getElementById('sb-clue-widget').style.display = 'flex';
      document.getElementById('sb-toolbox').style.display = 'flex';
  } else {
      document.body.classList.remove('sb-mode');
      document.getElementById('sb-clue-widget').classList.add('hidden');
      document.getElementById('sb-clue-widget').style.display = 'none';
      document.getElementById('sb-toolbox').style.display = 'none';
  }

  // Timer and Nyawa (Quiz Mode)
  if (appState.mode === 'quiz') {
      if (appState.quizSettings.lifeSystemEnabled) {
         document.getElementById('hud-nyawa').classList.remove('hidden');
         document.getElementById('nyawa-count').textContent = appState.currentLife !== null ? appState.currentLife : appState.quizSettings.mistakeLimit;
      } else {
         document.getElementById('hud-nyawa').classList.add('hidden');
      }

      if (appState.quizSettings.timerEnabled) {
         document.getElementById('hud-timer').classList.remove('hidden');
         if (!timerInterval) {
            remainingSeconds = appState.quizSettings.timerLimit * 60;
            document.getElementById('timer-display').textContent = formatTime(remainingSeconds);
            timerInterval = setInterval(() => {
               if (remainingSeconds > 0) {
                  remainingSeconds--;
                  document.getElementById('timer-display').textContent = formatTime(remainingSeconds);
               } else {
                  clearInterval(timerInterval);
                  if (!appState.isEvaluated) {
                      window.evaluateQuiz();
                  }
               }
            }, 1000);
         }
      } else {
         document.getElementById('hud-timer').classList.add('hidden');
         if (timerInterval) clearInterval(timerInterval);
      }
  } else {
      document.getElementById('hud-nyawa').classList.add('hidden');
      document.getElementById('hud-timer').classList.add('hidden');
      if (timerInterval) clearInterval(timerInterval);
  }

  // Normal Mode tools only
  const mysteryEls = document.querySelectorAll('.mystery-only');
  mysteryEls.forEach(el => {
    if (el.classList.contains('tool-item')) {
      el.classList.remove('disabled');
      const container = el.closest('.tool-container');
      if (container) container.classList.remove('disabled-container');
      // Restore title based on ID
      if (el.id === 'tool-location') el.setAttribute('title', 'Kelola daftar lokasi');
      if (el.id === 'tool-character') el.setAttribute('title', 'Kelola daftar tokoh');
      if (el.id === 'tool-ai') el.setAttribute('title', 'Evaluasi');
    } else {
      el.classList.remove('hidden');
    }
  });
  
  // Toggle search panel visibility properly using state
  const searchPanel = document.querySelector('.search-content');
  if (searchPanel) {
      if(appState.ui.isLocationSearchVisible) {
          searchPanel.classList.remove('hidden');
      } else {
          searchPanel.classList.add('hidden');
      }
  }

  // Update empty state
  if (appState.clues.length === 0) {
    document.getElementById('empty-state').classList.remove('hidden');
  } else {
    document.getElementById('empty-state').classList.add('hidden');
  }

  // Refresh Views
  if (appState.viewMode === 'map') {
    document.getElementById('toggle-map-btn').classList.add('active');
    document.getElementById('toggle-timeline-btn').classList.remove('active');
    document.getElementById('map-view').classList.add('active');
    document.getElementById('map-view').classList.remove('hidden');
    document.getElementById('timeline-view').classList.remove('active');
    document.getElementById('timeline-view').classList.add('hidden');
    
    refreshMapMarkers(appState.clues, onClueClickEvent, false);
    updateMapSize();
    renderThreads();
  } else {
    document.getElementById('toggle-timeline-btn').classList.add('active');
    document.getElementById('toggle-map-btn').classList.remove('active');
    document.getElementById('timeline-view').classList.add('active');
    document.getElementById('timeline-view').classList.remove('hidden');
    document.getElementById('map-view').classList.remove('active');
    document.getElementById('map-view').classList.add('hidden');
    
    clearAllMarkers(); // don't show map markers on timeline
    document.getElementById('thread-layer').innerHTML = ''; // hide threads
    
    renderTimeline(onClueClickEvent);
    renderThreads();
  }
  
  renderDecorations();
};

window.applyModeState = applyModeState;

document.addEventListener('DOMContentLoaded', async () => {
  await initAppState();
  
  // Refetch scenario data if we loaded a quiz but have no data
  if (appState.mode === 'quiz' && appState.clues.length > 0 && appState.quizSettings?.scenarioId) {
    if (!appState.locations || appState.locations.length === 0) {
      try {
        const response = await fetch(`https://storage.googleapis.com/bl_scenarios/${appState.quizSettings.scenarioId}.json`);
        if (response.ok) {
          const data = await response.json();
          appState.quizData = data;
          appState.locations = data.locations;
          appState.characters = data.people;
        }
      } catch (err) {
        console.error("Failed to refetch scenario data:", err);
      }
    }
  }

  initMap();
  initDecorations();
  setupScreenshot();
  setupArchive();
  setupGuide();
  setupSB();

  const setupScenariosList = async () => {
    const select = document.getElementById('setting-scenario');
    if (!select) return;
    select.innerHTML = '';
    
    try {
        const response = await fetch('/scenarios-index.json');
        const scenarios = await response.json();
        
        scenarios.forEach(scenario => {
            const option = document.createElement('option');
            option.value = scenario.filename;
            option.textContent = scenario.title;
            select.appendChild(option);
        });
    } catch(err) {
        console.error('Failed to load scenarios list', err);
    }
    
    const customOption = document.createElement('option');
    customOption.value = 'custom';
    customOption.textContent = 'Upload Custom Skenario...';
    select.appendChild(customOption);
  };
  setupScenariosList();

  document.getElementById('setting-scenario').addEventListener('change', (e) => {
      const customGroup = document.getElementById('custom-scenario-group');
      if (e.target.value === 'custom') {
          customGroup.classList.remove('hidden');
      } else {
          customGroup.classList.add('hidden');
      }
  });

  window.addEventListener('logAdded', (e) => {
      const logsBox = document.getElementById('live-logs-box');
      const logsContent = document.getElementById('logs-content');
      if (logsBox && logsContent) {
          const div = document.createElement('div');
          div.textContent = e.detail;
          logsContent.appendChild(div);
          
          while (logsContent.children.length > 50) {
              logsContent.removeChild(logsContent.firstChild);
          }
          logsBox.scrollTop = logsBox.scrollHeight;
      }
  });

  // Username checking
  if (!appState.username) {
    document.getElementById('username-modal').classList.remove('hidden');
    document.getElementById('landing-page').classList.add('hidden');
  } else {
    document.getElementById('username-modal').classList.add('hidden');
    // If not in game, show landing page
    if (appState.mode === 'quiz' && appState.clues.length === 0) {
      document.getElementById('landing-page').classList.remove('hidden');
    } else {
      document.getElementById('landing-page').classList.add('hidden');
      document.getElementById('analysis-room').classList.remove('hidden');
      if (appState.mode === 'scenario-builder') {
         document.body.classList.add('fullscreen-mode');
      }
      applyModeState();
    }
  }

  document.getElementById('username-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const username = document.getElementById('init-username').value;
    if(/^[a-z0-9_]{1,9}$/.test(username)) {
       updateState({ username }, true);
       document.getElementById('username-modal').classList.add('hidden');
       document.getElementById('landing-page').classList.remove('hidden');
    } else {
       import('./modal.js').then(m => m.customAlert("Username tidak valid!"));
    }
  });

  // Mode Selection (BASED/LARP)
  document.getElementById('start-normal-mode').addEventListener('click', () => {
    openModal('settings-modal');
  });

  document.getElementById('setting-mistake-type').addEventListener('change', (e) => {
    const limitInput = document.getElementById('setting-mistake-limit');
    if (e.target.value === 'unlimited') {
      limitInput.disabled = true;
    } else {
      limitInput.disabled = false;
    }
  });

  document.getElementById('setting-timer').addEventListener('change', (e) => {
    if (e.target.checked) {
       document.getElementById('setting-timer-container').classList.remove('hidden');
    } else {
       document.getElementById('setting-timer-container').classList.add('hidden');
    }
  });

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    requestBrowserFullscreen();
    
    const scenarioId = document.getElementById('setting-scenario').value;
    let clueCount = parseInt(document.getElementById('setting-clue-count').value, 10);
    const mistakeType = document.getElementById('setting-mistake-type').value;
    const mistakeLimit = parseInt(document.getElementById('setting-mistake-limit').value, 10);
    const lifeSystemEnabled = document.getElementById('setting-life-system').checked;
    const timerEnabled = document.getElementById('setting-timer').checked;
    let timerLimit = parseInt(document.getElementById('setting-timer-limit').value, 10);

    if (isNaN(clueCount) || clueCount < 5) {
      import('./modal.js').then(m => m.customAlert("Jumlah clue harus berupa angka integer positif minimal 5."));
      return;
    }
    if (timerEnabled && (isNaN(timerLimit) || timerLimit <= 0 || timerLimit > 60)) {
      import('./modal.js').then(m => m.customAlert("Batas waktu dari 1 menit sampai 60 menit."));
      return;
    }
    
    // Fetch scenario
    try {
      let data = null;
      if (scenarioId === 'custom') {
          const fileInput = document.getElementById('setting-custom-scenario');
          if (!fileInput.files || fileInput.files.length === 0) {
              import('./modal.js').then(m => m.customAlert("Silakan upload file skenario (.json)"));
              return;
          }
          const file = fileInput.files[0];
          const text = await file.text();
          data = JSON.parse(text);
          if (!data.clues || !data.locations || !data.people) {
              throw new Error('Format file skenario tidak valid');
          }
        } else {
          const response = await fetch(`https://storage.googleapis.com/bl_scenarios/${scenarioId}.json`);
          if (!response.ok) throw new Error('Network response was not ok');
          data = await response.json();
        }
      
      if (clueCount > data.clues.length) {
         clueCount = data.clues.length;
         document.getElementById('setting-clue-count').value = clueCount;
      }

      if (mistakeType !== 'unlimited') {
         if (isNaN(mistakeLimit) || mistakeLimit < 0) {
             import('./modal.js').then(m => m.customAlert("Batas salah tidak valid. Harus >= 0."));
             return;
         }
         if (mistakeType === 'count' && mistakeLimit > clueCount) {
             import('./modal.js').then(m => m.customAlert("Batas salah untuk jenis 'Butir Soal' tidak boleh melebihi jumlah clue (" + clueCount + ")."));
             return;
         }
         if (mistakeType === 'percent' && mistakeLimit > 100) {
             import('./modal.js').then(m => m.customAlert("Batas salah untuk jenis 'Persen' maksimal 100."));
             return;
         }
      }

      const limitedClues = data.clues.slice(0, clueCount); // or shuffle
      
      const newSettings = {
        scenarioId, clueCount, mistakeType, mistakeLimit, lifeSystemEnabled, timerEnabled, timerLimit
      };
      
      const initialClues = limitedClues.map(c => ({
        ...c,
        latitude: null,
        longitude: null,
        timelineX: null,
        userAnswers: { people: {}, locations: {} } // maps blank id to answered token id
      }));

      // Mengacak urutan clue agar peserta tidak mudah menebak timeline dari urutan awal
      for (let i = initialClues.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [initialClues[i], initialClues[j]] = [initialClues[j], initialClues[i]];
      }
      
      updateState({ 
        mode: 'quiz',
        quizSettings: newSettings, 
        quizData: data,
        locations: data.locations,
        characters: data.people,
        clues: initialClues, 
        redThreads: [],
        decorations: [],
        isEvaluated: false,
        currentLife: lifeSystemEnabled ? mistakeLimit : null
      });

      initMap(); // Re-initialize map with potentially new custom map data

      closeAllModals();
      document.getElementById('landing-page').classList.add('hidden');
      document.getElementById('analysis-room').classList.remove('hidden');
      applyModeState();

    } catch (err) {
      console.error(err);
      customAlert("Gagal memuat skenario.");
    }
  });

  // View Toggles
  document.getElementById('toggle-map-btn').addEventListener('click', () => {
    updateState({ viewMode: 'map' });
    applyModeState();
  });
  document.getElementById('toggle-timeline-btn').addEventListener('click', () => {
    updateState({ viewMode: 'timeline' });
    applyModeState();
  });

  // Toolbox Tools Logic
  const tools = document.querySelectorAll('.tool-item');
  const deactivateAllTools = () => {
    tools.forEach(t => t.classList.remove('active'));
    appState.ui.activeTool = null;
    document.getElementById('decoration-panel').classList.add('hidden');
    document.getElementById('board-container').classList.remove('eraser-mode');
  };

  document.getElementById('tool-home').addEventListener('click', async () => {
    const confirm = await customConfirm("Kembali ke Beranda? Progres saat ini mungkin akan hilang.");
    if (confirm) {
        localStorage.removeItem('jejak_in_state_v1_quiz');
        localStorage.removeItem('jejak_in_state_v1_normal');
        localStorage.removeItem('jejak_in_state_v1_scenario-builder');
        document.getElementById('analysis-room').classList.add('hidden');
        document.getElementById('landing-page').classList.remove('hidden');
    }
  });

  document.getElementById('tool-clue').addEventListener('click', () => {
    // Open clue list modal
    deactivateAllTools();
    appState.ui.activeTool = 'clue';
    document.getElementById('tool-clue').classList.add('active');
    
    // Instead of activeTool, call openClueListModal from clue.js
    // We must expose it first.
    window.openClueListModal();
  });

  document.getElementById('tool-thread').addEventListener('click', () => {
    deactivateAllTools();
    appState.ui.activeTool = 'thread';
    document.getElementById('tool-thread').classList.add('active');
  });

  // LOCATION & CHARACTER LISTS
  const renderList = (type) => {
    listType = type;
    const container = document.getElementById('list-container');
    container.innerHTML = '';
    const items = type === 'location' ? appState.locations : appState.characters;
    
    document.getElementById('list-modal-title').innerText = type === 'location' ? 'Daftar Lokasi' : 'Daftar Tokoh';

    items.forEach(item => {
      const card = document.createElement('div');
      card.className = 'list-card';
      const itemName = item.name || item.location_name || 'Tanpa Nama';
      card.innerHTML = `
        <div class="list-card-content">
          <h4>${itemName}</h4>
          <p>${item.description || item.desc || ''}</p>
        </div>
      `;
      card.addEventListener('click', () => editListItem(type, item.id));
      container.appendChild(card);
    });

    openModal('list-modal');
  };

  document.getElementById('tool-location').addEventListener('click', () => {
    if (appState.mode === 'fun') return;
    deactivateAllTools();
    renderList('location');
  });

  document.getElementById('tool-character').addEventListener('click', () => {
    if (appState.mode === 'fun') return;
    deactivateAllTools();
    renderList('character');
  });

  const editListItem = (type, id) => {
    closeAllModals();
    if (type === 'location') {
      const loc = appState.locations.find(l => l.id === id);
      if (!loc) return;
      document.getElementById('loc-id').value = loc.id;
      document.getElementById('loc-name').value = loc.name || loc.location_name;
      document.getElementById('loc-desc').value = loc.description || loc.desc || '';
      document.getElementById('loc-lat').value = loc.latitude || '';
      document.getElementById('loc-lng').value = loc.longitude || '';
      document.getElementById('location-modal-title').innerText = 'Edit Lokasi';
      document.getElementById('loc-delete-btn').classList.remove('hidden');
      openModal('location-modal');
    } else {
      const char = appState.characters.find(c => c.id === id);
      if (!char) return;
      document.getElementById('char-id').value = char.id;
      document.getElementById('char-name').value = char.name;
      document.getElementById('char-desc').value = char.description || char.desc || '';
      document.getElementById('char-chars').value = char.characteristics || '';
      document.getElementById('character-modal-title').innerText = 'Edit Tokoh';
      document.getElementById('char-delete-btn').classList.remove('hidden');
      openModal('character-modal');
    }
  };

  document.getElementById('location-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('loc-id').value || generateId('L');
    const name = document.getElementById('loc-name').value;
    const isDup = appState.locations.some(l => (l.name === name || l.location_name === name) && l.id !== id);
    if(isDup) { customAlert("Nama lokasi sudah ada."); return; }

    const newLoc = {
      id, location_name: name, name: name, // support both
      description: document.getElementById('loc-desc').value,
      latitude: parseFloat(document.getElementById('loc-lat').value),
      longitude: parseFloat(document.getElementById('loc-lng').value)
    };
    
    const existing = appState.locations.findIndex(l => l.id === id);
    const locs = [...appState.locations];
    if (existing > -1) locs[existing] = newLoc;
    else locs.push(newLoc);
    
    updateState({ locations: locs });
    renderList('location');
  });

  document.getElementById('loc-delete-btn').addEventListener('click', async () => {
    const id = document.getElementById('loc-id').value;
    if (await customConfirm('Hapus lokasi ini?')) {
      const locs = appState.locations.filter(l => l.id !== id);
      updateState({ locations: locs });
      renderList('location');
    }
  });

  document.getElementById('character-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('char-id').value || generateId('P');
    const name = document.getElementById('char-name').value;
    const isDup = appState.characters.some(c => c.name === name && c.id !== id);
    if(isDup) { customAlert("Nama tokoh sudah ada."); return; }

    const newChar = {
      id, name,
      description: document.getElementById('char-desc').value,
      characteristics: document.getElementById('char-chars').value
    };
    
    const existing = appState.characters.findIndex(c => c.id === id);
    const chars = [...appState.characters];
    if (existing > -1) chars[existing] = newChar;
    else chars.push(newChar);
    
    updateState({ characters: chars });
    renderList('character');
  });

  document.getElementById('char-delete-btn').addEventListener('click', async () => {
    const id = document.getElementById('char-id').value;
    if (await customConfirm('Hapus tokoh ini?')) {
      const chars = appState.characters.filter(c => c.id !== id);
      updateState({ characters: chars });
      renderList('character');
    }
  });

  // AI Logic
  document.getElementById('tool-ai').addEventListener('click', () => {
    deactivateAllTools();
    if (appState.clues.length === 0) {
      customAlert("Anda belum memasang satupun clue.");
      return;
    }
    
    // Evaluasi
    window.evaluateQuiz();
  });

  // AI Logic removed. Replaced by openClueListModal and evaluateQuiz.

  // Reset
  document.getElementById('tool-reset').addEventListener('click', async () => {
    if(await customConfirm("Apakah Anda yakin ingin mereset papan (mencabut semua clue dan menghapus jawaban)? Tindakan ini tidak bisa dibatalkan.")){
      const resetClues = appState.clues.map(c => ({
         ...c,
         latitude: null,
         longitude: null,
         timelineX: null,
         userAnswers: { people: {}, locations: {} }
      }));
      import('./state.js').then(m => m.pushLog('Reset Papan'));
      updateState({ clues: resetClues, redThreads: [], decorations: [] });
      applyModeState();
      renderDecorations();
    }
  });

  // Evaluate Quiz
  window.evaluateQuiz = () => {
    let blanksMistakes = 0, blanksQuestions = 0;
    let mapMistakes = 0, mapQuestions = 0;
    let timelineMistakes = 0, timelineQuestions = 0;
    let answersKeyLines = [];

    const getDistanceFromLatLonInKm = (lat1, lon1, lat2, lon2) => {
      const R = 6371; // Radius of the earth in km
      const dLat = (lat2 - lat1) * (Math.PI / 180);
      const dLon = (lon2 - lon1) * (Math.PI / 180);
      const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    };

    const isPointInPolygon = (lat, lng, vs) => {
      let x = lat, y = lng;
      let inside = false;
      for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        let xi = vs[i].lat !== undefined ? vs[i].lat : vs[i][0];
        let yi = vs[i].lng !== undefined ? vs[i].lng : vs[i][1];
        let xj = vs[j].lat !== undefined ? vs[j].lat : vs[j][0];
        let yj = vs[j].lng !== undefined ? vs[j].lng : vs[j][1];
        
        let intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    };

    updateState({ isEvaluated: true });

    // 1. Evaluate Blanks
    appState.clues.forEach(clue => {
      const regex = /\{\{(person|location):(\d+)\}\}/g;
      let match;
      const text = clue.template_description || clue.description;
      while ((match = regex.exec(text)) !== null) {
        blanksQuestions++;
        const type = match[1];
        const targetId = parseInt(match[2]);
        const ans = clue.userAnswers[type === 'person' ? 'people' : 'locations'][targetId];
        if (ans !== targetId) {
          blanksMistakes++;
        }
      }
    });

    // 2. Evaluate Map Placements
    appState.clues.forEach(clue => {
      if (clue.clue_location && clue.answers.locations && clue.answers.locations.length > 0) { // Check length just in case but match old logic
         mapQuestions++;
         if (clue.latitude === null || clue.longitude === null) {
             mapMistakes++;
         } else {
             const areaName = clue.clue_location?.name;
             const matchedArea = areaName ? appState.quizData?.area?.find(a => a.name?.toLowerCase() === areaName.toLowerCase()) : null;
             
             if (matchedArea && matchedArea.boundary_points && matchedArea.boundary_points.length >= 3) {
                 const isInside = isPointInPolygon(clue.latitude, clue.longitude, matchedArea.boundary_points);
                 if (!isInside) {
                     mapMistakes++;
                 }
             } else {
                 const dist = getDistanceFromLatLonInKm(clue.latitude, clue.longitude, clue.clue_location.center.lat, clue.clue_location.center.lng);
                 if (dist > (clue.clue_location.radiusKm || 50)) {
                     mapMistakes++;
                 }
             }
         }
      }
    });

    // 3. Evaluate Timeline Placements
    const placedTimelineClues = appState.clues.filter(c => c.timelineX !== null).sort((a, b) => a.timelineX - b.timelineX);
    timelineQuestions = appState.clues.length;
    
    if (placedTimelineClues.length !== appState.clues.length) {
       timelineMistakes += (appState.clues.length - placedTimelineClues.length);
    }
    
    // Check ordering among placed clues
    let previousId = -1;
    placedTimelineClues.forEach(c => {
       if (c.id < previousId) {
           timelineMistakes++;
       }
       previousId = c.id;
    });

    let questions = blanksQuestions + mapQuestions + timelineQuestions;
    let mistakes = blanksMistakes + mapMistakes + timelineMistakes;

    // Determine status
    const limitType = appState.quizSettings.mistakeType;
    let isBased = true;
    if (limitType === 'count') {
       if (mistakes > appState.quizSettings.mistakeLimit) isBased = false;
    } else if (limitType === 'percent') {
       const wrongPercent = (mistakes / questions) * 100;
       if (wrongPercent > appState.quizSettings.mistakeLimit) isBased = false;
    }

    const score = Math.round(((questions - mistakes) / questions) * 100);

    const titleEl = document.getElementById('eval-status');
    const scoreEl = document.getElementById('eval-score');
    const detailsEl = document.getElementById('eval-details');
    const breakdownEl = document.getElementById('eval-breakdown');
    const commentEl = document.getElementById('eval-comment');

    titleEl.innerText = isBased ? "NO LIMIT TO THE LARP!" : "LARPER DETECTED!";
    scoreEl.innerText = `Skor Akhir: ${score} / 100`;
    
    if (detailsEl) {
       detailsEl.innerText = `(${mistakes} salah dari ${questions} pertanyaan)`;
    }
    
    if (breakdownEl) {
       breakdownEl.innerHTML = `
          <div style="font-weight:bold; margin-bottom: 5px; border-bottom: 1px solid rgba(255,255,255,0.2); padding-bottom: 2px;">Data Breakdown</div>
          <div style="display:flex; justify-content:space-between; margin-bottom: 2px;">
             <span>📍 Lokasi (Peta):</span>
             <strong>${mapQuestions - mapMistakes}/${mapQuestions}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; margin-bottom: 2px;">
             <span>📝 Pilihan Ganda:</span>
             <strong>${blanksQuestions - blanksMistakes}/${blanksQuestions}</strong>
          </div>
          <div style="display:flex; justify-content:space-between;">
             <span>⏱️ Urutan (Timeline):</span>
             <strong>${timelineQuestions - timelineMistakes}/${timelineQuestions}</strong>
          </div>
       `;
    }
    
    if (isBased) {
        titleEl.style.color = "lightgreen";
        scoreEl.style.color = "lightgreen";
        commentEl.innerText = "Gokil, lo emang sepuh sejarah asli. Nggak caper, nggak LARP!";
    } else {
        titleEl.style.color = "var(--thread-red)";
        scoreEl.style.color = "var(--thread-red)";
        commentEl.innerText = "Yaelah bro, ngakunya sepuh, taunya masih suka nge-LARP. Kelihatan banget LARP-nya!";
    }

    // Build Answers string
    let ansHtml = `<h3>Kunci Jawaban</h3><ul>`;
    [...appState.clues].sort((a,b) => a.id - b.id).forEach(c => {
        let cleanDesc = c.description; // the original desc contains the real names
        ansHtml += `<li><strong>${c.name} (${c.time})</strong>: ${cleanDesc} (Map: ${c.clue_location ? c.clue_location.name : '-'})</li>`;
    });
    ansHtml += `</ul>`;
    document.getElementById('answers-content').innerHTML = ansHtml;

    if (appState.viewMode === 'map') {
      import('./map.js').then(m => m.refreshMapMarkers(appState.clues, onClueClickEvent, false));
    } else {
      import('./timeline.js').then(m => m.renderTimeline(onClueClickEvent));
    }

    openModal('ai-report-modal');
  };

  document.getElementById('eval-show-answers-btn').addEventListener('click', () => {
     closeAllModals();
     openModal('answers-modal');
  });

  // Full Screen Logic
  const fsTextBtn = document.getElementById('fullscreen-text-btn');
  const fsGearBtn = document.getElementById('fs-gear-btn');
  const fsToolsRow = document.getElementById('fs-tools-row');
  const body = document.body;

  const toggleFullScreen = () => {
    body.classList.toggle('fullscreen-mode');
    
    if (body.classList.contains('fullscreen-mode')) {
      requestBrowserFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(e => console.log(e));
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen().catch(e => console.log(e));
      } else if (document.mozCancelFullScreen) {
        document.mozCancelFullScreen().catch(e => console.log(e));
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen().catch(e => console.log(e));
      }
    }

    setTimeout(() => {
      import('./map.js').then(m => m.updateMapSize());
    }, 100);
  };

  fsTextBtn.addEventListener('click', toggleFullScreen);

  fsGearBtn.addEventListener('click', () => {
    fsGearBtn.classList.toggle('active');
    if (fsGearBtn.classList.contains('active')) {
      fsGearBtn.style.opacity = '0.4';
      fsToolsRow.classList.remove('hidden');
    } else {
      fsGearBtn.style.opacity = '0.2';
      fsToolsRow.classList.add('hidden');
    }
  });

  // Re-map fs tools to original tools
  const triggerTool = (originalId) => {
    const el = document.getElementById(originalId);
    if(el) el.click();
  };

  document.getElementById('fs-tool-home').addEventListener('click', () => triggerTool('tool-home'));
  document.getElementById('fs-tool-mode').addEventListener('click', () => {
     if(appState.viewMode === 'map') {
        triggerTool('toggle-timeline-btn');
     } else {
        triggerTool('toggle-map-btn');
     }
  });
  document.getElementById('fs-tool-clue').addEventListener('click', () => triggerTool('tool-clue'));
  document.getElementById('fs-tool-character').addEventListener('click', () => triggerTool('tool-character'));
  document.getElementById('fs-tool-location').addEventListener('click', () => triggerTool('tool-location'));
  document.getElementById('fs-tool-photo').addEventListener('click', () => triggerTool('tool-screenshot'));
  document.getElementById('fs-tool-decoration').addEventListener('click', () => triggerTool('tool-decoration'));
  document.getElementById('fs-tool-eval').addEventListener('click', () => triggerTool('tool-ai'));
  document.getElementById('fs-tool-reset').addEventListener('click', () => triggerTool('tool-reset'));
  document.getElementById('fs-tool-fullscreen').addEventListener('click', toggleFullScreen);

  // Sync active states
  setInterval(() => {
     const pairs = [
        {fs: 'fs-tool-clue', orig: 'tool-clue'},
        {fs: 'fs-tool-character', orig: 'tool-character'},
        {fs: 'fs-tool-location', orig: 'tool-location'},
        {fs: 'fs-tool-decoration', orig: 'tool-decoration'},
        {fs: 'fs-tool-thread', orig: 'tool-thread'}
     ];
     pairs.forEach(p => {
        const fsEl = document.getElementById(p.fs);
        const origEl = document.getElementById(p.orig);
        if(fsEl && origEl) {
           if(origEl.classList.contains('active-tool')) {
              fsEl.classList.add('active-tool');
              fsEl.style.opacity = '0.4';
           } else {
              fsEl.classList.remove('active-tool');
              fsEl.style.opacity = '0.2';
           }
        }
     });
  }, 300);
});
