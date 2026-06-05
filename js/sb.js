import { appState, updateState, initAppState } from './state.js';
import { openModal, closeAllModals, customAlert, customConfirm } from './modal.js';
import { initMap, getMapInstance } from './map.js';
import { generateId, requestBrowserFullscreen } from './utils.js';
import { renderThreads } from './thread.js';

let sbAreaMode = false;
let currentAreaPoints = [];
let currentPolyline = null;
let currentCursorLine = null;
let drawnPolygons = {}; // id -> L.polygon

export const setupSB = () => {
  // Opening the init modal
  document.getElementById('start-sb-mode').addEventListener('click', () => {
    openModal('sb-choice-modal');
  });

  // Modal Choices
  document.getElementById('sb-choice-manual').addEventListener('click', () => {
    openModal('sb-init-modal');
  });

  document.getElementById('sb-choice-prompt').addEventListener('click', () => {
    openModal('sb-ai-prompt-modal');
  });

  let currentPromptText = "";

  const buildPrompt = async () => {
    const title = document.getElementById('sb-ai-title').value;
    const topic = document.getElementById('sb-ai-topic').value;
    const clueCount = document.getElementById('sb-ai-clue-count').value;
    const source = document.getElementById('sb-ai-source').value;

    if (!title || !topic || !clueCount) {
       customAlert("Mohon lengkapi Form (Judul, Topik, Jumlah Clue)");
       return null;
    }

    try {
      const response = await fetch('/prompt-template.md?t=' + Date.now());
      let template = await response.text();
      template = template.replace(/{TITLE}/g, title);
      template = template.replace(/{TOPIC}/g, topic);
      template = template.replace(/{CLUE_COUNT}/g, clueCount);
      template = template.replace(/{SOURCE}/g, source ? source : "Tidak ada");
      currentPromptText = template;
      return template;
    } catch (e) {
      console.error(e);
      customAlert("Gagal memuat template prompt.");
      return null;
    }
  };

  document.getElementById('sb-ai-view-prompt').addEventListener('click', async () => {
    const p = await buildPrompt();
    if (p) {
       document.getElementById('sb-ai-preview-content').value = p;
       openModal('sb-ai-preview-modal');
    }
  });

  document.getElementById('sb-ai-copy-prompt').addEventListener('click', () => {
     const text = document.getElementById('sb-ai-preview-content').value;
     navigator.clipboard.writeText(text).then(() => customAlert("Prompt tersalin!"));
  });

  document.getElementById('sb-ai-download-prompt').addEventListener('click', () => {
     const text = document.getElementById('sb-ai-preview-content').value;
     const blob = new Blob([text], { type: 'text/markdown' });
     const url = URL.createObjectURL(blob);
     const a = document.createElement('a');
     a.href = url;
     a.download = `Prompt_${document.getElementById('sb-ai-title').value || 'Scenario'}.md`;
     a.click();
     URL.revokeObjectURL(url);
  });

  document.getElementById('sb-ai-prompt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const promptText = await buildPrompt();
    if (!promptText) return;

    requestBrowserFullscreen();
    const btn = document.getElementById('sb-ai-generate');
    const oldText = btn.innerText;
    btn.innerText = "Loading AI...";
    btn.disabled = true;

    try {
      const title = document.getElementById('sb-ai-title').value;
      const topic = document.getElementById('sb-ai-topic').value;
      const count = document.getElementById('sb-ai-clue-count').value;
      const source = document.getElementById('sb-ai-source').value;

      const res = await fetch('/api/generate-scenario', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ title, topic, count, source, promptText })
      });

      const data = await res.json();
      
      if (!res.ok) {
         throw new Error(data.error || "Terjadi kesalahan pada AI");
      }

      // Validasi format standar
      if (!data.title || !data.clues || !Array.isArray(data.clues)) {
         throw new Error("Format JSON tidak valid");
      }
      if (data.clues.length === 0) {
         throw new Error("AI gagal mem-generate clue (array kosong). Coba ubah prompt atau coba lagi.");
      }

      const jsonString = JSON.stringify(data, null, 2);
      document.getElementById('sb-ai-result-content').value = jsonString;

      const applyData = async () => {
         try {
            const rawJson = document.getElementById('sb-ai-result-content').value;
            const updatedData = JSON.parse(rawJson);
            
            // Validasi format standar
            if (!updatedData.title || !updatedData.clues || !Array.isArray(updatedData.clues)) {
               throw new Error("Format JSON tidak valid");
            }
            if (updatedData.clues.length === 0) {
               throw new Error("AI gagal mem-generate clue (array kosong).");
            }

            // Load it to SB!
            localStorage.removeItem('jejak_in_state_v1_scenario-builder');
            await initAppState('scenario-builder');
            
            appState.mode = 'scenario-builder';
            appState.sbData.title = updatedData.title;
            appState.sbData.mapMode = updatedData.map?.type === 'custom' ? 'custom' : 'default';
            appState.sbData.customMapImage = updatedData.map?.customMapImage || null;
            
            // Auto Assign IDs based on index logic for consistency
            appState.sbData.areas = (updatedData.area || []).map((a, i) => ({ id: (i+1).toString(), title: a.name, description: a.description||"", coordinates: a.boundary_points||[] }));
            
            let pMap = new Map();
            let lMap = new Map();
            
            appState.characters = (updatedData.people || []).map((p, i) => {
               const newId = (i+1).toString();
               pMap.set(p.id?.toString() || newId, newId);
               return { id: newId, name: p.name, description: p.description||"" };
            });
            appState.locations = (updatedData.locations || []).map((l, i) => {
               const newId = (i+1).toString();
               lMap.set(l.id?.toString() || newId, newId);
               return { id: newId, name: l.name, description: l.description||"" };
            });

            appState.clues = updatedData.clues.map((c, i) => {
               const mapCoords = (c.clue_location && c.clue_location.center) ? [c.clue_location.center.lat, c.clue_location.center.lng] : null;
               return {
                  id: (i+1).toString(),
                  title: c.name || c.title || `Clue ${i+1}`,
                  name: c.name || c.title || `Clue ${i+1}`,
                  date: c.time || c.date || "",
                  time: c.time || c.date || "",
                  date_time: c.time || c.date || "",
                  description: c.description || c.text || "",
                  template_description: c.template_description || "",
                  answers: {
                     people: (c.answers?.people || []).map(pid => pMap.get(pid.toString())||pid.toString()),
                     locations: (c.answers?.locations || []).map(lid => lMap.get(lid.toString())||lid.toString()),
                  },
                  location_name: c.clue_location ? c.clue_location.name : "",
                  map_coordinates: mapCoords,
                  latitude: mapCoords ? mapCoords[0] : null,
                  longitude: mapCoords ? mapCoords[1] : null,
                  clue_location: c.clue_location || { type: 'radius', name: '', center: { lat: 0, lng: 0 }, radiusKm: 10 }
               };
            });
            
            updateState(appState);
            closeAllModals();
            
            document.getElementById('landing-page').classList.add('hidden');
            document.getElementById('analysis-room').classList.remove('hidden');
            document.getElementById('empty-state').classList.add('hidden');
            document.body.classList.add('fullscreen-mode');
            document.body.classList.add('sb-mode');
            document.getElementById('sb-clue-widget').classList.remove('hidden');
            document.getElementById('sb-toolbox').classList.remove('hidden');
            document.getElementById('fs-toolbox').classList.add('hidden');
            
            initMap();
            // renderAreas();
            if (typeof renderAreas === 'function') {
               renderAreas();
            }
            renderSBCluesList();
            
            import('./map.js').then(m => {
               m.refreshMapMarkers(appState.clues, window.onSbClueClick, false);
               renderThreads();
            });
            
            import('./modal.js').then(m => m.customAlert("Scenario berhasil diterapkan dari JSON!"));
         } catch (err) {
            import('./modal.js').then(m => m.customAlert("Error menerapkan JSON: " + err.message));
         }
      };

      document.getElementById('sb-ai-apply-result').onclick = applyData;
      document.getElementById('sb-ai-download-result').onclick = () => {
         const blob = new Blob([jsonString], { type: "application/json" });
         const url = URL.createObjectURL(blob);
         const a = document.createElement("a");
         a.href = url;
         a.download = data.id ? `scenario_${data.id}.json` : "scenario_ai.json";
         a.click();
         URL.revokeObjectURL(url);
      };

      closeAllModals();
      openModal('sb-ai-result-modal');

    } catch (e) {
      console.error(e);
      customAlert(e.message);
    } finally {
      btn.innerText = oldText;
      btn.disabled = false;
    }
  });

  // Handle SB Map Mode selection change to show/hide file upload
  document.getElementById('sb-map-mode').addEventListener('change', (e) => {
    const uploadDiv = document.getElementById('sb-custom-map-upload');
    if (e.target.value === 'custom') {
      uploadDiv.classList.remove('hidden');
    } else {
      uploadDiv.classList.add('hidden');
    }
  });

  // Start SB
  document.getElementById('sb-init-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    requestBrowserFullscreen();
    const title = document.getElementById('sb-title').value.trim();
    const mapMode = document.getElementById('sb-map-mode').value;
    
    // We will initialize a clean state for SB
    localStorage.removeItem('jejak_in_state_v1_scenario-builder');
    await initAppState('scenario-builder');
    
    const startSB = (imgUrl) => {
      appState.mode = 'scenario-builder';
      appState.sbData.title = title;
      appState.sbData.mapMode = mapMode;
      appState.sbData.customMapImage = imgUrl;
      
      updateState(appState);
      
      closeAllModals();
      
      // Hide landing page, show analysis room
      document.getElementById('landing-page').classList.add('hidden');
      document.getElementById('analysis-room').classList.remove('hidden');
      document.getElementById('empty-state').classList.add('hidden');
      
      // Force fullscreen and SB mode
      document.body.classList.add('fullscreen-mode');
      document.body.classList.add('sb-mode');
      
      // Also show Clue Widget
      document.getElementById('sb-clue-widget').classList.remove('hidden');
      
      // Initialize Map
      initMap();
      renderAreas();
      renderSBCluesList();
    };

    if (mapMode === 'custom') {
      const fileInput = document.getElementById('sb-map-file');
      if (fileInput.files && fileInput.files[0]) {
        const reader = new FileReader();
        reader.onload = (re) => {
          startSB(re.target.result);
        };
        reader.readAsDataURL(fileInput.files[0]);
      } else {
        customAlert('Harap upload gambar peta untuk mode Custom.');
      }
    } else {
      startSB(null);
    }
  });
  
  // Basic toggling of toolbar
  const tools = document.querySelectorAll('#sb-toolbox .fs-tool');
  const deactivateAllSbTools = () => {
    tools.forEach(t => t.classList.remove('active-tool'));
    appState.ui.activeTool = null;
  };
  
  const sbGearBtn = document.getElementById('sb-gear-btn');
  const sbToolsRow = document.getElementById('sb-tools-row');
  sbGearBtn.addEventListener('click', () => {
    sbGearBtn.classList.toggle('active');
    if (sbGearBtn.classList.contains('active')) {
      sbGearBtn.style.opacity = '1';
      sbToolsRow.classList.remove('hidden');
    } else {
      sbGearBtn.style.opacity = '0.2';
      sbToolsRow.classList.add('hidden');
    }
  });

  document.getElementById('sb-tool-home').addEventListener('click', async () => {
    deactivateAllSbTools();
    const confirm = await customConfirm("Pekerjaan Anda mungkin tidak tersimpan. Yakin ingin kembali ke Beranda?");
    if (confirm) {
      localStorage.removeItem('jejak_in_state_v1_scenario-builder');
      document.getElementById('analysis-room').classList.add('hidden');
      document.getElementById('landing-page').classList.remove('hidden');
      document.body.classList.remove('fullscreen-mode');
      document.body.classList.remove('sb-mode');
      document.getElementById('sb-clue-widget').style.display = 'none';
      document.getElementById('sb-toolbox').style.display = 'none';
      appState.mode = 'home'; // Safely unset SB mode
    }
  });

  // Export
  document.getElementById('sb-tool-export').addEventListener('click', () => {
    deactivateAllSbTools();
    
    // Create lookup tables for ID mapping
    const peopleMap = new Map();
    const locMap = new Map();
    
    const people = appState.characters.map((c, i) => {
        const numericId = i + 1;
        peopleMap.set(c.id, numericId);
        return {
            id: numericId,
            name: c.name,
            desc: c.description || c.characteristics || "",
            image: c.image || ""
        };
    });
    
    const locations = appState.locations.map((l, i) => {
        const numericId = i + 1;
        locMap.set(l.id, numericId);
        return {
            id: numericId,
            location_name: l.location_name || l.name,
            desc: l.description || "",
            image: l.image || ""
        };
    });
    
    const clues = appState.clues.map((c, i) => {
        let text = c.description || "";
        let templateText = c.template_description || (c.raw_description || text);
        let answersPeople = c.answers ? new Set(c.answers.people) : new Set();
        let answersLocs = c.answers ? new Set(c.answers.locations) : new Set();
        
        // If not already processed, fallback to regexing raw description
        if (!c.template_description) {
            // Replace @ annotations
            appState.characters.forEach(char => {
                const numId = peopleMap.get(char.id);
                const regex = new RegExp(`@${char.name}`, 'g');
                if (regex.test(templateText)) {
                    answersPeople.add(numId);
                    templateText = templateText.replace(regex, `{{person:${numId}}}`);
                    text = text.replace(regex, char.name);
                }
            });
            
            // Replace # annotations
            appState.locations.forEach(loc => {
                const numId = locMap.get(loc.id);
                const regex = new RegExp(`#${loc.name || loc.location_name}`, 'g');
                if (regex.test(templateText)) {
                    answersLocs.add(numId);
                    templateText = templateText.replace(regex, `{{location:${numId}}}`);
                    text = text.replace(regex, loc.name || loc.location_name);
                }
            });
        }
        
        let clueLocData = null;
        if (c.location_name || (c.map_coordinates && c.map_coordinates.length === 2)) {
            clueLocData = {
                name: c.location_name || "",
                level: "city",
                country: "Indonesia",
                center: {
                    lat: (c.map_coordinates && c.map_coordinates[0] != null) ? c.map_coordinates[0] : (c.latitude != null ? c.latitude : null),
                    lng: (c.map_coordinates && c.map_coordinates[1] != null) ? c.map_coordinates[1] : (c.longitude != null ? c.longitude : null)
                },
                radiusKm: 40,
                geojson: null
            };
        }

        return {
            id: i + 1,
            name: c.title || c.name || `Clue ${i+1}`,
            time: c.date || c.time || "",
            description: text,
            template_description: templateText,
            answers: {
                people: Array.from(answersPeople),
                locations: Array.from(answersLocs)
            },
            clue_location: clueLocData,
            image: c.image || ""
        };
    });

    const exportData = {
      id: appState.sbData.title ? appState.sbData.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') : "custom-scenario",
      title: appState.sbData.title || "Custom Scenario",
      map: {
        type: appState.sbData.mapMode === 'custom' ? 'custom' : 'osm',
        name: "Default OSM Map", // Use default for now or customize
        customMapImage: appState.sbData.customMapImage || null
      },
      area: (appState.sbData.areas || []).map((a, idx) => ({
        id: idx + 1,
        name: a.title || "",
        description: a.description || "",
        boundary_points: a.coordinates || []
      })),
      people,
      locations,
      clues
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `Scenario_${appState.sbData.title || 'Baru'}.json`;
    a.click();
  });

  // Import
  document.getElementById('sb-tool-import').addEventListener('click', () => {
    deactivateAllSbTools();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = re => {
        try {
          const json = JSON.parse(re.target.result);
          if (json.mode === 'scenario-builder') {
             for (const key in appState) delete appState[key];
             Object.assign(appState, json);
             updateState(appState);
             initMap();
             renderAreas();
             renderSBCluesList();
             import('./map.js').then(m => {
                 m.refreshMapMarkers(appState.clues, window.onSbClueClick, false);
                 renderThreads();
             });
          } else if (json.clues && json.people && json.locations) {
             // Import from new format
             const loadedAreas = (json.area) ? json.area.map(a => ({
                id: a.id.toString(),
                title: a.name,
                description: a.description,
                coordinates: a.boundary_points
             })) : ((json.map && json.map.areas) ? json.map.areas : []);

             appState.sbData = {
                title: json.title || '',
                mapMode: (json.map && json.map.type === 'custom') ? 'custom' : 'default',
                customMapImage: (json.map && json.map.customMapImage) ? json.map.customMapImage : null,
                areas: loadedAreas
             };
             
             appState.characters = json.people.map(p => ({
                id: `PRS-${p.id}`,
                name: p.name,
                description: p.desc,
                characteristics: "",
                image: p.image || ""
             }));
             
             appState.locations = json.locations.map(l => ({
                id: `LOC-${l.id}`,
                location_name: l.location_name,
                name: l.location_name, // keep map logic happy
                description: l.desc,
                image: l.image || ""
             }));

             appState.clues = json.clues.map((c, i) => {
                 let mapCoords = null;
                 if (c.clue_location && c.clue_location.center && c.clue_location.center.lat != null) {
                    mapCoords = [c.clue_location.center.lat, c.clue_location.center.lng];
                 } else if (c.map_coordinates && c.map_coordinates.length === 2) {
                    mapCoords = c.map_coordinates;
                 } else if (c.latitude != null && c.longitude != null) {
                    mapCoords = [c.latitude, c.longitude];
                 }
                 
                 // reconstruct mention descriptions
                 let rebuiltDesc = c.template_description || c.description;
                 const regex = /\{\{(person|location):(\d+)\}\}/g;
                 let match;
                 // we will replace these incrementally
                 while ((match = regex.exec(rebuiltDesc)) !== null) {
                     const type = match[1];
                     const targetId = parseInt(match[2]);
                     if (type === 'person') {
                         const p = json.people.find(x => x.id === targetId);
                         if (p) rebuiltDesc = rebuiltDesc.replace(match[0], `@${p.name}`);
                     } else {
                         const l = json.locations.find(x => x.id === targetId);
                         if (l) rebuiltDesc = rebuiltDesc.replace(match[0], `#${l.location_name || l.name}`);
                     }
                 }
                 
                 return {
                     id: `C-${c.id || (i+1)}`, // local SB IDs are usually generated
                     title: c.name,
                     name: c.name,
                     description: rebuiltDesc,
                     date: c.time,
                     time: c.time,
                     is_locked: false,
                     map_coordinates: mapCoords,
                     latitude: mapCoords ? mapCoords[0] : null,
                     longitude: mapCoords ? mapCoords[1] : null,
                     location_name: c.clue_location ? c.clue_location.name : '',
                     clue_location: c.clue_location || null,
                     answers: c.answers || { people: [], locations: [] },
                     image: c.image || ""
                 };
             });
             
             updateState(appState);
             initMap();
             renderAreas();
             renderSBCluesList();
             import('./map.js').then(m => {
                 m.refreshMapMarkers(appState.clues, window.onSbClueClick, false);
                 renderThreads();
             });
             customAlert("Skenario berhasil diimpor.");
          } else {
             customAlert("File ini bukan format Scenario valid.");
          }
        } catch(err) {
          console.error(err);
          customAlert("Error parsing file.");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  });

  const editSBListItem = (type, item) => {
    closeAllModals();
    if (type === 'character') {
      document.getElementById('character-form').reset();
      document.getElementById('char-id').value = item.id;
      document.getElementById('char-name').value = item.name;
      document.getElementById('char-desc').value = item.description || '';
      document.getElementById('char-delete-btn').classList.remove('hidden');
      document.getElementById('character-modal-title').textContent = 'Edit Tokoh (SB)';
      openModal('character-modal');
    } else if (type === 'location') {
      document.getElementById('location-form').reset();
      document.getElementById('loc-id').value = item.id;
      document.getElementById('loc-name').value = item.name || item.location_name;
      document.getElementById('loc-desc').value = item.description || '';
      document.getElementById('loc-delete-btn').classList.remove('hidden');
      document.getElementById('location-modal-title').textContent = 'Edit Lokasi (SB)';
      openModal('location-modal');
    } else if (type === 'area') {
      document.getElementById('sb-area-form').reset();
      document.getElementById('sb-area-id').value = item.id;
      document.getElementById('sb-area-title').value = item.title;
      document.getElementById('sb-area-desc').value = item.description || '';
      document.getElementById('sb-area-delete-btn').classList.remove('hidden');
      openModal('sb-area-modal');
    } else if (type === 'clue') {
      const idx = appState.clues.findIndex(c => c.id === item.id);
      window.onSbClueClick(item, idx);
    }
  };

  const renderSBList = (type) => {
    const container = document.getElementById('sb-list-container');
    container.innerHTML = '';
    
    let items = [];
    let title = '';
    
    if (type === 'character') { items = appState.characters; title = 'Daftar Tokoh'; }
    if (type === 'location') { items = appState.locations; title = 'Daftar Lokasi'; }
    if (type === 'area') { items = appState.sbData.areas; title = 'Daftar Area'; }
    if (type === 'clue') { items = appState.clues; title = 'Daftar Clue'; }
    
    document.getElementById('sb-list-modal-title').innerText = title;

    items.forEach(item => {
      const card = document.createElement('div');
      card.className = 'list-card';
      
      const imgEl = document.createElement('img');
      imgEl.className = 'list-card-img';
      if (item.image) {
        imgEl.src = item.image;
      } else {
        // Transparent placeholder
        imgEl.src = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
      }
      card.appendChild(imgEl);

      const contentEl = document.createElement('div');
      contentEl.className = 'list-card-content';
      
      const titleEl = document.createElement('h4');
      titleEl.textContent = item.name || item.title || item.location_name;
      
      const descEl = document.createElement('p');
      descEl.textContent = (item.description || item.raw_description || '').substring(0, 80) + '...';
      
      contentEl.appendChild(titleEl);
      contentEl.appendChild(descEl);
      
      card.appendChild(contentEl);
      
      card.addEventListener('click', () => editSBListItem(type, item));
      container.appendChild(card);
    });
    
    // Add New Button logic
    const addBtn = document.getElementById('sb-list-add-btn');
    addBtn.textContent = '+ Tambah ' + (type.charAt(0).toUpperCase() + type.slice(1));
    addBtn.onclick = () => {
      closeAllModals();
      if (type === 'character') {
         document.getElementById('character-form').reset();
         document.getElementById('char-id').value = '';
         document.getElementById('char-delete-btn').classList.add('hidden');
         document.getElementById('character-modal-title').textContent = 'Tokoh Baru (SB)';
         openModal('character-modal');
      } else if (type === 'location') {
         document.getElementById('location-form').reset();
         document.getElementById('loc-id').value = '';
         document.getElementById('loc-delete-btn').classList.add('hidden');
         document.getElementById('location-modal-title').textContent = 'Lokasi Baru (SB)';
         openModal('location-modal');
      } else if (type === 'area') {
         sbAreaMode = true;
         appState.ui.activeTool = 'sb-area';
         customAlert("Klik pada peta untuk membuat titik-titik area (polygon). Klik titik awal untuk menutup area.");
      } else if (type === 'clue') {
         document.getElementById('sb-clue-form').reset();
         document.getElementById('sb-clue-id').value = '';
         document.getElementById('sb-clue-delete-btn').classList.add('hidden');
         const orderSelect = document.getElementById('sb-clue-order');
         orderSelect.innerHTML = '';
         const numClues = appState.clues.length;
         for (let i = 1; i <= numClues + 1; i++) {
            const opt = document.createElement('option');
            opt.value = i;
            opt.textContent = i;
            if (i === numClues + 1) opt.selected = true;
            orderSelect.appendChild(opt);
         }
         document.getElementById('sb-clue-image-preview').innerHTML = '';
         currentClueImage = null;
         openModal('sb-clue-modal');
      }
    };

    openModal('sb-list-modal');
  };

  // Tokoh Baru
  document.getElementById('sb-tool-character').addEventListener('click', () => {
    deactivateAllSbTools();
    document.getElementById('sb-tool-character').classList.add('active-tool');
    renderSBList('character');
  });

  // Lokasi Baru
  document.getElementById('sb-tool-location').addEventListener('click', () => {
    deactivateAllSbTools();
    document.getElementById('sb-tool-location').classList.add('active-tool');
    renderSBList('location');
  });

  // Area Baru
  document.getElementById('sb-tool-area').addEventListener('click', () => {
    deactivateAllSbTools();
    document.getElementById('sb-tool-area').classList.add('active-tool');
    renderSBList('area');
  });
  
  // Render areas
  const renderAreas = () => {
    const map = getMapInstance();
    if (!map) return;
    
    // Clear old
    Object.values(drawnPolygons).forEach(p => map.removeLayer(p));
    drawnPolygons = {};
    
    appState.sbData.areas.forEach(area => {
      const p = L.polygon(area.coordinates, { color: 'orange', fillOpacity: 0.3 }).addTo(map);
      p.on('click', () => {
         if (appState.ui.activeTool === 'sb-area') {
           document.getElementById('sb-area-form').reset();
           document.getElementById('sb-area-id').value = area.id;
           document.getElementById('sb-area-title').value = area.title;
           const descBox = document.getElementById('sb-area-desc');
           if (descBox) descBox.value = area.description || '';
           document.getElementById('sb-area-delete-btn').classList.remove('hidden');
           document.getElementById('sb-area-modal-title').textContent = 'Edit Area';
           openModal('sb-area-modal');
         }
      });
      drawnPolygons[area.id] = p;
    });
  };

  // Map drawing logic
  window.addEventListener('mapClick', (e) => {
    if (appState.mode !== 'scenario-builder' || appState.ui.activeTool !== 'sb-area') return;
    const map = getMapInstance();
    if (!map) return;
    
    // Check distance to first point to close polygon
    if (currentAreaPoints.length > 2) {
       const firstPt = map.latLngToLayerPoint(currentAreaPoints[0]);
       const curPt = map.latLngToLayerPoint(e.detail.latlng);
       const dist = firstPt.distanceTo(curPt);
       if (dist < 20) {
         // Close polygon
         document.getElementById('sb-area-form').reset();
         document.getElementById('sb-area-id').value = '';
         document.getElementById('sb-area-delete-btn').classList.add('hidden');
         document.getElementById('sb-area-modal-title').textContent = 'Area Baru';
         openModal('sb-area-modal');
         
         if (currentCursorLine) { map.removeLayer(currentCursorLine); currentCursorLine = null; }
         return;
       }
    }
    
    currentAreaPoints.push(e.detail.latlng);
    if (!currentPolyline) {
       currentPolyline = L.polyline(currentAreaPoints, { color: 'red' }).addTo(map);
    } else {
       currentPolyline.setLatLngs(currentAreaPoints);
    }
  });

  window.addEventListener('mapMouseMove', (e) => {
    if (appState.mode !== 'scenario-builder' || appState.ui.activeTool !== 'sb-area') return;
    if (currentAreaPoints.length > 0) {
      const map = getMapInstance();
      if (!map) return;
      const points = [currentAreaPoints[currentAreaPoints.length - 1], e.detail.latlng];
      if (!currentCursorLine) {
        currentCursorLine = L.polyline(points, { color: 'red', dashArray: '5, 5' }).addTo(map);
      } else {
        currentCursorLine.setLatLngs(points);
      }
    }
  });

  document.getElementById('sb-area-form').addEventListener('submit', (e) => {
     e.preventDefault();
     const id = document.getElementById('sb-area-id').value || generateId('A');
     const title = document.getElementById('sb-area-title').value;
     const desc = document.getElementById('sb-area-desc') ? document.getElementById('sb-area-desc').value : '';
     
     const existingIdx = appState.sbData.areas.findIndex(a => a.id === id);
     if (existingIdx > -1) {
       appState.sbData.areas[existingIdx].title = title;
       appState.sbData.areas[existingIdx].description = desc;
     } else {
       if (currentAreaPoints.length > 2) {
         appState.sbData.areas.push({
           id,
           title,
           description: desc,
           coordinates: [...currentAreaPoints]
         });
       }
     }
     
     // cleanup draw
     currentAreaPoints = [];
     if (currentPolyline) { getMapInstance().removeLayer(currentPolyline); currentPolyline = null; }
     if (currentCursorLine) { getMapInstance().removeLayer(currentCursorLine); currentCursorLine = null; }
     
     updateState(appState);
     closeAllModals();
     renderAreas();
  });

  document.getElementById('sb-area-delete-btn').addEventListener('click', () => {
    const id = document.getElementById('sb-area-id').value;
    if (id) {
       appState.sbData.areas = appState.sbData.areas.filter(a => a.id !== id);
       updateState(appState);
       currentAreaPoints = [];
       if (currentPolyline) { getMapInstance().removeLayer(currentPolyline); currentPolyline = null; }
       if (currentCursorLine) { getMapInstance().removeLayer(currentCursorLine); currentCursorLine = null; }
       closeAllModals();
       renderAreas();
    }
  });

  // Clue Baru
  document.getElementById('sb-tool-clue').addEventListener('click', () => {
    deactivateAllSbTools();
    document.getElementById('sb-tool-clue').classList.add('active-tool');
    renderSBList('clue');
  });

  window.onSbClueClick = (clue, index) => {
    document.getElementById('sb-clue-form').reset();
    document.getElementById('sb-clue-id').value = clue.id;
    document.getElementById('sb-clue-title').value = clue.title;
    document.getElementById('sb-clue-desc').value = clue.raw_description || clue.description || '';
    document.getElementById('sb-clue-date').value = clue.date || '';
    if (clue.location_name) {
       document.getElementById('sb-clue-location').value = clue.location_name;
    }
    if (clue.map_coordinates) {
       document.getElementById('sb-clue-location').dataset.lat = clue.map_coordinates[0];
       document.getElementById('sb-clue-location').dataset.lng = clue.map_coordinates[1];
    }
    
    const orderSelect = document.getElementById('sb-clue-order');
    orderSelect.innerHTML = '';
    const numClues = appState.clues.length;
    for (let i = 1; i <= numClues; i++) {
       const opt = document.createElement('option');
       opt.value = i;
       opt.textContent = i;
       if (i === index + 1) opt.selected = true;
       orderSelect.appendChild(opt);
    }
    
    currentClueImage = clue.image || null;
    if (currentClueImage) {
        document.getElementById('sb-clue-image-preview').innerHTML = `<img src="${currentClueImage}" style="max-width:100px; max-height:100px; margin-top:10px;">`;
    } else {
        document.getElementById('sb-clue-image-preview').innerHTML = '';
    }
    
    document.getElementById('sb-clue-delete-btn').classList.remove('hidden');
    openModal('sb-clue-modal');
  };

  document.getElementById('sb-clue-delete-btn').addEventListener('click', async () => {
     const id = document.getElementById('sb-clue-id').value;
     if (!id) return;
     const confirm = await customConfirm("Yakin ingin menghapus clue ini?");
     if (confirm) {
        appState.clues = appState.clues.filter(c => String(c.id) !== String(id));
        updateState({ clues: appState.clues });
        closeAllModals();
        renderSBCluesList();
        import('./map.js').then(m => {
           m.refreshMapMarkers(appState.clues, window.onSbClueClick, false);
           renderThreads();
        });
     }
  });

  // Location search in Clue Form
  document.getElementById('sb-clue-loc-search-btn').addEventListener('click', async () => {
     const val = document.getElementById('sb-clue-location').value;
     const coordsDiv = document.getElementById('sb-clue-loc-coords');
     if (!val) {
        coordsDiv.textContent = '';
        return;
     }

     // Check if it matches an area
     const area = appState.sbData.areas.find(a => a.title.toLowerCase() === val.toLowerCase());
     if (area) {
        // use area center (approx)
        const center = L.polygon(area.coordinates).getBounds().getCenter();
        document.getElementById('sb-clue-location').dataset.lat = center.lat;
        document.getElementById('sb-clue-location').dataset.lng = center.lng;
        coordsDiv.textContent = `Center of Location: ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)} (Area: ${area.title})`;
        return;
     }

     if (appState.sbData.mapMode === 'custom') {
        coordsDiv.textContent = "Di mode kustom, Anda hanya bisa menggunakan nama tempat dari Area yang sudah dibuat.";
        return;
     }

     try {
       coordsDiv.textContent = "Mencari...";
       const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(val)}`);
       const data = await resp.json();
       if (data && data.length > 0) {
         document.getElementById('sb-clue-location').value = data[0].display_name;
         document.getElementById('sb-clue-location').dataset.lat = data[0].lat;
         document.getElementById('sb-clue-location').dataset.lng = data[0].lon;
         coordsDiv.textContent = `Center of Location: ${parseFloat(data[0].lat).toFixed(4)}, ${parseFloat(data[0].lon).toFixed(4)}`;
       } else {
         coordsDiv.textContent = "Lokasi tidak ditemukan.";
       }
     } catch (err) {
       coordsDiv.textContent = "Gagal mencari lokasi.";
     }
  });

  // Mentions logic
  const descInput = document.getElementById('sb-clue-desc');
  const dropdown = document.getElementById('sb-clue-mention-dropdown');
  
  descInput.addEventListener('input', (e) => {
    const val = descInput.value;
    const cursorPos = descInput.selectionStart;
    const textBefore = val.substring(0, cursorPos);
    const lastWord = textBefore.split(/[\s]/).pop();
    
    if (lastWord.startsWith('@')) {
       // Tokoh
       const q = lastWord.substring(1).toLowerCase();
       const matches = appState.characters.filter(c => c.name.toLowerCase().includes(q));
       showMentions(matches, '@', lastWord);
    } else if (lastWord.startsWith('#')) {
       // Lokasi
       const q = lastWord.substring(1).toLowerCase();
       const matches = appState.locations.filter(c => c.name.toLowerCase().includes(q));
       showMentions(matches, '#', lastWord);
    } else {
       dropdown.classList.add('hidden');
    }
  });

  const showMentions = (matches, prefix, currentWord) => {
    dropdown.innerHTML = '';
    if (matches.length === 0) {
      dropdown.classList.add('hidden');
      return;
    }
    dropdown.classList.remove('hidden');
    matches.forEach(m => {
       const div = document.createElement('div');
       div.textContent = m.name;
       div.style.padding = '5px';
       div.style.cursor = 'pointer';
       div.addEventListener('mouseover', () => div.style.background = '#eee');
       div.addEventListener('mouseout', () => div.style.background = 'white');
       div.addEventListener('click', () => {
         const val = descInput.value;
         const cursorPos = descInput.selectionStart;
         const textBefore = val.substring(0, cursorPos);
         const textAfter = val.substring(cursorPos);
         const textBeforeWithoutWord = textBefore.substring(0, textBefore.length - currentWord.length);
         
         descInput.value = textBeforeWithoutWord + prefix + m.name + ' ' + textAfter;
         dropdown.classList.add('hidden');
         descInput.focus();
       });
       dropdown.appendChild(div);
    });
  };

  // Image Preview
  let currentClueImage = null;
  document.getElementById('sb-clue-image').addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
       const reader = new FileReader();
       reader.onload = re => {
         currentClueImage = re.target.result;
         document.getElementById('sb-clue-image-preview').innerHTML = `<img src="${currentClueImage}" style="max-width:100px; max-height:100px; margin-top:10px;">`;
       };
       reader.readAsDataURL(e.target.files[0]);
    }
  });

  // Submit Clue
  document.getElementById('sb-clue-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('sb-clue-id').value;
    const title = document.getElementById('sb-clue-title').value;
    const order = parseInt(document.getElementById('sb-clue-order').value) || (appState.clues.length + (id ? 0 : 1));
    const desc = document.getElementById('sb-clue-desc').value;
    const date = document.getElementById('sb-clue-date').value;
    
    const locBox = document.getElementById('sb-clue-location');
    const locName = locBox.value;
    const lat = locBox.dataset.lat;
    const lng = locBox.dataset.lng;
    
    let cleanDesc = desc;
    let templateDesc = desc;
    let answersPeople = new Set();
    let answersLocs = new Set();
    
    appState.characters.forEach((char, idx) => {
        const numId = idx + 1;
        const regex = new RegExp(`@${char.name}`, 'g');
        if (regex.test(templateDesc)) {
            answersPeople.add(numId);
            templateDesc = templateDesc.replace(regex, `{{person:${numId}}}`);
            cleanDesc = cleanDesc.replace(regex, char.name);
        }
    });
    
    appState.locations.forEach((loc, idx) => {
        const numId = idx + 1;
        const regex = new RegExp(`#${loc.name || loc.location_name}`, 'g');
        if (regex.test(templateDesc)) {
            answersLocs.add(numId);
            templateDesc = templateDesc.replace(regex, `{{location:${numId}}}`);
            cleanDesc = cleanDesc.replace(regex, loc.name || loc.location_name);
        }
    });
    
    const newClue = {
      id: id || generateId('C'),
      title,
      name: title,
      description: cleanDesc,
      template_description: templateDesc,
      raw_description: desc, // Keep original w/ @ and # for editing
      answers: {
         people: Array.from(answersPeople),
         locations: Array.from(answersLocs)
      },
      is_locked: false, 
      date: date || '',
      position: { top: '50%', left: '50%' }
    };

    if (locName) {
      newClue.location_name = locName;
      if (lat && lng) {
        newClue.map_coordinates = [parseFloat(lat), parseFloat(lng)];
        newClue.latitude = parseFloat(lat);
        newClue.longitude = parseFloat(lng);
      }
    }
    
    if (id) {
       // if edit, retain old image if we didn't change it, but wait if currentClueImage is null it means we didn't pick a new one
       // but maybe we want to delete it? Let's just say for now if currentClueImage is not null we overwrite it.
       const old = appState.clues.find(c => c.id === id);
       if (old) {
           newClue.image = currentClueImage || old.image;
           appState.clues = appState.clues.filter(c => c.id !== id);
       }
    } else {
        if (currentClueImage) newClue.image = currentClueImage;
    }

    // Insert at order
    const insertIdx = order - 1;
    appState.clues.splice(insertIdx, 0, newClue);
    updateState(appState);
    
    // Clear
    currentClueImage = null;
    locBox.dataset.lat = '';
    locBox.dataset.lng = '';
    
    closeAllModals();
    renderSBCluesList();
    
    // re-render map markers if possible (simulate clicking out of mode)
    import('./map.js').then(m => {
       m.refreshMapMarkers(appState.clues, window.onSbClueClick, false);
       renderThreads();
    });
  });

  // Clue Mini Widget toggle
  document.getElementById('sb-clue-list-toggle').addEventListener('click', () => {
    const list = document.getElementById('sb-clue-mini-list');
    list.classList.toggle('hidden');
  });

  const renderSBCluesList = () => {
    document.getElementById('sb-clue-count').textContent = appState.clues.length;
    const list = document.getElementById('sb-clue-mini-list');
    list.innerHTML = '';
    appState.clues.forEach((c, i) => {
      const div = document.createElement('div');
      div.style.background = '#fff';
      div.style.color = '#000';
      div.style.padding = '2px 5px';
      div.style.borderRadius = '3px';
      div.style.fontSize = '12px';
      div.style.cursor = 'pointer';
      div.textContent = `${i+1}. ${c.title}`;
      div.addEventListener('click', () => {
         window.onSbClueClick(c, i);
      });
      list.appendChild(div);
    });
  };
};
