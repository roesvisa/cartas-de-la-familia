# Sorteo de sobres: reglas y validación

## Fuente de verdad

`private.pack_draw_config()` en PostgreSQL fija: 3 cartas, pesos Común/Rara/Especial 70/25/5, máximo 2 copias de la misma identidad y garantía de 1 nueva después de 2 sobres sin progreso. El cliente real solo envía `cid` y `pid` a `public.open_pack`; no envía cartas, probabilidades, semillas ni contadores.

Cada extracción escoge primero una rareza ponderada entre las disponibles y luego una carta uniforme de esa rareza. Se excluyen `available_in_packs=false` y las identidades elegidas dos veces. Una categoría vacía pierde su peso solo para esa extracción; los demás pesos se normalizan proporcionalmente. No se usan imágenes para determinar disponibilidad. Un catálogo de menos de dos identidades habilitadas produce un error y conserva el sobre.

`memberships.consecutive_duplicate_packs` empieza en 0, tiene CHECK no negativo y solo cambia en una apertura confirmada. Se compara contra el inventario anterior, incluyendo asignaciones manuales. Con contador 2 se reserva una faltante ponderada, se sortean dos cartas normales y se mueve la garantizada a una posición uniforme. La información de la garantía permanece interna; el RPC no la devuelve. El segundo ejemplar de una carta nueva se registra como duplicado, sin perder el progreso del sobre completo.

Si se completa el catálogo habilitado, el contador vuelve a cero. Aperturas posteriores completas no acumulan garantías. Si se habilitan cartas nuevas empieza un nuevo ciclo desde ese estado. Asignaciones manuales no ejecutan ningún trigger del contador.

## Integridad y seguridad

Se mantiene el bloqueo `FOR UPDATE` de la membresía (usuario+colección), antes de bloquear el sobre. Dos dispositivos se serializan sobre el mismo inventario y contador. Si el sobre ya está abierto se devuelve su resultado, sin sortear ni actualizar inventario/contador otra vez. Se mantienen el contrato RPC, reposición diaria y ranking temporal existentes.

Toda apertura es una transacción PostgreSQL: cualquier fallo revierte consumo, premios, contador y cambios de reposición hechos por esa solicitud. Los auxiliares están en `private`, sin EXECUTE para PUBLIC/anon/authenticated; no se añade una tabla accesible ni permisos de escritura. Producción utiliza `extensions.gen_random_bytes`, no una semilla controlada por el navegador.

## Catálogo vigente (30/11/2026)

Distribución aplicada en Supabase: **16 Comunes / 10 Raras / 4 Especiales** (30 cartas).

- Común: `moment-1` a `moment-16`.
- Rara: `moment-17` a `moment-26`.
- Especial: `moment-27` a `moment-30`.

Cambios aplicados con autorización: `moment-3` y `moment-7` tenían la rareza `común` (minúscula), que el sorteo rechazaba con "Rareza no configurada"; quedaron como `Común`. `moment-17` y `moment-18` pasaron de Común a Rara para llegar a 16/10/4. El orden definitivo de las cartas aún no está decidido y puede reasignarse.

Habilitadas en sobres: `moment-1` a `moment-9`, todas Comunes. Mientras solo haya Comunes habilitadas, cada extracción normal es Común (los pesos se redistribuyen).

La propuesta anterior (`moment-30`: Especial → Rara) quedó descartada.

## Pruebas sin consumir sobres reales

```sh
npm ci
npm run test:backend
npm run test:backend:native
npm test
npm run build
```

`test:backend` inicia PostgreSQL WASM (PGlite) desechable, recrea el esquema de las migraciones y ejecuta `isolation.sql`, `ranking_ties.sql`, `daily_packs.sql`, `weighted_packs.sql` y la simulación SQL. `auth.uid()` y roles se emulan localmente: no se prueban el servicio de login ni JWT remotos.

`test:backend:native` usa PostgreSQL 17 nativo temporal en 127.0.0.1:55439, añade conexiones independientes para probar reintentos simultáneos y aperturas simultáneas de sobres distintos cuando el contador está en 1. Requiere ejecución sin restricciones de memoria compartida; se ejecuta además en GitHub Actions. No necesita Docker, credenciales ni conexión con Supabase. El servidor se detiene al terminar. Ninguna prueba abre sobres de producción.

La demostración antigua del frontend no es un simulador de estas probabilidades; para validar reglas se usan exclusivamente estas pruebas contra el SQL del servidor.

## Simulación reproducible

`pack_simulation.sql` ejecuta el mismo motor SQL, con un PRNG con semilla 0.20261129 SOLO en la base local. Catálogo 16/10/4 y 1.000 inventarios independientes. Incluye 60.000 extracciones base, normalización de rarezas vacías y garantía entre faltantes. Los resultados se guardan en `docs/pack-simulation-results.json`. La secuencia puede variar entre versiones de PostgreSQL, por lo que las pruebas usan tolerancias estadísticas, no valores idénticos por plataforma.

Resultados (16/10/4, 30.232 sobres, todo el catálogo habilitado):

| | Común | Rara | Especial |
|---|---|---|---|
| Sorteo normal observado | 70,042 % | 24,918 % | 5,040 % |
| Efectivo incluyendo garantías | 68,021 % | 25,613 % | 6,366 % |

- Promedio para 10 distintas: 4,46 sobres (mediana 4).
- Promedio para 20 distintas: 11,82 sobres (mediana 12).
- Promedio para 30 distintas: 30,23 sobres (mediana 30; p90 35).
- Máximo sin progreso mientras faltan elegibles: 2 sobres.
- Sobres completamente repetidos: 37,4 %; sobres con garantía activada: 14,6 %.

La frecuencia base y la frecuencia efectiva son distintas: al final, la garantía puede aumentar el porcentaje efectivo de Especiales. La simulación no garantiza duraciones personales ni modifica producción.

## Archivos y funciones

Migración: `20261129123744_weighted_pack_draws.sql`. Nueva columna en memberships; nuevas funciones privadas `pack_draw_config`, `pack_random`, `pick_pack_card`, `draw_pack`; se sustituye solo `private.open_pack`. `public.open_pack`, `collection_snapshot` y `replenish_packs` conservan definición y contrato.

No se modifica UI, fotos, Storage, auth, perfiles, usuarios, catálogo ni cantidades existentes. La configuración no necesita un despliegue nuevo del frontend para empezar a regir una vez aplicada la migración.
