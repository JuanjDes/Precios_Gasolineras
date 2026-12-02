# Reglas del proyecto Precios Gasolineras

## Objetivo y alcance

Aplicación web para consultar precios de gasolineras en España, comparar resultados y guardar favoritos. Priorizar información fiable, facilidad de uso y compatibilidad móvil.

Estas reglas se aplican a esta carpeta y sus subcarpetas. El repositorio Git está en `app/`; los archivos `../DEPLOYMENT.md` y `../DEBUG.md` están fuera de él. Los demás proyectos del workspace tienen su propio contexto.

## Reglas generales

- No añadir dependencias npm sin pedir confirmación.
- Mantener la app sencilla y fácil de entender.
- Priorizar código seguro y mantenible.
- Hacer cambios pequeños y verificables.
- No reescribir todo el proyecto si solo se pide una mejora concreta.

## Arquitectura actual

- Frontend estático con HTML, CSS y JavaScript vanilla.
- `index.html`: estructura de la interfaz y carga de recursos.
- `styles.css`: diseño responsive y estilos.
- `app.js`: consultas, filtros, ordenación, paginación, mapa y almacenamiento local.
- Leaflet y OpenStreetMap para mapas; Nominatim para geocodificación.
- Consulta de precios desde el navegador a la API de carburantes configurada en el código.
- `localStorage` para favoritos y caché por ciudad.
- Sin backend propio, proceso de compilación ni PWA implementada.

No introducir frameworks, backend, base de datos o nuevas herramientas de compilación sin acordar antes el cambio de arquitectura. No asumir funciones por lo que diga el README: comprobar su implementación.

## Fiabilidad de los datos

- Mantener la correspondencia exacta entre combustible, campo de la API y etiqueta visible. No sustituir Gasóleo A por B ni mezclar variantes de gasolina de forma silenciosa.
- Tratar precios ausentes o inválidos como no disponibles; no mostrarlos como precios de cero euros.
- Usar identificadores estables de estación para favoritos y acciones. No usar la posición en una búsqueda como identidad persistente.
- Conservar el conjunto de resultados necesario para volver a aplicar filtros al cambiar de combustible.
- Mantener coherencia entre lista, mapa, paginación, filtros y criterio de ordenación indicado.
- Identificar claramente los datos de demostración y los resultados de caché. No presentarlos como datos actuales comprobados.
- Las distancias calculadas entre coordenadas son aproximadas: no describirlas como recorridos reales por carretera.

Estas pautas son criterios para los cambios futuros; no implican que el código actual ya las cumpla ni autorizan a corregir asuntos ajenos a la tarea solicitada.

## Seguridad, almacenamiento y servicios externos

- Tratar las entradas del usuario, las respuestas de las APIs y los datos de `localStorage` como datos no confiables.
- Validar tipos, estructura y valores antes de usarlos; comprobar coordenadas y precios.
- Preferir `textContent` y creación de elementos DOM. Evitar interpolar datos externos en `innerHTML` sin protección adecuada al contexto.
- Gestionar respuestas HTTP fallidas, datos incompletos y errores de almacenamiento con mensajes comprensibles.
- Evitar que una respuesta antigua sobrescriba una búsqueda más reciente.
- Conservar los favoritos existentes. Si cambia su formato, definir cómo migrarlos o informar de la incompatibilidad antes de aplicar el cambio.
- No borrar datos del usuario para probar una corrección. Usar datos de prueba aislados.
- Solicitar ubicación sólo ante una acción del usuario y contemplar permiso denegado o ubicación no disponible.
- No añadir secretos, credenciales ni datos personales a archivos o registros de diagnóstico.
- Evitar peticiones repetidas innecesarias y respetar las condiciones de los servicios externos al modificar su integración.

## Interfaz

- Mantener el diseño responsive y controles utilizables en móvil.
- Proporcionar etiquetas accesibles, foco visible y uso por teclado en controles nuevos o modificados.
- Mostrar estados de carga, ausencia de resultados y errores sin confundirlos con resultados válidos.
- No afirmar que una función está disponible sin comprobar que el flujo correspondiente existe.

## Forma de trabajar y Git

1. Revisar `git status`, leer el README y examinar el código relacionado antes de editar.
2. Explicar brevemente el cambio y los archivos afectados.
3. Preservar el trabajo existente y limitar las modificaciones al objetivo solicitado.
4. Verificar el comportamiento afectado y revisar `git diff`.
5. Resumir qué cambió, cómo se comprobó y qué queda pendiente.

- No modificar otros proyectos del workspace como parte de una tarea de este repositorio.
- No hacer commits, publicar, subir cambios ni fusionar ramas sin autorización del usuario.
- No ejecutar acciones destructivas de Git ni eliminar archivos o datos ajenos a la tarea sin autorización explícita.
- Respetar `.gitignore`: los archivos locales de diagnóstico y capturas de la API no forman parte del despliegue actual.

## Comprobaciones y documentación

- Hay pruebas de favoritos sin dependencias externas en `tests/favorites.test.cjs`, ejecutables con `node tests/favorites.test.cjs`. Usan red, almacenamiento y DOM simulados; no cubren toda la aplicación ni sustituyen las pruebas en navegador.
- Si cambia JavaScript, comprobar su sintaxis con `node --check app.js` cuando Node esté disponible.
- Probar los flujos afectados: búsqueda, cambio de combustible, ordenación, paginación, favoritos, detalle o mapa, según corresponda.
- Para cambios en peticiones o almacenamiento, contemplar errores de red, resultados vacíos y datos locales inválidos.
- Añadir pruebas automatizadas cuando aporten una comprobación útil y proporcionada al cambio, sin introducir dependencias sin permiso.
- Actualizar el README cuando cambie el comportamiento visible o la forma de ejecutar la aplicación.
- Distinguir entre revisión de código, pruebas con datos simulados y comprobaciones reales en navegador. Indicar expresamente las verificaciones que no se hayan podido realizar.
