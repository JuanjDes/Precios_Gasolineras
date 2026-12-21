// Suprimir warnings de deprecación de Leaflet (son inofensivos)
const originalWarn = console.warn;
console.warn = function(...args) {
    // Filtrar warnings específicos de Leaflet sobre MouseEvent obsoleto
    const message = args.join(' ');
    if (message.includes('MouseEvent.mozPressure está obsoleto') || 
        message.includes('MouseEvent.mozInputSource está obsoleto') ||
        message.includes('Util.js')) {
        return; // No mostrar estos warnings
    }
    originalWarn.apply(console, args);
};

// Variables globales
const cityInput = document.getElementById('city-input');
const searchBtn = document.getElementById('search-btn');
const stationList = document.getElementById('station-list');
const resultsContainer = document.getElementById('results-container');
const loadingSpinner = document.getElementById('loading-spinner');
const loadingMessage = document.getElementById('loading-message');
const errorMessage = document.getElementById('error-message');
const popularCitySelect = document.getElementById('popular-city-select');
const sortOptions = document.getElementById('sort-options');
const sortButtons = document.querySelectorAll('.sort-btn');
const nearbyBtn = document.getElementById('nearby-btn');
const distanceReference = document.getElementById('distance-reference');
const filterBanner = document.getElementById('filter-banner');
const fuelSelect = document.getElementById('fuel-select');
const useLocationBtn = document.getElementById('use-location-btn');
const locationStatus = document.getElementById('location-status');
const mapContainer = document.getElementById('map');
const prevPageBtn = document.getElementById('prev-page');
const nextPageBtn = document.getElementById('next-page');
const pageInfo = document.getElementById('page-info');

// Variables para paginación
let searchStations = [];
let searchCity = null;
let searchFilterMode = '';
let savedPricesNotice = '';
let currentStations = [];
let displayedStations = [];
let currentPage = 1;
const pageSize = 10;
let totalPages = 1;
let userLocation = null;
let cityCenter = null;
let searchRequestId = 0;
let nearbyOnly = false;
const nearbyLimit = 10;

const PRICES_BASE_URL = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/';
const PRICES_TIMEOUT_MS = 15000;
const GEOCODING_TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 1500;

// Caché para resultados por ciudad (5 minutos)
// v3 evita reutilizar precios de otras variantes guardados en versiones anteriores.
const CITY_CACHE_KEY_PREFIX = 'gasolineras-ciudad-v3-';
const CITY_CACHE_TTL = 5 * 60 * 1000; // 5 minutos
const FAVORITES_KEY = 'gasolineras-favoritas-v2';
const LEGACY_FAVORITES_KEY = 'gasolineras-favoritas';
const FUEL_LABELS = {
    gasolina95: 'Gasolina 95 (E5)',
    gasolina98: 'Gasolina 98 (E5)',
    gasoleo: 'Gasóleo A'
};


// Leaflet map.
let map = null;
let markersLayer = null;

// Event Listeners
searchBtn.addEventListener('click', handleSearch);
cityInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        handleSearch();
    }
});

popularCitySelect.addEventListener('change', () => {
    if (!popularCitySelect.value) return;
    cityInput.value = popularCitySelect.value;
    // Permite volver a elegir la misma ciudad después de otra búsqueda.
    popularCitySelect.value = '';
    return handleSearch();
});

fuelSelect.addEventListener('change', () => {
    if (searchCity !== null) refreshFuelResults();
});

nearbyBtn.addEventListener('click', () => {
    if (nearbyBtn.disabled || searchCity === null) return;
    nearbyOnly = !nearbyOnly;
    refreshFuelResults();
});

useLocationBtn.addEventListener('click', handleUseLocation);

async function handleUseLocation() {
    if (useLocationBtn.disabled) return;
    if (!navigator.geolocation) {
        setLocationStatus('Geolocalización no disponible en este navegador', 'error');
        return;
    }

    const previousSearchId = searchRequestId;
    const previousInput = cityInput.value;
    useLocationBtn.disabled = true;
    setLocationStatus('Obteniendo ubicación…');
    try {
        const pos = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject,
                { enableHighAccuracy: true, timeout: 10000 });
        });
        const location = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (!Number.isFinite(location.lat) || !Number.isFinite(location.lng) ||
            Math.abs(location.lat) > 90 || Math.abs(location.lng) > 180) {
            throw new Error('La ubicación recibida no es válida.');
        }
        setLocationStatus('Identificando tu ciudad…');
        const placeName = await reverseGeocode(location.lat, location.lng);
        if (previousSearchId !== searchRequestId || cityInput.value !== previousInput) {
            setLocationStatus('Ubicación descartada: has cambiado la búsqueda.');
            return;
        }
        if (!placeName) {
            setLocationStatus('No se pudo identificar tu ciudad en España. Escríbela y pulsa Buscar.', 'error');
            return;
        }
        userLocation = location;
        cityInput.value = placeName;
        setLocationStatus(`Ubicación activa: ${placeName}`, 'activado');
        await handleSearch();
    } catch (error) {
        const messages = {
            1: 'Permiso de ubicación denegado. Puedes escribir la ciudad y pulsar Buscar.',
            2: 'No se pudo obtener tu ubicación. Vuelve a intentarlo o escribe la ciudad.',
            3: 'Se agotó el tiempo para obtener tu ubicación. Vuelve a intentarlo.'
        };
        setLocationStatus(messages[error.code] || `Error de ubicación: ${error.message}`, 'error');
    } finally {
        useLocationBtn.disabled = false;
    }
}

sortButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        // Remover clase active de todos los botones
        sortButtons.forEach(b => b.classList.remove('active'));
        // Agregar clase active al botón clickeado
        btn.classList.add('active');
        // Ordenar y mostrar resultados
        const sortType = btn.dataset.sort;
        sortAndDisplay(sortType);
    });
});

prevPageBtn.addEventListener('click', () => {
    if (currentPage > 1) {
        currentPage -= 1;
        renderPage();
    }
});

nextPageBtn.addEventListener('click', () => {
    if (currentPage < totalPages) {
        currentPage += 1;
        renderPage();
    }
});

// Inicializa mapa Leaflet para su uso inmediato.
function initMap() {
    console.log('Iniciando mapa...');
    if (!mapContainer) {
        console.warn('mapContainer element no encontrado (#map)');
        return;
    }

    if (map) {
        console.log('Mapa ya inicializado, omitiendo...');
        return;
    }

    if (typeof L === 'undefined') {
        console.warn('Leaflet library no disponible');
        return;
    }

    try {
        map = L.map('map').setView([40.4168, -3.7038], 6);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);

        markersLayer = L.layerGroup().addTo(map);
        console.log('Mapa inicializado correctamente');
    } catch (error) {
        console.error('Error al inicializar el mapa:', error);
    }
}

/**
 * Función principal para manejar la búsqueda
 */
async function handleSearch() {
    const city = cityInput.value.trim();

    if (!city) {
        showError('Por favor, introduce el nombre de una ciudad');
        return;
    }

    if (!fuelSelect) {
        console.error('fuelSelect element no encontrado');
        showError('Error: elemento de combustible no disponible');
        return;
    }

    const requestId = ++searchRequestId;
    loadingMessage.textContent = 'Buscando gasolineras…';
    savedPricesNotice = '';
    filterBanner.classList.remove('stale-prices');
    showLoading(true);
    clearError();
    setFilterBanner(null);
    searchStations = [];
    searchCity = null;
    currentStations = [];
    currentPage = 1;
    distanceReference.textContent = '';
    sortOptions.classList.add('hidden');
    renderPage();
    
    // Hide map during search (renderPage will show it if results exist)
    const mapElement = document.getElementById('map');
    if (mapElement) mapElement.classList.add('hidden');

    try {
        // Geocodificar ciudad para ubicaciones y distancias aproximadas
        console.log('Geocodificando ciudad:', city);
        const center = await geocodeCity(city);
        if (requestId !== searchRequestId) return;
        cityCenter = center;
        console.log('Resultado geocodificación:', cityCenter);

        // Llamar a la API para obtener gasolineras
        console.log('Obteniendo estaciones para:', city);
        const stationsResult = await fetchGasStations(city, requestId);
        if (requestId !== searchRequestId) return;
        const stations = stationsResult.stations || [];
        console.log('Estaciones obtenidas:', stations.length);
        
        searchStations = stations;
        searchCity = city;
        searchFilterMode = stationsResult.filterMode || '';
        savedPricesNotice = stationsResult.savedPricesNotice || '';
        filterBanner.classList.toggle('stale-prices', Boolean(savedPricesNotice));
        refreshFuelResults();
        if (cityCenter && map) {
            console.log('Centrado el mapa en:', cityCenter);
            map.setView([cityCenter.lat, cityCenter.lng], 12);
        }
        showLoading(false);
        console.log('Búsqueda completada exitosamente');
    } catch (error) {
        if (requestId !== searchRequestId) return;
        console.error('Error en handleSearch:', error);
        console.error('Stack trace:', error.stack);
        showError(`Error al buscar gasolineras: ${error.message}`);
        showLoading(false);
    }
}

class EmptyNationalListError extends Error {}

function yesterdayInMadrid(now = new Date()) {
    // Restar un día de calendario evita desfases en los cambios de hora.
    const [day, month, year] = new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(now).split('/').map(Number);
    const yesterday = new Date(Date.UTC(year, month - 1, day - 1));
    return yesterday.toISOString().slice(0, 10).split('-').reverse().join('/');
}

// La API nacional puede responder HTTP 200 y "OK" sin devolver ninguna estación.
async function requestNationalPrices(requestId, historicalDate = '') {
    const endpoint = historicalDate
        ? `EstacionesTerrestresHist/${historicalDate.replaceAll('/', '-')}`
        : 'EstacionesTerrestres/';
    const attempts = historicalDate ? 1 : 2;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        let retryable = true;
        try {
            const response = await fetch(PRICES_BASE_URL + endpoint, {
                cache: 'no-store',
                signal: globalThis.AbortSignal?.timeout?.(PRICES_TIMEOUT_MS)
            });
            if (!response.ok) {
                retryable = response.status === 408 || response.status >= 500;
                throw new Error(`Error HTTP ${response.status}`);
            }
            const data = await response.json();
            const stations = data?.ListaEESSPrecio;
            if ((data?.ResultadoConsulta != null && String(data.ResultadoConsulta).trim().toUpperCase() !== 'OK') ||
                !Array.isArray(stations) || !stations.every(item =>
                item && typeof item === 'object' && !Array.isArray(item))) {
                throw new Error('Respuesta de precios con formato inválido');
            }
            if (stations.length === 0) {
                throw new EmptyNationalListError('El servicio de precios oficiales devolvió el listado nacional vacío.');
            }
            if (historicalDate) {
                const date = typeof data.Fecha === 'string' && data.Fecha.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/);
                if (!date || `${date[1].padStart(2, '0')}/${date[2].padStart(2, '0')}/${date[3]}` !== historicalDate) {
                    throw new Error('El histórico no corresponde a la fecha solicitada.');
                }
            }
            return stations;
        } catch (error) {
            if (requestId !== searchRequestId || !retryable || attempt === attempts) throw error;
            loadingMessage.textContent = 'No se pudieron cargar los precios. Reintentando…';
            await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
            if (requestId !== searchRequestId) throw error;
        }
    }
}

