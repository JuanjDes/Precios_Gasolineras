# ⛽ Precios de Gasolineras en España

[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-blue.svg)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![HTML5](https://img.shields.io/badge/HTML5-5.0-orange.svg)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![CSS3](https://img.shields.io/badge/CSS3-3.0-blue.svg)](https://developer.mozilla.org/en-US/docs/Web/CSS)

Una aplicación web moderna y responsive para consultar los precios de combustible en tiempo real en España. Utiliza datos oficiales del Ministerio de Industria y muestra información detallada de gasolineras con mapas interactivos.

## ✨ Características

- 🔍 **Búsqueda por ciudad**: Encuentra gasolineras en cualquier ciudad española
- 📍 **Geolocalización**: Usa tu ubicación actual para encontrar gasolineras cercanas
- 🗺️ **Mapa interactivo**: Visualiza todas las gasolineras en un mapa con Leaflet
- ⛽ **Múltiples combustibles**: Gasolina 95 (E5), Gasolina 98 (E5) y Gasóleo A
- 📊 **Ordenación flexible**: Por precio, distancia o relevancia
- ⭐ **Favoritos**: Guarda tus gasolineras preferidas
- 📱 **Responsive**: Funciona perfectamente en móvil y escritorio
- ⚡ **Rápido**: Caché inteligente para búsquedas frecuentes
- 🔄 **Datos en tiempo real**: Información actualizada del Ministerio de Industria

## 🚀 Demo

[Vista la Web](https://juanjdes.github.io/Precios_Gasolineras/)

<p align="center">
  <img src="img/captura1.png" width="600">
</p>
<p align="center">
  <img src="img/captura2.png" width="600">
</p>

## 📋 Requisitos

- Navegador web moderno con JavaScript habilitado
- Conexión a internet para datos en tiempo real
- Geolocalización opcional (para ubicación automática)


## 📖 Uso

### Búsqueda básica
1. Ingresa el nombre de una ciudad en el campo de búsqueda
2. Haz click en "🔍 Buscar" o presiona Enter
3. Explora los resultados en lista o mapa

### Usar ubicación actual
1. Haz click en "📍 Usar mi ubicación"
2. Permite el acceso a geolocalización
3. Las gasolineras se ordenarán por distancia

### Filtrar por combustible
- Selecciona el tipo de combustible en el desplegable
- La lista, el mapa y el contador se actualizan sin repetir la petición a la API; la paginación vuelve a la primera página.
- Se muestran solo estaciones con un precio válido del combustible seleccionado. Puedes volver a otro combustible aunque el actual no tenga resultados.
- Cada opción usa exclusivamente su campo oficial: `Precio Gasolina 95 E5`, `Precio Gasolina 98 E5` o `Precio Gasoleo A`. No se sustituyen por E10, E25, variantes premium ni Gasóleo B.
- Los precios ausentes, inválidos o no positivos se consideran no disponibles (`N/D` en el detalle y el mapa). La estación se excluye del filtro de ese combustible.
- La caché por ciudad utiliza `gasolineras-ciudad-v3-` para evitar reutilizar precios mezclados de versiones anteriores. Los favoritos se conservan.

### Ordenar resultados
- **Relevancia**: Orden por defecto
- **Precio ↑/↓**: Precio del combustible seleccionado, de menor a mayor o de mayor a menor
- **Distancia**: Más cercano primero (requiere ubicación)

### Gestionar favoritos
- Haz click en ⭐ para añadir/quitar favoritos
- Los favoritos se guardan en tu navegador
- Cada favorito se vincula al identificador `IDEESS` de la estación, por lo que se mantiene al cambiar de búsqueda, orden o página.
- Las estaciones sin identificador real no permiten guardar favoritos.

**Compatibilidad con favoritos anteriores:** la versión antigua guardaba posiciones de una búsqueda, sin identificar la gasolinera. No es posible convertirlas con seguridad. Se conserva intacta la clave antigua `gasolineras-favoritas`, se muestra un aviso para volver a marcar las favoritas y los nuevos favoritos se guardan en `gasolineras-favoritas-v2`. La caché por ciudad también utiliza una nueva versión para evitar reutilizar identificadores antiguos.

### Errores de consulta

Si falla la red, la API devuelve un error HTTP o la respuesta tiene un formato incorrecto, se muestra un aviso y no se generan estaciones ni precios ficticios. Puedes volver a pulsar **Buscar** para reintentarlo. Una consulta válida sin coincidencias muestra un mensaje de ausencia de resultados.

La caché de una ciudad puede utilizarse durante cinco minutos y se identifica en el aviso de resultados. Si está caducada, dañada o no se puede leer, se intenta consultar la API. Los errores no borran los favoritos ni se guardan como resultados en caché.

### Textos de estaciones

Los nombres y direcciones recibidos de la API o de la caché se muestran como texto en la lista y el detalle. En los mensajes del mapa se escapan los caracteres HTML antes de insertarlos. Las etiquetas que contengan esos datos no se interpretan como elementos de la página.

### Comprobar favoritos y filtros durante el desarrollo

Con Node.js 18 o posterior, desde esta carpeta y sin instalar dependencias:

```bash
node --check app.js
node tests/favorites.test.cjs
```

Las pruebas usan datos, almacenamiento y elementos de interfaz simulados. Comprueban identidad entre búsquedas, caché, filtros, ordenación, persistencia, conservación de datos antiguos, errores de almacenamiento y acciones de favoritos en lista, detalle y mapa. No sustituyen la comprobación en navegador.

Prueba manual: marca una estación, busca otra ciudad y comprueba que no se marca una estación distinta. Vuelve a buscar la primera, cambia el orden o la página y recarga: debe seguir marcada. Quita el favorito desde el detalle y comprueba su actualización en la lista y el mapa.

Para el cambio de combustible, alterna Gasolina 95, Gasolina 98 y Gasóleo A: comprueba precios, contador, marcadores y vuelta a la primera página. Activa el orden por precio y verifica que se aplica al combustible elegido. Si no hay resultados para uno, vuelve al anterior y comprueba que se recuperan.

## 🏗️ Arquitectura

```
precios-gasolineras/
├── index.html          # Estructura principal
├── styles.css          # Estilos CSS
├── app.js             # Lógica JavaScript
└── README.md          # Este archivo
```

### Tecnologías principales

- **Frontend**: HTML5, CSS3, JavaScript ES6+
- **Mapas**: Leaflet.js con OpenStreetMap
- **API**: Ministerio de Industria (CNMC) - España
- **Geocoding**: Nominatim (OpenStreetMap)
- **Almacenamiento**: localStorage para caché y favoritos

## 🔌 API

La aplicación consume datos de la API pública del Ministerio de Industria:

```
GET https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/
```

### Estructura de respuesta
```json
{
  "ListaEESSPrecio": [
    {
      "Rótulo": "Repsol",
      "Dirección": "Calle Mayor, 123",
      "Municipio": "Madrid",
      "Provincia": "MADRID",
      "Latitud": "40.416775",
      "Longitud (WGS84)": "-3.703790",
      "Precio Gasolina 95 E5": "1.549",
      "Precio Gasolina 98 E5": "1.659",
      "Precio Gasoleo A": "1.429"
    }
  ]
}
```

### Áreas de mejora
- [ ] PWA (Progressive Web App)
- [ ] Notificaciones de precios
- [ ] Exportar datos (CSV/PDF)
- [ ] Modo oscuro
- [ ] Multi-idioma
- [ ] Filtros avanzados



## 🙏 Agradecimientos

- **Ministerio de Industria**: Por proporcionar datos abiertos
- **OpenStreetMap**: Por mapas y geocoding gratuitos
- **Leaflet**: Por la librería de mapas
- **Comunidad Open Source**: Por las herramientas utilizadas

## 📞 Contacto

- **Autor**: Juan José Guapo R.
- **GitHub**: [@JuanjDes](https://github.com/JuanjDes)
- **LinkedIn**: [juanj-guapo](https://es.linkedin.com/in/juanj-guapo)

---

⭐ **Si te gusta este proyecto, dale una estrella en GitHub!**

*Última actualización: Marzo 2026*
