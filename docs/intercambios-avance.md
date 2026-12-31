# Relevo del rediseño de intercambios

Estado actual: **MVP publicado solo para las dos cuentas de prueba de Cartas de la Familia**. La migración `20261231031416` se aplicó a Supabase y GitHub Pages publicó el frontend del commit `0afe3ac` en el workflow `52892768644`. Falta probar el recorrido visual con sesiones de ambas cuentas e iterar el diseño antes de ampliar el acceso. Leer primero [intercambios-mvp.md](intercambios-mvp.md).

## Decisión del usuario

Deprecar el flujo experimental de puntos y lotes usado por `pruebas@familia.cl` y `pruebas2@familia.cl`. Sustituirlo por un MVP **carta primero**, una carta por una, misma rareza, ambas cartas nuevas para su destinatario, propuesta con aceptación humana. Mantenerlo solo en esas dos cuentas para iterar el diseño. El modo voluntario de ayuda después de completar el álbum, incluidas rarezas distintas, queda para versión 2. No habilitar todavía jugadores reales ni la cuenta de prueba de Naviweed.

## Implementación

- `docs/intercambios-mvp.md`: especificación de decisiones y plan completo.
- `src/ui/TradeMvpView.tsx` y `.module.css`: primera versión navegable del nuevo flujo. La vista muestra todas las faltantes, compatibles primero; carta → personas compatibles → repetida propia → revisión → propuesta; recibidas/enviadas/historial; activación y desactivación; marca «Avisarme»; arte desconocido sustituido por un dorso abstracto. `App.tsx` usa esta vista en lugar de `TradesView.tsx`. La vista anterior permanece en el repositorio como referencia histórica, sin montarse en la app.
- `src/domain/models.ts`: tipos mínimos para necesidades de la otra persona y vencimiento de propuestas.
- `supabase/migrations/20261231031416_trade_mvp_test_only.sql`: migración aplicada que registra la lista cerrada de dos cuentas por ID, participación, prioridades, versión de flujo en propuestas y RPC para activar, marcar, proponer una por una, aceptar/rechazar/cancelar. Conserva inventarios e historial históricos. `private.test_collection_snapshot` muestra navegación solo a estas dos cuentas.
- La migración ahora devuelve identidades solo cuando hay coincidencia recíproca. Las acciones de participación, propuesta y respuesta se serializan para que dos aceptaciones no gasten la misma copia. Las propuestas cerradas guardan el motivo: vencimiento, falta de copias o participación desactivada.
- El snapshot de las dos cuentas calcula el ranking con cartas únicas de los inventarios aislados; la prueba comprueba el recálculo tras aceptar y que el inventario real no cambie.
- `supabase/tests/trade_mvp.sql` comprueba acceso, participación, privacidad, validación de cartas, aceptación, rechazo, cancelación, vencimiento, copia consumida e inventario real intacto. `src/ui/TradeMvpView.test.tsx` comprueba el recorrido principal y el arte desconocido oculto.
- Inicio muestra un aviso de propuestas recibidas. Se actualiza al abrir, al recuperar foco y cada minuto mientras la app está visible. «Avisarme» sigue siendo una prioridad y un aviso dentro de Intercambios; no es una notificación push.
- La migración aplicada `20261231033503_trade_acceptance_notice.sql` guarda cuándo quien propuso vio una aceptación. Inicio e Intercambios avisan que ya tiene la carta nueva; el aviso permanece entre sesiones y dispositivos hasta abrir la colección o marcarlo visto. Se actualiza al volver a la app, por difusión en tiempo real cuando está conectada y mediante la consulta periódica. Sigue siendo un aviso dentro de la app, no una notificación push del teléfono.

## Comprobaciones realizadas

- `npm run build` terminó correctamente con TypeScript y Vite.
- `npm run test:backend` aplicó las migraciones en una base local desechable.
- `npm test`: 182 pruebas de interfaz aprobadas, incluidas las del recorrido y del aviso de aceptación.
- `npm run test:backend`: 33 grupos aprobados, incluido `trade_mvp.sql`.
- `npm run test:backend:native`: 41 grupos aprobados, incluidas dos aceptaciones simultáneas que competían por la misma copia; solo una se completó.
- Revisión visual local a 320 y 390 px con datos ficticios: lista, elección de persona con nombre largo, carta propia y resumen. No hubo desbordamiento horizontal y la carta desconocida mantuvo su dorso abstracto. Se retiró la vista temporal usada para esta comprobación.
- El plazo de prueba es 48 horas y aparece en la revisión y en las propuestas pendientes. Es una decisión provisional de implementación; el usuario no acordó un número.
- Verificación remota: la lista permitida contiene exactamente `pruebas@familia.cl` y `pruebas2@familia.cl`, ambas en `familia-2026`. Los snapshots de esas cuentas tienen `tradesAccess=true` y ranking aislado de dos personas. Naviweed tiene `tradesAccess=false`; jugador normal, Naviweed y colección ajena son rechazados por el RPC. `anon` no puede ejecutarlo. La migración no cambió inventarios existentes.
- Con los inventarios remotos existentes se simuló una propuesta y aceptación como `authenticated` dentro de una transacción: devolvió `accepted`. Se hizo `ROLLBACK` y se comprobó que seguían cero participantes activados, cero propuestas nuevas y las mismas cantidades de las dos cartas.
- GitHub Actions completó con éxito backend nativo, interfaz, build y deploy. GitHub Pages respondió HTTP 200 y sirvió los mismos nombres de archivos JS/CSS de la compilación local.
- La prueba del aviso de aceptación pasó en PostgreSQL local y remoto: en Supabase, el remitente pudo marcar una aceptación como vista dentro de una transacción de prueba; el `ROLLBACK` dejó las tres aceptaciones anteriores sin marcar, listas para mostrar el aviso cuando entre a la app.

## Pendiente para cerrar la prueba de uso

1. Probar el recorrido con sesiones de `pruebas@familia.cl` y `pruebas2@familia.cl` en móvil: activar, proponer, aceptar/rechazar y ver inventarios actualizados. La comprobación remota de permisos por SQL no reemplaza ese recorrido con sesiones reales. Con solo dos cuentas no se puede probar el estado de varios oferentes reales.
2. Iterar el diseño y corregir cualquier error observado. Habilitar otras cuentas requiere una decisión posterior explícita del usuario.

## Riesgos detectados para el siguiente turno

- La UI llama `trade_mvp_state`, `trade_partners`, `list_trades` y los RPC de mutación; la migración debe existir antes del frontend. Esta secuencia ya se respetó.
- El SQL de propuesta usa la tabla histórica `private.test_trades` con `flow_version=2` para conservar el historial. La interfaz lista solo esa versión. La migración cancela pendientes viejas, no las elimina.
- El plazo de **48 horas** es una decisión de implementación provisional; el usuario no acordó un número en el diseño inicial.
- La «coincidencia» se comprueba en ambos sentidos al proponer y otra vez al aceptar. Si otra propuesta consume la última copia, la segunda se cierra sin transferir cartas.
- `TradeMvpView.tsx` muestra la imagen de la carta propia cuando existe y conserva el dorso abstracto para la carta desconocida.

## Estado de cambios

La carpeta de trabajo es `/Users/rodrigovilches/Documents/NAvidapp/app`; la ubicación anterior `outputs/recuerdos` es un respaldo y no debe editarse en paralelo. Al retomar, comprobar `git status --short`, el último workflow de GitHub Pages y la versión de migración `20261231031416` antes de ampliar el acceso.
