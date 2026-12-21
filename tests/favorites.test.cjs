const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const favoritesKey = 'gasolineras-favoritas-v2';
const legacyKey = 'gasolineras-favoritas';
const rows = [
    { IDEESS: '101', Municipio: 'Alfa', Provincia: 'Region', Rótulo: 'Estación A',
        Latitud: '40', 'Longitud (WGS84)': '-3', 'Precio Gasolina 95 E5': '1,6' },
    { IDEESS: '202', Municipio: 'Beta', Provincia: 'Region', Rótulo: 'Estación B',
        Latitud: '41', 'Longitud (WGS84)': '-4', 'Precio Gasolina 95 E5': '1,4' },
];

// Dobles de DOM, almacenamiento y red: nunca usa datos ni servicios del usuario.
function setup(initialStorage = [], options = {}) {
    const storage = new Map(initialStorage);
    const nodes = new Map();
    const popups = [];
    const requests = [];
    let fetches = 0;
    let renders = 0;
    function element() {
        const classes = new Set();
        let html = '';
        return {
            listeners: {}, children: [], selectors: new Map(), attributes: {},
            get innerHTML() { return html; },
            set innerHTML(value) { html = value; this.children = []; },
            textContent: '', style: {}, value: 'gasolina95',
            options: [{ text: 'Gasolina 95 (E5)' }, { text: 'Gasolina 98 (E5)' }, { text: 'Gasóleo A' }],
            selectedIndex: 0,
            classList: {
                add(name) { classes.add(name); }, remove(name) { classes.delete(name); },
                contains(name) { return classes.has(name); },
                toggle(name, force = !classes.has(name)) {
                    if (force) classes.add(name); else classes.delete(name);
                },
            },
            addEventListener(type, fn) { this.listeners[type] = fn; },
            appendChild(child) { this.children.push(child); },
            removeChild(child) { this.children.splice(this.children.indexOf(child), 1); },
            scrollIntoView() { this.scrolls = (this.scrolls || 0) + 1; },
            setAttribute(name, value) { this.attributes[name] = value; },
            querySelector(selector) {
                if (!this.selectors.has(selector)) this.selectors.set(selector, element());
                return this.selectors.get(selector);
            },
        };
    }
    function getNode(id) {
        if (!nodes.has(id)) nodes.set(id, element());
        return nodes.get(id);
    }
    const sortControls = ['relevance', 'price-asc', 'price-desc'].map(sort => {
        const button = element();
        button.dataset = { sort };
        if (sort === 'relevance') button.classList.add('active');
        return button;
    });
    const document = {
        getElementById: getNode,
        querySelectorAll: selector => selector === '.sort-btn' ? sortControls : [],
        querySelector: () => sortControls.find(button => button.classList.contains('active')) || null,
        createElement: element, body: element(),
    };
    const context = vm.createContext({
        document, console: { log() {}, warn() {}, error() {} },
        navigator: {},
        AbortSignal, setTimeout: options.setTimeout || (fn => fn()),
        localStorage: {
            getItem(key) {
                if (options.readError) throw new Error('Storage unavailable');
                return storage.get(key) ?? null;
            },
            setItem(key, value) {
                if (options.writeError) throw new Error('Storage full');
                storage.set(key, value);
            },
        },
        fetch: async url => {
            fetches++;
            requests.push(url);
            if (url.includes('/reverse?')) {
                if (options.reverseError) throw new Error('Reverse unavailable');
                return { ok: !options.reverseHttpError, status: options.reverseHttpError || 200,
                    json: async () => options.reverseResponse };
            }
            if (url.includes('/EstacionesTerrestresHist/') && options.history) {
                return { ok: true, json: async () => options.history };
            }
            if (options.networkError) throw new Error('Offline');
            return { ok: !options.httpError, status: options.httpError || 200,
                json: async () => {
                    if (options.jsonError) throw new SyntaxError('Invalid JSON');
                    return 'responseData' in options ? options.responseData : { ListaEESSPrecio: options.rows || rows };
                } };
        },
        L: {
            marker: () => ({ bindPopup(html) { popups.push(html); return this; }, addTo() {} }),
            latLng() {},
        },
    });
    vm.runInContext(source, context);
    if (options.realRender) {
        context.geocodeCity = async () => ({ lat: 40, lng: -3 });
        context.testMarkers = { clearLayers() { popups.length = 0; } };
        vm.runInContext('map = {setView(){}, invalidateSize(){}}; markersLayer = testMarkers;', context);
    } else {
        context.renderPage = () => { renders++; };
    }
    return { context, storage, getNode, document, popups, requests, sortControls,
        fetches: () => fetches, renders: () => renders,
        run: code => vm.runInContext(code, context) };
}

test('favoritos conservan la estación entre búsquedas, caché y recargas', async () => {
    const app = setup();
    const alfa = (await app.context.fetchGasStations('alfa')).stations[0];
    const beta = (await app.context.fetchGasStations('beta')).stations[0];
    assert.equal(alfa.id, 'eess:101');
    assert.equal(beta.id, 'eess:202');
    assert.equal(app.context.toggleFavoriteStation(alfa.id), true);
    assert.equal(app.context.isFavoriteStation(beta.id), false);
    const region = (await app.context.fetchGasStations('region')).stations;
    assert.equal(app.context.isFavoriteStation(region.find(s => s.id === alfa.id).id), true);
    const fetches = app.fetches();
    const cached = (await app.context.fetchGasStations('alfa')).stations[0];
    assert.equal(app.fetches(), fetches);
    assert.equal(cached.id, alfa.id);
    const reloaded = setup([...app.storage]);
    assert.equal(reloaded.context.isFavoriteStation(alfa.id), true);
    assert.equal(reloaded.context.toggleFavoriteStation(alfa.id), true);
    assert.equal(reloaded.context.isFavoriteStation(alfa.id), false);
});