async function loadNationalPrices(requestId) {
    try {
        return { stationsRaw: await requestNationalPrices(requestId) };
    } catch (currentError) {
        if (requestId !== searchRequestId) throw currentError;
        const date = yesterdayInMadrid();
        loadingMessage.textContent = `Precios actuales no disponibles. Consultando el histórico del ${date}…`;
        try {
            return {
                stationsRaw: await requestNationalPrices(requestId, date),
                savedPricesNotice: `Los precios actuales no están disponibles. Mostramos precios del ${date}.`
            };
        } catch (historyError) {
            console.warn('No se pudo consultar el histórico nacional', historyError);
            throw currentError;
        }
    }
}

async function fetchGasStations(city, requestId = searchRequestId) {
    const normalizedCity = city.trim().toLowerCase();
    const cached = getCityCache(normalizedCity);
    if (cached && Date.now() - cached.timestamp < CITY_CACHE_TTL) {
        return { stations: cached.data, filterMode: 'Resultados cargados desde caché.' };
    }

    try {
        const { stationsRaw, savedPricesNotice } = await loadNationalPrices(requestId);
        if (requestId !== searchRequestId) return { stations: [] };
        console.log('API respondió con:', stationsRaw.length, 'estaciones totales');

        // Filtrar por municipio/localidad/provincia (filtro principal)
        console.log('Filtrando por ciudad/distrito:', normalizedCity);
        let filtered = stationsRaw.filter(item => {
            const municipio = (item.Municipio || '').toString().trim().toLowerCase();
            const localidad = (item.Localidad || '').toString().trim().toLowerCase();
            const provincia = (item.Provincia || '').toString().trim().toLowerCase();

            // Filtro principal: provincia/municipio/localidad. Evitamos usar dirección/rótulo para reducir falsos positivos.
            return municipio.includes(normalizedCity) ||
                   localidad.includes(normalizedCity) ||
                   provincia.includes(normalizedCity);
        });

        let filterMode = '';
        console.log('Estaciones encontradas para', normalizedCity + ':', filtered.length);

        // Debug: mostrar algunos ejemplos de lo que encontró
        if (filtered.length > 0) {
            console.log('Ejemplos de municipios encontrados:',
                filtered.slice(0, 3).map(item => item.Municipio || item.Localidad).join(', '));
        }

        if (filtered.length === 0) {
            console.warn('Sin resultados exactos, intentando búsqueda más amplia...');
            filterMode = 'Resultados de búsqueda ampliada.';

            // Búsqueda alternativa por provincia + tokenización de término de búsqueda
            const tokens = normalizedCity.split(/\s+/).filter(t => t.length > 1);
            const broadSearch = stationsRaw.filter(item => {
                const municipio = (item.Municipio || '').toString().trim().toLowerCase();
                const localidad = (item.Localidad || '').toString().trim().toLowerCase();
                const provincia = (item.Provincia || '').toString().trim().toLowerCase();
                const direccion = (item.Dirección || item['Dirección'] || '').toString().trim().toLowerCase();
                const rotulo = (item.Rótulo || item['Rótulo'] || '').toString().trim().toLowerCase();

                const matchToken = tokens.some(token =>
                    municipio.includes(token) ||
                    localidad.includes(token) ||
                    provincia.includes(token) ||
                    direccion.includes(token) ||
                    rotulo.includes(token)
                );

                // Si no coincide con token, agregar con provincia parcial (ej. 'mad' para 'madrid')
                const probProvincia = normalizedCity.length > 2 && provincia.includes(normalizedCity.substring(0, 3));
                return matchToken || probProvincia;
            });

            console.log('Búsqueda amplia encontró:', broadSearch.length, 'estaciones');
            if (broadSearch.length > 0) {
                filtered = broadSearch; // Reemplazar con los resultados más amplios
            }
        }

        // Mapping a esquema interno (sin límite artificial para no perder estaciones reales)
        const mapped = filtered.map((item, idx) => ({

            id: getStationId(item.IDEESS),
            sourceOrder: idx,
            name: item.Rótulo || item.Dirección || 'Gasolinera',
            city: item.Municipio || item.Localidad || city,
            address: item.Dirección || 'Dirección no disponible',
            latitude: parseFloat((item.Latitud || '').replace(',', '.')),
            longitude: parseFloat((item['Longitud (WGS84)'] || '').replace(',', '.')),
            gasolina95: parseFuelPrice(item['Precio Gasolina 95 E5']),
            gasolina98: parseFuelPrice(item['Precio Gasolina 98 E5']),
            gasoleo: parseFuelPrice(item['Precio Gasoleo A']),
            distance: 0
        }));

        // El histórico no debe sustituir la última copia de precios actuales.
        if (savedPricesNotice) {
            if (!isValidPriceSnapshot(mapped)) {
                throw new Error('El histórico no contiene precios para esta búsqueda.');
            }
            return { stations: mapped, filterMode, savedPricesNotice };
        }

        // Si no hay resultados, devolver arreglo vacío
        if (mapped.length === 0) {
            console.warn('No hay estaciones mapeadas');
            return { stations: [] };
        }

        console.log('Estaciones mapeadas:', mapped.length);
        
        // Guardar en caché por ciudad
        setCityCache(normalizedCity, mapped);
        
        return { stations: mapped, filterMode };

    } catch (error) {
        if (requestId !== searchRequestId) throw error;
        console.error('Error en fetchGasStations:', error);
        const reason = error instanceof EmptyNationalListError
            ? error.message : 'No se pudieron obtener los precios oficiales.';
        if (cached) {
            const savedAt = new Date(cached.timestamp).toLocaleString('es-ES', {
                dateStyle: 'short', timeStyle: 'short'
            });
            return {
                stations: cached.data,
                savedPricesNotice: `${reason} Mostramos los precios guardados el ${savedAt}. Pueden haber cambiado.`
            };
        }
        throw new Error(`${reason} Pulsa «Buscar» para reintentarlo.`);
    }
}

