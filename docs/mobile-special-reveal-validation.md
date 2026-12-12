# Revelación móvil de Especiales

## Alcance

Solo la revelación desde sobres, con viewport de hasta 600 px y puntero principal táctil. Comunes, Raras, escritorio, Colección y Detalle conservan su ruta anterior. No se modifican ilustraciones, fotografías, probabilidades, inventarios, marcos ni estrellas holográficas de las cartas.

## Diagnóstico y cambio

- La apertura del diálogo esperaba un temporizador de 220 ms después del giro. Para Especiales móviles se captura una vez la posición y el ángulo de la carta pequeña, se abre el diálogo antes de pintar y se ejecutan el giro restante y la ampliación en paralelo durante esos mismos 220 ms. El tamaño y posición finales siguen definidos por los estilos originales.
- La celebración anterior montaba 160 estrellas y 130 brasas, con radios de hasta 690 px más caída y desplazamiento. En móvil se usan 56 destellos deterministas: 36 junto al perímetro y 20 distribuidos en el espacio superior/inferior. Las trayectorias se limitan al viewport.
- La celebración queda fuera de las capas 3D, con `pointer-events: none`. Cada destello usa una única animación CSS de transform/opacity; el brillo usa gradientes estáticos, sin blur ni sombras por partícula.
- El gesto móvil conserva los límites y sensibilidad. Reutiliza el RAF del hook existente: los eventos actualizan la última muestra sin cancelar el cuadro pendiente. La anchura se lee antes de escribir estilos y no depende de la escala temporal de entrada.

## Pruebas automatizadas

131 pruebas pasan, incluida la regresión móvil nueva: apertura inmediata, umbral del canto en ambas direcciones (también en deslizamientos rápidos), ampliación y giro simultáneos, cancelación, reduced motion, repetidas/reapertura, un RAF por cuadro sin commits React durante el arrastre y conservación del camino de escritorio/Comunes/Raras. Las pruebas previas de Colección/Detalle también pasan.

Se verifican los puntos iniciales, destino y final de las 56 trayectorias en 360/390/430 px y alturas 560/640/844/932 px. Compilación de producción correcta tras integrar las optimizaciones de la rama principal.

## Comprobación visual y muestreo de cuadros

Prueba local previa a la integración con la rama principal, en el navegador integrado del computador, con fixtures y una imagen SVG local, sin autenticar ni abrir sobres reales. El arnés temporal emuló el media query de puntero táctil según el ancho; no formó parte del build ni se conservó en el repositorio. Se usaron clic y arrastre del navegador. Esto no constituye una medición en hardware Android.

| Viewport | Interacción → diálogo | Mediana RAF | P95 RAF | Intervalos >32 ms / muestras |
| --- | --- | --- | --- | --- |
| 360 × 640 | 7,1 ms | 16,7 ms | 17,6 ms | 0 / 240 |
| 390 × 844 | 7,3 ms | 16,7 ms | 17,7 ms | 0 / 240 |
| 430 × 932 | 7,4 ms | 16,7 ms | 17,7 ms | 6 / 234 |

Muestreo con `requestAnimationFrame` durante 4 segundos desde la interacción. La latencia mide la apertura del diálogo, no el primer píxel presentado por la GPU; el intervalo RAF tampoco garantiza 60 FPS en un teléfono real. Se verificaron visualmente el giro/ampliación, los destellos, el arrastre sin cierre accidental, el marco y la legibilidad.

Las tres medidas conservaron la carta final de 310 × 413,33 px centrada y sin overflow horizontal. En 1024 × 768 px se verificó la ruta anterior: 290 partículas, sin la escena móvil, igual tamaño final. Comunes y Raras mantuvieron la apertura original sin celebración móvil. Falta la comprobación física por el usuario en su Android, idealmente también con imágenes definitivas y caché fría.
