# ⛽ Precios de Gasolineras en España

[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-blue.svg)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![HTML5](https://img.shields.io/badge/HTML5-5.0-orange.svg)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![CSS3](https://img.shields.io/badge/CSS3-3.0-blue.svg)](https://developer.mozilla.org/en-US/docs/Web/CSS)

Aplicación web estática para consultar precios de combustible en España a partir del servicio oficial de precios de carburantes. Permite buscar estaciones, comparar precios, ver su ubicación en un mapa y guardar favoritos en el navegador.

## ✨ Características

- 🔍 **Búsqueda por texto**: Filtra por municipio, localidad o provincia, con búsqueda ampliada si no hay coincidencias iniciales
- 📍 **Geolocalización**: Identifica tu ciudad, busca sus estaciones y calcula distancias aproximadas desde tu posición
- 🗺️ **Mapa interactivo**: Muestra las estaciones con coordenadas de la página actual (hasta 10 resultados por página)
- ⛽ **Múltiples combustibles**: Gasolina 95 (E5), Gasolina 98 (E5) y Gasóleo A
- 📊 **Ordenación flexible**: Por precio o relevancia, combinable con el filtro de las 10 estaciones más cercanas
- ⭐ **Favoritos**: Guarda tus gasolineras preferidas
- 📱 **Diseño adaptable**: Incluye estilos para pantallas de escritorio y móvil
- ⚡ **Caché por ciudad**: Reutiliza los resultados durante cinco minutos y conserva la última copia válida por si falla el servicio
- 🔄 **Consulta de precios**: Obtiene datos de la API al buscar cuando no hay caché válida; no hay actualización automática periódica

Si fallan los precios actuales, la aplicación consulta el histórico oficial de ayer e indica la fecha. Los precios pueden haber cambiado desde la consulta.

## 🚀 Demo

[Visita la web](https://juanjdes.github.io/Precios_Gasolineras/)

La web publicada y las capturas pueden corresponder a una versión anterior a la del código local.

<p align="center">
  <img src="img/captura1.png" width="600">
</p>
<p align="center">
  <img src="img/captura2.png" width="600">
</p>

## 📋 Requisitos

- Navegador web moderno con JavaScript habilitado
- Conexión a internet para consultar la API y cargar mapas y geocodificación
- Geolocalización opcional, con permiso del usuario y en un contexto seguro (HTTPS o localhost)

### Ejecutar en local

No requiere instalar paquetes npm ni compilar. Sirve esta carpeta con un servidor HTTP estático. Por ejemplo, si tienes Python instalado:

```bash
python -m http.server 8000
```

Abre `http://localhost:8000` en el navegador. Node.js solo se necesita para las comprobaciones automatizadas indicadas más abajo.


## 📖 Uso

### Búsqueda básica
1. Ingresa el nombre de una ciudad en el campo de búsqueda
2. Haz click en "🔍 Buscar" o presiona Enter
3. Explora el mapa o pulsa **Listado de gasolineras** para desplegar las estaciones de la página actual.

El listado empieza plegado. Puedes abrirlo y cerrarlo con un clic o con las teclas **Intro** o **Espacio** cuando tiene el foco. Conserva su estado al cambiar de página, combustible u orden. Con la lista plegada, **Anterior** y **Siguiente** permiten recorrer las estaciones en el mapa.

También puedes elegir una opción del desplegable **Ciudades populares**: rellena el campo y busca automáticamente. El desplegable vuelve a «Selecciona una ciudad» para permitir repetir la selección; la ciudad buscada permanece en el campo de texto.

La búsqueda usa coincidencias parciales de texto; puede incluir una provincia entera u otras localidades con nombres similares. Si no encuentra coincidencias iniciales, amplía la búsqueda a palabras de la dirección y el rótulo, y a coincidencias parciales de provincia. Debajo del mapa se muestra el contador de resultados, con un aviso adicional si se amplía la búsqueda o se utiliza la caché.

### Navegar hasta una gasolinera

También puedes pulsar un marcador del mapa y elegir **Navegar** en su ventana de información.

Pulsa una estación para abrir su detalle. Junto a **Centrar en mapa**, **Navegar** abre Google Maps con una ruta en coche hacia sus coordenadas. El enlace solicita navegación; Google Maps puede mostrar una vista previa según el dispositivo y la ubicación disponible ([documentación de Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)). No necesitas activar antes la ubicación en esta aplicación. Si no hay coordenadas válidas, el control queda desactivado.

### Usar ubicación actual
1. Haz click en "📍 Usar mi ubicación"
2. Permite el acceso a geolocalización
3. La aplicación identifica tu ciudad en España, rellena el campo de búsqueda y carga automáticamente sus gasolineras
4. Activa **Más cercanas (10)** si quieres limitar los resultados a las 10 estaciones más próximas y elige su orden por precio o relevancia

Se mantienen el combustible y el criterio de ordenación seleccionados. Se utiliza la misma búsqueda por texto que al escribir la ciudad; no se filtra por radio. Las distancias se calculan desde tu posición y son aproximaciones en línea recta, no trayectos por carretera.

Si deniegas el permiso o no se puede identificar la ciudad, aparece un aviso y puedes buscar manualmente. Una ubicación que llega después de que cambies la búsqueda no sustituye tus resultados.

### Filtrar por combustible
- Selecciona el tipo de combustible en el desplegable
- La lista, el mapa y el contador se actualizan sin repetir la petición a la API; la paginación vuelve a la primera página.
- Se muestran solo estaciones con un precio válido del combustible seleccionado. Puedes volver a otro combustible aunque el actual no tenga resultados.
- Cada opción usa exclusivamente su campo oficial: `Precio Gasolina 95 E5`, `Precio Gasolina 98 E5` o `Precio Gasoleo A`. No se sustituyen por E10, E25, variantes premium ni Gasóleo B.
- Los precios ausentes, inválidos o no positivos se consideran no disponibles (`N/D` en el detalle y el mapa). La estación se excluye del filtro de ese combustible.
- La caché por ciudad utiliza `gasolineras-ciudad-v3-` para evitar reutilizar precios mezclados de versiones anteriores. Los favoritos se conservan.

### Ordenar resultados
- **Relevancia**: Orden original de las estaciones en la respuesta, sin puntuación de relevancia
- **Precio ↑/↓**: Precio del combustible seleccionado, de menor a mayor o de mayor a menor

### Ver las más cercanas

**Más cercanas (10)** es un filtro independiente de la ordenación. Selecciona hasta diez estaciones con distancia conocida y precio disponible del combustible elegido, dentro de los resultados de la búsqueda actual. Después aplica **Precio (menor)**, **Precio (mayor)** o **Relevancia**, según lo que tengas seleccionado. Al desactivarlo vuelven todos los resultados.

El texto junto al control indica si las distancias parten de tu ubicación o del punto de referencia de la ciudad buscada. Son distancias en línea recta. Las estaciones sin coordenadas válidas quedan fuera de este filtro; una distancia real de cero sí se admite. Si no se pueden calcular distancias para ninguna estación del combustible elegido, el filtro se desactiva y se muestran todos los resultados disponibles.

### Gestionar favoritos
- Haz click en ⭐ para añadir/quitar favoritos
- Los favoritos se guardan en tu navegador
- Cada favorito se vincula al identificador `IDEESS` de la estación, por lo que se mantiene al cambiar de búsqueda, orden o página.
- Las estaciones sin identificador real no permiten guardar favoritos.
- No hay una vista independiente de favoritos ni sincronización entre navegadores o dispositivos.

**Compatibilidad con favoritos anteriores:** la versión antigua guardaba posiciones de una búsqueda, sin identificar la gasolinera. No es posible convertirlas con seguridad. Se conserva intacta la clave antigua `gasolineras-favoritas`, se muestra un aviso para volver a marcar las favoritas y los nuevos favoritos se guardan en `gasolineras-favoritas-v2`. La caché por ciudad también utiliza una nueva versión para evitar reutilizar identificadores antiguos.

### Errores de consulta

Si el listado de toda España llega vacío, la aplicación lo trata como un fallo del servicio aunque la API responda con HTTP 200 y `OK`. El mensaje «No se encontraron gasolineras» se reserva para un listado nacional con estaciones donde la búsqueda no encuentra coincidencias.

Ante un listado vacío, un error de red, una respuesta inválida o un error HTTP 408 o 5xx, la aplicación espera 1,5 segundos y vuelve a consultar los precios una sola vez. Si inicias otra búsqueda durante la espera, se cancela el reintento anterior. En navegadores compatibles con `AbortSignal.timeout`, cada intento de precios tiene un límite de 15 segundos y cada consulta de ubicación a Nominatim, de 5 segundos.

Durante los primeros cinco minutos se usa la caché de la búsqueda. Cuando caduca o falta, se consultan los precios actuales con el reintento descrito arriba. Si el servicio sigue fallando, se aplican estos pasos en orden.

1. Se consulta una vez el histórico nacional del día anterior según la hora de Madrid. La fecha de la respuesta debe coincidir con la solicitada. La lista, el detalle y los marcadores muestran la fecha de los precios históricos.
2. Si el histórico falla o no aporta precios para esa búsqueda, se utiliza la última copia válida de la misma búsqueda guardada en este navegador. El aviso indica la fecha y hora de guardado local. Los precios pueden ser de días anteriores.

Si ninguna fuente ofrece datos válidos, aparece un aviso para volver a pulsar **Buscar**. Solo las consultas de precios actuales actualizan la caché. Tras mostrar datos de respaldo, la siguiente búsqueda vuelve a intentar obtener precios actuales.

### Textos de estaciones

Los nombres y direcciones recibidos de la API o de la caché se muestran como texto en la lista y el detalle. En los mensajes del mapa se escapan los caracteres HTML antes de insertarlos. Las etiquetas que contengan esos datos no se interpretan como elementos de la página.

### Comprobaciones durante el desarrollo

Con Node.js 18 o posterior, desde esta carpeta y sin instalar dependencias:

```bash
node --check app.js
node tests/favorites.test.cjs
```

La suite usa datos, red, ubicación, almacenamiento y elementos de interfaz simulados. Comprueba favoritos, filtros de combustible y cercanía, ordenación, paginación, correspondencia de precios, reintentos, consulta y validación del histórico, recuperación de precios guardados, errores de consulta, tratamiento de textos con HTML, búsqueda desde la ubicación y enlaces de navegación. No comprueba la disponibilidad real de los servicios ni sustituye las pruebas visuales, de accesibilidad y de geolocalización en navegador.

Prueba manual: marca una estación, busca otra ciudad y comprueba que no se marca una estación distinta. Vuelve a buscar la primera, cambia el orden o la página y recarga: debe seguir marcada. Quita el favorito desde el detalle y comprueba su actualización en la lista y el mapa.

Para el cambio de combustible, alterna Gasolina 95, Gasolina 98 y Gasóleo A: comprueba precios, contador, marcadores y vuelta a la primera página. Activa el orden por precio y verifica que se aplica al combustible elegido. Si no hay resultados para uno, vuelve al anterior y comprueba que se recuperan.

## 🏗️ Arquitectura

```
app/
├── index.html              # Estructura y recursos externos
├── styles.css              # Estilos y adaptación a pantallas
├── app.js                  # Consultas, filtros, mapa y almacenamiento
├── tests/favorites.test.cjs # Pruebas sin dependencias externas
├── img/                    # Capturas e imágenes
├── AGENTS.md               # Reglas de trabajo del proyecto
├── .gitignore              # Exclusiones de Git
└── README.md               # Este archivo
```

El navegador consulta la API, filtra sus estaciones por el texto buscado y conserva los resultados completos de esa búsqueda. El combustible y la ordenación determinan la lista visible; la lista y el mapa comparten la página actual. Favoritos y caché se guardan en `localStorage`.

No hay backend propio, base de datos, proceso de compilación ni service worker. Los archivos locales de diagnóstico (`api.json`, `api_docs.html`, `api_madrid.json` y `diagnose.html`) están excluidos de Git y no forman parte del funcionamiento de la aplicación.

### Tecnologías principales

- **Frontend**: HTML5, CSS3, JavaScript ES6+
- **Mapas**: Leaflet 1.9.4 cargado desde un CDN y teselas de OpenStreetMap
- **API**: Servicio público de precios de carburantes, consultado directamente desde el navegador
- **Geocoding**: Nominatim (OpenStreetMap)
- **Almacenamiento**: localStorage para caché y favoritos

## 🔌 API

La aplicación consulta los precios actuales y, en caso de fallo, el histórico nacional del servicio público de carburantes.

```
GET https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/
GET https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/DD-MM-AAAA
```

### Estructura de respuesta

Ejemplo reducido e ilustrativo; los precios no representan una consulta actual:

```json
{
  "ListaEESSPrecio": [
    {
      "IDEESS": "12345",
      "Rótulo": "Repsol",
      "Dirección": "Calle Mayor, 123",
      "Municipio": "Madrid",
      "Provincia": "MADRID",
      "Latitud": "40,416775",
      "Longitud (WGS84)": "-3,703790",
      "Precio Gasolina 95 E5": "1,549",
      "Precio Gasolina 98 E5": "1,659",
      "Precio Gasoleo A": "1,429"
    }
  ]
}
```

### Áreas de mejora

Estas funciones no están implementadas:

- [ ] Filtro por radio desde la ubicación
- [ ] Vista independiente de favoritos
- [ ] Mostrar la fecha de actualización de los precios actuales
- [ ] PWA (Progressive Web App)
- [ ] Notificaciones de precios
- [ ] Exportar datos (CSV/PDF)
- [ ] Modo oscuro
- [ ] Multi-idioma
- [ ] Filtros avanzados



## 🙏 Agradecimientos

- **Servicio público de precios de carburantes**: Por proporcionar los datos de las estaciones
- **OpenStreetMap**: Por mapas y geocoding gratuitos
- **Leaflet**: Por la librería de mapas
- **Comunidad Open Source**: Por las herramientas utilizadas

## 📞 Contacto

- **Autor**: Juan José Guapo R.
- **GitHub**: [@JuanjDes](https://github.com/JuanjDes)
- **LinkedIn**: [juanj-guapo](https://es.linkedin.com/in/juanj-guapo)

---

⭐ **Si te gusta este proyecto, dale una estrella en GitHub!**

*Última revisión de la documentación: 21 de diciembre de 2026*