test('consulta la dirección oficial operativa y distingue datos reales de un error HTTP', async () => {
    const app = setup();
    const result = await app.context.fetchGasStations('alfa');
    assert.equal(app.requests[0], 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/');
    assert.equal(result.stations[0].id, 'eess:101');

    const unavailable = setup([], { httpError: 503 });
    await assert.rejects(unavailable.context.fetchGasStations('alfa'), /precios oficiales/);
    assert.equal(unavailable.storage.has('gasolineras-ciudad-v3-alfa'), false);
});

test('filtrar y ordenar no renumera estaciones y relevancia restaura el orden', async () => {
    const app = setup();
    const stations = (await app.context.fetchGasStations('region')).stations;
    const filtered = app.context.applyFuelFilter([
        { id: 'eess:999', gasolina95: 0 }, ...stations,
    ], 'gasolina95');
    assert.equal(filtered[0].id, 'eess:101');
    app.context.fixture = filtered;
    app.run('currentStations = fixture');
    app.context.toggleFavoriteStation('eess:101');
    app.context.sortAndDisplay('price-asc');
    assert.equal(app.run('currentStations[0].id'), 'eess:202');
    app.context.sortAndDisplay('relevance');
    assert.equal(app.run('currentStations[0].id'), 'eess:101');
    assert.equal(app.context.isFavoriteStation('eess:101'), true);
});

test('favoritos y cachés antiguos se conservan sin atribuirlos a estaciones reales', async () => {
    const oldCacheKey = 'gasolineras-ciudad-alfa';
    const oldCache = JSON.stringify({ timestamp: Date.now(), data: [{ id: 1 }] });
    const app = setup([[legacyKey, '[1,2]'], [oldCacheKey, oldCache]]);
    const station = (await app.context.fetchGasStations('alfa')).stations[0];
    assert.equal(app.fetches(), 1);
    assert.equal(app.context.isFavoriteStation(station.id), false);
    assert.match(app.getNode('favorites-notice').textContent, /vuelve a marcar/);
    app.context.toggleFavoriteStation(station.id);
    assert.equal(app.storage.get(legacyKey), '[1,2]');
    assert.equal(app.storage.get(oldCacheKey), oldCache);
});

test('estaciones sin IDEESS no se pueden guardar como favoritos', async () => {
    const app = setup();
    assert.equal(app.context.toggleFavoriteStation(null), false);
    assert.match(app.context.createFavoriteButtonHtml(null, false), /disabled/);
    for (const invalid of [undefined, null, {}, '123" onclick="bad', '']) {
        assert.equal(app.context.getStationId(invalid), null);
    }
    const missing = setup([], { rows: [{ ...rows[0], IDEESS: undefined }] });
    assert.equal((await missing.context.fetchGasStations('alfa')).stations[0].id, null);
    assert.equal(app.storage.has(favoritesKey), false);
});

test('favoritos dañados o con formato incorrecto no se sobrescriben', () => {
    for (const raw of ['{broken', '{}', '[1]', '["eess:101",null]']) {
        const app = setup([[favoritesKey, raw]]);
        assert.equal(app.context.isFavoriteStation('eess:101'), false);
        assert.equal(app.context.toggleFavoriteStation('eess:101'), false);
        assert.equal(app.storage.get(favoritesKey), raw);
        assert.match(app.getNode('error-message').textContent, /No se pudo guardar/);
    }
});

test('errores de lectura o escritura no simulan un guardado correcto', () => {
    for (const options of [{ readError: true }, { writeError: true }]) {
        const app = setup([[favoritesKey, '["eess:101"]']], options);
        assert.equal(app.context.toggleFavoriteStation('eess:202'), false);
        assert.equal(app.storage.get(favoritesKey), '["eess:101"]');
    }
});

test('lista, detalle y mapa usan el mismo favorito y actualizan las etiquetas', async () => {
    const app = setup();
    const station = (await app.context.fetchGasStations('alfa')).stations[0];
    app.context.displayStations([station]);
    const list = app.getNode('results-container').children.at(-1);
    const button = list.children[0].querySelector('.favorite-btn');
    button.listeners.click({ stopPropagation() {} });
    assert.equal(app.context.isFavoriteStation(station.id), true);
    assert.equal(app.renders(), 1);
    app.run('markersLayer = {clearLayers(){}}; map = {};');
    app.context.renderMapMarkers([station]);
    assert.match(app.popups[0], /Favorito: Sí/);
    app.context.showStationDetail(station, 'gasolina95');
    const detail = app.document.body.children.at(-1);
    assert.match(detail.innerHTML, /aria-pressed="true"/);
    const detailButton = detail.querySelector('.favorite-btn');
    detailButton.listeners.click();
    assert.equal(app.context.isFavoriteStation(station.id), false);
    assert.equal(detailButton.attributes['aria-pressed'], 'false');
    assert.equal(detailButton.attributes['aria-label'], 'Añadir a favoritos');
    app.context.renderMapMarkers([station]);
    assert.match(app.popups.at(-1), /Favorito: No/);
});

const fuelRows = [
    ...Array.from({ length: 12 }, (_, i) => ({
        ...rows[0], IDEESS: String(300 + i), Rótulo: `Estación ${i}`,
        Latitud: '40,1', 'Precio Gasolina 95 E5': String(1.4 + i / 10),
        'Precio Gasoleo A': i < 2 ? String(1.8 - i / 10) : '',
    })),
    { ...rows[0], IDEESS: '400', Rótulo: 'Solo diésel',
        Latitud: '40,2', 'Precio Gasolina 95 E5': '', 'Precio Gasoleo A': '1,5' },
];

function changeFuel(app, value) {
    const select = app.getNode('fuel-select');
    select.value = value;
    select.selectedIndex = ['gasolina95', 'gasolina98', 'gasoleo'].indexOf(value);
    select.listeners.change();
}

test('el listado conserva su apertura y permite paginar el mapa cuando está plegado', async () => {
    const app = setup([], { rows: fuelRows, realRender: true });
    const list = app.getNode('station-list');
    const map = app.getNode('map');
    list.open = false;
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(list.hidden, false);
    assert.equal(list.open, false);
    assert.equal(map.scrolls, 1);
    assert.equal(app.getNode('pagination').classList.contains('hidden'), false);
    app.getNode('next-page').listeners.click();
    assert.equal(list.open, false);
    assert.equal(map.scrolls, 2);
    assert.equal(app.popups.length, 2);
    assert.equal(app.getNode('results-container').children.at(-1).children.length, 2);
    list.open = true;
    app.getNode('prev-page').listeners.click();
    assert.equal(list.open, true);
    assert.equal(list.scrolls, 1);
    app.sortControls[1].listeners.click();
    assert.equal(list.open, true);
    changeFuel(app, 'gasolina98');
    assert.equal(list.hidden, true);
    changeFuel(app, 'gasoleo');
    assert.equal(list.hidden, false);
    assert.equal(list.open, true);
    assert.equal(app.fetches(), 1);
});

test('cambiar combustible recupera estaciones, reinicia página y sincroniza lista, mapa y contador', async () => {
    const app = setup([], { rows: fuelRows, realRender: true });
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.run('currentStations.length'), 12);
    app.getNode('next-page').listeners.click();
    assert.equal(app.run('currentPage'), 2);
    app.context.toggleFavoriteStation('eess:300');

    changeFuel(app, 'gasoleo');
    assert.equal(app.run('currentPage'), 1);
    assert.equal(app.run('currentStations.length'), 3);
    assert.equal(app.run('displayedStations[2].id'), 'eess:400');
    assert.ok(app.run('displayedStations.every(station => station.distance > 0)'));
    assert.equal(app.getNode('results-container').children.at(-1).children.length, 3);
    assert.equal(app.popups.length, 3);
    assert.match(app.popups[2], /Solo diésel/);
    assert.match(app.popups[0], /Favorito: Sí/);
    assert.match(app.getNode('filter-banner').textContent, /3 de 13 estaciones con Gasóleo A/);
    assert.equal(app.getNode('pagination').classList.contains('hidden'), true);

    changeFuel(app, 'gasolina98');
    assert.equal(app.run('currentStations.length'), 0);
    assert.equal(app.run('displayedStations.length'), 0);
    assert.equal(app.popups.length, 0);
    assert.equal(app.getNode('results-container').children.at(-1).children.length, 0);
    assert.equal(app.getNode('map').classList.contains('hidden'), true);
    assert.match(app.getNode('error-message').textContent, /Gasolina 98 \(E5\) en alfa/);

    changeFuel(app, 'gasolina95');
    assert.equal(app.run('currentStations.length'), 12);
    assert.equal(app.popups.length, 10);
    assert.equal(app.getNode('error-message').textContent, '');
    assert.equal(app.getNode('map').classList.contains('hidden'), false);
    assert.equal(app.getNode('pagination').classList.contains('hidden'), false);
    assert.equal(app.context.isFavoriteStation('eess:300'), true);
    assert.equal(app.fetches(), 1);
});

