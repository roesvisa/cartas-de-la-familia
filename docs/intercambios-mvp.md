# Intercambios: decisiones, MVP de prueba y versión 2

Estado: diseño acordado para sustituir la prueba anterior. Este documento es la fuente de continuidad para el nuevo flujo; comprobar el código y las migraciones antes de afirmar que cada parte está publicada.

## Alcance y cuentas

- El MVP se prueba únicamente en `pruebas@familia.cl` y `pruebas2@familia.cl`, ambas asignadas a `familia-2026`. La base también registra `pruebaweed@familia.cl` para Naviweed, pero no forma parte de esta prueba de intercambios. La autorización debe verificarse en el servidor, no solo ocultar la navegación.
- No se abre a jugadores reales ni se mezclan colecciones. Las cartas privadas de Cumpleaños quedan fuera.
- Los inventarios de prueba están aislados de los reales. Los datos de prueba existentes pueden cambiar; consultar la base antes de asumir cantidades.
- Se mostrará primero a estas cuentas para iterar el diseño y las reglas; habilitar jugadores será una decisión posterior explícita.

## Decisiones del MVP

1. Cada usuario activa una vez su participación. Esa autorización permite buscar sus repetidas y sus cartas faltantes dentro de la misma colección. Puede desactivarla; no publica cartas una por una. Una repetida nueva queda disponible para buscar coincidencias sin ejecutar ningún intercambio.
2. La entrada principal se ordena **por cartas que me faltan**, no por personas. Se ven todas las faltantes. Primero aparecen las que tienen al menos una coincidencia recíproca vigente; luego las que todavía no pueden intercambiarse. Se distingue «nadie tiene una repetida» de «hay repetidas, pero no tienes una carta compatible para ofrecer» sin exponer la identidad de personas no compatibles.
3. Al abrir una carta disponible, se muestran solo las personas participantes que tienen una repetida de ella **y** necesitan al menos una de mis repetidas de igual rareza. Si varias personas ofrecen la misma carta, yo elijo a cuál proponerle el cambio. Puede existir también una entrada por persona que use las mismas coincidencias, pero la vista principal sigue siendo la carta.
4. Después de elegir persona, la app muestra solo mis repetidas elegibles que esa persona necesita. Elijo una y envío una propuesta con dos cartas exactas. La otra persona recibe aviso y acepta o rechaza. El intercambio no se ejecuta al enviar.
5. Una carta por una carta; misma colección y misma rareza; **ambos reciben una carta que no tenían**; cada uno entrega solo una repetida y conserva al menos una copia. El ranking se recalcula por únicas de la colección después de aceptar.
6. Antes de aceptar, el servidor vuelve a verificar participación, pertenencia, rareza, inventarios y copias. La transferencia de ambas cartas es una transacción atómica. Si una copia ya no está disponible, se explica y no se mueve ninguna carta. Una propuesta pendiente puede cancelarse, rechazarse o vencer. Si compite con otra por la misma copia, solo una puede completarse.
7. La lista puede mostrar número, título y rareza de una carta desconocida; su arte frontal debe permanecer oculto hasta obtenerla para conservar la sorpresa. No usar el arte real con desenfoque como protección.
8. «Avisarme» marca una carta faltante prioritaria. Las coincidencias recíprocas se detectan para todas las faltantes; la prioridad controla avisos de oportunidad fuera de la lista, no el descubrimiento. Una propuesta recibida **siempre** genera aviso, independientemente de esa marca. Agrupar oportunidades para evitar un aviso por cada combinación.
9. Si la colección está completa, el MVP felicita al usuario. Ya no tendrá coincidencias recíprocas normales; la opción de ayudar queda para versión 2.

### Recorrido principal

`Intercambios → activar participación (primera vez) → cartas faltantes (disponibles primero) → carta → personas compatibles → persona → mis repetidas compatibles → resumen de ambas cartas → enviar propuesta → destinatario acepta/rechaza → resultado e inventarios actualizados`.

### Estados y mensajes mínimos

| Estado | Conducta |
| --- | --- |
| Nadie ofrece la faltante | Seguir mostrándola en «Aún no puedes intercambiar»; sin llamada a proponer. |
| Hay repetidas, pero no puedo corresponder | Mostrar motivo general; no mostrar oferentes como opciones. |
| Varios oferentes | Agrupar por carta y dejar elegir persona. |
| Propuesta recibida | Aviso propio, detalle de ambas cartas, aceptar o rechazar. |
| Propuesta enviada aceptada | Avisar a quien propuso que ya recibió la carta nueva. Mantener el aviso en Inicio e Intercambios hasta que lo vea; abrir su colección desde Inicio. |
| Propuesta enviada | Pendiente, ver detalle y cancelar. |
| Copia consumida, participación desactivada o vencimiento | Cerrar o invalidar la propuesta con explicación; no hacer media transferencia. |
| Álbum completo | Felicitación y sin coincidencias normales en esa colección. |

## Versión 2 acordada, fuera del MVP

