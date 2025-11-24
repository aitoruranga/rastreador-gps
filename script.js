// Configuration
const CONFIG = {
    saveInterval: 900000, // Default 15 minutes (will be updated from UI)
    minDistance: 10,    // Minimum distance in meters to save a new point
    localStorageKey: 'geo_tracker_path'
};

// State
let state = {
    isTracking: false,
    path: [],
    watchId: null,
    lastSavedPoint: null,
    timerId: null,
    hasSavedInitial: false,
    lastSavedTime: null
};

// DOM Elements
const elements = {
    map: document.getElementById('map'),
    mapWrapper: document.getElementById('map-wrapper'),
    status: document.getElementById('status'),
    pointCount: document.getElementById('point-count'),
    lastSaved: document.getElementById('last-saved'),
    lat: document.getElementById('lat'),
    lng: document.getElementById('lng'),
    toggleBtn: document.getElementById('toggle-tracking'),
    clearBtn: document.getElementById('clear-history'),
    exportBtn: document.getElementById('export-data'),
    manualSaveBtn: document.getElementById('manual-save'),
    frequencySelect: document.getElementById('frequency'),
    expandBtn: document.getElementById('expand-map'),
    pointsBody: document.getElementById('points-body')
};

// Initialize Map
const map = L.map('map').setView([0, 0], 2);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
}).addTo(map);

// Map Layers
const pathLayer = L.polyline([], { color: 'red', weight: 4 }).addTo(map);
const markersLayer = L.layerGroup().addTo(map);
let currentPosMarker = null;

// Load saved data
function loadHistory() {
    const saved = localStorage.getItem(CONFIG.localStorageKey);
    if (saved) {
        try {
            state.path = JSON.parse(saved);
            updateMap();
            updateStats();
            renderPointList();
            if (state.path.length > 0) {
                const lastPoint = state.path[state.path.length - 1];
                state.lastSavedTime = new Date(lastPoint.timestamp);
                map.setView([lastPoint.lat, lastPoint.lng], 15);
            }
            updateLastSavedDisplay();
        } catch (e) {
            console.error('Error loading history:', e);
        }
    }
}

// Geolocation Logic
function startTracking() {
    if (!navigator.geolocation) {
        alert('Geolocalización no soportada por tu navegador');
        return;
    }

    state.isTracking = true;
    state.hasSavedInitial = false; // Reset for new session
    updateUIState();

    // Immediate fix + Watch
    state.watchId = navigator.geolocation.watchPosition(
        handlePosition,
        handleError,
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0
        }
    );

    // Set interval based on current selection
    updateTimer();
}

function updateTimer() {
    if (state.timerId !== null) {
        clearInterval(state.timerId);
        state.timerId = null;
    }

    if (state.isTracking) {
        // Get value from select
        const interval = parseInt(elements.frequencySelect.value, 10);
        CONFIG.saveInterval = interval;

        // Save immediately on start? Maybe not, let's wait for the first interval or position fix.
        // Actually, let's just start the interval.
        state.timerId = setInterval(saveCurrentPosition, CONFIG.saveInterval);
        console.log(`Tracking started with interval: ${CONFIG.saveInterval}ms`);
    }
}

let currentKnownPosition = null;

function handlePosition(position) {
    const { latitude, longitude, accuracy } = position.coords;
    const timestamp = new Date().toISOString();

    currentKnownPosition = {
        lat: latitude,
        lng: longitude,
        accuracy,
        timestamp
    };

    // Update UI immediately
    elements.lat.textContent = latitude.toFixed(6);
    elements.lng.textContent = longitude.toFixed(6);

    // Update current marker
    if (!currentPosMarker) {
        currentPosMarker = L.marker([latitude, longitude]).addTo(map);
    } else {
        currentPosMarker.setLatLng([latitude, longitude]);
    }

    // Save immediately if this is the first point of the session
    if (state.isTracking && !state.hasSavedInitial) {
        saveCurrentPosition();
        state.hasSavedInitial = true;
        // Center map on start
        map.setView([latitude, longitude], 15);
    }
}

function saveCurrentPosition() {
    if (!currentKnownPosition) return;

    state.path.push(currentKnownPosition);
    state.lastSavedTime = new Date();
    saveToStorage();
    updateMap();
    updateStats();
    renderPointList();
    updateLastSavedDisplay();
}

function stopTracking() {
    state.isTracking = false;
    if (state.watchId !== null) {
        navigator.geolocation.clearWatch(state.watchId);
        state.watchId = null;
    }
    if (state.timerId !== null) {
        clearInterval(state.timerId);
        state.timerId = null;
    }
    updateUIState();
}

