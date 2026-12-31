# Guía de continuidad para otra IA

> **Intercambios:** el MVP y su alcance actual están documentados en [intercambios-mvp.md](intercambios-mvp.md) y [intercambios-avance.md](intercambios-avance.md). Solo las dos cuentas de prueba de Cartas de la Familia tienen acceso; no confundirlo con la prueba anterior de puntos.

Actualizada: 27 de diciembre de 2026. Base funcional publicada: commit `6b4620b` (sorpresa privada y álbum de cumpleaños). Esta guía acompaña el código; si una decisión cambió después, revisar migraciones, commits y pruebas antes de ejecutar acciones.

## Empezar aquí

1. Leer el README actual y este documento; el historial del prototipo contiene información superada.
2. Revisar `git status` y el historial reciente. Conservar cambios ajenos y no reiniciar el proyecto desde cero.
3. Usar Node de `.nvmrc`, `npm ci`, `npm test`, `npm run test:backend` y `npm run build` según el cambio.
4. Para trabajar sobre datos reales se necesita acceso autorizado a Supabase; para publicar se necesita acceso a GitHub. Esos permisos y credenciales de herramientas no viajan con el chat ni con Git.
5. No copiar contraseñas, service_role, enlaces firmados, fotos o videos de prueba a archivos públicos, logs o commits.

Repositorio: `https://github.com/roesvisa/cartas-de-la-familia`.
Sitio: `https://roesvisa.github.io/cartas-de-la-familia/`.
Proyecto Supabase: `bkkyustjpclrssqrkrck`.
Ruta local principal actual: `/Users/rodrigovilches/Documents/NAvidapp/app`. La carpeta de materiales originales está en `/Users/rodrigovilches/Documents/NAvidapp/recursos`. La ruta anterior `outputs/recuerdos` se conserva como respaldo. Un clon nuevo del repositorio contiene directamente los archivos de `app/` en su raíz, pero no los materiales locales de `recursos/`.

## Reglas que hay que conservar

- Mobile first; el formato base revisado es 390 × 844 px. Mantener interacción táctil, navegación, áreas seguras y accesibilidad.
- Colecciones aisladas: Familia (`familia-2026`, 45 cartas, 12 horas) y Naviweed (`naviweed`, 100 cartas, 8 horas). Un cambio para Naviweed no debe alterar Familia y viceversa.
- Sobres normales: tres cartas, máximo tres sobres disponibles, reposición decidida por el servidor. Abrir otro sobre no reinicia el plazo existente.
- Ranking por colección y cartas únicas; las repetidas no aumentan el progreso. Los cumpleaños de esta prueba quedan fuera.
- Sesión y membresías se comprueban en servidor. Ocultar elementos con React no sustituye permisos o RLS.
- Las cuentas de pruebas tienen alcance de colección y no obtienen por eso permisos de administrador. No convertirlas en miembros reales para probar una función.
- No habilitar cumpleaños a jugadores normales: la autorización del usuario fue mantenerlo exclusivamente en la cuenta de pruebas de Familia.

## Cumpleaños: comportamiento actual

En Inicio, antes de los sobres normales, aparece una invitación rectangular de unos 90 px: «Hoy es un día especial» / «Descubre una sorpresa. Solo por hoy.». No revela el nombre. Solo aparece si el servidor devuelve un evento vigente sin reclamar.

Al pulsarla se abre el recorrido existente de rasgado, usando un sobre multicolor y una sola carta. Después de reclamarla, desaparece la invitación y la carta queda en el álbum Cumpleaños. En Colección hay un selector entre Familia y Cumpleaños, visible únicamente para la cuenta de pruebas autorizada. El resumen de Inicio sigue conduciendo a las 45 cartas de Familia.

El cumpleaños se limita a la fecha `available_on` en `America/Santiago`; vence a la medianoche siguiente. Un recuerdo ya reclamado sigue disponible después de esa fecha. El servidor guarda una única reclamación por usuario y carta; un reintento exacto devuelve la misma carta, incluso después de terminar el día. No consume sobres normales ni escribe en el inventario normal.