Tras completar una colección, el usuario podrá activar «Quiero seguir ayudando» **para esa colección**. Sus repetidas aparecerán a quienes las necesitan. Una propuesta seguirá siendo una carta por una, pero se podrán aceptar rarezas distintas: quien ayuda ve las dos cartas exactas y acepta expresamente, incluso si la que recibe ya la tiene. Siempre conserva una copia de cada carta; su ranking no aumenta por recibir otra repetida. No se envían alertas por cada combinación de ayuda: sí por una propuesta concreta. Podrá desactivar el modo; nuevas propuestas dejan de aparecer y las pendientes se cierran. No mezclar colecciones. Regalar una carta sin recibir otra y negociar varias por una quedan fuera de la versión 2 descrita.

## Alternativas conversadas y descartadas para este MVP

| Alternativa | Decisión |
| --- | --- |
| Publicar manualmente cada repetida o crear un tablón de ofertas abiertas | Descartado como camino principal: excluye a quien no entra a publicar y añade trabajo. Participación de una vez + descubrimiento automático. |
| Intercambiar automáticamente al detectar coincidencia o aceptar la primera respuesta a una oferta | Descartado: se quiere elegir a quién ayudar y que la persona destinataria acepte. |
| Empezar exclusivamente por personas | No como entrada principal; la intención inicial suele ser conseguir una carta. Una ruta por persona puede convivir después. |
| Mostrar solo faltantes intercambiables | Descartado: se deben ver también las faltantes que aún nadie puede cambiar. |
| Mostrar todos los oferentes aunque yo no tenga qué darles | Descartado como opción de propuesta; la lista de personas se limita a coincidencias recíprocas. |
| Avisar apenas alguien tiene una repetida, aun sin reciprocidad | Descartado: crea expectativas falsas. |
| Avisos intrusivos para cada coincidencia | Descartado: «Avisarme» prioriza cartas; propuestas recibidas siempre avisan. |
| Sistema antiguo de puntos 1/3/6, hasta seis cartas por lado y selección de ambos lotes | Deprecado. No satisface el flujo nuevo de una carta por una, igual rareza, ambas nuevas y carta primero. Su código/migraciones históricas no son especificación vigente. |
| Ayuda tras completar, rarezas distintas, «cualquier repetida» y regalos | Ayuda con rarezas distintas pasa a versión 2; «cualquier repetida» requiere reglas de consentimiento y se pospone; regalos fuera de alcance. |

## Diferencia con el código de prueba anterior

La implementación previa está en `src/ui/TradesView.tsx` y en las migraciones `20261227220000_card_trades.sql`, `20261227223000_trades_test_accounts_only.sql` y `20261227230000_test_account_real_trading.sql`. Comienza por persona, permite lotes y compara puntos; la selección «Solo cartas que no tengo» es opcional. Las tablas de prueba `private.test_trades` y `private.test_trade_inventories` preservan historial e inventarios aislados. **No reutilizar las reglas antiguas para nuevas propuestas.** Deprecar los RPC antiguos para impedir que un cliente desactualizado siga creando cambios con puntos. No borrar historial ni alterar inventarios existentes por el rediseño.

## Plan de implementación y verificación

1. Diseñar en móvil los estados: activación, lista carta primero, carta sin coincidencia, varias personas, selección de la carta propia, revisión, recibidas/enviadas y resultado. Revisar 320 y 390 px, texto largo, teclado, toque y accesibilidad. Usar datos ficticios en las vistas de diseño.
2. Crear RPC y almacenamiento nuevos o migración compatible para participación, búsqueda recíproca, prioridades y propuestas una por una. Aislar las dos cuentas autorizadas. Rechazar en servidor los RPC antiguos de puntos; no eliminar historial antiguo.
3. Probar backend: permisos por cuenta/colección, misma rareza, ambos nuevos, conservar copia, concurrencia sobre la última repetida, cancelación, rechazo, vencimiento, desactivación y transferencia atómica. Probar interfaz con los mismos escenarios y sin revelar el arte desconocido.
4. Aplicar migración y publicar interfaz solo tras comprobar pruebas y build; verificar con las dos cuentas de prueba y denegación a jugador normal, anónimo y cuenta de prueba de Naviweed. No afirmar despliegue sin confirmar base y GitHub Pages.
5. Iterar textos y diseño con el usuario. Más adelante decidir habilitación pública y avisos de teléfono. Una prioridad guardada y un aviso dentro de la app no equivalen por sí solos a una notificación push del dispositivo: esta requiere infraestructura y permiso del navegador.

## Cuestiones que no se deben inventar al retomar

- Duración exacta del vencimiento de propuestas: elegir y mostrar un plazo durante la implementación de la prueba; no se acordó un número en la conversación.
- Canal definitivo de alertas fuera de la app (push, correo, solo aviso interno): se acordó la **regla de cuándo avisar**, no la infraestructura. Validar capacidad y permisos antes de prometer push.
- Fecha o cuentas de lanzamiento público: no autorizadas. Las únicas cuentas de la primera prueba son las dos indicadas arriba.
