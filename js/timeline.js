import { appState, updateState, pushLog } from './state.js';
import { customAlert } from './modal.js';

const checkTimelineOrder = (clueId) => {
    if (!appState.quizSettings.lifeSystemEnabled) return;
    const placed = appState.clues.filter(c => c.timelineX !== null && c.id !== clueId).sort((a,b) => a.timelineX - b.timelineX);
    const droppedClue = appState.clues.find(c => c.id === clueId);
    if (!droppedClue || droppedClue.timelineX === null) return;
    let isMistake = false;
    const leftClue = placed.filter(c => c.timelineX <= droppedClue.timelineX).pop();
    const rightClue = placed.find(c => c.timelineX >= droppedClue.timelineX);
    if (leftClue && leftClue.id > droppedClue.id) isMistake = true;
    if (rightClue && rightClue.id < droppedClue.id) isMistake = true;
    if (isMistake) import('./state.js').then(m => m.handleMistake());
};

let draggingDragId = null;
let dragStartX = 0;
let initialXPercent = 0;
let dragElement = null;

export const renderTimeline = (onClueClick) => {
  const container = document.getElementById('timeline-container');
  container.innerHTML = `
    <div id="timeline-droppable-area" style="position:relative; width: 200%; height: 100%; border-bottom: 4px solid var(--wood); min-height:300px; display:flex; align-items:center;">
       <div style="position:absolute; width:100%; height:4px; top:50%; background:var(--wood); z-index:0;"></div>
       <svg id="thread-layer-timeline" style="position:absolute; top:0; left:0; width:100%; height:100%; pointer-events:none; z-index:5;" xmlns="http://www.w3.org/2000/svg"></svg>
    </div>
  `;
  
  const droppable = document.getElementById('timeline-droppable-area');
  
  droppable.addEventListener('click', (e) => {
      if (appState.ui.activeTool === 'place-clue' && appState.ui.selectedClueId !== null) {
          const rect = droppable.getBoundingClientRect();
          const xPos = e.clientX - rect.left; // absolute position within droppable
          const percentage = (xPos / rect.width) * 100;
          
          const clues = [...appState.clues];
          const idx = clues.findIndex(c => c.id === appState.ui.selectedClueId);
          if (idx > -1) {
              const isMove = clues[idx].timelineX !== null;
              clues[idx].timelineX = percentage;
              updateState({ clues });
              renderTimeline(onClueClick);
              import('./thread.js').then(m => m.renderThreads());
              pushLog(isMove ? 'Memindahkan clue dari timeline' : 'Meletakkan clue di timeline');
              checkTimelineOrder(clues[idx].id);
          }
          
          appState.ui.activeTool = null;
          appState.ui.selectedClueId = null;
          document.querySelectorAll('.tool-item').forEach(el => el.classList.remove('active'));
      }
  });

  const clues = appState.clues.filter(c => c.timelineX !== null);
  
  const createClueCard = (clue) => {
    let thumbHtml = '';
    if (clue.image) {
      thumbHtml = `<img src="${clue.image}" class="clue-thumb" alt="thumb"/>`;
    } else {
      thumbHtml = `<div class="clue-thumb-placeholder" style="height:40px; background:#ddd;"></div>`;
    }
    const html = `
      <div class="clue-note" style="position: absolute; left: ${clue.timelineX}%; top: 50%; transform: translate(-50%, -50%); z-index:10; cursor:grab;" data-id="${clue.id}">
        ${thumbHtml}
        <div class="clue-title-text" style="font-size:0.8rem; text-align:center; padding:5px; pointer-events:none;">${clue.name}</div>
      </div>
    `;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = html;
    const el = wrapper.firstElementChild;
    
    // Distinguish click and drag
    let isClick = true;

    el.addEventListener('mousedown', (ev) => {
      ev.stopPropagation();
      draggingDragId = clue.id;
      dragStartX = ev.clientX;
      initialXPercent = clue.timelineX;
      dragElement = el;
      el.style.cursor = 'grabbing';
      isClick = true;
    });

    el.addEventListener('mousemove', () => {
      if (draggingDragId === clue.id) isClick = false;
    });

    el.addEventListener('click', (ev) => {
      ev.stopPropagation(); 
      if (appState.ui.activeTool === 'eraser') {
        const cluesState = [...appState.clues];
        const idx = cluesState.findIndex(c => c.id === clue.id);
        if (idx > -1) {
            cluesState[idx].timelineX = null;
            updateState({ clues: cluesState });
            pushLog('Menghapus clue dari timeline');
            renderTimeline(onClueClick);
            import('./thread.js').then(m => m.renderThreads());
        }
      } else if (isClick && appState.ui.activeTool !== 'place-clue') {
        onClueClick(clue.id);
      }
    });

    return el;
  };

  clues.forEach(clue => {
    droppable.appendChild(createClueCard(clue));
  });

  if (!window._timelineEventsBound) {
    window.addEventListener('mousemove', (e) => {
        if (draggingDragId === null || !dragElement) return;
        const droppableArea = document.getElementById('timeline-droppable-area');
        if (!droppableArea) return;
        const rect = droppableArea.getBoundingClientRect();
        const deltaX = e.clientX - dragStartX;
        const deltaPercent = (deltaX / rect.width) * 100;
        let newPercent = initialXPercent + deltaPercent;
        newPercent = Math.max(0, Math.min(100, newPercent));
        dragElement.style.left = `${newPercent}%`;
        
        // Dynamically re-render threads during drag
        const cluesState = [...appState.clues];
        const idx = cluesState.findIndex(c => c.id === draggingDragId);
        if (idx > -1) {
            cluesState[idx].timelineX = newPercent;
            import('./thread.js').then(m => m.renderThreads());
        }
    });

    window.addEventListener('mouseup', (e) => {
        if (draggingDragId !== null && dragElement) {
            dragElement.style.cursor = 'grab';
            const droppableArea = document.getElementById('timeline-droppable-area');
            if (droppableArea) {
                const rect = droppableArea.getBoundingClientRect();
                const deltaX = e.clientX - dragStartX;
                const deltaPercent = (deltaX / rect.width) * 100;
                let newPercent = initialXPercent + deltaPercent;
                newPercent = Math.max(0, Math.min(100, newPercent));
                
                const cluesState = [...appState.clues];
                const idx = cluesState.findIndex(c => c.id === draggingDragId);
                if (idx > -1) {
                    if (cluesState[idx].timelineX !== newPercent) {
                        pushLog('Memindahkan clue dari timeline');
                    }
                    cluesState[idx].timelineX = newPercent;
                    updateState({ clues: cluesState });
                    import('./thread.js').then(m => m.renderThreads());
                    checkTimelineOrder(cluesState[idx].id);
                }
            }
        }
        draggingDragId = null;
        dragElement = null;
    });
    window._timelineEventsBound = true;
  }
};