function parseFuelPrice(value) {
    if (typeof value === 'string') {
        const text = value.trim();
        if (!/^\d+(?:[.,]\d+)?$/.test(text)) return null;
        value = Number(text.replace(',', '.'));
    }
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

async function geocodeCity(city) {
    if (!city) {
        console.log('Geocoding: Ciudad vacía, skip');
        return null;
    }

    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(city + ', España')}`;
    console.log('Geocoding con Nominatim:', url);

    try {
        const response = await fetch(url, {
            signal: globalThis.AbortSignal?.timeout?.(GEOCODING_TIMEOUT_MS),
            headers: {
                'Accept-Language': 'es',
                'User-Agent': 'PreciosGasolineras/1.0 (https://example.com)'
            }
        });

        if (!response.ok) {
            throw new Error(`Geocoding HTTP ${response.status}`);
        }

        const list = await response.json();
        console.log('Geocoding response:', list.length, 'resultados');

        if (list.length === 0) {
            console.warn('Geocoding: No se encontró la ciudad');
            return null;
        }

        const result = {
            lat: parseFloat(list[0].lat),
            lng: parseFloat(list[0].lon)
        };
        console.log('Geocoding éxito:', result);
        return result;
    } catch (error) {
        console.warn('Error en geocoding:', error);
        return null;
    }
}

async function reverseGeocode(lat, lng) {
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1`;
    try {
        const response = await fetch(url, {
            signal: globalThis.AbortSignal?.timeout?.(GEOCODING_TIMEOUT_MS),
            headers: {
                'Accept-Language': 'es',
                'User-Agent': 'PreciosGasolineras/1.0 (https://example.com)'
            }
        });

        if (!response.ok) {
            throw new Error(`Reverse geocoding HTTP ${response.status}`);
        }

        const data = await response.json();
        const addr = data?.address || {};
        if (addr.country_code !== 'es') return null;
        // Una provincia, barrio o dirección completa no identifica la ciudad buscada.
        const place = [addr.city, addr.town, addr.village, addr.municipality]
            .find(value => typeof value === 'string' && value.trim());
        return place ? place.trim() : null;
    } catch (error) {
        console.warn('Error en reverseGeocode:', error);
        return null;
    }
}

function isValidPriceSnapshot(stations) {
    const fuels = Object.keys(FUEL_LABELS);
    return Array.isArray(stations) && stations.length > 0 &&
        stations.every(station => station && typeof station.name === 'string' &&
            typeof station.address === 'string' && Number.isInteger(station.sourceOrder) &&
            (station.id === null || isValidStationId(station.id)) &&
            fuels.every(key => station[key] === null ||
                (Number.isFinite(station[key]) && station[key] > 0))) &&
        stations.some(station => fuels.some(key => station[key] !== null));
}

// Funciones de caché por ciudad
function getCityCache(city) {
    const key = CITY_CACHE_KEY_PREFIX + city.toLowerCase().trim();
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (Number.isSafeInteger(obj?.timestamp) && obj.timestamp > 0 &&
            obj.timestamp <= Date.now() && isValidPriceSnapshot(obj.data)) {
            return obj;
        }
    } catch (error) {
        console.warn('No se pudo leer la caché de ciudad', error);
    }
    return null;
}

function setCityCache(city, data) {
    if (!isValidPriceSnapshot(data)) return;
    const key = CITY_CACHE_KEY_PREFIX + city.toLowerCase().trim();
    const cache = {
        timestamp: Date.now(),
        data
    };
    try {
        localStorage.setItem(key, JSON.stringify(cache));
    } catch (error) {
        console.warn('No se pudo guardar cache de ciudad (posiblemente lleno)', error);
    }
}

