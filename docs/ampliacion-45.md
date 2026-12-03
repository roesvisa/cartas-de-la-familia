# Ampliación del catálogo a 45 posiciones

Migración: `20261203025114_expand_collection_to_45.sql` (generada por Supabase CLI).
Colección: `familia-2026`. Se agregan moment-31 a moment-45, sin sobrescribir las 30 existentes.

Cada nueva posición tiene título Carta N, categoría **Común provisional**, image_url vacío,
realistic_image_url y realistic_image_position NULL, available_in_packs=false. No se asignan propietarios.
La categoría provisional se puede cambiar manualmente posteriormente; no establece distribución definitiva.
La migración es atómica, rechaza identidades/posiciones conflictivas, verifica el total y es idempotente.
En una repetición conserva también cualquier edición posterior de las posiciones nuevas.

La capacidad de producción ya se deriva de las cartas del snapshot del backend (`cards.length`).
Inicio/Colección consumen progress.total: no requieren constantes nuevas ni cambios de UI.
30 identidades sobre 45 producen 67% redondeado, no colección completa. La demo y sus tests ahora contienen 45.
La grilla conserva tres columnas y su espacio inferior. Se mantiene el estado vacío cuando el usuario no posee cartas.

No se modificaron funciones de sorteo, pesos, garantías, reposición, ranking, tablas de inventario ni Storage.
Para incorporar imágenes: cargar illustrated/moment-31.webp y realistic/moment-31.webp en el bucket cards,
y asociar sus rutas en image_url y realistic_image_url. Repetir para cada ID. Subir una imagen no habilita sorteos:
available_in_packs debe activarse por decisión posterior del administrador.

## Evidencia
- Respaldo privado fuera del repositorio: ../catalog-expansion-backup/before.json y after.json.
- Producción antes: 30; después: 45. Las 30 cartas originales son idénticas campo por campo.
- Inventarios (83 filas), perfiles, membresías, sobres, historial y colección idénticos antes/después.
- Huella de funciones privadas idéntica: 092dd1939e1ff36cd12fe642723dee01.
- Las 15 nuevas cartas están sin imágenes y deshabilitadas.
- Runner backend ejecuta dos veces la migración y comprueba total, conservación y valores provisionales.
- Tests de progreso y UI: 30/45, 45 slots, fallback del slot 45, duplicados separados de únicas.
- Backend local: aislamiento, desempates, reposición, apertura ponderada y simulación: 18 grupos/checks aprobados.
- Revisión visual local a 360x740: tres columnas, scroll hasta 43/44/45 sin taparse por navegación.
- Sesión autenticada en GitHub Pages comprobada: Inicio y Colección muestran 02/45 y slots 31–45.
- No se consumieron sobres reales. Detalle, volteo y aperturas se cubren con pruebas automatizadas.
- No se realizó prueba en teléfono Android físico.
