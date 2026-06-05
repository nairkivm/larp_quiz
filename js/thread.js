import { appState } from './state.js';
import { getMapInstance } from './map.js';

export const renderThreads = () => {
  if (appState.viewMode === 'map') {
    const map = getMapInstance();
    if (!map) return;
    const svg = document.getElementById('thread-layer');
    if (!svg) return;
    
    const overlayPane = map.getPane('overlayPane');
    if (overlayPane && svg.parentNode !== overlayPane) {
      overlayPane.appendChild(svg);
      svg.style.zIndex = "400"; // under markers (600)
    }

    svg.innerHTML = '';
    
    let minX = Infinity, minY = Infinity;
    let maxX = -Infinity, maxY = -Infinity;

    const validThreads = [];

    if (appState.mode === 'scenario-builder') {
        const sbClues = appState.clues.filter(c => 
            c.latitude != null && c.longitude != null && 
            c.latitude !== '' && c.longitude !== '' &&
            !isNaN(parseFloat(c.latitude)) && !isNaN(parseFloat(c.longitude))
        );
        for (let i = 0; i < sbClues.length - 1; i++) {
            const clueA = sbClues[i];
            const clueB = sbClues[i+1];
            const ptA = map.latLngToContainerPoint(L.latLng(parseFloat(clueA.latitude), parseFloat(clueA.longitude)));
            const ptB = map.latLngToContainerPoint(L.latLng(parseFloat(clueB.latitude), parseFloat(clueB.longitude)));
            validThreads.push({ id: `sb-auto-${clueA.id}-${clueB.id}`, startX: ptA.x, startY: ptA.y, endX: ptB.x, endY: ptB.y });
        }
    } else {
        // Benang otomatis tersambung berdasarkan urutan clue di mode timeline
        const timelineClues = appState.clues
          .filter(c => c.timelineX !== null)
          .sort((a, b) => a.timelineX - b.timelineX);
          
        for (let i = 0; i < timelineClues.length - 1; i++) {
            const clueA = timelineClues[i];
            const clueB = timelineClues[i+1];
            
            if (clueA.latitude !== null && clueB.latitude !== null) {
                const ptA = map.latLngToContainerPoint(L.latLng(clueA.latitude, clueA.longitude));
                const ptB = map.latLngToContainerPoint(L.latLng(clueB.latitude, clueB.longitude));

                const startX = ptA.x;
                const startY = ptA.y;
                const endX = ptB.x;
                const endY = ptB.y;

                validThreads.push({ id: `auto-${clueA.id}-${clueB.id}`, startX, startY, endX, endY });
            }
        }
        
        // Draw manual red threads
        const manualThreads = appState.redThreads || [];
        manualThreads.forEach(thread => {
            const clueA = appState.clues.find(c => c.id === thread.fromClueId);
            const clueB = appState.clues.find(c => c.id === thread.toClueId);
            
            if (clueA && clueB && clueA.latitude !== null && clueB.latitude !== null) {
                const ptA = map.latLngToContainerPoint(L.latLng(clueA.latitude, clueA.longitude));
                const ptB = map.latLngToContainerPoint(L.latLng(clueB.latitude, clueB.longitude));

                const startX = ptA.x;
                const startY = ptA.y;
                const endX = ptB.x;
                const endY = ptB.y;

                validThreads.push({ id: thread.id, startX, startY, endX, endY });
            }
        });
    }

    validThreads.forEach(t => {
      const dx = t.endX - t.startX;
      const dy = t.endY - t.startY;
      const distance = Math.sqrt(dx*dx + dy*dy);
      
      const sag = Math.min(150, Math.max(40, distance * 0.25));
      
      t.cp1X = t.startX + (dx * 0.2);
      t.cp1Y = t.startY + (sag * 0.8);
      t.cp2X = t.endX - (dx * 0.2);
      t.cp2Y = t.endY + (sag * 0.8);

      minX = Math.min(minX, t.startX, t.endX, t.cp1X, t.cp2X);
      maxX = Math.max(maxX, t.startX, t.endX, t.cp1X, t.cp2X);
      minY = Math.min(minY, t.startY, t.endY, t.cp1Y, t.cp2Y);
      maxY = Math.max(maxY, t.startY, t.endY, t.cp1Y, t.cp2Y);
    });

    if (validThreads.length === 0) {
      svg.innerHTML = '';
      return;
    }

    const mapSize = map.getSize();
    const mapTopLeft = map.containerPointToLayerPoint([0, 0]);
    svg.style.position = 'absolute';
    svg.style.left = mapTopLeft.x + 'px';
    svg.style.top = mapTopLeft.y + 'px';
    // Use pixel sizes instead of 100% since it is inside a pane that has no fixed size
    svg.style.width = mapSize.x + 'px';
    svg.style.height = mapSize.y + 'px';
    svg.setAttribute('viewBox', `0 0 ${mapSize.x} ${mapSize.y}`);
    svg.style.overflow = 'visible';

    validThreads.forEach(t => {
      const pathData = `M ${t.startX} ${t.startY} C ${t.cp1X} ${t.cp1Y}, ${t.cp2X} ${t.cp2Y}, ${t.endX} ${t.endY}`;
      
      // Invisible hit area
      const hitArea = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      hitArea.setAttribute('d', pathData);
      hitArea.setAttribute('class', 'thread-hit-area');
      hitArea.style.stroke = 'transparent';
      hitArea.style.strokeWidth = '20';
      hitArea.style.fill = 'none';
      hitArea.style.pointerEvents = 'stroke';
      hitArea.style.cursor = 'pointer';
      hitArea.dataset.id = t.id;
      hitArea.addEventListener('click', (e) => {
         e.stopPropagation();
         window.dispatchEvent(new CustomEvent('threadClick', { detail: t.id }));
      });
      
      // The actual visible thread
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', pathData);
      path.setAttribute('class', 'thread-path');
      path.style.stroke = '#ff0000';
      path.style.strokeWidth = '4px';
      path.style.fill = 'none';
      path.style.pointerEvents = 'none';
      
      svg.appendChild(hitArea);
      svg.appendChild(path);
    });
  } else {
    // Timeline view 
    const svg = document.getElementById('thread-layer-timeline');
    if (!svg) return;
    svg.innerHTML = '';
    svg.style.overflow = 'visible';
    
    // SVG is 100% of droppable container
    const droppable = document.getElementById('timeline-droppable-area');
    if (!droppable) return;
    const rect = droppable.getBoundingClientRect();
    
    const timelineClues = appState.clues
      .filter(c => c.timelineX !== null)
      .sort((a, b) => a.timelineX - b.timelineX);

    for (let i = 0; i < timelineClues.length - 1; i++) {
        const clueA = timelineClues[i];
        const clueB = timelineClues[i+1];
        
        // Only draw if they have valid percentage
        const startX = (clueA.timelineX / 100) * rect.width;
        const startY = rect.height / 2;
        const endX = (clueB.timelineX / 100) * rect.width;
        const endY = rect.height / 2;

        drawThreadOnSVG(svg, `auto-${clueA.id}-${clueB.id}`, startX, startY, endX, endY);
    }
    
    // Draw manual red threads in timeline view too
    const manualThreads = appState.redThreads || [];
    manualThreads.forEach(thread => {
        const clueA = appState.clues.find(c => c.id === thread.fromClueId);
        const clueB = appState.clues.find(c => c.id === thread.toClueId);
        
        // Only draw manual thread if BOTH clues are placed on timeline
        if (clueA && clueB && clueA.timelineX !== null && clueB.timelineX !== null) {
            const startX = (clueA.timelineX / 100) * rect.width;
            const startY = rect.height / 2;
            const endX = (clueB.timelineX / 100) * rect.width;
            const endY = rect.height / 2;

            drawThreadOnSVG(svg, thread.id, startX, startY, endX, endY);
        }
    });
  }
};

