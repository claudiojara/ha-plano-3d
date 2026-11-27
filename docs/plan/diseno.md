# Plan de diseño (noviembre 2026)

Origen: análisis de diseño hecho por Fable el 13-11-2026 (página privada del dueño). El dueño aprobó hacer
todas las etapas **menos pixel art**, que queda para el final como prueba de concepto.

Rama: `diseno` (sale de `un-solo-camino`). Una etapa = uno o varios commits chicos; al cerrar cada etapa,
`dist/` reconstruido y todo pusheado.

## Reglas para todas las etapas

- **La tarjeta es para cualquiera.** Nada del dueño en `src/` (salvo `src/examples/`, que no entra al bundle).
  Lo que hoy está fijo en código y es de la casa del dueño pasa a la config, con valores genéricos por defecto,
  y la config del dueño (`src/examples/example-home.ts`, `docs/examples/example-home.yaml`) lo declara para no perder nada.
- **Rendimiento:** con la sala quieta no se redibuja nada (render bajo demanda). Ningún efecto continuo salvo
  mientras dura una animación corta o mientras un efecto opcional está activo, y todos se apagan en `power_saving`.
  No se agregan postprocesos a pantalla completa, sombras reales ni partículas permanentes.
- **Accesibilidad:** se mantiene lo que hay (aria, foco, teclado, `prefers-reduced-motion`). Áreas táctiles ≥ 44 px.
- **Luces reales:** nada lúdico ni decorativo cambia luces reales sin una acción explícita de la persona.
- **Compatibilidad de config:** las claves existentes siguen funcionando igual. Si se depreca algo, sigue
  aceptándose. Los fixtures `test/fixtures/example-home-resolved.json` y `example-home-actions.json` no se tocan
  salvo para **agregar** campos nuevos (los valores existentes deben quedar idénticos); explica cada cambio en el commit.
- **Puertas de calidad por commit:** `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm build`
  (y `dist/ha-plano-3d-card.js` commiteado, CI falla si está desactualizado). Tests nuevos para la lógica pura.
- **Documentación:** README (y la guía `docs/guia/guia.html` cuando cambie algo que muestra) al día con las
  claves nuevas, en español; el README puede ganar una versión en inglés en la etapa 0.

## Etapa 0 — antes de publicar

1. **i18n es/en.** Todos los textos de la tarjeta y del editor salen de un diccionario (`src/i18n.ts` o similar)
   según `hass.language` (o `hass.locale.language`): `es*` → español, el resto → inglés. Formato de números con
   la configuración regional de HA. Tests: que las dos lenguas tengan las mismas claves.
2. **Sacar el contenido del dueño de `src/`:**
   - eventos y mascotas del Modo vivo (`src/live-mode.ts`: juegos de mesa, Gato, Perro, Cachorro…) → config
     (`live:` con eventos/mascotas), con un conjunto genérico por defecto;
   - `PROGRAM_SECTIONS` de `src/menu-tabs.ts` (Halloween/Luces/Juegos) → derivado de las secciones que trae la config;
   - `SHADOWED` de `src/shading.ts` (nombres de muebles) → propiedad del mueble en la config de la habitación
     (p. ej. `shadow: whole | cluster`), con el ejemplo del dueño declarándolo;
   - textos fijos como el aria-label «Luces de la sala» → genéricos/i18n.
3. **Barra de 3 botones** (Escenas, Luces, Vista) con estado activo visible cuando su menú está abierto,
   áreas táctiles 44–48 px; en escritorio con texto, en móvil barra inferior. Simulación y Reset salen de la
   barra (Simulación → Vista › Avanzado; Reset/centrar → Vista, y un botón «centrar» solo cuando la cámara se movió).
4. **Móvil:** quitar el chip global de presencia (las etiquetas de zona ya lo dicen), la ayuda «Arrastra para
   girar…» solo hasta la primera interacción (recordado), hoja inferior con dos alturas (media ~45 % y completa,
   con asa y borde difuminado si hay más contenido), y reencuadre de cámara (`setViewOffset`) para que la sala
   quede visible en el área libre al abrir un panel u hoja.
5. **Luz nocturna mínima:** cuando la luz total es baja, subir el relleno hemisférico con un tinte frío, para
   que una sala con todo apagado se lea (sin lavar las luces encendidas).
6. **Estado vacío:** sin luces, la ayuda invita a abrir el editor en vez de hablar de YAML.
7. Ruleta en simulación: no dejar un callejón sin salida (o se simula, ver etapa 5, o el botón no aparece).

## Etapa 1 — menús completos

- Escenas con dos pestañas: **Luces** (Modos y Programas, con «En curso» + Detener) y **3D** (Modo vivo,
  lanzar ahora, ambiente: lluvia, calabaza…).
- Shows de TV al panel de la TV («Pantalla 3D»); figuras de la impresora al tocar la impresora.
- Vista por secciones: Cámara (vistas guardadas, órbita, centrar), Mostrar (zonas, lecturas), Aspecto
  (segmentado Auto/Día/Noche, viñeta), Avanzado (Ahorro, Simulación).
- Editor visual: secciones plegables (Habitación, Luces, TV, Sensores, Escenas, Menús, Opciones), componentes
  de HA (`ha-form`/selectores, `ha-expansion-panel`), cada luz como fila que se expande.
- Config nueva: `menu:` para ocultar partes (`simulation: false`, `live: false`, `views: false`…) y
  `tap_action: panel | toggle` (global y por luz; por defecto `panel`).

## Etapa 2 — aspecto