test('orden por precio usa el combustible elegido y se mantiene al cambiar y buscar', async () => {
    const app = setup([], { rows: fuelRows, realRender: true });
    const active = { dataset: { sort: 'price-asc' } };
    app.document.querySelector = () => active;
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.run('currentStations[0].id'), 'eess:300');
    changeFuel(app, 'gasoleo');
    assert.equal(app.run('currentStations[0].id'), 'eess:400');
    assert.match(app.getNode('results-container').children.at(-1).children[0].innerHTML, /1\.500€/);
    active.dataset.sort = 'price-desc';
    app.context.sortAndDisplay('price-desc');
    assert.equal(app.run('currentStations[0].id'), 'eess:300');
    changeFuel(app, 'gasolina95');
    assert.equal(app.run('currentStations[0].id'), 'eess:311');
    await app.context.handleSearch();
    assert.equal(app.run('currentStations[0].id'), 'eess:311');
    assert.equal(app.fetches(), 1); // La segunda búsqueda usa caché.
});

test('una búsqueda sin el combustible inicial se recupera y otra ciudad vacía no reutiliza resultados', async () => {
    const app = setup([], { rows: fuelRows, realRender: true });
    changeFuel(app, 'gasolina98');
    assert.equal(app.fetches(), 0);
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.run('currentStations.length'), 0);
    changeFuel(app, 'gasoleo');
    assert.equal(app.run('currentStations.length'), 3);
    app.getNode('city-input').value = 'inexistente';
    await app.context.handleSearch();
    changeFuel(app, 'gasolina95');
    assert.equal(app.run('currentStations.length'), 0);
    assert.equal(app.popups.length, 0);
    assert.match(app.getNode('error-message').textContent, /en inexistente/);
    assert.equal(app.fetches(), 2);
});

test('el filtro descarta precios ausentes, no numéricos, infinitos y no positivos', () => {
    const app = setup();
    const stations = [undefined, null, '', '1.5', NaN, Infinity, -1, 0, 1.5]
        .map((gasoleo, index) => ({ id: `eess:${index}`, gasoleo }));
    const filtered = app.context.applyFuelFilter(stations, 'gasoleo');
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'eess:8');
});

test('cada precio procede de su variante exacta sin sustituciones por E10, E25, premium o B', async () => {
    const alternatives = {
        'Precio Gasolina 95 E10': '9,101', 'Precio Gasolina 95 E25': '9,102',
        'Precio Gasolina 95 E5 Premium': '9,103',
        'Precio Gasolina 98 E10': '9,104', 'Precio Gasoleo B': '9,105',
        'Precio Gasoleo Premium': '9,106',
    };
    const app = setup([], { rows: [
        { ...rows[0], ...alternatives, 'Precio Gasolina 95 E5': '1,501',
            'Precio Gasolina 98 E5': '1.702', 'Precio Gasoleo A': 1.403 },
        ...[undefined, '', '0', '-1', '1,5 basura'].map((value, i) => ({
            ...rows[0], ...alternatives, IDEESS: String(500 + i),
            'Precio Gasolina 95 E5': value, 'Precio Gasolina 98 E5': value, 'Precio Gasoleo A': value,
        })),
    ] });
    const result = await app.context.fetchGasStations('alfa');
    for (const [fuel, expected] of [['gasolina95', 1.501], ['gasolina98', 1.702], ['gasoleo', 1.403]]) {
        assert.equal(result.stations[0][fuel], expected);
        assert.ok(result.stations.slice(1).every(station => station[fuel] === null));
        assert.equal(app.context.applyFuelFilter(result.stations, fuel).length, 1);
    }
});

test('precios inválidos son no disponibles y los decimales completos se interpretan correctamente', () => {
    const app = setup();
    for (const invalid of [undefined, null, '', ' ', 0, '0,000', -1, '-1', NaN, Infinity,
        'Infinity', '1,5 EUR', '1.5.6', '1,2,3', '0x10', '1e3', true, {}, []]) {
        assert.equal(app.context.parseFuelPrice(invalid), null);
    }
    for (const valid of ['1,549', '1.549', ' 1,549 ', 1.549]) {
        assert.equal(app.context.parseFuelPrice(valid), 1.549);
    }
});

