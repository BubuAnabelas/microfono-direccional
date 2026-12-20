# Comparación de métodos de limpieza (voz detrás de una puerta)

Casos generados con `sim/puerta.mjs` (semillas 5000 a 5999, ninguno se usó para ajustar). Métricas: STOI y ESTOI (0 a 1, más es más entendible). ESTOI es la más confiable cuando hay mucho ruido.

## Celular en el aire, 1000 casos

| Método | STOI | ESTOI | Casos que mejoran (ESTOI) |
|---|---|---|---|
| Sin procesar | 0,411 | 0,211 | — |
| Filtro Wiener anterior | 0,412 | 0,214 | 616 |
| OM-LSA (Cohen 2001) | 0,401 | 0,237 | 900 |
| OM-LSA + peine de armónicos (tono estimado) | 0,399 | 0,238 | 901 |
| OM-LSA + peine de armónicos (tono real, oráculo) | 0,388 | 0,242 | 914 |
| RNNoise | 0,302 | 0,180 | 353 |
| GTCRN | 0,410 | 0,206 | 476 |
| **DTLN** | **0,440** | **0,251** | 733 |

## Celular apoyado en la puerta, 1000 casos

| Método | STOI | ESTOI | Casos que mejoran (ESTOI) |
|---|---|---|---|
| Sin procesar | 0,767 | 0,593 | — |
| Filtro Wiener anterior | 0,768 | 0,589 | 438 |
| OM-LSA | 0,777 | 0,614 | 831 |
| **DTLN** | **0,813** | **0,661** | 846 |

En 200 casos de entrenamiento también se probaron Silero VAD como compuerta (empeora: ESTOI 0,222 contra 0,231), la probabilidad de voz de RNNoise como compuerta (casi neutra) y extensión de banda por plegado espectral (neutra).