- Tokens de tema: la UI sobre la escena es oscura a propósito; en modo Día con tema claro, el fondo del
  escenario usa el fondo de tarjeta del tema. Contraste revisado en ambos temas.
- Calma en reposo: lecturas en una tira compacta; menos elementos a la vista.
- Saturación: bajar 15–20 % lo que las luces puntuales tiñen muros y subir la emisión de la pantalla de la lámpara.
- Contorno en la lámpara seleccionada; pulso breve cuando una luz cambia desde fuera; rebote corto al tocar.
- Sombras de contacto bajo lámparas de pie.
- Mancha de sol por la ventana según `sun.sun` (elevación/azimut), actualizada cada minuto.
- Clima en la ventana automático desde una entidad `weather` (lluvia ya existe; nieve, niebla), apagado en ahorro.
- Modo ahorro: `MeshLambertMaterial` para muros/piso/muebles.

## Etapa 3 — más dispositivos

Persianas/cortinas (`cover`) que se mueven en la ventana, puertas y ventanas (`binary_sensor` door/window),
`climate` (aire acondicionado como mueble), `switch`/`fan` tocables. Cada uno configurable y con su panel.

## Etapa 5 — lo lúdico

- Habitantes que reaccionan al estado real (presencia, luces apagadas, TV), configurables (nombre, especie,
  color), basados en el Modo vivo; pausados en ahorro.
- Ruleta propia de la tarjeta (anima luces con `light.turn_on`, funciona en simulación), resultado visible en 3D.
- Decoración por temporada con opción de apagarla.
- Minijuego tipo Simon solo en simulación.
- `fun: false` apaga todo lo lúdico.

## Etapa 6 — segunda vuelta (aprobada el 14-11-2026)

Origen: propuestas de mejoras del 14-11 (estilos con maquetas en un artefacto privado). El dueño eligió:

- **6.0 Estilo plano técnico** (`style: normal | blueprint | blueprint_night`, selector en Vista › Aspecto). En curso.
- **6a Paneles de acción**, todos:
  - un mismo diseño de cabecera para todos los paneles (icono, nombre, estado, «hace cuánto cambió») y un botón
    para abrir la ficha nativa de HA (`hass-more-info`);
  - **Deshacer**: aviso de ~5 s tras una escena, un apagado general o un cambio desde el panel, que vuelve los
    estados anteriores (foto de las luces antes del cambio, como hace la ruleta);
  - **Temporizador** «apagar en 15/30/60 min» en luces y TV, ejecutado por un **script de HA** (sigue andando
    aunque se cierre el navegador). Clave nueva `timer_script:` (opcional; sin ella no aparece). El README trae
    la receta del script; en la casa del dueño se crea en su HA;
  - **Historial en sensores**: mini gráfico de 24 h (temperatura, humedad, luz) y «última vez abierta» en puertas
    y ventanas, vía `history/history_during_period` por WebSocket, pedido solo al abrir el panel;
  - **Cortinas que avisan**: en el panel de la cortina, «si la abres, entra sol hasta las HH:MM» con la geometría
    de `sun-patch.ts`.
- **6b Interacción en el 3D:**
  - panel pegado al objeto (globo junto a la lámpara en escritorio; en el celular sigue la hoja inferior);
  - gestos: arrastre vertical sobre una lámpara = brillo, pulsación larga = panel;
  - selección múltiple (tocar varias o pasar el dedo) con control conjunto de brillo y color.
- **6c Vista 2D desde arriba** como alternativa (no reemplazo): cámara cenital, líneas, todo tocable igual.
  Hecho: `view_mode: 3d | top` (Vista › Cámara › **3D / Desde arriba**, recordado por navegador, Opciones › Vista
  inicial en el editor), `src/top-view.ts` + `SalonScene.setTopView` (README «Vista desde arriba»).
- **6d Información sobre la sala:**
  - **aviso ventana abierta + lluvia** (la ventana pulsa en ámbar; condición de `weather` o sensor de lluvia);
  - **consumo eléctrico**: aparatos con sensor de potencia (config por dispositivo) teñidos según gasto;
  - **temperatura por zona**: tinte suave en el piso interpolado entre sensores ubicados; con uno solo, un tinte
    uniforme suave; sin sensores, nada. (La sala del dueño tiene un solo sensor, hoy no disponible.);
  - **repetir el día**: deslizador de hora que muestra la sala en otro momento (sol + estados históricos de luces,
    cortinas, puertas y TV desde el historial de HA), sin tocar nada real.
  Hecho: `alerts`, `rain_sensor`, `power:` en luces y dispositivos, Vista › Mostrar › Consumo / Temperatura,
  Vista › Avanzado › Repetir el día (`src/rain-alert.ts`, `src/power.ts`, `src/temp-field.ts`, `src/replay.ts`;
  README «Información sobre la sala»).

Orden: 6.0 → 6a → 6b → 6c → 6d, un agente por etapa, la sesión principal verifica y despliega.

## Al final — prueba de concepto pixel art

`style: pixel` experimental: render target a baja resolución + pase propio (posterizado, Bayer 4×4, contornos
por profundidad). Sin cámara ortográfica por pasos todavía. Solo para evaluar; no se publica como opción estable.
Hecho como `experimental_style: pixel` (el nombre dice que es experimental; `src/pixel-pass.ts`, README «Pixel art
(experimental)»).

## Descartado

Bloom/postproceso en el estilo normal, sombras reales, partículas permanentes, logros y rachas, mascota con
necesidades, fuente pixel en la UI, pixel art por defecto, pixel art sin paleta.
