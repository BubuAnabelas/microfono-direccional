# Micrófono direccional

Webapp educativa para entender las ondas de sonido y cómo se vuelve direccional un micrófono.

- **Simulador de haz:** arreglo virtual de 2 a 16 micrófonos con beamforming *delay-and-sum* real (Web Audio). Arrastrá las fuentes, apuntá el haz y escuchá con auriculares.
- **Tu micrófono:** filtro de banda, amplificación con limitador, forma de onda, espectro y haz estéreo si el dispositivo da dos canales.
- **Parábola:** calculadora de ganancia `20·log10(π·D/λ)`.
- **Micrófono láser:** animación de la ventana que vibra y desvía el rayo.
- **Hacelo en casa:** experimentos con paraguas, cono de cartulina y dos micrófonos.

El micrófono solo funciona en un contexto seguro (https o localhost), por ejemplo con GitHub Pages.
Es un solo archivo `index.html`, sin dependencias ni build.
