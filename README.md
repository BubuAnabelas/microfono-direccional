# Micrófono direccional

Webapp educativa para entender las ondas de sonido y cómo se vuelve direccional un micrófono.

- **Simulador de haz:** arreglo virtual de 2 a 16 micrófonos con beamforming *delay-and-sum* real (Web Audio). Arrastrá las fuentes, apuntá el haz y escuchá con auriculares.
- **Escuchar a distancia:** grabá con el celular y se autoajusta: calibración con un tono agudo (detecta si hay dos micrófonos reales y su separación), banda útil, modos (voz al aire libre, voz detrás de una puerta, todos los sonidos), reducción de ruido Wiener con decisión dirigida y compuerta entre palabras, ganancia y dirección de las fuentes (GCC-PHAT + delay-and-sum), convertida a rumbos reales (N, NE…) con la brújula del celular y confirmada al girarlo 90°. Espectrogramas antes y después, reproducción A/B y descarga WAV.
- **En grupo:** un celular crea una sala con un código de 4 letras, los demás se unen (PeerJS/WebRTC), el anfitrión toca “Sincronizar y grabar” y todos arrancan juntos (desfase de reloj medido por la red); al detener, las grabaciones llegan solas al anfitrión. Sin internet hay un modo manual. De 2 a 8 celulares graban a la vez y cada uno emite un pitido con su propia firma. Con los pitidos se miden las distancias entre celulares (método BeepBeep, sin depender de que los relojes coincidan), se sincronizan los relojes, se arma el mapa (MDS) y se busca la fuente (SRP-PHAT). Después se elige el mejor celular o la suma alineada.
- **[construir.html](construir.html):** página aparte para simular (óptica física de Kirchhoff para el plato, tubo de interferencia para el cañón, retardo y suma para el arreglo) y construir una parábola, un micrófono de cañón y un arreglo de micrófonos. Incluye diseñador de parábola, dónde va el micrófono y por qué una parábola, calculadora de alcance y plantilla de gajos en SVG a tamaño real.
- **Parábola:** calculadora de ganancia `20·log10(π·D/λ)`.
- **Micrófono láser:** animación de la ventana que vibra y desvía el rayo.
- **Hacelo en casa:** experimentos con paraguas, cono de cartulina y dos micrófonos.

El micrófono solo funciona en un contexto seguro (https o localhost), por ejemplo con GitHub Pages.
Es un solo archivo `index.html`, sin dependencias ni build.

## Simulación de voz detrás de una puerta

`sim/puerta.mjs` genera 1000 casos al azar (voces sintéticas, puertas con ley de masa y rendija, reverberación, ruidos de ambiente, zumbido, otras voces, micrófono del celular) y mide la inteligibilidad con una métrica tipo STOI (0 a 1), usando el mismo código de procesamiento de `index.html`. Los ajustes del modo "puerta" se buscaron en 300 casos y se validaron en otros 700.

| Validación (700 casos) | STOI |
|---|---|
| Sin procesar | 0,408 |
| Ajustes anteriores | 0,372 |
| Ajustes nuevos | 0,410 (mejora en 618 de 700 casos) |

Con el celular apoyado en la puerta (simulado: capta la vibración y el ruido del aire llega 15 a 22 dB más bajo) la inteligibilidad sube a 0,77–0,78. Un realce de armónicos que sigue el tono de la voz se probó y empeoró los resultados, así que se descartó.

```
node sim/puerta.mjs 1000 300 100      # búsqueda y validación, escribe sim/resultados.json
node sim/puerta.mjs probar 1000 '["crudo",{}]' contacto
```

## Comparación con redes neuronales y otros métodos

`sim/comparar.mjs` prueba RNNoise, GTCRN, DTLN, Silero VAD, OM-LSA, un peine de armónicos y extensión de banda sobre los mismos casos simulados, con STOI y ESTOI. Resultados en [sim/comparacion.md](sim/comparacion.md). El modo "puerta" de la página usa ahora DTLN (modelos en `modelos/`, licencia MIT de Nils L. Westhausen) con onnxruntime-web, y OM-LSA si la red no carga.

## Varios celulares en grupo

`sim/grupo.mjs` simula habitaciones de 6–10 × 4–7 m con 3 a 6 celulares, una fuente de ruido con reverberación, relojes que arrancan hasta 3 s desfasados y derivan ±40 ppm, y la voz al aire o entrando por una puerta. Resultados en 200 habitaciones ([sim/resultados-grupo.json](sim/resultados-grupo.json)):

| | |
|---|---|
| Celulares identificados por su pitido | 200 de 200 |
| Error de distancias entre celulares | mediana 4,7 cm, p90 8 cm |
| Error del mapa | mediana 3,3 cm |
| Error de la ubicación de la voz | mediana 1,5 m (p90 6,8 m) |

| ESTOI | Mejor celular procesado | Suma alineada procesada | Suma con alineación perfecta |
|---|---|---|---|
| Sin puerta | 0,518 | 0,507 | 0,564 |
| Con puerta | 0,453 | 0,435 | 0,466 |

La geometría sale muy bien. La suma solo le gana al mejor celular cuando la alineación es perfecta, porque con ruido reverberante el retardo de la voz entre celulares se estima con error. Por eso la página ofrece las dos opciones.

```
node sim/grupo.mjs 200   # escribe sim/resultados-grupo.json
```

### Pitidos finales para sincronizar mejor

En la sala, al tocar “Detener y juntar” cada celular pita otra vez en su turno. Con los pitidos del principio y del final se mide cuánto se adelantó o atrasó cada reloj (error mediano 0,3 partes por millón en la simulación), se remuestrea cada grabación y se usa un retardo fijo por celular. En 60 habitaciones simuladas ([sim/resultados-sincro.json](sim/resultados-sincro.json), `node sim/sincro.mjs 60`):

| ESTOI | Mejor celular | Suma (antes) | Suma con pitidos finales | Suma con alineación perfecta |
|---|---|---|---|---|
| Sin puerta | 0,513 | 0,518 | 0,540 (gana en 20 de 29) | 0,572 |
| Con puerta | 0,421 | 0,427 | 0,443 (gana en 22 de 31) | 0,445 |