const drawThreadOnSVG = (svg, id, startX, startY, endX, endY) => {
  const dx = endX - startX;
  const dy = endY - startY;
  const distance = Math.sqrt(dx*dx + dy*dy);
  
  const sag = Math.min(150, Math.max(40, distance * 0.25));
  
  const cp1X = startX + (dx * 0.2);
  const cp1Y = startY + (sag * 0.8);
  const cp2X = endX - (dx * 0.2);
  const cp2Y = endY + (sag * 0.8);
  
  const pathData = `M ${startX} ${startY} C ${cp1X} ${cp1Y}, ${cp2X} ${cp2Y}, ${endX} ${endY}`;
  
  const hitArea = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  hitArea.setAttribute('d', pathData);
  hitArea.setAttribute('class', 'thread-hit-area');
  hitArea.style.stroke = 'transparent';
  hitArea.style.strokeWidth = '20';
  hitArea.style.fill = 'none';
  hitArea.style.pointerEvents = 'stroke';
  hitArea.style.cursor = 'pointer';
  hitArea.dataset.id = id;
  hitArea.addEventListener('click', (e) => {
     e.stopPropagation();
     window.dispatchEvent(new CustomEvent('threadClick', { detail: id }));
  });
  
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', pathData);
  path.setAttribute('class', 'thread-path');
  path.style.stroke = '#ff0000';
  path.style.strokeWidth = '4px';
  path.style.fill = 'none';
  
  svg.appendChild(hitArea);
  svg.appendChild(path);
};
