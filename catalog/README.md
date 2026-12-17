# Catálogo de elementos

Los muebles y lámparas que trae la tarjeta, listos para poner por nombre (ver «Elementos propios» en el
[README](../README.md#elementos-propios)):

```yaml
room:
  furniture:
    - { element: sillon, at: [3.7, 0.45], facing: S, color: "#1f9e9a" }
    - { element: sofa, at: [4.5, 2.55], facing: N, size: [2.6, 0.9, 0.85] }   # más largo: se estira
lights:
  - { entity: light.colgante, position: [4.6, 1.5, 2.25], kind: pendant, fixture: lampara_barril }
```

- `muebles.json`: muebles. Sus partes están escritas como expresiones de su tamaño (`W`, `D`, `H`), así que se
  estiran con `size`, y sus colores como `$color` o un tono de él (`$color*0.8`), así que toman el `color` de la pieza.
  Lo que no es de su color (patas, libros, cojines, vidrio) queda con el suyo.
- `lamparas.json`: lámparas para `lights[].fixture`, en el marco de la lámpara (centrado en ella; `CEIL` y `FLOOR`
  llegan al techo y al piso). Las partes con `glow: true` toman el color de la luz.

| Elemento | Qué es | Tamaño (ancho × fondo × alto, m) |
| --- | --- | --- |
| `sofa` | Sofá de tres cuerpos | 2.2 × 0.9 × 0.85 |
| `sillon` | Sillón | 0.75 × 0.75 × 0.8 |
| `silla` | Silla | 0.48 × 0.48 × 1.0 |
| `mesa_comedor` | Mesa de comedor | 1.8 × 1.0 × 0.75 |
| `escritorio` | Escritorio | 1.0 × 0.7 × 0.75 |
| `ropero` | Ropero con espejo | 1.1 × 0.55 × 2.0 |
| `mueble_tv` | Mueble de TV | 1.0 × 0.45 × 0.6 |
| `tv` | Televisor de pared (`z`: la altura de su borde inferior) | 1.23 × 0.05 × 0.7 |
| `alfombra` | Alfombra | 1.7 × 1.0 × 0.01 |
| `repisa_flotante` | Repisas flotantes con libros | 0.65 × 0.25 × 1.7 |
| `repisa_cubos` | Repisa de cubos con juegos | 0.9 × 0.3 × 2.1 |
| `vitrina` | Vitrina | 0.56 × 0.4 × 1.83 |
| `silla_colgante` | Silla colgante (huevo de mimbre en su mástil) | 1.0 × 1.0 × 1.95 |
| `zapatero` | Zapatero | 0.4 × 0.35 × 1.0 |
| `reclinable` | Sillón reclinable | 0.9 × 0.95 × 1.0 |
| `aparador_acuario` | Aparador con acuario | 1.6 × 0.5 × 0.95 |
| `impresora_3d` | Impresora 3D en su mesa | 0.75 × 0.5 × 0.95 |
| `puerta_vidrio` | Puerta de vidrio abierta | 0.8 × 0.04 × 2.0 |
| `escalera_mascota` | Escalera para mascotas (4 peldaños con alfombra; el alto atrás) | 0.42 × 0.6 × 0.42 |
| `lampara_barril` | Colgante de papel con aletas (lámpara) | 0.2 × 0.2 × 0.27 |
| `lampara_globo` | Lámpara de pie con globo de aletas (lámpara) | 0.3 × 0.3 × 1.75 |

Para sumar uno: agregarlo al JSON (las partes como en el README), correr `pnpm test` (el test «the catalog» lo
coloca y revisa) y mirarlo en el harness. Un elemento de una sola casa va mejor en un archivo de esa casa
(`room.element_files`) que aquí.