/**
 * Ordenar y mostrar estaciones según el tipo seleccionado
 */
function refreshFuelResults() {
    clearError();
    const selectedFuel = fuelSelect.value;
    const fuelLabel = fuelSelect.options[fuelSelect.selectedIndex].text;
    currentStations = applyFuelFilter(searchStations, selectedFuel);
    updateDistanceForStations();
    const fuelCount = currentStations.length;
    const locatedStations = currentStations.filter(station => Number.isFinite(station.distance));
    nearbyBtn.disabled = locatedStations.length === 0;
    // Sin distancias utilizables, volver a mostrar todos los resultados.
    if (nearbyBtn.disabled) nearbyOnly = false;
    if (nearbyOnly) {
        currentStations = locatedStations
            .sort((a, b) => a.distance - b.distance || a.sourceOrder - b.sourceOrder)
            .slice(0, nearbyLimit);
    }
    nearbyBtn.classList.toggle('active', nearbyOnly);
    nearbyBtn.setAttribute('aria-pressed', String(nearbyOnly));
    const reference = userLocation ? 'tu ubicación' : cityCenter ? `el punto de referencia de ${searchCity}` : null;
    distanceReference.textContent = reference
        ? `Distancias en línea recta desde ${reference}. «Más cercanas» selecciona hasta ${nearbyLimit} estaciones de esta búsqueda con el combustible elegido; se aplica el orden seleccionado.`
        : 'No se pueden calcular distancias. Usa tu ubicación o busca una ciudad que se pueda localizar.';
    setFilterBanner(savedPricesNotice || searchFilterMode,
        nearbyOnly
            ? `${currentStations.length} más cercanas de ${fuelCount} estaciones con ${fuelLabel}`
            : `${currentStations.length} de ${searchStations.length} estaciones con ${fuelLabel}`);
    sortOptions.classList.toggle('hidden', searchStations.length === 0);
    sortAndDisplay(getActiveSortType());

    if (searchStations.length === 0) {
        showError(`No se encontraron gasolineras en ${searchCity}`);
    } else if (currentStations.length === 0) {
        showError(savedPricesNotice
            ? `Los datos de respaldo no contienen precios de ${fuelLabel} en ${searchCity}.`
            : `No se encontraron gasolineras con ${fuelLabel} en ${searchCity}`);
    }
}

function sortAndDisplay(sortType) {
    let sortedStations = [...currentStations];
    const selectedFuel = fuelSelect.value;

    switch (sortType) {
        case 'price-asc':
            sortedStations.sort((a, b) => a[selectedFuel] - b[selectedFuel]);
            break;
        case 'price-desc':
            sortedStations.sort((a, b) => b[selectedFuel] - a[selectedFuel]);
            break;
        case 'relevance':
        default:
            // El orden de la respuesta es independiente de la identidad de la estación.
            sortedStations.sort((a, b) => a.sourceOrder - b.sourceOrder);
            break;
    }

    currentStations = sortedStations;
    totalPages = Math.max(1, Math.ceil(currentStations.length / pageSize));
    currentPage = 1;
    renderPage();
}

function getActiveSortType() {
    const active = document.querySelector('.sort-btn.active');
    return active ? active.dataset.sort : 'relevance';
}

function applyFuelFilter(stations, fuelType) {
    console.log('applyFuelFilter - fuelType:', fuelType, 'stations count:', stations.length);
    if (!stations || stations.length === 0) {
        console.warn('No hay estaciones para filtrar');
        return [];
    }

    const filtered = stations
        .filter(station => {
            const hasPrice = Number.isFinite(station[fuelType]) && station[fuelType] > 0;
            return hasPrice;
        });

    console.log('applyFuelFilter - resultado:', filtered.length);
    return filtered;
}

function updateDistanceForStations(referenceLocation) {
    const ref = referenceLocation || userLocation || cityCenter;
    const hasReference = ref && Number.isFinite(ref.lat) && Number.isFinite(ref.lng) &&
        Math.abs(ref.lat) <= 90 && Math.abs(ref.lng) <= 180;

    currentStations = currentStations.map(station => {
        if (hasReference && hasStationCoordinates(station)) {
            return {
                ...station,
                distance: calculateDistance(ref.lat, ref.lng, station.latitude, station.longitude)
            };
        }
        return { ...station, distance: null };
    });
}