test('ignora caché con precios mezclados, conserva favoritos y muestra etiquetas exactas y N/D', async () => {
    const oldKey = 'gasolineras-ciudad-v2-alfa';
    const oldCache = JSON.stringify({ timestamp: Date.now(), data: [
        { id: 'eess:101', gasolina95: 9.101, gasolina98: 9.104, gasoleo: 9.105 },
    ] });
    const app = setup([[oldKey, oldCache], [favoritesKey, '["eess:101"]']], {
        realRender: true,
        rows: [{ ...rows[0], 'Precio Gasolina 98 E10': '9,104', 'Precio Gasoleo B': '9,105' }],
    });
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.fetches(), 1);
    assert.equal(app.storage.get(oldKey), oldCache);
    assert.equal(app.context.isFavoriteStation('eess:101'), true);
    assert.match(app.popups[0], /Gasolina 95 \(E5\): 1\.600€/);
    assert.match(app.popups[0], /Gasolina 98 \(E5\): N\/D/);
    assert.match(app.popups[0], /Gasóleo A: N\/D/);
    app.context.showStationDetail(app.run('currentStations[0]'), 'gasolina95');
    const detail = app.document.body.children.at(-1).innerHTML;
    assert.match(detail, /Precio Gasolina 95 \(E5\)/);
    assert.match(detail, /Gasolina 98 \(E5\)<\/span>\s*<span class="price-value">N\/D/);
    assert.match(detail, /Gasóleo A<\/span>\s*<span class="price-value">N\/D/);
    assert.doesNotMatch(detail, /9\.104|9\.105|0\.000€/);
    const cached = await app.context.fetchGasStations('alfa');
    assert.equal(app.fetches(), 1);
    assert.equal(cached.stations[0].gasoleo, null);
    assert.ok(app.storage.has('gasolineras-ciudad-v3-alfa'));
});

test('errores de red, HTTP, JSON y estructura muestran aviso sin resultados ficticios', async () => {
    for (const failure of [
        { networkError: true }, { httpError: 503 }, { jsonError: true },
        { responseData: null }, { responseData: {} },
        { responseData: { ListaEESSPrecio: {} } },
        { responseData: { ListaEESSPrecio: [null] } },
        { responseData: { ResultadoConsulta: 'ERROR', ListaEESSPrecio: rows } },
    ]) {
        const app = setup([[favoritesKey, '["eess:101"]']], { realRender: true, ...failure });
        app.getNode('city-input').value = 'alfa';
        await app.context.handleSearch();
        assert.match(app.getNode('error-message').textContent, /precios oficiales.*Buscar/);
        assert.equal(app.getNode('error-message').classList.contains('hidden'), false);
        assert.equal(app.getNode('loading-spinner').classList.contains('hidden'), true);
        assert.equal(app.run('currentStations.length'), 0);
        assert.equal(app.run('displayedStations.length'), 0);
        assert.equal(app.popups.length, 0);
        assert.equal(app.getNode('results-container').children.at(-1).children.length, 0);
        assert.equal(app.getNode('station-list').hidden, true);
        for (const id of ['map', 'pagination', 'sort-options', 'filter-banner']) {
            assert.equal(app.getNode(id).classList.contains('hidden'), true);
        }
        assert.equal(app.storage.has('gasolineras-ciudad-v3-alfa'), false);
        assert.equal(app.storage.get(favoritesKey), '["eess:101"]');
        changeFuel(app, 'gasoleo');
        assert.match(app.getNode('error-message').textContent, /precios oficiales/);
    }
});

test('un fallo tras una búsqueda limpia los resultados y Buscar permite reintentar', async () => {
    const options = { realRender: true };
    const app = setup([], options);
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.popups.length, 1);
    const previousCache = app.storage.get('gasolineras-ciudad-v3-alfa');
    app.getNode('city-input').value = 'beta';
    options.networkError = true;
    await app.context.handleSearch();
    assert.equal(app.run('currentStations.length'), 0);
    assert.equal(app.popups.length, 0);
    assert.equal(app.storage.get('gasolineras-ciudad-v3-alfa'), previousCache);
    options.networkError = false;
    await app.getNode('search-btn').listeners.click();
    assert.equal(app.run('currentStations[0].id'), 'eess:202');
    assert.equal(app.popups.length, 1);
    assert.equal(app.getNode('error-message').textContent, '');
});

test('si los listados actuales y el histórico están vacíos se avisa del fallo del servicio', async () => {
    const app = setup([], { realRender: true, responseData: { ResultadoConsulta: 'OK', ListaEESSPrecio: [] } });
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.fetches(), 3);
    assert.equal(app.requests[0], app.requests[1]);
    assert.match(app.requests[2], /\/EstacionesTerrestresHist\//);
    assert.match(app.getNode('error-message').textContent, /listado nacional vacío.*Buscar/);
    assert.equal(app.getNode('filter-banner').textContent, '');
    assert.equal(app.storage.size, 0);
    assert.equal(app.popups.length, 0);
});

test('una ciudad sin coincidencias en un listado nacional válido no provoca reintentos', async () => {
    const app = setup([], { realRender: true, rows: [rows[1]] });
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.getNode('error-message').textContent, 'No se encontraron gasolineras en alfa');
    assert.equal(app.run('currentStations.length'), 0);
    assert.equal(app.fetches(), 1);
});