function handleError(error) {
    console.warn('ERROR(' + error.code + '): ' + error.message);
}

// Storage
function saveToStorage() {
    localStorage.setItem(CONFIG.localStorageKey, JSON.stringify(state.path));
}

function clearHistory() {
    if (confirm('¿Estás seguro de borrar todo el historial?')) {
        state.path = [];
        saveToStorage();
        updateMap();
        updateStats();
        renderPointList();
        // Clear markers
        markersLayer.clearLayers();
        pathLayer.setLatLngs([]);
    }
}

// Visualization
function updateMap() {
    const latLngs = state.path.map(p => [p.lat, p.lng]);
    pathLayer.setLatLngs(latLngs);

    // Update markers: Only show for last 20 points
    markersLayer.clearLayers();

    const pointsToShow = state.path.slice(-20);
    pointsToShow.forEach((p, index) => {
        // Opacity fade for older points? Optional.
        L.marker([p.lat, p.lng])
            .bindPopup(`Punto ${state.path.length - pointsToShow.length + index + 1}<br>${new Date(p.timestamp).toLocaleTimeString()}`)
            .addTo(markersLayer);
    });
}

function renderPointList() {
    elements.pointsBody.innerHTML = '';
    // Show latest first
    const reversedPath = [...state.path].reverse();

    reversedPath.forEach(p => {
        const row = document.createElement('tr');
        const date = new Date(p.timestamp);
        row.innerHTML = `
            <td>${date.toLocaleTimeString()}</td>
            <td>${p.lat.toFixed(6)}</td>
            <td>${p.lng.toFixed(6)}</td>
        `;
        elements.pointsBody.appendChild(row);
    });
}

function updateStats() {
    elements.pointCount.textContent = state.path.length;
}

function updateLastSavedDisplay() {
    if (!state.lastSavedTime) {
        elements.lastSaved.textContent = 'Sin guardar';
        return;
    }

    const now = new Date();
    const diffMs = now - state.lastSavedTime;
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) {
        elements.lastSaved.textContent = 'Guardado: Ahora mismo';
    } else if (diffMins === 1) {
        elements.lastSaved.textContent = 'Guardado: hace 1 min';
    } else {
        elements.lastSaved.textContent = `Guardado: hace ${diffMins} mins`;
    }
}

// Update "Last Saved" text every minute
setInterval(updateLastSavedDisplay, 60000);

function updateUIState() {
    if (state.isTracking) {
        elements.status.textContent = 'Rastreando...';
        elements.status.classList.add('active');
        elements.toggleBtn.textContent = 'Detener Rastreo';
        elements.toggleBtn.classList.add('active');
        elements.frequencySelect.disabled = true; // Disable changing freq while tracking? Or allow dynamic?
        // User didn't specify, but usually better to allow dynamic or restart. 
        // Let's allow dynamic but we need to listen to change.
        elements.frequencySelect.disabled = false;
    } else {
        elements.status.textContent = 'Inactivo';
        elements.status.classList.remove('active');
        elements.toggleBtn.textContent = 'Iniciar Rastreo';
        elements.toggleBtn.classList.remove('active');
        elements.frequencySelect.disabled = false;
    }
}

// Event Listeners
elements.toggleBtn.addEventListener('click', () => {
    if (state.isTracking) {
        stopTracking();
    } else {
        startTracking();
    }
});

elements.frequencySelect.addEventListener('change', () => {
    if (state.isTracking) {
        updateTimer();
    }
});

elements.manualSaveBtn.addEventListener('click', () => {
    if (currentKnownPosition) {
        saveCurrentPosition();
        // Visual feedback
        const originalText = elements.manualSaveBtn.textContent;
        elements.manualSaveBtn.textContent = '¡Guardado!';
        setTimeout(() => {
            elements.manualSaveBtn.textContent = originalText;
        }, 1000);
    } else {
        alert('Esperando señal GPS...');
    }
});

elements.clearBtn.addEventListener('click', clearHistory);

elements.exportBtn.addEventListener('click', () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state.path));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "geo_track_" + new Date().toISOString() + ".json");
    document.body.appendChild(downloadAnchorNode); // required for firefox
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
});

elements.expandBtn.addEventListener('click', () => {
    elements.mapWrapper.classList.toggle('expanded');
    if (elements.mapWrapper.classList.contains('expanded')) {
        elements.expandBtn.textContent = 'Reducir Mapa';
    } else {
        elements.expandBtn.textContent = 'Ampliar Mapa';
    }
    // Leaflet needs to know container size changed
    setTimeout(() => {
        map.invalidateSize();
    }, 300);
});

// Init
loadHistory();
startTracking();