Estado de la entrega: la carta prototipo `admin-birthday-video-01` quedó habilitada para el 27-12-2026. La comprobación en producción se revirtió y dejó **cero reclamaciones al publicar**; el usuario puede haberla abierto después. Consultar la base antes de asumir que continúa sin reclamar. No cambiar fechas ni borrar reclamaciones para repetir pruebas sin autorización.

### Archivos del recorrido

| Archivo | Responsabilidad |
| --- | --- |
| `src/application/useBirthdaySurprise.ts` | Consulta, apertura, firma de archivos privados, expiración y recarga al volver a la ventana |
| `src/ui/BirthdayCollection.tsx` y su CSS | Invitación discreta y álbum de recuerdos reclamados |
| `src/ui/App.tsx` | Selector de álbum y coordinación de apertura normal/cumpleaños |
| `src/ui/SwipeToOpen.tsx` | Misma animación de rasgado, con recurso de sobre y cantidad configurables |
| `src/ui/PackReveal.tsx` | Revelación de una o tres cartas y video del dorso ampliado |
| `public/cards/optimized/sobre-cumpleanos.webp` | Sobre genérico, 362 × 568 px, aproximadamente 64 KB; no contiene identidad privada |
| `src/ui/BirthdayFlow.test.tsx` | Recorrido integrado, entrega única, aislamiento y expiración |

### Base de datos

Migración aplicada: `supabase/migrations/20261227170246_private_birthday_surprise_flow.sql`.

- `private.test_cards.available_on`: fecha concreta de disponibilidad.
- `private.test_birthday_claims`: clave primaria `(user_id, card_id)`, fecha de reclamación, RLS y acceso directo revocado.
- `private.require_family_birthday_test()`: exige cuenta de pruebas asignada a Familia y contraseña permanente.
- RPC `public.test_birthday_state()`: devuelve hora de servidor, evento `{id, expiresAt}` sin identidad y cartas ya reclamadas.
- RPC `public.open_test_birthday_pack(event_key)`: reclama de forma idempotente y devuelve exactamente una carta.
- `private.test_collection_snapshot`: mantiene catálogo normal de 45 y añade `birthdayAccess` solo a la prueba de Familia. La carta prototipo ya no se añade como carta 46 a la colección navideña.

Los wrappers públicos no permiten saltarse la comprobación privada. Naviweed, jugadores normales y anónimos no pueden usar el recorrido. Pruebas SQL: `supabase/tests/private_birthday_surprise_flow.sql` y `private_animated_test_card.sql`, incluidas por `scripts/test-pack-backend.mjs`.

La migración no contiene los archivos ni el JSON privado del prototipo, ni fija por sí sola una fecha a un registro existente. Esos datos fueron cargados separadamente en el proyecto autorizado. Un entorno nuevo requiere datos de prueba propios y permisos de Storage equivalentes; no basta ejecutar el SQL para obtener las fotos reales.

### Lo que todavía no está implementado

- Habilitación de cumpleaños para jugadores reales o Naviweed.
- Gestión de calendario/personas/cumpleaños desde el administrador.
- Entrega anual automática: la disponibilidad actual es una fecha concreta y la reclamación es por carta, no por año.
- Una colección de cumpleaños de producción con reglas generales de acceso, número de cartas, calendario y distribución.
- Ranking global de todo el juego o inclusión de cumpleaños en puntos.

Para ampliar el prototipo, diseñar esas reglas explícitamente y mantener el aislamiento existente. No dar por aprobada una apertura pública por el hecho de que la interfaz esté terminada.

## Carta con video y privacidad

El prototipo usa `private.test_cards`, no `public.cards`. Los medios están en el bucket **privado** `admin-card-previews`; `private.can_read_test_artwork` restringe la lectura a administradores o la cuenta de pruebas de Familia y a rutas referenciadas por las cartas privadas. `AdminTestCards.tsx` usa `admin_test_cards` para el laboratorio del administrador; no concede acceso administrativo a la cuenta de pruebas.