test('un segundo intento correcto recupera los precios y sólo guarda los datos válidos', async () => {
    for (const firstFailure of [{ rows: [] }, { networkError: true }, { httpError: 503 }]) {
        const options = { ...firstFailure, realRender: true };
        options.setTimeout = (resume, delay) => {
            if (delay === 1500) {
                assert.equal(app.storage.size, 0);
                assert.match(app.getNode('loading-message').textContent, /Reintentando/);
                Object.assign(options, { rows, networkError: false, httpError: null });
            }
            resume();
        };
        const app = setup([], options);
        app.getNode('city-input').value = 'alfa';
        await app.context.handleSearch();
        assert.equal(app.fetches(), 2);
        assert.equal(app.getNode('error-message').textContent, '');
        assert.equal(app.run('currentStations[0].gasolina95'), 1.6);
        assert.ok(app.storage.has('gasolineras-ciudad-v3-alfa'));
    }
    const denied = setup([], { httpError: 403 });
    await assert.rejects(denied.context.fetchGasStations('alfa'), /precios oficiales/);
    assert.equal(denied.fetches(), 2);
    assert.match(denied.requests[1], /\/EstacionesTerrestresHist\//);
});

test('ayer se calcula según el calendario de Madrid incluso al cambiar de año y hora', () => {
    const { yesterdayInMadrid } = setup().context;
    assert.equal(yesterdayInMadrid(new Date('2026-12-31T23:10:00Z')), '31/12/2026');
    assert.equal(yesterdayInMadrid(new Date('2026-03-29T22:15:00Z')), '29/03/2026');
    assert.equal(yesterdayInMadrid(new Date('2024-02-29T23:30:00Z')), '29/02/2024');
});

test('el histórico precede a la copia caducada y muestra su fecha hasta recuperar el servicio', async () => {
    const key = 'gasolineras-ciudad-v3-alfa';
    const seed = setup();
    const { stations } = await seed.context.fetchGasStations('alfa');
    const old = JSON.stringify({ timestamp: Date.now() - 600000, data: stations });
    const options = { realRender: true, rows: [], history: {
        Fecha: '5/1/2026 0:00:00', ResultadoConsulta: 'OK',
        ListaEESSPrecio: [{ ...rows[0], 'Precio Gasolina 95 E5': '1,391', 'Precio Gasoleo A': '1,32' }, rows[1]]
    } };
    const app = setup([[key, old], [favoritesKey, '["eess:101"]']], options);
    app.context.yesterdayInMadrid = () => '05/01/2026';
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.fetches(), 3);
    assert.equal(app.requests[2], 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/05-01-2026');
    assert.equal(app.run('currentStations.length'), 1);
    assert.equal(app.run('currentStations[0].gasolina95'), 1.391);
    assert.equal(app.storage.get(key), old);
    const banner = app.getNode('filter-banner');
    assert.ok(banner.classList.contains('stale-prices'));
    assert.ok(banner.textContent.includes('05/01/2026'));
    assert.ok(app.popups[0].includes('05/01/2026'));
    assert.match(app.popups[0], /Favorito: Sí/);
    app.context.showStationDetail(app.run('currentStations[0]'), 'gasolina95');
    const detail = app.document.body.children.at(-1);
    assert.ok(detail.querySelector('.stale-prices').textContent.includes('05/01/2026'));
    detail.querySelector('.close-detail-btn').listeners.click();
    changeFuel(app, 'gasolina98');
    assert.match(app.getNode('error-message').textContent, /respaldo/);
    changeFuel(app, 'gasoleo');
    assert.equal(app.run('currentStations[0].gasoleo'), 1.32);
    assert.ok(banner.textContent.includes('05/01/2026'));
    assert.equal(app.fetches(), 3);
    options.rows = rows;
    changeFuel(app, 'gasolina95');
    await app.context.handleSearch();
    assert.equal(app.fetches(), 4);
    assert.equal(app.run('currentStations[0].gasolina95'), 1.6);
    assert.ok(!banner.classList.contains('stale-prices'));
    assert.ok(!banner.textContent.includes('05/01/2026'));
    assert.notEqual(app.storage.get(key), old);
});

test('un histórico sin fecha válida o sin precios de la ciudad deja paso a la copia local', async () => {
    const key = 'gasolineras-ciudad-v3-alfa';
    const { stations } = await setup().context.fetchGasStations('alfa');
    const old = JSON.stringify({ timestamp: Date.now() - 600000, data: stations });
    for (const history of [
        { ListaEESSPrecio: rows },
        { Fecha: '04/01/2026', ListaEESSPrecio: rows },
        { Fecha: '05/01/2026', ListaEESSPrecio: [rows[1]] },
        { Fecha: '05/01/2026', ListaEESSPrecio: [{ Municipio: 'Alfa' }] },
    ]) {
        const app = setup([[key, old]], { httpError: 503, history });
        app.context.yesterdayInMadrid = () => '05/01/2026';
        const result = await app.context.fetchGasStations('alfa');
        assert.match(result.savedPricesNotice, /precios guardados/);
        assert.equal(result.stations[0].gasolina95, 1.6);
        assert.equal(app.storage.get(key), old);
    }
});

test('los precios de respaldo mantienen la fecha, los avisos y los favoritos hasta que vuelve el servicio', async () => {
    const key = 'gasolineras-ciudad-v3-alfa';
    const seed = setup();
    await seed.context.fetchGasStations('alfa');
    const timestamp = Date.now() - 3 * 60 * 60 * 1000;
    const old = JSON.stringify({ ...JSON.parse(seed.storage.get(key)), timestamp });
    const savedAt = new Date(timestamp).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
    for (const failure of [{ rows: [] }, { httpError: 503 }, { networkError: true }, { jsonError: true }]) {
        const options = { realRender: true, ...failure };
        const app = setup([[key, old], [favoritesKey, '["eess:101"]']], options);
        app.getNode('city-input').value = 'Alfa';
        await app.context.handleSearch();
        assert.equal(app.fetches(), 3);
        assert.equal(app.getNode('error-message').textContent, '');
        assert.equal(app.run('currentStations[0].gasolina95'), 1.6);
        const banner = app.getNode('filter-banner');
        assert.ok(banner.classList.contains('stale-prices'));
        assert.ok(banner.textContent.includes(savedAt));
        assert.ok(app.popups[0].includes(savedAt));
        assert.match(app.popups[0], /Favorito: Sí/);
        app.context.showStationDetail(app.run('currentStations[0]'), 'gasolina95');
        const detail = app.document.body.children.at(-1);
        assert.ok(detail.querySelector('.stale-prices').textContent.includes(savedAt));
        detail.querySelector('.close-detail-btn').listeners.click();
        changeFuel(app, 'gasoleo');
        assert.match(app.getNode('error-message').textContent, /respaldo/);
        changeFuel(app, 'gasolina95');
        assert.ok(banner.textContent.includes(savedAt));
        assert.equal(app.storage.get(key), old);
        Object.assign(options, { networkError: false, httpError: null, jsonError: false,
            rows: [{ ...rows[0], 'Precio Gasolina 95 E5': '1,339' }] });
        await app.context.handleSearch();
        assert.equal(app.fetches(), 4);
        assert.equal(app.run('currentStations[0].gasolina95'), 1.339);
        assert.ok(!banner.classList.contains('stale-prices'));
        assert.ok(!banner.textContent.includes(savedAt));
        assert.ok(JSON.parse(app.storage.get(key)).timestamp > timestamp);
    }
});

test('una copia dañada, futura o de otra ciudad no se ofrece como respaldo', async () => {
    const seed = setup();
    await seed.context.fetchGasStations('alfa');
    const key = 'gasolineras-ciudad-v3-alfa';
    const { data } = JSON.parse(seed.storage.get(key));
    const timestamp = Date.now() - 600000;
    for (const snapshot of [
        { timestamp, data: [] },
        { timestamp, data: [{ ...data[0], gasolina95: '1.6' }] },
        { timestamp: Date.now() + 600000, data },
    ]) {
        const raw = JSON.stringify(snapshot);
        const app = setup([[key, raw]], { networkError: true });
        await assert.rejects(app.context.fetchGasStations('alfa'), /precios oficiales/);
        assert.equal(app.storage.get(key), raw);
    }
    const app = setup([[key, JSON.stringify({ timestamp, data })]], { rows: [] });
    await assert.rejects(app.context.fetchGasStations('beta'), /listado nacional vacío/);
});

test('cambiar de ciudad durante la espera cancela el reintento anterior', async () => {
    let resumeRetry;
    let markWaiting;
    const waiting = new Promise(resolve => { markWaiting = resolve; });
    const options = { realRender: true, rows: [], setTimeout(resume, delay) {
        if (delay === 1500) {
            resumeRetry = resume;
            markWaiting();
        } else resume();
    } };
    const app = setup([], options);
    app.getNode('city-input').value = 'alfa';
    const first = app.context.handleSearch();
    await waiting;
    options.rows = rows;
    app.getNode('city-input').value = 'beta';
    await app.context.handleSearch();
    resumeRetry();
    await first;
    assert.equal(app.fetches(), 2);
    assert.equal(app.run('currentStations[0].id'), 'eess:202');
    assert.equal(app.getNode('error-message').textContent, '');
    assert.equal(app.storage.has('gasolineras-ciudad-v3-alfa'), false);
});

test('caché válida se identifica y caché caducada, dañada o inaccesible permite consultar la API', async () => {
    const seed = setup();
    await seed.context.fetchGasStations('alfa');
    const cachedApp = setup([...seed.storage], { networkError: true });
    const result = await cachedApp.context.fetchGasStations('alfa');
    assert.match(result.filterMode, /caché/);
    assert.equal(result.stations[0].id, 'eess:101');
    assert.equal(cachedApp.fetches(), 0);

    for (const raw of ['{broken', 'null', JSON.stringify({ timestamp: Date.now(), data: {} }),
        JSON.stringify({ timestamp: Date.now(), data: [null] }),
        JSON.stringify({ timestamp: Date.now() - 6 * 60 * 1000, data: [{ id: 'eess:999' }] })]) {
        const app = setup([['gasolineras-ciudad-v3-alfa', raw]]);
        assert.equal((await app.context.fetchGasStations('alfa')).stations[0].id, 'eess:101');
        assert.equal(app.fetches(), 1);
    }
    const blockedStorage = setup([], { readError: true });
    assert.equal((await blockedStorage.context.fetchGasStations('alfa')).stations[0].id, 'eess:101');
    assert.equal(blockedStorage.fetches(), 1);
});

test('nombres y direcciones maliciosos de API y caché se muestran como texto en lista, detalle y mapa', async () => {
    const name = '<img src=x onerror="alert(1)"><svg onload="alert(2)">';
    const address = '</span><script>alert(3)</script><iframe src="javascript:alert(4)">';
    const apiApp = setup([], { realRender: true, rows: [
        { ...rows[0], Rótulo: name, Dirección: address },
    ] });
    apiApp.getNode('city-input').value = 'alfa';
    await apiApp.context.handleSearch();
    const cachedApp = setup([...apiApp.storage], { realRender: true, networkError: true });
    cachedApp.getNode('city-input').value = 'alfa';
    await cachedApp.context.handleSearch();
    assert.equal(cachedApp.fetches(), 0);

    for (const app of [apiApp, cachedApp]) {
        const station = app.run('currentStations[0]');
        const listItem = app.getNode('results-container').children.at(-1).children[0];
        assert.equal(listItem.querySelector('.station-list-name').textContent, `⛽ ${name}`);
        assert.equal(listItem.querySelector('.station-list-address').textContent, `📍 ${address}`);
        app.context.showStationDetail(station, 'gasolina95');
        const detail = app.document.body.children.at(-1);
        assert.equal(detail.querySelector('.station-name').textContent, `⛽ ${name}`);
        assert.equal(detail.querySelector('.station-address').textContent, `📍 ${address}`);
        for (const html of [listItem.innerHTML, detail.innerHTML, app.popups[0]]) {
            assert.doesNotMatch(html, /<(?:img|svg|script|iframe)\b/i);
        }
        assert.match(app.popups[0], /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
        assert.match(app.popups[0], /&lt;\/span&gt;&lt;script&gt;alert\(3\)&lt;\/script&gt;/);
        detail.querySelector('.favorite-btn').listeners.click();
        assert.equal(app.context.isFavoriteStation(station.id), true);
        detail.querySelector('.close-detail-btn').listeners.click();
        assert.equal(app.document.body.children.length, 0);
    }
});

test('el escape del mapa conserva caracteres especiales y entidades como texto literal', () => {
    const app = setup();
    assert.equal(app.context.escapeHtmlText('Peña & Hijos "Centro" <95> O\'Brien'),
        'Peña &amp; Hijos &quot;Centro&quot; &lt;95&gt; O&#39;Brien');
    assert.equal(app.context.escapeHtmlText('&lt;img&gt;'), '&amp;lt;img&amp;gt;');
    assert.equal(app.context.escapeHtmlText(null), '');
});

test('el texto de búsqueda y los mensajes no insertan HTML', async () => {
    const app = setup([], { realRender: true });
    const payload = '<img src=x onerror="alert(1)">';
    app.getNode('city-input').value = payload;
    await app.context.handleSearch();
    assert.equal(app.getNode('error-message').textContent, `No se encontraron gasolineras en ${payload}`);
    assert.equal(app.getNode('error-message').innerHTML, '');
    app.context.setLocationStatus(payload);
    assert.equal(app.getNode('location-status').textContent, payload);
    assert.equal(app.getNode('location-status').innerHTML, '');
    app.context.setFilterBanner(payload, payload);
    assert.equal(app.getNode('filter-banner').textContent, `${payload} — ${payload}`);
    assert.equal(app.getNode('filter-banner').innerHTML, '');
});

test('Usar mi ubicación busca automáticamente la ciudad y conserva combustible y favoritos', async () => {
    for (const field of ['city', 'town', 'village', 'municipality']) {
        const app = setup([[favoritesKey, '["eess:101"]']], {
            realRender: true,
            reverseResponse: { address: { country_code: 'es', [field]: 'Alfa', county: 'Otra provincia' } },
            rows: [{ ...rows[0], 'Precio Gasoleo A': '1,45' }, rows[1]],
        });
        changeFuel(app, 'gasoleo');
        app.getNode('city-input').value = 'beta';
        app.context.navigator.geolocation = {
            getCurrentPosition(success) { success({ coords: { latitude: 40.1, longitude: -3 } }); },
        };
        await app.getNode('use-location-btn').listeners.click();
        assert.equal(app.getNode('city-input').value, 'Alfa');
        assert.equal(app.run('searchCity'), 'Alfa');
        assert.equal(app.run('currentStations.length'), 1);
        assert.equal(app.run('currentStations[0].id'), 'eess:101');
        assert.equal(app.getNode('fuel-select').value, 'gasoleo');
        assert.ok(app.run('currentStations[0].distance') > 10);
        assert.equal(app.popups.length, 1);
        assert.match(app.popups[0], /Favorito: Sí/);
        assert.match(app.getNode('location-status').textContent, /Ubicación activa: Alfa/);
        assert.equal(app.getNode('use-location-btn').disabled, false);
        assert.equal(app.fetches(), 2); // Geocodificación inversa y API de precios.
    }
});

test('ubicación denegada, no disponible, caducada o inválida permite seguir buscando manualmente', async () => {
    for (const code of [1, 2, 3, 'invalid', 'unsupported']) {
        const app = setup([], { realRender: true });
        app.getNode('city-input').value = 'alfa';
        if (code !== 'unsupported') {
            app.context.navigator.geolocation = { getCurrentPosition(success, failure) {
                if (code === 'invalid') success({ coords: { latitude: NaN, longitude: -3 } });
                else failure({ code });
            } };
        }
        await app.getNode('use-location-btn').listeners.click();
        assert.equal(app.fetches(), 0);
        assert.equal(app.getNode('city-input').value, 'alfa');
        assert.equal(app.getNode('location-status').className, 'location-status');
        assert.ok(app.getNode('location-status').classList.contains('error'));
        assert.ok(!app.getNode('use-location-btn').disabled);
        await app.context.handleSearch();
        assert.equal(app.run('currentStations[0].id'), 'eess:101');
    }
});

test('no busca por provincia, dirección completa o país extranjero si no identifica ciudad española', async () => {
    for (const extra of [
        { reverseError: true }, { reverseHttpError: 503 },
        { reverseResponse: null },
        { reverseResponse: { address: { country_code: 'es', county: 'Alfa', state: 'Alfa', suburb: 'Alfa' }, display_name: 'Alfa' } },
        { reverseResponse: { address: { country_code: 'fr', city: 'Alfa' } } },
    ]) {
        const app = setup([], { realRender: true, ...extra });
        app.getNode('city-input').value = 'beta';
        await app.context.handleSearch();
        app.context.navigator.geolocation = {
            getCurrentPosition(success) { success({ coords: { latitude: 40, longitude: -3 } }); },
        };
        await app.getNode('use-location-btn').listeners.click();
        assert.equal(app.getNode('city-input').value, 'beta');
        assert.equal(app.run('currentStations[0].id'), 'eess:202');
        assert.equal(app.run('userLocation'), null);
        assert.equal(app.fetches(), 2); // Búsqueda original y consulta inversa; sin otra búsqueda.
        assert.match(app.getNode('location-status').textContent, /No se pudo identificar/);
        assert.equal(app.getNode('use-location-btn').disabled, false);
    }
});

test('una ubicación tardía no sustituye una búsqueda manual y evita solicitudes duplicadas', async () => {
    const app = setup([], { realRender: true,
        reverseResponse: { address: { country_code: 'es', city: 'Alfa' } } });
    let resolvePosition;
    let requests = 0;
    app.context.navigator.geolocation = { getCurrentPosition(success) {
        requests++;
        resolvePosition = success;
    } };
    const pending = app.getNode('use-location-btn').listeners.click();
    await app.getNode('use-location-btn').listeners.click();
    assert.equal(requests, 1);
    app.getNode('city-input').value = 'beta';
    await app.context.handleSearch();
    resolvePosition({ coords: { latitude: 40, longitude: -3 } });
    await pending;
    assert.equal(app.getNode('city-input').value, 'beta');
    assert.equal(app.run('currentStations[0].id'), 'eess:202');
    assert.match(app.getNode('location-status').textContent, /descartada/);
    assert.equal(app.getNode('use-location-btn').disabled, false);
});

test('una búsqueda anterior pendiente no reemplaza los resultados de la ciudad actual', async () => {
    const app = setup([], { realRender: true });
    const originalFetch = app.context.fetchGasStations;
    let finishOldSearch;
    let markStarted;
    const started = new Promise(resolve => { markStarted = resolve; });
    app.context.fetchGasStations = city => city === 'alfa'
        ? new Promise(resolve => { finishOldSearch = resolve; markStarted(); }) : originalFetch(city);
    app.getNode('city-input').value = 'alfa';
    const first = app.context.handleSearch();
    await started;
    app.getNode('city-input').value = 'beta';
    await app.context.handleSearch();
    finishOldSearch({ stations: [{ id: 'eess:101', gasolina95: 1.6 }] });
    await first;
    assert.equal(app.run('searchCity'), 'beta');
    assert.equal(app.run('currentStations[0].id'), 'eess:202');
    assert.equal(app.getNode('loading-spinner').classList.contains('hidden'), true);
});

test('el detalle ofrece Navegar con destino exacto en Google Maps y ruta en coche', async () => {
    const app = setup();
    const station = (await app.context.fetchGasStations('alfa')).stations[0];
    app.context.showStationDetail(station, 'gasolina95');
    const detail = app.document.body.children.at(-1);
    const control = detail.querySelector('.station-actions').children.at(-1);
    assert.equal(control.textContent, '🧭 Navegar');
    const url = new URL(control.href);
    assert.equal(url.origin, 'https://www.google.com');
    assert.equal(url.pathname, '/maps/dir/');
    assert.equal(url.searchParams.get('api'), '1');
    assert.equal(url.searchParams.get('destination'), '40,-3');
    assert.equal(url.searchParams.get('travelmode'), 'driving');
    assert.equal(url.searchParams.get('dir_action'), 'navigate');
    assert.equal(url.searchParams.has('origin'), false);
    assert.equal(control.target, '_blank');
    assert.equal(control.rel, 'noopener noreferrer');
    assert.match(detail.innerHTML, /center-map-btn/);
    app.run('map = {}; markersLayer = { clearLayers() {} };');
    app.context.renderMapMarkers([station]);
    const popup = app.popups.at(-1);
    const popupHref = popup.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
    assert.equal(popupHref, control.href);
    assert.match(popup, /target="_blank" rel="noopener noreferrer"/);
    assert.match(popup, /🧭 Navegar/);
});

test('Navegar se desactiva sin coordenadas válidas y no admite contenido en la URL', async () => {
    const app = setup();
    for (const [latitude, longitude] of [[null, -3], [40, undefined], [NaN, -3],
        [Infinity, -3], [91, -3], [40, -181], [0, 0], ['40', -3], ['" onclick="alert(1)', -3]]) {
        const station = { latitude, longitude };
        assert.equal(app.context.getNavigationUrl(station), null);
        app.context.showStationDetail(station, 'gasolina95');
        const control = app.document.body.children.at(-1).querySelector('.station-actions').children.at(-1);
        assert.equal(control.disabled, true);
        assert.equal(control.href, undefined);
    }
    assert.ok(app.context.getNavigationUrl({ latitude: 40, longitude: 0 }));
    const missing = setup([], { rows: [{ ...rows[0], Latitud: '' }] });
    const station = (await missing.context.fetchGasStations('alfa')).stations[0];
    assert.equal(missing.context.getNavigationUrl(station), null);
});

const nearbyRows = [
    ...Array.from({ length: 15 }, (_, i) => ({
        ...rows[0], IDEESS: String(700 + i), Rótulo: `Cercana ${i}`,
        Latitud: String(40 + (14 - i) / 100),
        'Precio Gasolina 95 E5': String(1 + i / 100),
        'Precio Gasolina 98 E5': i < 4 ? String(2 + i / 100) : '',
    })),
    { ...rows[0], IDEESS: '999', Latitud: '', 'Precio Gasolina 95 E5': '0,5' },
];

test('las 10 más cercanas se seleccionan antes de ordenar por precio o relevancia', async () => {
    const app = setup([[favoritesKey, '["eess:714"]']], { realRender: true, rows: nearbyRows });
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    app.sortControls[1].listeners.click(); // Precio menor.
    app.getNode('next-page').listeners.click();
    app.getNode('nearby-btn').listeners.click();
    assert.equal(app.run('currentPage'), 1);
    assert.equal(app.run('currentStations.length'), 10);
    assert.equal(app.run('currentStations[0].id'), 'eess:705');
    assert.equal(app.run('currentStations[9].id'), 'eess:714');
    assert.equal(app.context.getActiveSortType(), 'price-asc');
    assert.equal(app.getNode('nearby-btn').attributes['aria-pressed'], 'true');
    assert.match(app.getNode('filter-banner').textContent, /10 más cercanas de 16/);
    assert.match(app.getNode('distance-reference').textContent, /punto de referencia de alfa/);
    assert.equal(app.popups.length, 10);
    assert.match(app.popups[9], /0\.00 km/);
    assert.match(app.popups[9], /Favorito: Sí/);
    assert.equal(app.getNode('results-container').children.at(-1).children.length, 10);
    app.sortControls[2].listeners.click(); // Precio mayor, dentro de las mismas diez.
    assert.equal(app.run('currentStations[0].id'), 'eess:714');
    app.sortControls[0].listeners.click(); // Orden original de las seleccionadas.
    assert.equal(app.run('currentStations[0].id'), 'eess:705');
    app.getNode('nearby-btn').listeners.click();
    assert.equal(app.run('currentStations.length'), 16);
    assert.equal(app.run('currentStations[0].id'), 'eess:700');
    assert.equal(app.getNode('nearby-btn').attributes['aria-pressed'], 'false');
    assert.equal(app.fetches(), 1);
});

test('cercanía se recalcula al cambiar combustible y usa la ubicación real cuando existe', async () => {
    const app = setup([], { realRender: true, rows: nearbyRows });
    app.run('userLocation = {lat: 40.14, lng: -3}');
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    app.getNode('nearby-btn').listeners.click();
    assert.equal(app.run('currentStations[0].id'), 'eess:700');
    assert.equal(app.run('currentStations[9].id'), 'eess:709');
    assert.match(app.getNode('distance-reference').textContent, /desde tu ubicación/);
    changeFuel(app, 'gasolina98');
    assert.equal(app.run('currentStations.length'), 4);
    assert.equal(app.run('currentStations[0].id'), 'eess:700');
    assert.match(app.getNode('filter-banner').textContent, /4 más cercanas de 4/);
    changeFuel(app, 'gasolina95');
    assert.equal(app.run('currentStations.length'), 10);
    changeFuel(app, 'gasoleo');
    assert.equal(app.run('currentStations.length'), 0);
    assert.equal(app.getNode('nearby-btn').disabled, true);
    changeFuel(app, 'gasolina95');
    assert.equal(app.run('currentStations.length'), 16);
    assert.equal(app.getNode('nearby-btn').disabled, false);
    assert.equal(app.fetches(), 1);
});

test('sin referencia no se filtra por cercanía y distancias desconocidas no cuentan como cero', async () => {
    const app = setup([], { realRender: true, rows: nearbyRows });
    app.context.geocodeCity = async () => null;
    app.getNode('city-input').value = 'alfa';
    await app.context.handleSearch();
    assert.equal(app.getNode('nearby-btn').disabled, true);
    app.getNode('nearby-btn').listeners.click();
    assert.equal(app.run('currentStations.length'), 16);
    assert.ok(app.run('currentStations.every(station => station.distance === null)'));
    assert.match(app.getNode('distance-reference').textContent, /No se pueden calcular/);
    assert.match(app.popups[0], /Distancia no disponible/);
    assert.equal(app.context.formatStationDistance(0), '0.00 km');
    assert.equal(app.context.formatStationDistance(null), 'Distancia no disponible');
});
