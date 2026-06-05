import { appState, updateState, pushLog } from './state.js';
import { refreshMapMarkers } from './map.js';
import { renderTimeline } from './timeline.js';
import { closeAllModals, openModal, customAlert } from './modal.js';

export const handleMapClickForClue = (latlng) => {
  if (appState.ui.activeTool === 'place-clue' && appState.ui.selectedClueId !== null) {
      const clues = [...appState.clues];
      const idx = clues.findIndex(c => c.id === appState.ui.selectedClueId);
      if (idx > -1) {
          const isMove = clues[idx].latitude !== null && clues[idx].longitude !== null;
          clues[idx].latitude = latlng.lat;
          clues[idx].longitude = latlng.lng;
          updateState({ clues });
          refreshMapMarkers(appState.clues, onClueClickEvent, false);
          import('./thread.js').then(m => m.renderThreads());
          pushLog(isMove ? 'Memindahkan clue di peta' : 'Meletakkan clue di peta');
          
          if (appState.quizSettings.lifeSystemEnabled && clues[idx].clue_location && clues[idx].answers.locations) {
             const getDistanceFromLatLonInKm = (lat1, lon1, lat2, lon2) => {
                const R = 6371; 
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

             const targetLoc = clues[idx].clue_location;
             const matchedArea = targetLoc?.name ? appState.quizData?.area?.find(a => a.name?.toLowerCase() === targetLoc.name.toLowerCase()) : null;

             if (matchedArea && matchedArea.boundary_points && matchedArea.boundary_points.length >= 3) {
                 const isInside = isPointInPolygon(clues[idx].latitude, clues[idx].longitude, matchedArea.boundary_points);
                 if (!isInside) {
                     import('./state.js').then(m => m.handleMistake());
                 }
             } else {
                 const dist = getDistanceFromLatLonInKm(clues[idx].latitude, clues[idx].longitude, targetLoc.center.lat, targetLoc.center.lng);
                 if (dist > (targetLoc.radiusKm || 50)) {
                     import('./state.js').then(m => m.handleMistake());
                 }
             }
          }
      }
      appState.ui.activeTool = null;
      appState.ui.selectedClueId = null;
      document.querySelectorAll('.tool-item').forEach(el => el.classList.remove('active'));
  }
};

window.openClueListModal = () => {
  const container = document.getElementById('clue-list-container');
  container.innerHTML = '';
  appState.clues.forEach(clue => {
      const isPlaced = appState.viewMode === 'map' ? (clue.latitude !== null && clue.longitude !== null) : (clue.timelineX !== null);
      
      container.innerHTML += `
          <div class="list-card" style="display:flex; justify-content:space-between; align-items:center;">
             <div style="text-align: left;">
               <h4 style="margin-bottom:0.25rem;">${clue.name}</h4>
               <span style="font-size:0.8rem; color:${isPlaced ? 'green' : 'gray'}">${isPlaced ? 'Telah dipasang di tampilan ini' : 'Belum dipasang di tampilan ini'}</span>
             </div>
             <div style="display:flex; gap:10px;">
               <button class="secondary-btn" onclick="openClueDetail(${clue.id})">Lengkapi</button>
               <button class="primary-btn" onclick="startPlaceClue(${clue.id})">${isPlaced ? 'Pindah' : 'Pasang'}</button>
             </div>
          </div>
      `;
  });
  openModal('clue-list-modal');
};

window.startPlaceClue = (id) => {
  closeAllModals();
  appState.ui.activeTool = 'place-clue';
  appState.ui.selectedClueId = id;
  customAlert("Klik pada papan/peta untuk meletakkan clue ini.");
};

export const onClueClickEvent = (clueId) => {
  if (appState.ui.activeTool === 'eraser') {
    if (appState.viewMode === 'map') {
      const cluesState = [...appState.clues];
      const idx = cluesState.findIndex(c => c.id === clueId);
      if (idx > -1) {
          cluesState[idx].latitude = null;
          cluesState[idx].longitude = null;
          updateState({ clues: cluesState });
          pushLog('Menghapus clue di peta');
          refreshMapMarkers(appState.clues, onClueClickEvent, false);
          import('./thread.js').then(m => m.renderThreads());
      }
    }
    return;
  }
  if (appState.ui.activeTool === 'thread') {
    handleThreadSelection(clueId);
    return;
  }
  window.openClueDetail(clueId);
};

let threadSelection = [];
const handleThreadSelection = (clueId) => {
  if (threadSelection.length === 0) {
    threadSelection.push(clueId);
    customAlert("Pilih clue kedua untuk melengkapi jalinan.");
  } else {
    const clueA = threadSelection[0];
    const clueB = clueId;
    if (clueA === clueB) {
      threadSelection = [];
      return;
    }
    
    // Create connection directly or bring up modal? The user says "cuma buat hiasan saja sih".
    // I can just directly draw the thread!
    const newThread = {
      id: "R" + Math.random().toString(36).substr(2, 9),
      fromClueId: clueA,
      toClueId: clueB,
    };
    updateState({ redThreads: [...appState.redThreads, newThread] });
    threadSelection = [];
    appState.ui.activeTool = null;
    document.querySelectorAll('.tool-item').forEach(el => el.classList.remove('active'));
    
    import('./thread.js').then(m => m.renderThreads());
  }
};

window.openClueDetail = (clueId) => {
  const clue = appState.clues.find(c => c.id === clueId);
  if (!clue) return;
  
  document.getElementById('clue-id').value = clue.id;
  document.getElementById('clue-title').innerText = clue.name;
  
  let text = clue.template_description || clue.description;
  const regex = /\{\{(person|location):(\d+)\}\}/g;
  let renderedText = text.replace(regex, (match, type, targetId) => {
      const userAns = clue.userAnswers[type === 'person' ? 'people' : 'locations'][targetId];
      let label = "_________";
      if (userAns) {
          const coll = type === 'person' ? appState.characters : appState.locations;
          const it = coll.find(x => x.id == userAns);
          if (it) label = it.name || it.location_name;
      }
      
      return `<button type="button" class="blank-btn" onclick="openMultipleChoice(${clue.id}, '${type}', ${targetId})" style="margin:0 4px; padding:2px 8px; border-bottom:2px solid var(--lamp); border-radius:4px; font-weight:bold; background:#f0f0f0; cursor:pointer">${label}</button>`;
  });
  
  document.getElementById('clue-desc-container').innerHTML = renderedText;
  
  const unplaceBtn = document.getElementById('clue-un-place-btn');
  if ((appState.viewMode === 'map' && clue.latitude !== null) || (appState.viewMode === 'timeline' && clue.timelineX !== null)) {
      unplaceBtn.classList.remove('hidden');
  } else {
      unplaceBtn.classList.add('hidden');
  }
  
  openModal('clue-modal');
};

document.getElementById('clue-un-place-btn').addEventListener('click', () => {
  const id = parseInt(document.getElementById('clue-id').value);
  const clues = [...appState.clues];
  const idx = clues.findIndex(c => c.id === id);
  if (idx > -1) {
      if (appState.viewMode === 'map') {
          clues[idx].latitude = null;
          clues[idx].longitude = null;
          pushLog('Menghapus clue di peta');
      } else {
          clues[idx].timelineX = null;
          pushLog('Menghapus clue dari timeline');
      }
      updateState({ clues });
      if (appState.viewMode === 'map') refreshMapMarkers(appState.clues, onClueClickEvent, false);
      else renderTimeline(onClueClickEvent);
      import('./thread.js').then(m => m.renderThreads());
      closeAllModals();
  }
});

window.openMultipleChoice = (clueId, type, targetId) => {
  const clue = appState.clues.find(c => c.id === clueId);
  if(!clue) return;
  
  const correctId = parseInt(targetId);
  let pool = type === 'person' ? appState.characters : appState.locations;
  const correctObj = pool.find(x => x.id === correctId);
  let others = pool.filter(x => x.id !== correctId).sort(() => 0.5 - Math.random()).slice(0, 3);
  let options = [correctObj, ...others].filter(Boolean).sort(() => 0.5 - Math.random());
  
  const mcContainer = document.getElementById('mc-options');
  mcContainer.innerHTML = '';
  
  options.forEach(opt => {
      const name = opt.name || opt.location_name;
      mcContainer.innerHTML += `<button type="button" style="text-align:center; padding:10px" class="secondary-btn w-full" onclick="selectAnswer(${clueId}, '${type}', ${targetId}, ${opt.id})">${name}</button>`;
  });
  
  document.getElementById('mc-question').innerText = `Pilih ${type === 'person' ? 'Tokoh' : 'Lokasi'} yang tepat:`;
  
  // ensure multiple choice modal uses correct z-index over the clue modal
  document.getElementById('multiple-choice-modal').classList.remove('hidden');
};

window.selectAnswer = (clueId, type, targetId, selectedId) => {
  const clues = [...appState.clues];
  const idx = clues.findIndex(c => c.id === clueId);
  if (idx > -1) {
      clues[idx].userAnswers[type === 'person' ? 'people' : 'locations'][targetId] = selectedId;
      updateState({ clues });
      pushLog('Mengedit clue');
      
      if (appState.quizSettings.lifeSystemEnabled && parseInt(selectedId) !== parseInt(targetId)) {
          import('./state.js').then(m => m.handleMistake());
      }
  }
  document.getElementById('multiple-choice-modal').classList.add('hidden');
  window.openClueDetail(clueId);
};

window.addEventListener('threadClick', async (e) => {
  if (appState.ui.activeTool === 'eraser') {
    if (e.detail.startsWith('auto-')) {
       import('./modal.js').then(m => m.customAlert("Benang merah ini dihasilkan otomatis dari urutan Timeline dan tidak bisa dihapus manual."));
       return;
    }
    const threads = appState.redThreads.filter(t => t.id !== e.detail);
    updateState({ redThreads: threads });
    import('./thread.js').then(m => m.renderThreads());
  } else {
    import('./modal.js').then(m => m.customAlert("Gunakan Penghapus untuk menghapus Benang Merah."));
  }
});

