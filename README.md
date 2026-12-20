# Micrófono direccional

Webapp educativa para entender las ondas de sonido y cómo se vuelve direccional un micrófono.

- **Simulador de haz:** arreglo virtual de 2 a 16 micrófonos con beamforming *delay-and-sum* real (Web Audio). Arrastrá las fuentes, apuntá el haz y escuchá con auriculares.
- **Escuchar a distancia:** grabá con el celular y se autoajusta: calibración con un tono agudo (detecta si hay dos micrófonos reales y su separación), banda útil, modos (voz al aire libre, voz detrás de una puerta, todos los sonidos), reducción de ruido Wiener con decisión dirigida y compuerta entre palabras, ganancia y dirección de las fuentes (GCC-PHAT + delay-and-sum), convertida a rumbos reales (N, NE…) con la brújula del celular y confirmada al girarlo 90°. Espectrogramas antes y después, reproducción A/B y descarga WAV.
- **Parábola:** calculadora de ganancia `20·log10(π·D/λ)`.
- **Micrófono láser:** animación de la ventana que vibra y desvía el rayo.
- **Hacelo en casa:** experimentos con paraguas, cono de cartulina y dos micrófonos.

El micrófono solo funciona en un contexto seguro (https o localhost), por ejemplo con GitHub Pages.
Es un solo archivo `index.html`, sin dependencias ni build.