Modelo `Card`: `realisticImageUrl` para frente, `realisticThumbnailUrl` para miniatura; `backVideoUrl` y `backVideoPosterUrl` para reverso animado. El JSON guarda rutas estables de Storage, no enlaces firmados. `src/data/privateArtwork.ts` firma los buckets privados por 1800 segundos. Las mismas utilidades atienden `naviweed-cards`.

`AnimatedCardBack.tsx` carga el video solo al mostrar el reverso ampliado. Usa reproducción silenciada, bucle y `playsInline`; pausa si se oculta la carta/pestaña o sale de pantalla. En miniatura o con movimiento reducido usa el póster. El dorso animado está soportado tanto en detalle como en revelación de sobre.

El último video proporcionado por el usuario fue optimizado a H.264, sin audio, 432 × 576 px, unos 332 KB y unos 10 segundos. Encuadre aprobado: `scale=432:768,crop=432:576:0:148,setsar=1`. Mantenerlo al reemplazar por un video de la misma proporción; verificar visualmente el gorro y la torta si cambia el material. Frente optimizado: 600 × 800 px y unos 82 KB; miniatura: 180 × 240 px y unos 12,5 KB. Son medidas del prototipo, no límites obligatorios para todo el catálogo.

Las fotos, video, póster y enlaces firmados privados se mantienen fuera de Git. Tampoco conservar en el repositorio páginas temporales de prueba que incrusten enlaces firmados. El sobre multicolor genérico sí es un recurso público seguro.

## Cartas, administrador y recursos existentes

- `useCardMotion.ts`: giro táctil y ajuste a la cara más cercana al soltar; `FlipCard.tsx`: descubrimiento en el sobre. Mantener los dorsos, efectos actuales y umbral de 90° solicitado.
- `PhysicalCard.tsx`, `CardDetailFeed` y `PackReveal.tsx`: vistas ampliadas y reversos. Comunes usan símbolo, raras/especiales su recurso; el prototipo animado usa video.
- `MemberCardsDialog.tsx` y `useDialogBackdrop.ts`: cartas de actividad del usuario en administrador, ampliación y cierre exterior. Función compartida entre colecciones.
- Métricas: últimas aperturas y entradas visibles en tabla, fecha sobre hora alineadas a la izquierda, actividad de hoy en verde; nombre sin correo, únicas como número, colección completa en verde y columna «Repetidas».
- `CollectionArtwork.tsx`: logo y sobre por colección; Naviweed tiene hoja en lugar de estrella con el color del símbolo anterior. No reemplazar globalmente recursos de Familia.
- `src/theme/themeConfig.ts`: tema activo Navidad. La decoración visual no decide a qué colección pertenece una carta.
- `docs/imagenes-storage.md`: rutas, miniaturas y caché. Los buckets públicos de Familia y los privados de Naviweed/pruebas tienen políticas distintas.

## Validación y publicación de la entrega

Sobre el cambio funcional se aprobaron 178 pruebas de interfaz en 26 archivos, 32 grupos/comprobaciones locales del servidor y compilación. Se hizo prueba real en navegador a 390 × 844: invitación sin identidad, apertura multicolor, una carta, giro con video reproduciéndose, álbum separado, regreso a 45 espacios y desaparición del banner tras reclamar.

En producción se verificaron los RPC con la cuenta de prueba, la idempotencia y denegaciones para Naviweed/jugador/anónimo dentro de una transacción revertida. No se consumió el regalo del usuario. No ejecutar los archivos de pruebas locales con sus fixtures artificiales directamente en producción; usar un entorno de prueba o comprobaciones acotadas y revertidas.

GitHub Actions de `6b4620b` terminó con build y deploy aprobados, incluidas pruebas nativas del servidor. El flujo de publicación está en `.github/workflows/pages.yml`. Las migraciones y despliegue del frontend son pasos separados: confirmar ambos cuando un cambio requiera base de datos.

Para trabajo nuevo: comprobar el estado real, hacer el cambio mínimo, probar el recorrido afectado y permisos, revisar el diff por datos privados y confirmar el despliegue. Los conteos de tests de esta guía son evidencia de esta entrega, no valores a mantener artificialmente si se añaden pruebas.
