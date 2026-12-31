> Carpeta principal de trabajo: `/Users/rodrigovilches/Documents/NAvidapp/app`. Los recursos originales y diseños locales están en `../recursos/`. La guía local de la carpeta principal está en `../README.md`.

# Cartas de la Familia

Aplicación mobile first de colecciones de cartas, con React, TypeScript, Vite, CSS Modules y Supabase. El frontend está publicado en [GitHub Pages](https://roesvisa.github.io/cartas-de-la-familia/); autenticación, permisos, inventarios y sorteos viven en Supabase.

**Para continuar con otra IA, empezar por [docs/continuidad.md](docs/continuidad.md).** Describe el estado publicado, las restricciones de privacidad, el recorrido de cumpleaños y las comprobaciones necesarias. El README anterior se conserva como [historial del prototipo](docs/historial-prototipo.md), no como especificación actual.

## Ejecutar y validar

Usar la versión de Node de `.nvmrc` (26.12.1 en esta entrega):

```sh
npm ci
npm run dev
npm test
npm run test:backend
npm run build
```

`npm run test:backend:native` añade comprobaciones de concurrencia con PostgreSQL nativo; se ejecuta en CI. El modo local habitual utiliza PGlite y avisa de las comprobaciones de concurrencia omitidas. Consultar los resultados reales, no asumir que una compilación equivale a pruebas aprobadas.

La demo ficticia `/?demo=normal` solo está habilitada en desarrollo; consultar los escenarios y credenciales ficticias en el historial. No representa las cuentas de prueba conectadas a Supabase. El cliente usa una clave publicable; nunca añadir claves secretas ni contraseñas reales al repositorio.

## Estado publicado al 27 de diciembre de 2026

| Colección | Identificador | Catálogo | Reposición normal |
| --- | --- | --- | --- |
| Cartas de la Familia | `familia-2026` | 45 cartas | Un sobre cada 12 horas |
| Naviweed | `naviweed` | 100 cartas | Un sobre cada 8 horas |

Cada sobre normal entrega tres cartas. Se acumulan como máximo tres sobres. El servidor calcula la reposición y el ranking por colección; las repetidas no suman cartas únicas. Los permisos y la colección asignada se resuelven en el servidor.

Las cartas permiten giro táctil completo; al soltar se ajustan a la cara más cercana. Se mantienen efectos de rareza y movimiento reducido. El detalle y la revelación usan el dorso correspondiente a la carta.

El administrador muestra actividad, últimas aperturas y entradas, cartas únicas y repetidas; permite ampliar y girar cartas de ambas colecciones. Los diálogos de actividad y ampliación admiten cierre al pulsar fuera.

**Cumpleaños sigue siendo una prueba privada exclusiva de la cuenta de pruebas de Familia.** Hay una invitación discreta en Inicio, sobre colorido, apertura con una carta y un álbum separado. No está habilitado para los jugadores normales ni para Naviweed. No modifica el ranking, inventario ni reposición de las colecciones normales. La carta de prueba tiene imagen frontal y video en el dorso, con archivos privados.

## Arquitectura y documentación

- `src/domain/`: modelos y reglas del dominio.
- `src/data/`: repositorios Supabase/memoria, resolución de imágenes y firma de recursos privados.
- `src/application/`: coordinación de colección y sorpresa de cumpleaños.
- `src/ui/`: pantallas, administrador, gestos, cartas y efectos.
- `supabase/migrations/`: evolución versionada de la base; no volver a aplicar manualmente sobre el proyecto que ya las tiene.
- `supabase/tests/`: permisos, aislamiento, sorteos, reposición e idempotencia.
- [Continuidad y límites de la prueba de cumpleaños](docs/continuidad.md).
- [Intercambios: decisiones del MVP y versión 2](docs/intercambios-mvp.md).
- [Intercambios: avance local y tareas pendientes](docs/intercambios-avance.md).
- [Imágenes y Storage](docs/imagenes-storage.md).
- [Probabilidades de sobres](docs/probabilidades-sobres.md).
- [Validación de revelación especial móvil](docs/mobile-special-reveal-validation.md).
- [Diseño adaptable](docs/responsive.md).

Proyecto Supabase: `bkkyustjpclrssqrkrck`, región `sa-east-1`. Las migraciones describen el esquema; el catálogo, los objetos de Storage, usuarios y autorizaciones concretas son datos del servicio y no se recrean únicamente clonando este repositorio.

## Publicación

El workflow `.github/workflows/pages.yml`, al actualizar `main`, instala dependencias, ejecuta pruebas de servidor nativas, pruebas de interfaz y compilación, y publica `dist` solo si todo pasa. Confirmar que finalizó también el trabajo `deploy` antes de decir que una versión está publicada.

Antes de cambiar comportamiento, leer la guía de continuidad, revisar el diff y partir de la rama actualizada. Los cambios de esquema se aplican como migraciones; los archivos privados no se incorporan a GitHub Pages.