function renderPage() {
    totalPages = Math.max(1, Math.ceil(currentStations.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;

    const start = (currentPage - 1) * pageSize;
    const end = start + pageSize;
    displayedStations = currentStations.slice(start, end);

    console.log('renderPage(): totalPages:', totalPages, 'currentPage:', currentPage);
    
    // Mostrar/ocultar mapa
    const mapElement = document.getElementById('map');
    if (currentStations.length > 0) {
        mapElement.classList.remove('hidden');
        
        // Inicializar mapa si no existe
        if (!map) {
            console.log('Inicializando mapa por primera vez...');
            if (typeof L !== 'undefined') {
                initMap();
            } else {
                console.warn('Leaflet no disponible aún, esperando...');
                // Intentar múltiples veces con intervalos crecientes
                let attempts = 0;
                const maxAttempts = 10;
                const checkLeaflet = () => {
                    attempts++;
                    if (typeof L !== 'undefined') {
                        console.log('Leaflet cargado después de', attempts, 'intentos');
                        initMap();
                    } else if (attempts < maxAttempts) {
                        setTimeout(checkLeaflet, attempts * 200); // Espera creciente: 200ms, 400ms, 600ms...
                    } else {
                        console.error('Leaflet library no se pudo cargar después de', maxAttempts, 'intentos');
                        showError('Error: No se pudo cargar la biblioteca de mapas. Verifica tu conexión a internet.');
                    }
                };
                setTimeout(checkLeaflet, 200);
            }
        } else {
            // Recalcular tamaño si ya existe
            setTimeout(() => map.invalidateSize(), 100);
        }
    } else {
        mapElement.classList.add('hidden');
    }
    
    // Mostrar/ocultar paginación según total de resultados
    const paginationElement = document.getElementById('pagination');
    if (totalPages > 1) {
        paginationElement.classList.remove('hidden');
        console.log('Mostrando controles de paginación');
    } else {
        paginationElement.classList.add('hidden');
        console.log('Ocultando controles de paginación (solo 1 página)');
    }

    pageInfo.textContent = `Página ${currentPage} de ${totalPages}`;
    prevPageBtn.disabled = currentPage <= 1;
    nextPageBtn.disabled = currentPage >= totalPages;
    console.log('Botones: prev.disabled =', prevPageBtn.disabled, ', next.disabled =', nextPageBtn.disabled);

    renderMapMarkers(displayedStations);
    displayStations(displayedStations);
}

// Sólo para texto dentro de HTML; no utilizar para URLs, scripts ni estilos.
function escapeHtmlText(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function renderMapMarkers(stations) {
    if (!markersLayer || !map) return;

    markersLayer.clearLayers();

    stations.forEach(station => {
        if (!hasStationCoordinates(station)) return;

        const marker = L.marker([station.latitude, station.longitude]);
        const isFavorite = isFavoriteStation(station.id);
        // URL de dominio fijo y coordenadas numéricas validadas; codificar separadores HTML.
        const navigationUrl = getNavigationUrl(station)?.replace(/&/g, '&amp;');
        marker.bindPopup(`
            <strong>${escapeHtmlText(station.name)}</strong><br>
            ${escapeHtmlText(station.address)}<br>
            ${savedPricesNotice ? `<strong>${escapeHtmlText(savedPricesNotice)}</strong><br>` : ''}
            ${formatStationDistance(station.distance)}<br>
            ${FUEL_LABELS.gasolina95}: ${station.gasolina95 > 0 ? `${station.gasolina95.toFixed(3)}€` : 'N/D'}<br>
            ${FUEL_LABELS.gasolina98}: ${station.gasolina98 > 0 ? `${station.gasolina98.toFixed(3)}€` : 'N/D'}<br>
            ${FUEL_LABELS.gasoleo}: ${station.gasoleo > 0 ? `${station.gasoleo.toFixed(3)}€` : 'N/D'}<br>
            Favorito: ${isFavorite ? 'Sí' : 'No'}
            <div class="station-actions">
                ${navigationUrl
                    ? `<a class="navigate-btn" href="${navigationUrl}" target="_blank" rel="noopener noreferrer"
                        aria-label="Navegar con Google Maps (se abre fuera de esta página)">🧭 Navegar</a>`
                    : '<button class="navigate-btn" type="button" disabled title="No hay coordenadas válidas para navegar">🧭 Navegar</button>'}
            </div>
        `);
        marker.addTo(markersLayer);
    });
}


function calculateDistance(lat1, lon1, lat2, lon2) {
    const toRadian = angle => (Math.PI / 180) * angle;
    const R = 6371;
    const dLat = toRadian(lat2 - lat1);
    const dLon = toRadian(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRadian(lat1)) * Math.cos(toRadian(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(2));
}

/**
 * Mostrar estaciones de gasolina en la interfaz
 */
function displayStations(stations) {
    stationList.hidden = stations.length === 0;
    resultsContainer.innerHTML = '';

    const selectedFuel = fuelSelect.value;

    // Crear contenedor de lista
    const listContainer = document.createElement('div');
    listContainer.className = 'stations-list';

    stations.forEach(station => {
        const fuelPrice = station[selectedFuel] && station[selectedFuel] > 0 ? `${station[selectedFuel].toFixed(3)}€` : 'N/D';
        const distanceText = formatStationDistance(station.distance);

        const isFavorite = isFavoriteStation(station.id);

        // Crear elemento de lista compacto
        const listItem = document.createElement('div');
        listItem.className = 'station-list-item';
        listItem.innerHTML = `
            <div class="station-list-header">
                <div class="station-list-name"></div>
                <div class="station-list-price">${fuelPrice}</div>
                ${createFavoriteButtonHtml(station.id, isFavorite)}
            </div>
            <div class="station-list-details">
                <span class="station-list-address"></span>
                <span class="station-list-distance">${distanceText}</span>
            </div>
        `;

        // Los textos externos se insertan como texto, nunca como marcado HTML.
        listItem.querySelector('.station-list-name').textContent = `⛽ ${station.name ?? ''}`;
        listItem.querySelector('.station-list-address').textContent = `📍 ${station.address ?? ''}`;

        // Event listener para mostrar detalles
        listItem.addEventListener('click', (e) => {
            // No mostrar detalles si se hizo click en el botón de favorito
            if (e.target.classList.contains('favorite-btn')) return;
            showStationDetail(station, selectedFuel);
        });

        // Event listener para favorito
        const favoriteButton = listItem.querySelector('.favorite-btn');
        if (favoriteButton) {
            favoriteButton.addEventListener('click', (e) => {
                e.stopPropagation(); // Evitar que se abra el detalle
                if (!toggleFavoriteStation(station.id)) return;
                renderPage(); // Recargar la lista
            });
        }

        // Cambiar cursor para indicar que es clickeable
        listItem.style.cursor = 'pointer';
        listItem.title = 'Click para ver detalles';

        listContainer.appendChild(listItem);
    });

    resultsContainer.appendChild(listContainer);

    if (stationList.hidden) return;
    // Con la lista plegada, la paginación sigue controlando el mapa.
    const scrollTarget = stationList.open ? (savedPricesNotice ? filterBanner : stationList) : mapContainer;
    scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function formatStationDistance(distance) {
    return Number.isFinite(distance) && distance >= 0 ? `${distance.toFixed(2)} km` : 'Distancia no disponible';
}

function hasStationCoordinates(station) {
    const { latitude, longitude } = station;
    return Number.isFinite(latitude) && Number.isFinite(longitude) &&
        Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
        (latitude !== 0 || longitude !== 0);
}

function getNavigationUrl(station) {
    if (!hasStationCoordinates(station)) return null;
    const { latitude, longitude } = station;
    const destination = encodeURIComponent(`${latitude},${longitude}`);
    return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving&dir_action=navigate`;
}

// Función para mostrar detalles completos de una gasolinera
function showStationDetail(station, selectedFuel) {
    // Crear modal/overlay para los detalles
    const overlay = document.createElement('div');
    overlay.className = 'station-detail-overlay';
    overlay.innerHTML = `
        <div class="station-detail-modal">
            <div class="station-detail-header">
                <h3>Detalles de la Gasolinera</h3>
                <button class="close-detail-btn" aria-label="Cerrar">&times;</button>
            </div>
            <div class="station-detail-content">
                <div class="station-card station-card-detail">
                    <div class="station-favorite">
                        ${createFavoriteButtonHtml(station.id, isFavoriteStation(station.id))}
                    </div>
                    <div class="station-name"></div>
                    ${savedPricesNotice ? '<p class="stale-prices"></p>' : ''}
                    <div class="station-address"></div>
                    <div class="station-address" style="font-size: 0.85rem; color: #999;">
                        Distancia: ${formatStationDistance(station.distance)}
                    </div>
                    <div class="price-group">
                        <span class="price-label">Precio ${FUEL_LABELS[selectedFuel]}</span>
                        <span class="price-value">${station[selectedFuel] && station[selectedFuel] > 0 ? `${station[selectedFuel].toFixed(3)}€` : 'N/D'}</span>
                    </div>
                    <div class="price-group">
                        <span class="price-label">${FUEL_LABELS.gasolina95}</span>
                        <span class="price-value">${station.gasolina95 > 0 ? station.gasolina95.toFixed(3) + '€' : 'N/D'}</span>
                    </div>
                    <div class="price-group">
                        <span class="price-label">${FUEL_LABELS.gasolina98}</span>
                        <span class="price-value">${station.gasolina98 > 0 ? station.gasolina98.toFixed(3) + '€' : 'N/D'}</span>
                    </div>
                    <div class="price-group">
                        <span class="price-label">${FUEL_LABELS.gasoleo}</span>
                        <span class="price-value">${station.gasoleo > 0 ? station.gasoleo.toFixed(3) + '€' : 'N/D'}</span>
                    </div>
                    <div class="station-actions">
                        <button class="center-map-btn" ${station.latitude && station.longitude ? '' : 'disabled'}>
                            📍 Centrar en mapa
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;

    overlay.querySelector('.station-name').textContent = `⛽ ${station.name ?? ''}`;
    if (savedPricesNotice) overlay.querySelector('.stale-prices').textContent = savedPricesNotice;
    overlay.querySelector('.station-address').textContent = `📍 ${station.address ?? ''}`;

    const navigationUrl = getNavigationUrl(station);
    const navigateControl = document.createElement(navigationUrl ? 'a' : 'button');
    navigateControl.className = 'navigate-btn';
    navigateControl.textContent = '🧭 Navegar';
    if (navigationUrl) {
        navigateControl.href = navigationUrl;
        navigateControl.target = '_blank';
        navigateControl.rel = 'noopener noreferrer';
        navigateControl.setAttribute('aria-label', 'Navegar con Google Maps (se abre fuera de esta página)');
    } else {
        navigateControl.type = 'button';
        navigateControl.disabled = true;
        navigateControl.title = 'No hay coordenadas válidas para navegar';
    }
    overlay.querySelector('.station-actions').appendChild(navigateControl);

    // Event listeners
    const closeBtn = overlay.querySelector('.close-detail-btn');
    const favoriteBtn = overlay.querySelector('.favorite-btn');
    const centerMapBtn = overlay.querySelector('.center-map-btn');

    // Cerrar modal
    closeBtn.addEventListener('click', () => {
        document.body.removeChild(overlay);
    });

    // Click fuera del modal para cerrar
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            document.body.removeChild(overlay);
        }
    });

    // Toggle favorito
    favoriteBtn.addEventListener('click', () => {
        if (!toggleFavoriteStation(station.id)) return;
        const isFav = isFavoriteStation(station.id);
        favoriteBtn.textContent = isFav ? '★' : '☆';
        favoriteBtn.classList.toggle('favorito', isFav);
        favoriteBtn.setAttribute('aria-pressed', String(isFav));
        favoriteBtn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Añadir a favoritos');
        renderPage(); // Actualizar la lista
    });

    // Centrar mapa
    centerMapBtn.addEventListener('click', () => {
        if (station.latitude && station.longitude && map) {
            console.log('Centrando mapa en:', station.name, [station.latitude, station.longitude]);
            map.setView([station.latitude, station.longitude], 16);
            
            // Abrir popup correspondiente
            if (markersLayer) {
                markersLayer.eachLayer((layer) => {
                    if (layer instanceof L.Marker) {
                        const markerLatLng = layer.getLatLng();
                        if (Math.abs(markerLatLng.lat - station.latitude) < 0.001 && 
                            Math.abs(markerLatLng.lng - station.longitude) < 0.001) {
                            layer.openPopup();
                        }
                    }
                });
            }
        }
        document.body.removeChild(overlay); // Cerrar modal después de centrar
    });

    // Agregar al body
    document.body.appendChild(overlay);
}

function getStationId(apiId) {
    const value = typeof apiId === 'string' || typeof apiId === 'number' ? String(apiId).trim() : '';
    return /^\d+$/.test(value) ? `eess:${value}` : null;
}

function isValidStationId(id) {
    return typeof id === 'string' && /^eess:\d+$/.test(id);
}

function createFavoriteButtonHtml(id, isFavorite) {
    const available = isValidStationId(id);
    const label = available
        ? (isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos')
        : 'Favoritos no disponibles: estación sin identificador real';
    return `<button class="favorite-btn ${isFavorite ? 'favorito' : ''}" type="button"
        aria-label="${label}" aria-pressed="${isFavorite}" title="${label}" ${available ? '' : 'disabled'}>
        ${isFavorite ? '★' : '☆'}
    </button>`;
}

function readFavoriteStations() {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const favorites = JSON.parse(raw);
    if (!Array.isArray(favorites) || !favorites.every(isValidStationId)) {
        throw new Error('Formato de favoritos no válido');
    }
    return [...new Set(favorites)];
}

function getFavoriteStations() {
    try {
        return readFavoriteStations();
    } catch (error) {
        console.warn('Error leyendo favoritos', error);
        showError('No se pudieron leer los favoritos guardados. Los datos se han conservado.');
        return [];
    }
}

function isFavoriteStation(id) {
    if (!isValidStationId(id)) return false;
    const favorites = getFavoriteStations();
    return favorites.includes(id);
}

function toggleFavoriteStation(id) {
    if (!isValidStationId(id)) return false;

    try {
        // La lectura estricta evita sobrescribir datos dañados con una lista vacía.
        const favorites = readFavoriteStations();
        const index = favorites.indexOf(id);

        if (index === -1) {
            favorites.push(id);
        } else {
            favorites.splice(index, 1);
        }

        localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
        return true;
    } catch (error) {
        console.warn('Error guardando favoritos', error);
        showError('No se pudo guardar el cambio en favoritos. Revisa el almacenamiento del navegador.');
        return false;
    }
}

function showLegacyFavoritesNotice() {
    const notice = document.getElementById('favorites-notice');
    if (!notice) return;
    try {
        const raw = localStorage.getItem(LEGACY_FAVORITES_KEY);
        if (!raw) return;
        let legacy;
        try {
            legacy = JSON.parse(raw);
        } catch {
            legacy = null;
        }
        if (Array.isArray(legacy) && legacy.length === 0) return;
        notice.textContent = 'Hemos corregido los favoritos. Los anteriores no permiten identificar con seguridad cada gasolinera: vuelve a marcar tus favoritas. Los datos anteriores se conservan.';
        notice.classList.remove('hidden');
    } catch (error) {
        console.warn('No se pudieron comprobar los favoritos anteriores', error);
    }
}

function setLocationStatus(text, status) {
    locationStatus.textContent = text;
    locationStatus.className = 'location-status';
    if (status === 'activado') {
        locationStatus.classList.add('activado');
    } else if (status === 'error') {
        locationStatus.classList.add('error');
    }
}

/**
 * Mostrar/ocultar spinner de carga
 */
function showLoading(show) {
    if (show) {
        loadingSpinner.classList.remove('hidden');
    } else {
        loadingSpinner.classList.add('hidden');
    }
}

/**
 * Mostrar mensaje de error
 */
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.remove('hidden');
}

/**
 * Limpiar mensaje de error
 */
function clearError() {
    errorMessage.classList.add('hidden');
    errorMessage.textContent = '';
}

function setFilterBanner(mode, detail) {
    if (!filterBanner) return;
    if (!mode && !detail) {
        filterBanner.classList.add('hidden');
        filterBanner.textContent = '';
        return;
    }

    filterBanner.textContent = [mode, detail].filter(Boolean).join(' — ');
    filterBanner.classList.remove('hidden');
}

// Log de inicialización
showLegacyFavoritesNotice();
console.log('Aplicación de Gasolineras cargada y lista');
