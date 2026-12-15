# Imágenes en Supabase

Buckets públicos: `avatars` y `cards`. Admiten WebP, JPEG y PNG. No se otorgaron permisos de subida a visitantes: cargar desde el Dashboard con la cuenta administradora.

## Cargar y asociar
1. En Storage, abre el bucket `cards`. Usa la localidad de la carta en cada carpeta (`curacavi`, `maipu`, `nunoa` o `san_javier`).
2. Sube los originales y sus miniaturas en WebP de 300 × 400 px. Puedes repetir el nombre del original en la carpeta de miniaturas.
3. En Table Editor, busca la carta por número en `public.cards`. Guarda en cada columna la ruta con el prefijo `cards/` o la URL pública completa. La asociación es explícita. Subir un archivo por sí solo no cambia la carta.

| Uso | Columna | Ejemplo de valor |
| --- | --- | --- |
| Foto grande | `realistic_image_url` | `cards/realistic/nunoa/cara-24.webp` |
| Foto de la cuadrícula | `realistic_thumbnail_url` | `cards/thumbnails/realistic/nunoa/cara-24.webp` |
| Ilustración grande | `image_url` | `cards/illustrated/nunoa/dorso-24.webp` |
| Ilustración de la cuadrícula | `illustrated_thumbnail_url` | `cards/thumbnails/illustrated/nunoa/dorso-24.webp` |

Las comunes usan el dorso con el símbolo y solo necesitan la foto. Deja en `NULL` cada miniatura pendiente. La cuadrícula usa la imagen grande de esa cara si falta la miniatura o falla su carga. El detalle y la apertura siguen usando los originales. Las cartas bloqueadas no solicitan imágenes de la carta.

Recarga la app tras guardar. Si reemplazas un archivo, usa un nombre versionado y actualiza la ruta para evitar la caché anterior. Las rutas JPG y PNG siguen funcionando. Evita guardar URLs firmadas temporales.

Para los perfiles, sube la foto a `avatars` y guarda `avatars/users/<UUID>.webp` en `profiles.avatar_url`. Sin foto se muestran las iniciales.

## Privacidad (propuesta, no ejecutada)
Un bucket público permite descargar sus archivos a quien conozca la URL, aunque la app requiera login. Para una fase posterior: buckets privados, políticas SELECT para miembros autorizados, resolver URLs firmadas con caducidad y renovarlas en sesión. No incluir service_role en frontend.

## Recuperación
Respaldo local fuera del repositorio: ../image-migration-backup. El bundle antes de la migración contiene el historial completo. `git clone before-cleanup.bundle recuperado` restaura código y recursos. `tar -xzf assets-before-cleanup.tar.gz -C destino` restaura recursos sin tocar producción. Se extrajo y comparó con los originales mediante diff. database-routes.json contiene la respuesta SQL con IDs y rutas anteriores; restaurar únicamente columnas de imágenes por ID, nunca sobrescribir usuarios/inventarios. storage/ conserva los objetos descargados: restaurarlos por Dashboard en el mismo bucket y nombre.

No se autoriza ninguna eliminación con este documento. La lista privada exacta se encuentra en el respaldo local, junto a sus referencias de base de datos. Los archivos de dependencias desconocidas quedan excluidos.
