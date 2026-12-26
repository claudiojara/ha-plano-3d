# Plano 3D (ha-plano-3d)

Tarjeta personalizada de Lovelace (`custom:ha-plano-3d-card`) que muestra una habitación en 3D: se gira
360° con el mouse o el dedo, cada luz aparece en su posición real y brilla con su color y brillo **en vivo**,
y al tocarla se abre un panel con los controles que esa luz soporta de verdad. Los cambios van a Home Assistant
y cualquier cambio externo se refleja en la escena al instante. La habitación es configurable (`room:`): un
living genérico o una habitación propia, descrita en la config, y las luces se ubican con el editor.

- La habitación de ejemplo, una sala de estar real, con su mesa de comer,, salió de un mapa isométrico hecho a partir de fotos
  (x este 0–7 m, y sur 0–3,6 m, z arriba 0–2,4 m) y está escrita entera, habitación incluida, en
  [`docs/examples/example-home.yaml`](docs/examples/example-home.yaml).
- La tarjeta no contiene tokens: usa el objeto `hass` que Lovelace le pasa (`hass.states`, `hass.callService`).
- Guía para quien no programa (PDF): instalarla, ubicar las luces con el editor, describir la habitación con Claude Desktop a partir de fotos y usarla día a día: [`docs/guia/guia-salon-3d.pdf`](docs/guia/guia-salon-3d.pdf)
  (fuente `docs/guia/guia.html`; regenerar con `CHROME_PATH=<chromium de Playwright> node docs/guia/build-pdf.mjs`, sus capturas, del harness con la sala genérica y `pnpm dev` corriendo, con `docs/guia/hero-shots.mjs`).

## Arquitectura

| Archivo | Qué hace |
|---|---|
| `src/ha-plano-3d-card.ts` | Elemento Lit: config, `set hass`, marcadores accesibles, panel de controles, envío con *debounce* |
| `src/scene.ts` | Escena Three.js: habitación low-poly, muros con corte, un *rig* por luz (fixture + PointLight + brillo + manchas de luz), OrbitControls, *raycast* |
| `src/blueprint.ts`, `src/blueprint-scene.ts` | `style: blueprint` («Plano técnico»): reglas puras (config, qué estilo se dibuja, cómo se reestiliza cada material) y el pase que cambia materiales, bordes y cuadrícula solo mientras se dibuja |
| `src/top-view.ts` | `view_mode: top` («Desde arriba»): config, preferencia del navegador, encuadre que hace caber la sala y la brújula (puro); la cámara cenital vive en `scene.ts` (`setTopView`) |
| `src/rain-alert.ts`, `src/power.ts`, `src/temp-field.ts` | Información sobre la sala (puro): ventana abierta con lluvia, consumo eléctrico, temperatura por zona |
| `src/replay.ts` | «Repetir el día»: pedidos al historial, pistas compactas por entidad, estado a una hora dada, sol para esa hora (puro) |
| `src/day-file.ts` | «Repetir el día › Descargar»: el archivo del día (`plano-3d-day`, versión 1), sin hosts ni URL ni tokens, y `replayFromFile` que lo lee validado (puro) |
| `src/day-video.ts` | «Grabar video»: formato (MP4 / WebM), bitrate, tamaño, textos y dibujo del rótulo (puros) y `DayRecorder` (`captureStream` + `MediaRecorder`) |
| `video/` | «Video del día»: página aparte (su propio bundle en `video-dist/`, fuera de la tarjeta) que dibuja un archivo del día cuadro a cuadro para un render sin cabeza (HyperFrames) |
| `src/pixel-pass.ts` | EXPERIMENTAL `experimental_style: pixel`: render target chico + pase propio (posterizado, Bayer 4×4, contornos por profundidad) |
| `src/capabilities.ts` | Capacidades reales de la entidad → controles (encendido, brillo, color, temperatura, efectos) |
| `src/color.ts` | Conversiones kelvin/hs/xy → rgb (mismas fórmulas que HA) y color a mostrar según el estado |
| `src/payload.ts` | Construye las llamadas `light.turn_on` / `light.turn_off` |
| `src/layout.ts` | Validación de la config |
| `src/menu-config.ts` | `menu:` (qué partes de los menús se ofrecen) y `tap_action:` (qué hace tocar una lámpara) |
| `src/examples/example-home.ts` | La sala de ejemplo escrita como config completa: la habitación (medidas, aberturas, muebles —librero de juegos, zapatero, mesita, consola con una impresora 3D, aire acondicionado—, cámara, Vistas, impresora, librero, cuadros), luces, FP2, lecturas y TV; igual que `docs/examples/example-home.yaml`. La usan el harness, los scripts y las pruebas, no el bundle |
| `src/room.ts` | `RoomSpec`: la habitación que dibuja la escena (medidas, paredes, muebles, cámara, Vistas y *spots* de la TV, la mesa, el sofá, la impresora…) |
| `src/room-config.ts` | `room:` de la config: la sala incluida (`generic`), validación de una sala propia y qué extras caben en cada sala |
| `src/editor.ts` | Editor visual (`ha-plano-3d-card-editor`): secciones plegables (habitación, luces con «Ubicar», TV, sensores, escenas, menús, opciones); usa `ha-form` y `ha-expansion-panel` o campos simples |
| `src/editor-model.ts` | Lógica pura del editor: cambiar de habitación, agregar/editar/quitar luces sin tocar el resto de la config, dónde queda una luz según la superficie tocada |
| `src/placement.ts` | Protocolo de «Ubicar» entre el editor y la vista previa, y cómo se reconoce la tarjeta del diálogo de edición |
| `src/shelf.ts` | Cajas de juegos de mesa del librero, generadas de forma determinista (una `InstancedMesh`) |
| `src/wled.ts` | Vista en vivo de WLED (WebSocket `{"lv":true}`, tramas binarias), remuestreo de LED y entidades compañeras (velocidad, intensidad, paleta, cantidad de LED, IP) |
| `src/effects.ts` | Simulación de efectos de tiras direccionables (nombres de WLED y efectos integrados de ESPHome), funciones puras por tiempo y semilla |
| `src/presence.ts` | Sensor de presencia (Aqara FP2): zonas y áreas del piso que se iluminan con presencia |
| `src/tv-media.ts` | TV real (`media_player`): qué muestra la pantalla 3D, controles según `supported_features`, llamadas `media_player.*` y su versión simulada |
| `src/readings.ts` | Lecturas (temperatura, humedad, luz, clima exterior) de la tira bajo la sala: formato, entidades caídas, validación |
| `src/panel-header.ts` | La cabecera común de todos los paneles: icono, nombre, estado, «hace N min» y el botón a la ficha de HA |
| `src/group.ts` | Varias luces a la vez: qué controles ofrece el grupo, sus valores y una llamada por lámpara |
| `src/gestures.ts` | Gestos sobre una lámpara: si un arrastre es brillo u órbita, y el brillo que da |
| `src/popover.ts` | «Panel pegado al objeto»: dónde va el globo junto a lo tocado (lado, altura, flecha) |
| `src/windows.ts` | Las ventanas de la habitación como cosas tocables (su id, su sensor, su persiana, hacia dónde miran) |
| `src/window-sun.ts` | «Sol hoy»: tramos de sol por una ventana en el día, el cielo del historial y la frase que lo resume |
| `src/undo.ts` | «Deshacer»: la foto de las entidades antes de un cambio y las llamadas que la devuelven |
| `src/off-timer.ts` | «Apagar en 15 / 30 / 60 min»: `timer_script:`, el contrato con el script de HA y los temporizadores de este navegador |
| `src/history.ts`, `src/history-view.ts` | Las últimas 24 h de un sensor (WebSocket `history/history_during_period`, caché de 5 min) y su gráfico SVG / franja de abierta-cerrada |
| `src/solar.ts` | Posición del sol a cualquier hora (aproximación de NOAA) y cuándo entra sol por una ventana el resto del día |
| `src/feedback.ts` | Cuándo una luz cambió desde fuera de la tarjeta (pulso) y las formas del pulso, el rebote y el contorno |
| `src/sun-patch.ts` | Mancha de sol: dónde proyecta `sun.sun` cada ventana en el piso y las paredes, su color, cuánto deja pasar el clima, lo que tapan persianas y cortinas; `sun:` |
| `src/window-light.ts` | Luz de día junto a cada ventana: el brillo suave en el piso según el clima y la altura del sol |
| `src/virtual-covers.ts` | Persianas y cortinas virtuales (solo en el 3D): su posición por navegador y su entidad inventada |
| `src/weather.ts` | `weather:`: condición de HA → efecto en las ventanas (lluvia, tormenta, nieve, niebla, despejado), la precedencia con la Lluvia manual, el ícono de cada condición y el reloj de los relámpagos |
| `harness/` | Página de desarrollo con un `hass` simulado (nunca toca HA) |
| `scripts/screenshots.mjs` | Capturas con Chrome sin cabeza del harness (escritorio y teléfono) |
| `scripts/real_ha_check.py` | Prueba opcional contra HA real con una sola luz; restaura su estado |
| `scripts/deploy.py` | Sube el bundle a `/config/www` y registra el recurso de Lovelace |

Rendimiento en teléfono: sin mapas de sombra (el brillo y las manchas de luz son *sprites* aditivos),
`pixelRatio` limitado (1,5 en táctil, 2 en escritorio), sin antialias en táctil, cantidad de luces
constante (apagar no recompila shaders), y se renderiza solo cuando algo cambia; se pausa fuera de pantalla
o con la pestaña oculta.

## Día y noche

La luz de relleno de la escena depende de `day_night` (por defecto `auto`):

- `auto`: sigue a `sun.sun`. De día la sala se ve clara; de noche el relleno baja, para que las luces reales destaquen,
  pero lo que ellas no alcanzan se sigue distinguiendo.
- `day` / `night`: fijos.
- De noche, cuanto menos luz dan las luces (sumando su brillo percibido), más relleno hay y más frío su tinte, hasta una
  sala «a la luz de la luna» con todo apagado; desde una luz a ~80 % es el relleno nocturno normal, así que las luces
  encendidas no se lavan. Con las mismas luces, el piso y las paredes reciben siempre menos relleno que de día.
- Con `room.light: bright` nada de esto aplica: su luz de día y de noche es fija.

Cada navegador puede cambiarlo en **Vista › Aspecto**, un control segmentado **Auto / Día / Noche**; se recuerda por navegador.

**Tema:** de día el fondo del escenario es el fondo de tarjeta del tema de HA (`--ha-card-background`, si no
`--card-background-color`), así que un tema claro da un escenario claro; de noche es siempre oscuro. Lo que va sobre
la sala (barra, menús, paneles, lecturas, etiquetas) es oscuro a propósito: se lee igual sobre una sala iluminada, de
noche o con un tema claro. Lo seleccionado usa el color de acento del tema (`--primary-color`).

### Sol por la ventana

De día (Auto con el sol arriba, o Día mientras lo está) cada ventana que mira al sol deja una mancha de luz cálida
donde `sun.sun` (`elevation`, `azimuth`) la proyecta: en el piso y, si el haz pasa el borde del piso, en las paredes
hacia las que viaja la luz (nunca en la pared de la propia ventana; en una caja cada rayo cae en una sola superficie,
así que las partes no se pisan). Más dorada y débil con el sol bajo, ninguna bajo 3° ni con nubes, lluvia, nieve o
niebla si hay `weather:` (parcialmente nublado: a medias). La mancha de una pared va 1 cm delante de ella y se oculta
con la pared cuando la cámara la recorta. Son polígonos aditivos estáticos (uno por superficie): se redibujan cuando
el sol se mueve, como mucho una vez por minuto (con cada actualización de `sun.sun`, sin temporizador), y al momento
cuando cambia el día, el clima o una persiana. Los nombres de las paredes son del plano: si su «north» no mira al
norte real, dilo con la orientación.

**Luz de día junto a las ventanas.** De día, además, cada ventana (también la del lado sin sol, y con el cielo
cubierto) aclara un poco el piso frente a ella: un brillo suave y frío que nace en el muro, entra 1,2–1,6 m en la
sala (menos en una sala angosta), es algo más ancho que la ventana y se desvanece hacia adentro y a los lados. Su
fuerza es la del cielo: despejado 1, parcialmente nublado 0,85, nublado 0,7, lluvia, nieve o niebla 0,5 (sin
`weather:`, 1), por una rampa con la altura del sol (débil al amanecer y al atardecer, completa desde 15°). No se
dibuja nada en la pared de la ventana. Es una sola malla estática que se rehace solo cuando cambia algo de eso; en
Modo ahorro se mantiene (no cuesta nada en reposo), igual que la mancha de sol.

**Persianas y cortinas tapan la luz.** Una persiana (`style: blind`) baja desde arriba y deja pasar solo la parte de
abajo de la ventana; unas cortinas (`style: curtain`) se cierran desde los lados hacia el centro, como las dibuja el
3D. La mancha de sol y la luz de día salen solo de la parte abierta; cerradas, esa ventana no da luz. Vale para las
persianas reales y para las virtuales (ver «Dispositivos»).

```yaml
sun: { orientation: 90 }   # opcional; hacia dónde mira de verdad la pared «north» del plano (grados, 0 = norte, 90 = este)
sun: false                 # sin mancha de sol ni luz de día en las ventanas
```

## Idioma

La tarjeta y su editor hablan español o inglés según el idioma del perfil de Home Assistant (`es`, `es-419`…:
español; cualquier otro: inglés). Los números siguen el formato de números del perfil (coma o punto decimal) y las
horas su zona horaria. Lo que viene de la config (nombres de luces, escenas, secciones, vistas de una habitación
propia) se muestra tal cual. Los textos están en `src/i18n.ts`.

## Instalación

1. Descarga `ha-plano-3d-card.js` y `ha-plano-3d-sleigh.glb` (el modelo del trineo de medianoche) de la última versión en
   [Releases](https://github.com/claudiojara/ha-plano-3d/releases) (o desde el **Marketplace** de Home Assistant,
   que antes se llamaba HACS → Repositorios personalizados → `https://github.com/claudiojara/ha-plano-3d`,
   categoría *Dashboard*; así los pasos 2 y 3 se hacen solos).
2. Sube los dos archivos juntos a `/config/www/` (por ejemplo con el complemento File editor; sin el `.glb`, el trineo
   vuela como un modelo simple de cajas). Si la carpeta `www` no existía,
   reinicia Home Assistant una vez.
3. Ajustes → Paneles → ⋮ → Recursos → agrega `/local/ha-plano-3d-card.js?v=1` como **Módulo JavaScript**
   (con el Marketplace esto es automático). En cada versión nueva, sube el número de `?v=`.
4. En un panel: Agregar tarjeta → **Plano 3D**. Parte con el living genérico; el editor permite describir tu
   habitación y ubicar cada luz tocando la vista previa (ver «Editor visual» y «Habitación»).

**Después de actualizar** la tarjeta, recarga el navegador. En la app de Home Assistant, desliza hacia abajo para
recargar o cierra y abre la app; si sigue mostrando la versión anterior, usa *Ajustes → Companion App → Depuración →
Restablecer caché del frontend*. Mientras la app tenga cargada la versión vieja, una configuración que use algo nuevo
puede mostrar «Error de configuración». La consola del navegador dice qué versión está corriendo (`PLANO-3D x.y.z`).

La guía en PDF (`docs/guia/`) explica cada paso para quien no programa, incluido cómo pedirle a Claude que
describa tu sala a partir de fotos.

## Desarrollo

Node 22 o 24 con pnpm (`corepack pnpm <comando>` si no está instalado).

```bash
pnpm install
pnpm test          # Vitest: capacidades, colores, payloads, layout, debounce
pnpm typecheck
pnpm dev           # harness en http://127.0.0.1:5178 con hass simulado
pnpm shots         # (con pnpm dev corriendo) capturas en shots/
pnpm build         # dist/ha-plano-3d-card.js (un solo módulo ES con Three.js y Lit incluidos)
pnpm build:video   # video-dist/: la página «Video del día» (no se versiona)
pnpm video         # la misma página en desarrollo, http://127.0.0.1:5181
pnpm build:demo    # demo-dist/: la demo pública, estática (no se versiona)
pnpm demo:web      # la demo en desarrollo, http://127.0.0.1:5182
```

La **demo** (`demo/`) es la tarjeta en el living genérico sobre el `hass` simulado del harness, sin nada que instalar
ni conectar: «La sala» (luces, persiana, puerta y ventana, clima, ventilador, TV, escenas del área, temperatura y un
día inventado para **Ver un día en 48 s**, que usa «Repetir el día») y «Arma la tuya» (el editor con la habitación
vacía y el área «Salón» para probar **Traer lo de un área**). El idioma es el del navegador (`?lang=es|en`), la zona
horaria también, y usa rutas relativas, así que sirve desde cualquier carpeta (por ejemplo GitHub Pages).

El harness acepta parámetros en la URL: `?room=generic`, `?lang=en`, `?theme=light`, `?sun=`, `?weather=`,
`?devices=1`, `?editor=1` y, para lo lúdico, `?fun=0`, `?season=xmas` (o `halloween`, `newyear`, `fiestas_patrias`,
`spring`, `0`), `?residents=1` (las mascotas del Modo vivo viven en la sala) o `?residents=custom` (dos con nombre y
color), `?roulette=1|0`, `?country=` y `?lat=` (el `hass.config` simulado es Chile, Santiago).

`dist/ha-plano-3d-card.js` se versiona (es lo que se instala). Tras cambiar el código: `pnpm build`, commit de
`dist/` junto con el cambio y push.

## Configuración

Mínima (el living genérico, sin luces y 420 px de alto; las luces se agregan con el editor, y mientras no hay
ninguna la tarjeta lo dice: «Aún no hay luces. Edita la tarjeta para agregarlas…»):

```yaml
type: custom:ha-plano-3d-card
```

La tarjeta no agrega nada por su cuenta: lo que no está en la config (luces, sensor de presencia, lecturas, TV,
cámara, escenas y scripts) no aparece. La única excepción la pide la config: con `area` y sin `actions`, el menú
Escenas muestra solas las escenas de esa área. Completa:

```yaml
type: custom:ha-plano-3d-card
room: generic          # opcional; generic (por defecto) o una habitación propia (ver «Habitación»)
height: 480            # opcional; px o cualquier valor CSS ("60vh"). Sin height: 420 px, o toda la pantalla en una vista panel
title: Sala de estar   # opcional
lights:                # opcional; sin luces si se omite
  - entity: light.tv_backlight
    position: [2.6, 0.15, 0.85]      # obligatoria; metros: x este, y sur, z arriba (dentro de la habitación)
    kind: bar                        # sconce | ceiling | strip | bar | cube | ufo | pedestal | bulb | beam | pendant (por defecto bulb)
  - entity: light.floor_lamp
    position: [4.6, 3.5, 1.6]
    kind: pedestal
    name: Farol                      # opcional; si no, friendly_name
    tap_action: toggle               # opcional; panel | toggle (por defecto, el de la tarjeta)
    power: sensor.farol_power        # opcional; sensor de potencia en W o kW (ver «Información sobre la sala»)
  - entity: light.nueva
    position: [3.5, 1.8, 2.3]
tv:                    # opcional; sin TV real si se omite (o con false)
  entity: media_player.living_room_tv
  media: [media_player.tv_music]    # reproductores compañeros (título y carátula)
  power_on: script.tv_ir_power_on  # si la TV no se puede encender desde su media_player
  remote: true                       # cruceta (webostv.button); por defecto solo en TVs webOS
readings:              # opcional; sin lecturas si se omite (o con false)
  - name: Sala
    entities: [sensor.temperatura_sala, sensor.humedad_sala]
    position: [2.5, 2, 1]            # opcional; con temperatura, tiñe el piso (ver «Temperatura por zona»)
  - name: Afuera
    entity: weather.home             # weather.*: temperatura y condición
weather: weather.home      # opcional; su condición se ve en las ventanas: lluvia, tormenta, nieve, niebla, cielo despejado (ver «Ambiente»)
rain_sensor: binary_sensor.lluvia  # opcional; encendido = llueve; gana a weather para el aviso de ventana abierta
alerts: true               # opcional; false quita el aviso «Abierta y está lloviendo»
sun: { orientation: 0 }    # opcional; mancha de sol y luz de día en las ventanas (por defecto activas; false las apaga; ver «Día y noche»)
tv_lights: [light.tv_backlight]  # opcional; luces reales que siguen la TV en 3D (ver «TV»)
camera: camera.entrada     # opcional; cámara en la TV en 3D (ver «TV»)
live:                      # opcional; juegos de mesa y mascotas del Modo vivo (ver «Modo vivo»)
  games: [{ id: tablero, name: Juego de tablero, model: hex }]
  pets: [{ id: gato, name: Gato, model: cat }]
live_scenes:               # opcional; escena real por evento de Modo vivo (ver «Modo vivo»)
  tablero: scene.modo_juego_mesa
area: living_room          # opcional; sin actions, el menú Escenas muestra las escenas de esta área de HA
actions: []                # opcional; escenas y scripts del menú Escenas (ver «Barra de herramientas»)
covers:                    # opcional; persianas y cortinas en una ventana (ver «Dispositivos»)
  - { entity: cover.persiana_sala, window: east }
  - { virtual: true, window: south, style: curtain }   # una cortina solo en el 3D
openings:                  # opcional; puertas y ventanas que se abren (binary_sensor o cover de garaje/puerta)
  - { entity: binary_sensor.puerta_entrada, door: south }
climate:                   # opcional; aire acondicionado o estufa
  - { entity: climate.aire_sala, position: [0.8, 0, 2.1], power: sensor.aire_power }  # power: opcional, W o kW
switches:                  # opcional; switch, fan o input_boolean
  - { entity: fan.ventilador, position: [4.4, 0.6, 0] }
menu:                      # opcional; partes de los menús que no se ofrecen (ver «Menús y toque»)
  simulation: false
tap_action: panel          # opcional; panel (por defecto) o toggle (ver «Menús y toque»)
panel_position: anchored   # opcional; anchored (por defecto, junto a lo tocado) o side (ver «Menús y toque»)
fun: true                  # opcional; false apaga todo lo lúdico (ver «Lo lúdico»)
residents:                 # opcional; mascotas que viven en la sala (true: las de live.pets; ver «Lo lúdico»)
  - { name: Nube, model: puppy, color: "#d8c0a0" }
roulette: { colors: [red, blue, green, yellow], view: table }  # opcional; ruleta propia (ver «Lo lúdico»)
seasonal: true             # opcional; decoración de temporada por fecha; false la apaga; xmas… la fuerza
xmas: { entity: input_boolean.modo_navidad }  # opcional; modo Navidad (regalos, nieve, cuenta regresiva, pulso, trineo)
style: normal              # opcional; normal (por defecto), blueprint o blueprint_night (ver «Plano técnico»)
view_mode: 3d              # opcional; 3d (por defecto) o top, la sala vista desde arriba (ver «Vista desde arriba»)
timer_script: script.plano_3d_temporizador  # opcional; «Apagar en 15 / 30 / 60 min» en los paneles (ver «Paneles»)
experimental_style: pixel  # EXPERIMENTAL, puede cambiar o desaparecer; pixel art (ver «Pixel art (experimental)»)
```

Un ejemplo real y completo es la sala de ejemplo, escrita entera (la habitación con sus muebles, impresora,
librero y cuadros, nueve luces, el FP2 con sus zonas, tres lecturas, la TV, la cámara y sus 19 escenas y scripts):
[`docs/examples/example-home.yaml`](docs/examples/example-home.yaml).

### Menús y toque

`menu:` oculta partes de los menús para todos los que usan ese dashboard (todas están por defecto; solo se
escribe lo que se apaga):

| Clave | Oculta |
|---|---|
| `scenes` | el botón **Escenas** y su menú (con él, el Modo vivo, el Ambiente 3D y «Siguen al 3D») |
| `lights` | el botón **Luces** (o **Dispositivos**) y su menú |
| `view` | el botón **Vista** y su menú (con él, las vistas guardadas y Simulación); valen los valores por defecto del YAML (`power_saving`, `day_night`, `style`, `view_mode`, `ambience.vignette`), no lo elegido en cada navegador |
| `live` | el **Modo vivo** (su interruptor, **Lanzar ahora** y **Modo vivo → luces reales**) |
| `ambience` | el **Ambiente** 3D (Calabaza, Lluvia en ventana) |
| `views` | las vistas guardadas (Vista › Cámara) |
| `simulation` | **Simulación** (Vista › Avanzado) |
| `devices` | las persianas, puertas, clima e interruptores en el menú **Dispositivos** (siguen en 3D y se pueden tocar) |

Lo oculto queda apagado aunque un navegador lo tuviera activado (se recuerda para cuando vuelva). Sin ninguno de los
tres botones no hay barra. Una clave desconocida da error (para no esconder un error de tipeo).

`tap_action:` dice qué hace tocar una lámpara (en 3D o su marcador), para toda la tarjeta y, en `lights[]`, para
cada luz (la de la luz gana):

- `panel` (por defecto): abre sus controles.
- `toggle`: la enciende o apaga. **Mantener presionado** (~0,5 s, en 3D o sobre el marcador), el **clic derecho** o la
  tecla de menú contextual (Shift+F10) sobre el marcador abren sus controles; el menú **Luces** siempre los abre. El
  marcador lo anuncia («toca para encender o apagar; mantén presionado para ver sus controles») y deja de ser un
  botón de alternar selección. Una luz sin conexión abre su panel. La TV, la impresora y los sensores siempre abren
  su panel. Con `toggle` y `menu: { lights: false }`, el panel solo se abre manteniendo presionado.

```yaml
tap_action: toggle
menu: { simulation: false, live: false }
lights:
  - entity: light.floor_lamp
    position: [4.6, 3.5, 1.6]
    tap_action: panel        # esta sí abre su panel al tocarla
```

`panel_position:` dice dónde se abre un panel en una tarjeta ancha (desde 740 px):

- `anchored` (por defecto): en un **globo junto a lo que se tocó** (una lámpara, un aparato, una ventana, la TV), con
  una flecha hacia él; se abre al lado derecho y pasa al izquierdo cerca del borde. Si la cámara gira o se acerca, el
  globo lo sigue (se reubica en cada cuadro que la escena dibuja, sin animar nada más); si el objeto sale de la vista,
  queda dentro de la tarjeta sin flecha. La sala no se reencuadra por el globo. Las lecturas siguen abriendo su panel
  al costado.
- `side`: al costado, como antes (y la sala se corre para que se vea al lado).

En el teléfono y en tarjetas angostas siempre es la hoja inferior o el panel al costado. El foco entra al panel,
Escape lo cierra y el foco vuelve al marcador.

Un panel abierto también se cierra **tocando fuera de él** en la sala (el piso, un muro, el fondo), y al **arrastrar
el brillo de otra lámpara**. Girar la sala arrastrando no lo cierra (el globo sigue a su objeto), y tocar otra
lámpara abre el panel de esa. Mientras se eligen varias lámparas, se ubica una luz o se juega Simon, los toques son
de ese modo y no cierran nada.

### Gestos sobre una lámpara

- **Arrastrar hacia arriba o abajo** sobre una lámpara (con el mouse o el dedo) cambia su brillo mientras se arrastra:
  la lámpara 3D lo muestra al instante, al lado aparece «65 %» con una barrita, y la llamada a HA (o al simulador)
  sale como mucho cada 300 ms y al soltar. La sala no gira mientras tanto. Media altura de la tarjeta (entre 120 y
  300 px) recorre de 0 a 100 %; abajo de 0 la apaga. Al soltar aparece una sola vez **Deshacer**, con la foto de
  antes de empezar. Solo luces con brillo y con conexión; no mientras se ubica algo en el editor ni en el Simon.
- **Arrastrar de lado** desde una lámpara, o arrastrar desde cualquier otro lugar, gira la sala como siempre; un
  segundo dedo (pellizcar) también. Un movimiento cuenta como arrastre pasados 8 px, y como vertical si sube o baja
  al menos 1,5 veces lo que se corre de lado.
- **Mantener presionado** (~0,5 s, sin moverse más de 8 px) abre su panel, también con `tap_action: toggle`.

### Varias luces a la vez

- **Dispositivos › Seleccionar varias** (para el dedo, y para cualquiera): abre el panel del grupo vacío y muestra
  todos los marcadores; cada toque en una lámpara (en 3D o en su marcador) la suma o la quita. En el computador,
  **Shift + clic** o **⌘ + clic** sobre una lámpara empieza la selección (con la lámpara cuyo panel estaba abierto,
  si había una); en Windows y Linux también **Ctrl + clic** (en macOS Ctrl + clic es el clic derecho).
- Las lámparas elegidas quedan con contorno y su marcador marcado. El panel del grupo (al costado; en el teléfono, la
  hoja inferior) dice «3 luces · 2 de 3 encendidas» y ofrece **Encender**, **Apagar**, **Brillo**, **Color** y
  **Temperatura de color**: cada control aparece si alguna lámpara lo tiene y actúa sobre las que lo tienen («(2 de
  3)»); la temperatura usa el rango que comparten (o el de todas, y cada lámpara lo ajusta al suyo). Una llamada por
  lámpara, con los mismos tiempos que el panel de una.
- Un cambio del grupo da un solo **Deshacer** para todas («Cambiaste 3 luces»). **Listo** (o la ×, o Escape) termina
  la selección. Mientras se elige, arrastrar sobre una lámpara no cambia su brillo (el toque es para elegir).

## Editor visual

Al editar la tarjeta en HA aparece un formulario en secciones plegables (`ha-expansion-panel` y los campos
nativos de HA; donde HA no los cargó, `<details>` y campos simples, como en el harness): Habitación, Luces, TV,
Dispositivos, Sensores, Escenas, Menús y Opciones.

- **Habitación**: living genérico (el valor por defecto) o «Mi habitación», que se escribe en YAML (parte como copia del
  living genérico) y muestra el error de validación si algo no calza. Una habitación completa, como la de
  `docs/examples/example-home.yaml`, se pega ahí entera.
- **Traer lo de un área** (en Habitación): se elige el área de Home Assistant de la habitación (`area`, la misma que
  llena el menú Escenas) y el editor lista lo que esa área tiene y la tarjeta todavía no dibuja, por tipo: luces (con
  el tipo de lámpara adivinado por el nombre: «techo», «aplique», «pie», «tira», «barra», «velador»…), persianas y
  cortinas, sensores de puerta y ventana (por su `device_class`), clima, ventiladores e interruptores, la TV y los
  sensores de temperatura y humedad. Cada una con su casilla: un grupo de luces cuyas luces ya están en la lista, un
  interruptor común y una segunda TV parten sin marcar; lo oculto, lo deshabilitado y las entidades de configuración o
  diagnóstico no aparecen. Una entidad está en el área por su propia área o, si no tiene, por la de su dispositivo.
  **Agregar N** las suma de una vez: las luces repartidas por la habitación (no apiladas en el centro), las persianas y
  los sensores en ventanas y puertas libres (lo que no cabe queda fuera y lo dice), el clima en el muro (una estufa en
  el piso), la TV si no hay otra y la temperatura como una lectura con el nombre del área. Después,
  **Ubicar las luces una por una** pide tocar dónde está cada luz nueva, con **Saltar** para dejar una como está. Las
  persianas, puertas y ventanas no se ubican tocando: se cambian en Dispositivos (`src/area-import.ts`).
- **Luces**: una fila por luz con su nombre, su tipo y **Ubicar**; al tocar la fila se despliegan entidad, tipo,
  **Al tocar esta lámpara** (como la tarjeta / abrir sus controles / encender o apagar), posición (x, y, z en
  metros) y **Quitar**. **Agregar una luz** suma una (y la despliega). **Ubicar**:
  se toca en la vista previa el punto donde está la luz y la posición se llena sola. En un muro queda pegada al muro;
  en el piso, a la altura típica de ese tipo de lámpara (pie 1,5 m, barra 0,85 m…); en el techo, colgando; sobre un
  mueble, encima de él (las lámparas de pie quedan en el piso aunque se toque el sofá). Un aplique siempre va al muro
  más cercano. Sin `lights:` no hay luces, en cualquier habitación.
- **Escenas**: el **área** de Home Assistant (`area`). Mientras no hay `actions`, dice cuántas escenas de esa área
  muestra el menú («Se muestran solas las 5 escenas de «Salón»») y **Personalizar** las copia a `actions` como lista
  propia (sin área, **Agregar una escena** empieza una). Con lista propia, cada escena o script tiene su fila (entidad, nombre, icono, sección y, en las escenas,
  la transición en segundos, que va en `data.transition`), con **↑ / ↓** para ordenar y **Quitar**; **Agregar una
  escena** suma una al final (el servicio sale del dominio y el nombre del `friendly_name`) y **Volver a automático**
  (solo con área) borra `actions`. Las claves de una acción que el editor no muestra (`mode`, `panel`, `count`,
  `colors`, `lights`, `stop_with`, `fade`, otras de `data`) y las acciones con `effect` quedan como estaban.
- **TV** (si la habitación tiene TV): la TV real, la **cámara** en la TV 3D (`camera`; una con `name` lo conserva) y
  las **luces reales que siguen la TV 3D** (`tv_lights`).
- **Dispositivos**: una lista por clave (persianas y cortinas, puertas y ventanas, clima, interruptores). Cada fila
  tiene la entidad (filtrada por dominio), su **Ubicación** (las ventanas y puertas de la habitación por nombre, sus
  muebles, o un punto con x, y, z) y su opción (persiana enrollable o cortinas, el equipo de clima, qué hace tocar un
  interruptor; en puertas y ventanas, **Cómo se abre**: como la habitación, batiente o corredera, y en un sensor
  cuánto se ve abierta), con **Quitar**; **Agregar…** suma uno en el primer lugar que calza. El error de validación de estas
  claves se ve debajo.
- **Sensores**: cuántos sensores de presencia y lecturas tiene el YAML; se escriben ahí (`presence:`, `readings:`).
- **Menús**: un interruptor por cada clave de `menu:` (solo se escriben las apagadas; sin ninguna, no hay `menu:`) y
  **Al tocar una lámpara** (`tap_action`; `panel` no se escribe, es el valor por defecto) y **Dónde se abren los
  controles** (`panel_position`; `anchored` no se escribe).
- **Opciones**: título, alto, el estilo (`style`, ver «Plano técnico»), la vista inicial (`view_mode`, ver «Vista desde
  arriba»; `3d` no se escribe), el clima en las ventanas (`weather`, una entidad `weather.*`), la luz del sol (`sun: false`
  al apagarla), la orientación del plano (`sun.orientation`) y el script del temporizador (`timer_script`, ver
  «Paneles»). El sensor de presencia, las lecturas y las opciones de cada script (ruleta,
  `stop_with`, `fade`) siguen en YAML, y el editor no los toca.

«Ubicar» habla con la vista previa por eventos de `window` con un identificador por editor. Solo responde la tarjeta
que está dentro del diálogo de edición (`hui-dialog-edit-card`): en modo edición, la tarjeta del dashboard que queda
detrás también tiene `preview` y `editMode`, así que esas propiedades no sirven para distinguirlas (`src/placement.ts`).
«Agregar tarjeta» propone `room: generic`, sin luces, en cualquier casa (sin adivinar un área). En el harness:
`?editor=1` (con `&room=generic`, y `&area=salon`, `cocina`, `dormitorio` o `bano` para las áreas de prueba). El
harness trae un sustituto de `ha-expansion-panel` (`&panels=0` muestra el respaldo con `<details>`); `ha-form` no se
imita, así que ahí se ven los campos simples.

## Habitación

`room:` elige la habitación que se dibuja; si se omite es el living genérico. Toda habitación parte vacía: las
luces, la presencia, las lecturas y la TV se configuran (y deben quedar dentro de la habitación).

- `room: generic` (por defecto, la única incluida en la tarjeta): un living de 5 × 4 × 2,5 m con TV en el muro norte, sofá contra el muro sur, puerta, ventana al
  este, alfombra y mesa de centro.
- Una habitación propia, en metros (x hacia el este, y hacia el sur, z hacia arriba; el muro norte es y = 0):

```yaml
room:
  size: [4.5, 3.8, 2.4]                  # largo (x), ancho (y), alto (z)
  walls:                                 # aberturas: from/to a lo largo del muro
    south: [{ from: 0.3, to: 1.2, type: door }]
    east: [{ from: 1.0, to: 2.8, type: window, bottom: 0.9, top: 2.1 }]   # door, passage, window, glass
  opens: { window: slide }               # opcional; cómo se abren sus ventanas y puertas: swing (batiente, por defecto) | slide (corredera)
  floor: tiles                           # opcional; parquet (por defecto) | tiles | { style: tiles, color: "#d8bf98", tile: 0.45, grout: "#c99f68" }
  furniture:                             # cajas [x0, x1, y0, y1, z0, z1]
    - { name: sofá, finish: sofa, shadow: whole, boxes: [[1.2, 3.4, 3.0, 3.8, 0, 0.42], [1.2, 3.4, 3.6, 3.8, 0.42, 0.85]] }
    - { name: sillón, finish: sofa, color: "#1f9e9a", box: [0.2, 1.0, 0.4, 1.2, 0, 0.8] }   # color: opcional, reemplaza el de la terminación
    - { name: TV, finish: tv, box: [1.6, 3.0, 0, 0.05, 0.9, 1.7] }
  # opcionales: cada uno activa un extra
  tv: { center: [2.3, 0.053, 1.3], width: 1.35, height: 0.76 }   # pantalla (muro norte): programas, cámara, TV real
  table: [2.3, 2.0, 0.4]                 # juegos de mesa del Modo vivo y la calabaza
  pumpkin: [2.7, 2.1]
  sofa: { reader: [1.9, 3.3, 0.42], phone: [2.9, 3.3, 0.42] }
  mug: [2.0, 1.9, 0.4]
  pets: [[0.75, 4.1], [0.9, 2.8], [1.6, 2.5]]   # de la puerta a donde se sientan
  views: [{ name: TV, position: [2.3, 4.2, 2.3], target: [2.3, 0.3, 1.0] }]
```

Terminaciones (`finish`): wood, dark, white, sofa, metal, tv, water, rug, oak, walnut, light, alu, plate, plant, bloom.
`color` (opcional, `"#rrggbb"` o `"#rgb"`) le da a un mueble su propio color en vez del de la terminación, que sigue
dando la superficie (el vidrio de `water` sigue siendo transparente). El piso es parqué oscuro; `floor: tiles` lo
cambia por baldosas cerámicas (por defecto beige, de 45 cm), con `color` y `tile` (lado en metros, 0,1..1,5) propios.
`shadow` (opcional) deja una sombra suave en el piso bajo el mueble: `whole`, una bajo todo el mueble; `cluster`,
una bajo cada grupo de cajas que se tocan (p. ej. un mueble «sillas» con varias sillas). Sin `shadow`, ninguna. En el
living genérico la tienen el mueble de la TV y el sofá.

Además, cualquier habitación puede declarar (todo opcional):

```yaml
room:
  # … size, walls, furniture como arriba
  camera: { target: [0, 0.5, 0], wide: [4.8, 4.9, 6.4], tall: [7, 6.8, 3.4], radius: 2.9 }
  tv:
    center: [2.3, 0.053, 1.3]
    width: 1.35
    height: 0.76
    marker: [2.3, 0.06, 1.8]             # también spill_wall, spill_floor: { at, size: [ancho, alto] } y hit: { at, size }
  pumpkin: { at: [2.7, 2.1], radius: 0.12 }
  views: [{ id: tv, name: TV, position: [2.3, 4.2, 2.3], target: [2.3, 0.3, 1.0] }]
  printer:
    bed: [3.9, 3.4, 0.885]               # centro de la cama, z = su superficie
    beam_height: 1.09                    # altura de la viga X
    light: light.impresora               # se ve encendida mientras imprime
    view: { position: [3.3, 2.95, 0.99], target: [3.9, 3.4, 0.95] }   # la cámara cercana
  shelf:                                 # celdas de librero que se llenan de juegos de mesa
    - { box: [0.03, 0.4, 0.63, 1.185, 0.525, 0.86] }
    - { box: [0.04, 0.4, 0.66, 1.74, 2.0, 2.32], stacks_only: true }   # solo pilas (encima del librero)
  photos: [/local/foto-1.jpg, /local/foto-2.jpg, /local/foto-3.jpg]
```

- `camera`: la vista de inicio, en coordenadas del mundo (no de la habitación): origen en el centro del piso, x
  este, y hacia arriba, z sur. `target` es el punto que se mira, `wide` y `tall` la dirección desde la que se mira
  en tarjetas anchas y altas, y `radius` lo que hay que encuadrar. Lo que falte es lo de siempre: desde el sureste,
  encuadrando la diagonal del piso. Con `fit: room` la distancia se calcula para que entren todas las esquinas de la
  habitación (muros incluidos) en cualquier forma de tarjeta: mejor para una habitación larga y angosta.
- `tv`: el reflejo de la imagen en el muro y el piso, la zona que se toca y el marcador se calculan del centro y el
  tamaño; `spill_wall`, `spill_floor`, `hit` y `marker` los reemplazan.
- `pumpkin`: `[x, y]` (radio 0,1 m) o `{ at: [x, y], radius }`. Cada vista puede llevar un `id` propio.
- `printer`: la impresora 3D de la sección Impresora y del Modo vivo. Sus piezas son muebles con nombre: «cama impresora»
  (la cama, se desliza en y), «cabezal impresora» (recorre x) y «pórtico impresora» (su cuarta caja es la viga X, que sube con
  cada capa). Sin `printer` o sin un mueble «cama impresora» no hay impresora.
- `shelf`: cajas `[x0, x1, y0, y1, z0, z1]` de un librero que se llenan de cajas de juegos de mesa (paradas, de varios
  gruesos y altos, con una etiqueta clara y una franja oscura en el lomo; y pilas de cajas acostadas, con etiqueta al costado).
- `photos`: fotos para el mueble llamado «cuadros», una por caja y de arriba abajo. Solo rutas de este Home
  Assistant, que empiezan con `/` (`/local/…` es `/config/www`).

Lo que una habitación no tiene no aparece: sin `table` no hay juegos de mesa ni calabaza, sin `tv` no hay programas
ni cámara en la TV, sin ventanas no hay lluvia, sin `printer` no hay impresora, sin `shelf` no hay juegos en el
librero y sin `photos` los cuadros quedan negros. La sala de ejemplo los tiene todos:
[`docs/examples/example-home.yaml`](docs/examples/example-home.yaml). Cambiar `room:` reconstruye la escena. En el harness,
`?room=generic` muestra la sala genérica con tres luces de ejemplo; sin `?room=` (o con `?room=example`, un alias
que solo existe en el harness) se ve la config de ejemplo.

## Elementos propios

Un mueble o una lámpara también se puede armar con **partes** (cajas, cilindros, esferas, aros, pantallas con
aletas, imágenes y relojes), cada una con su color, y guardarse como un **elemento** con nombre para ponerlo cuantas
veces se quiera. Hay tres lugares de donde salen los elementos, en este orden:

1. `room.elements`: escritos en la misma tarjeta.
2. `room.element_files`: archivos JSON de este Home Assistant (`/local/…json`, es decir `/config/www/…`), que la
   tarjeta carga una vez por página. Conviene versionar la ruta (`elementos.json?v=3`) para que el navegador no use
   una copia vieja.
3. El **catálogo** de la tarjeta ([`catalog/`](catalog/README.md)): muebles (sofá, sillón, silla, mesa de comedor,
   escritorio, ropero, mueble de TV, alfombra, repisas, vitrina, silla colgante…) y lámparas (`lampara_barril`,
   `lampara_globo`), listos para usar.

```yaml
room:
  size: [9, 3, 2.5]
  element_files: [/local/plano-3d/mi-casa/elementos.json]
  elements:
    banqueta:
      size: [0.4, 0.4, 0.5]                # ancho (a lo largo de su frente), fondo, alto
      color: "#8a5a32"                     # su color ($color)
      parts:
        - { box: [0, W, 0, D, "H-0.04", H], color: $color }          # [w0, w1, d0, d1, z0, z1]
        - { box: [0.02, 0.06, 0.02, 0.06, 0, "H-0.04"], color: "#222222" }
  furniture:
    - { element: sillon, at: [3.7, 0.45], facing: S, color: "#1f9e9a", shadow: whole }   # del catálogo
    - { element: banqueta, at: [1, 2], facing: E, size: [0.5, 0.4, 0.45] }              # más ancha: las partes se estiran
    - { name: cuadro, wall: south, at: [4.5, 2.985], size: [0.55, 0.03, 2.4], facing: N,  # partes sueltas, colgadas del muro sur
        parts: [{ box: [0, W, 0, 0.016, 1.2, 2], color: "#b8902f" }, { image: { src: /local/paisaje.png, rect: [0.025, 0.525, 1.225, 1.975], d: 0.018 } }] }
lights:
  - { entity: light.colgante, position: [4.6, 1.5, 2.25], kind: pendant, fixture: lampara_barril }
```

- **Marco de un elemento**: `w` a lo ancho de su frente (0..W), `d` desde su espalda hacia el frente (0..D), `z` hacia
  arriba desde el piso (0..H). `at: [x, y]` es el centro de su huella, `facing` hacia dónde mira su frente (N, S, E, W;
  también O), `size` lo agranda o achica (por defecto el suyo), `z` lo sube (p. ej. una TV en la pared) y `color`
  cambia `$color`. `turn: 28` lo gira esos grados sobre su centro (en el sentido del reloj, visto desde arriba), para
  algo puesto en diagonal como una escalera de mascota; para los habitantes ocupa la caja alineada que lo rodea. Cualquier número puede ser una pequeña expresión del tamaño: `"W-0.2"`, `"D/2"`, `"H*0.5+0.02"`.
- **Colores**: `"#rrggbb"`, `$color` (el de la pieza) o un tono de él (`"$color*0.9"`, más oscuro; `*1.1`, más claro).
  `opacity: 0.45` (vidrio, agua), `wireframe: true` (una malla de alambre).
- **Partes**: `box: [w0, w1, d0, d1, z0, z1]`; `cylinder: { from: [w, d, z], to: [w, d, z], radius }` o
  `{ at, height, radius }` (también `radius_top` / `radius_bottom`, `open: true` para un tubo, `segments`);
  `sphere: { at, radius, scale: [w, d, z] }`; `torus: { at, radius, tube, axis: z | w | d }`;
  `shade: { at, height, width, profile: barrel | globe, fins, twist }` (una pantalla de papel con aletas que giran);
  `image: { src: /local/….png, rect: [w0, w1, z0, z1], d }` (mira hacia el frente) y `clock: { at, radius }` (un reloj
  que marca la hora).
- **Caras compartidas**: si dos cajas de distinto color comparten una cara (un fondo al ras de los costados, una
  pantalla al ras de su marco), **la que va después en la lista tapa a la anterior** (la cara de la anterior retrocede
  0,6 mm), así no se ven rayas donde se juntan.
- Un mueble sin `element` puede traer sus propias `parts`: con `at` y `size` se ubican como un elemento; sin `at`,
  en coordenadas de la habitación.
- `wall: north | south | east | west`: el mueble cuelga de ese muro y **se desvanece con él** (cuadros, relojes,
  repisas): no queda flotando cuando la cámara mira a través del muro.
- **Lámparas** (`lights[].fixture`): el elemento se dibuja centrado en la lámpara (`position`); en sus expresiones
  `CEIL` es lo que falta hasta el techo y `FLOOR` lo que hay hasta el piso (un cordón hasta `"CEIL-0.03"`, una base
  en `"0.0125-FLOOR"`). Las partes con `glow: true` son su pantalla: toman el color de la luz.
- Las cajas sólidas de un mueble hecho de partes son las que usan las mascotas, las sombras de contacto y los
  dispositivos para saber dónde está.

Para que una casa se vea como un dibujo luminoso, `room` también acepta:

```yaml
room:
  light: bright              # lamps (por defecto: penumbra, mandan las lámparas) | bright (luz pareja y cálida de día, azul de noche, y sol)
  wall_color: "#f1e7d4"
  door_color: "#b5652a"
  cut_height: 0.45           # hasta dónde quedan sólidos los muros cuando se desvanecen (por defecto 0,16 m); las puertas y
                             # pasos dejan su hueco, y una puerta se ve hasta esa altura con su color (si tiene sensor, se abre con él)
  curtains: false            # sin las cortinas fijas de las ventanas este y oeste
  floor: { style: tiles, color: "#e2bf8c", tile: 0.6, grout: "#c99f68" }   # grout: el color de las juntas
```

Con `light: bright` la escena se dibuja sin mapeo tonal (los colores salen tal cual), con materiales mate (como una
ilustración: no se agrisan de lado), una luz crema cálida de día, manchas de sol doradas y suaves, y los vidrios de las ventanas
(que siguen brillantes: reflejan el sol y las lámparas) se ven como un cielo pálido de día y azul profundo de noche (también las que dibuja un sensor de ventana o una cortina). La hoja
de una puerta con sensor (`openings:`) toma `door_color` y lleva dos paneles por cara. Y `xmas: false` / `seasonal: false` (en la tarjeta)
apagan la Navidad y la decoración de temporada.

## Tiras direccionables (WLED) y sensores de presencia

- `light.tv_backlight` es una barra **WLED** (16.0.1, 144 LED). Se dibuja como 144 segmentos. La cantidad de LED
  y la IP se leen de `sensor.tv_backlight_led_count` y `sensor.tv_backlight_ip`; la velocidad, la intensidad y la paleta, de
  `number.tv_backlight_speed`, `number.tv_backlight_intensity` y `select.tv_backlight_color_palette` (se pueden fijar con
  `leds:` y `wled_host:`).
- **En vivo**: si HA se abre por `http://` (en casa o por una VPN, con la IP de HA), la tarjeta
  abre `ws://<wled>/ws`, pide `{"lv":true}` y pinta los colores reales de cada LED. Solo mientras la tarjeta se
  ve y la luz está encendida; se cierra limpiamente (`{"lv":false}` + close) y reintenta con espera creciente.
- **En vivo con HTTPS** (HA con dominio y certificado): el navegador bloquea `ws://` desde una página
  `https://`, así que hace falta un proxy con TLS delante del WLED y la opción `wled_secure_host` en la luz; la
  tarjeta abre entonces `wss://<wled_secure_host>/ws` (por ejemplo, una ruta de Traefik o Caddy hacia el WLED, solo
  en la red local):
  ```yaml
  lights:
    - entity: light.tv_backlight
      position: [2.6, 0.15, 0.85]
      kind: bar
      wled_secure_host: wled-tv.example.org
  ```
- **Simulado**: si no hay vista en vivo (HTTPS sin `wled_secure_host`, WLED caído), se simula el
  efecto actual con sus parámetros. El panel indica «En vivo» o «Efecto simulado» (y «aproximado» si el efecto no
  tiene una simulación propia). Con `prefers-reduced-motion` se actualiza cada 2 s.
- Cualquier tira direccionable nueva usa lo mismo con `leds: N` en su config (los efectos integrados de ESPHome
  —Rainbow, Color Wipe, Scan, Twinkle, Random Twinkle, Fireworks, Flicker, Pulse, Strobe, Random— están incluidos).
- El **Aqara FP2** aparece como marcador cuadrado (distinto de las luces); su panel muestra las zonas en vivo y
  cada zona con presencia se ilumina en el piso. Solo lectura. Zonas configurables (medidas de la sala de ejemplo,
  junto con su `room:` de [`docs/examples/example-home.yaml`](docs/examples/example-home.yaml); en otra habitación, el
  sensor y las áreas van dentro de sus medidas):

```yaml
presence:
  - name: Aqara FP2
    position: [6.35, 3.6, 1.85]
    zones:
      - entity: binary_sensor.living_room_presence_zone_3
        area: [1.7, 4.0, 2.35, 3.6]  # x0, x1, y0, y1 en metros (obligatoria): el sofá
      - entity: binary_sensor.otra_zona
        name: Escritorio
        area: [4.0, 5.0, 2.0, 3.0]
```

Cada zona necesita su `area`. Sin `presence` (o con `presence: []`) no hay sensores. El harness acepta
`?wled=<host>` para probar la vista en vivo real (solo lee la tira; nunca toca HA).

## Vistas

En **Vista › Cámara**, los botones de las `views` de la habitación (en la sala de ejemplo: TV, Mesa, Librero y Sillón; en el
living genérico: TV y Sofá; `menu: { views: false }` los oculta) detienen
la órbita y llevan la cámara como en halloween.dev: curva ease-in-out cúbica de 1,1–2 s según la distancia, recorrido en arco
alrededor de la sala (no en línea recta a través de las paredes), la mirada gira antes que el cuerpo y el
campo de visión se abre ~6° a mitad del recorrido. Al llegar, la cámara «respira» unos centímetros durante
~24 s y se detiene sola (o al tocar la vista). Con `prefers-reduced-motion`: movimiento recto de 0,4 s y sin
balanceo. El bucle de render solo corre durante el movimiento y el balanceo (`src/camera-path.ts`).
Ya no flotan sobre la sala: en el teléfono tapaban la habitación, y en el escritorio están a un toque en Vista, junto a
Centrar y la órbita, con la sala en reposo más despejada. En el teléfono, elegir una vista con la hoja a toda altura la
baja a media altura para que se vea el vuelo.

## Vista desde arriba

```yaml
view_mode: top     # 3d (por defecto) | top
```

Una alternativa a la vista 3D, no un reemplazo: en **Vista › Cámara**, **3D / Desde arriba** (recordado en cada
navegador como Día / Noche; si `menu: { view: false }`, vale el del YAML; en el editor visual, **Opciones › Vista
inicial**). La cámara queda justo encima del centro de la sala mirando hacia abajo, con el norte del plano arriba
(el lado `north` de la habitación), y encuadra la sala entera según la forma de la tarjeta: es la misma cámara en
perspectiva con un campo de visión estrecho (16°), así que se lee casi como un plano y los paneles, el reencuadre
del teléfono (la sala cabe en lo que deja libre la hoja inferior), los marcadores, el *raycast* y los estilos siguen
funcionando igual. Los cuatro muros quedan como un contorno grueso (ninguno se corta) y el techo se oculta. Todo se
toca como en 3D: lámparas (toque, pulsación larga, arrastre vertical para el brillo, varias a la vez), TV,
dispositivos, puertas y ventanas (desde arriba el vidrio es una línea, así que su zona táctil entra unos 70 cm en la
sala). No hay órbita (la automática se apaga y su botón queda deshabilitado): arrastrar desplaza la sala, la rueda
o el pellizco acercan, y **Centrar** vuelve al encuadre. Elegir una vista guardada vuelve a 3D. Con el estilo normal
se ven los halos y manchas de luz desde arriba; con **Plano técnico** es un plano de verdad. Si la tarjeta conoce la
orientación (`sun.orientation`), una pequeña brújula marca el norte real (la sala no se gira).

El cambio entre 3D y desde arriba es un vuelo corto (0,6 s, recto con `prefers-reduced-motion`) y vuelve a donde
estaba la cámara 3D; no agrega render continuo y respeta el **Modo ahorro**.

## Información sobre la sala

### Aviso: ventana abierta y lloviendo

Si una puerta o ventana con sensor (`openings:`, un `binary_sensor` o una `cover` motorizada) está abierta mientras
llueve, la abertura se marca en ámbar en 3D (un marco y un resplandor en el piso delante de ella, que también se
ven desde arriba) con un pulso corto cada 4 s mientras dure; con **Modo ahorro** o `prefers-reduced-motion` queda
ámbar fija, sin animar. Su marcador se queda a la vista con un «!» ámbar, y su panel dice **«Abierta y está
lloviendo»**. Llueve cuando la condición de `weather:` es rainy, pouring, lightning-rainy, snowy, snowy-rainy o hail,
o, si está, cuando `rain_sensor:` (un `binary_sensor`) está encendido: un sensor de lluvia real gana al pronóstico.
`alerts: false` lo apaga. Sin `weather` ni `rain_sensor` no hay aviso (`src/rain-alert.ts`).

### Consumo eléctrico

`power: sensor.x` (un sensor de potencia en W o kW) en una luz (`lights:`) o en un dispositivo (`climate:`,
`switches:`, `covers:`, `openings:`). Su panel dice cuánto consume ahora en la línea de estado («Encendida · 80 % · 18 W»).
Con **Vista › Mostrar › Consumo** (apagado por defecto, recordado en cada navegador) aparece una etiqueta «45 W»
junto a cada uno, de color más cálido cuanto más gasta, un anillo tenue en el piso bajo él que crece con los watts
(escala logarítmica: una ampolleta de 5 W se nota y una estufa de 2 kW está al tope) y, al final de la tira de
lecturas, el total de la sala. Un sensor `unknown` o `unavailable` no muestra nada (y no suma) (`src/power.ts`).

### Temperatura por zona

Con **Vista › Mostrar › Temperatura** (apagado por defecto, recordado en cada navegador), el piso se tiñe suave:
azul frío por debajo de ~21 °C, neutro alrededor, naranja cálido por encima (al tope a ±4 °C), interpolado entre las
lecturas (`readings:`) que tienen `position` y un sensor de temperatura (ponderado por inverso de la distancia; las
de `weather.*` no cuentan, son de afuera). Con un solo sensor, un tinte uniforme y más tenue; sin ninguno, la opción no
aparece. Arriba a la izquierda, una leyenda con la mínima y la máxima. Es una sola textura de 48 columnas sobre un plano
del tamaño del piso, que se rehace solo cuando cambia una temperatura (redondeada a 0,1 °C); nada por cuadro
(`src/temp-field.ts`).

### Repetir el día

**Vista › Avanzado › Repetir el día** muestra la sala en otro momento de las últimas 24 h: una barra abajo con
**«Repitiendo 14:30 · no es en vivo»**, un deslizador de hora (pasos de 5 min, con teclado como cualquier
deslizador), reproducir / pausa (una hora cada dos segundos; con `prefers-reduced-motion`, saltos de un cuarto de
hora cada medio segundo, sin fundidos) y **Salir**. La escena muestra el sol y la luz de día de esa hora (la posición
del sol se calcula con la ubicación de HA, como en «Sol hoy») y el estado que tenían las luces de la tarjeta
(encendida, brillo, color), las persianas y cortinas, puertas y ventanas, la TV y el clima. Se lee una sola vez al
entrar, del historial de HA por WebSocket (`history/history_during_period`, todos los cambios: luces y cortinas con
sus atributos, el resto sin), se guarda compacto (solo los atributos que dibuja el 3D, sin filas repetidas) y se
descarta al salir. **Solo lectura**: mientras dura no se envía nada a Home Assistant (los paneles avisan), los cambios
en vivo no la alteran, y **Salir** vuelve al estado real exacto. Los sensores de presencia y las lecturas siguen en
vivo (la tira de lecturas se oculta mientras dura) (`src/replay.ts`).

#### Descargar

**Descargar** (en la barra, bajo el deslizador) guarda el día repetido como `plano-3d-dia-AAAA-MM-DD.json` (la
fecha es la del final del rango, el día en que se descargó, en la zona horaria de HA). Es un JSON versionado
(`format: "plano-3d-day"`, `version: 1`) con:

| Campo | Qué es |
|---|---|
| `start`, `end` | El rango repetido (ms desde 1970) |
| `time_zone`, `number_format`, `language` | Zona horaria de HA, formato de números y lenguaje, para mostrar horas y fechas igual |
| `location` | `{ latitude, longitude }` de HA, para el sol de cada hora (o `null`) |
| `orientation` | La orientación del plano para la luz del sol (`sun.orientation`, o `null` sin sol) |
| `weather`, `rain_sensor` | Las entidades cuyas pistas mueven el clima en las ventanas y el aviso de lluvia |
| `config` | La config resuelta con la que la tarjeta dibuja (la habitación completa, luces, dispositivos…), **sin** la cámara, las acciones de Escenas, los scripts, las luces que siguen a la TV ni nada que parezca host, IP, URL o token (los hosts de WLED y las fotos `/local/…` de los cuadros se quitan) |
| `base` | Una foto, al descargar, de lo que el 3D lee y las pistas no traen: nombres, modos de color, las entidades compañeras de WLED (sin su IP) |
| `tracks` | Las pistas compactas de `replay.ts`, una por entidad: `{ t: [ms…], s: [estado…], a: [atributos dibujados o null…] }`; la del clima entre ellas |

Es un archivo de la propia persona, pero ojo al compartirlo: **trae la ubicación aproximada de la casa** (la de HA, redondeada a dos decimales, ~1 km)
**y los ids de sus entidades**. `replayFromFile(json)` (`src/day-file.ts`) lo lee validado, con errores claros
(«Not a Plano 3D day file: …»); una versión más nueva que la que la tarjeta conoce se rechaza.

#### Grabar video

**Grabar video** reproduce el día completo desde el principio a la velocidad de la repetición (24 h ≈ 48 s) y lo
descarga como `plano-3d-dia-AAAA-MM-DD.mp4` donde el navegador graba MP4 (Safari, Chrome reciente) o `.webm` (VP9 /
VP8) donde no. Cada cuadro del 3D se dibuja en un canvas 2D junto con un **rótulo grabado**: la hora («14:30») con un
sol o una luna, la fecha y el clima («sáb, 14 nov 2026 · Lluvia») y una marca pequeña «Plano 3D» (los rótulos de la
página no salen en un video de canvas). Se graba con `canvas.captureStream(30)` y `MediaRecorder`, al tamaño del
canvas (el lado largo hasta 1920 px, lados pares) y ~0,12 bit por píxel y cuadro, entre 2,5 y 12 Mbit/s
(1280×720 ≈ 3,3 Mbit/s). Mientras graba, la barra dice **«Grabando… 35 %»** con **Cancelar** y los demás
controles se desactivan; al terminar se descarga el archivo y un aviso lo dice. Es la única excepción al dibujo bajo
demanda: la escena se dibuja en cada cuadro solo mientras graba (también con Modo ahorro, porque es una acción
explícita), y se detiene limpio al cancelar, al **Salir** o si la tarjeta se va; si la tarjeta deja de verse, el
día y la grabación esperan. **Girar cámara** (activado por defecto, apagado con `prefers-reduced-motion`; no en la
vista desde arriba) gira la cámara despacio mientras graba. El botón no aparece si el navegador no tiene
`MediaRecorder` o `captureStream` (`src/day-video.ts`).

#### Video del día

Para hacer un video con más producción (por ejemplo una plantilla de HyperFrames) hay un **modo video**: una página
aparte, `video/` (su propio bundle, no agranda la tarjeta), que monta la tarjeta con un archivo del día **sin Home
Assistant** y dibuja solo la sala, a pantalla completa, un cuadro por pedido:

```bash
pnpm build:video                     # video-dist/index.html + assets/ (rutas relativas: se sirve de cualquier carpeta)
cp plano-3d-dia-2026-11-14.json video-dist/dia.json
pnpm exec vite preview --config vite.video.config.ts   # http://127.0.0.1:5181/?file=dia.json
# o, en desarrollo: pnpm video → http://127.0.0.1:5181/ (abre el archivo con el botón)
```

Parámetros: `?file=<url del json>`, `?camera=3d|top|orbit`, `?t=<ms>` (el primer cuadro). La página expone:

```js
window.__plano3dVideo = {
  ready,              // Promise: el día cargado y su primer cuadro dibujado
  duration(),         // largo del video en ms (24 h → ~48 000)
  seek(ms, cuadro),   // Promise que se resuelve cuando el cuadro de ese momento ya está dibujado (cuadro: opcional, abajo)
  setCamera(preset),  // "3d" (encuadre de inicio), "top" (desde arriba), "orbit" (un cuarto de vuelta a lo largo del video)
  load(json),         // carga un archivo del día (texto u objeto) si no se pasó ?file=
  day(),              // el archivo cargado (rango, zona horaria, pistas…)
};
```

`seek(ms)` pone los estados de la hora `inicio + ms × 1800` (una hora cada 2 s) y dibuja sincrónicamente; los
`seek` se atienden de a uno, en orden. En este modo no corre nada con el reloj de pared: sin fundidos, balanceo,
giro automático, pulsos ni animaciones de dispositivos (como con movimiento reducido), los efectos WLED simulados y
cualquier animación leen un reloj que fija el `seek`, y el cuadro de un momento es el mismo sin importar el orden
de los pedidos (un render en paralelo puede pedirlos desordenados).

Para un video con ritmo y cámara propios, `seek(ms, { day, shot })` elige la hora del día de ese cuadro (`day`, ms
desde 1970; así las horas quietas pasan rápido y los momentos con cambios despacio) y la toma: `shot: { mode: "top" }`
(desde arriba) o `shot: { angle, tilt, zoom, focus }` (el encuadre de inicio girado `angle` grados, inclinado `tilt`
grados hacia arriba, y acercado de 0 a 1 hacia el centro de las luces o dispositivos de `focus`, por entidad). Con
cualquiera de los dos, `ms` es solo el reloj de las animaciones (efectos, lluvia) y puede pasar de `duration()`. El dibujo usa `preserveDrawingBuffer` para que
la captura del navegador siempre encuentre el cuadro. Lo que no viene en el archivo (sensores de presencia, lecturas,
la cámara, las fotos de los cuadros) no se dibuja.

## TV

Al tocar la TV en 3D (o **Luces › TV**) se abre su panel; su sección **Pantalla 3D** (también sin TV real, en
cualquier habitación con TV) enciende la TV en 3D (solo en la tarjeta) con un show en bucle dibujado en
un canvas de 256×144 (~20 fps): Duelo de espadas láser (siluetas genéricas y hojas azul/roja que chocan con
destello y chispas), Chimenea, Acuario, Viaje estelar, Arcade retro, Ventana lluviosa, Partido y Aurora. El
color medio de la imagen tiñe la pared y el piso frente a la TV (calcomanías aditivas, sin luces nuevas).
**Apagar pantalla 3D** libera todo. Con Modo ahorro o `prefers-reduced-motion` se ve un cuadro fijo; con la pestaña
oculta no se dibuja. **Luces reales siguen la TV** (en **Escenas › Luces › Siguen al 3D**, porque cambia luces reales;
solo con `tv_lights: [light.x, …]`; apagado por defecto, por navegador) envía ese color a esas luces como mucho una vez cada 2 s, omitiendo las no disponibles y pasando por la
misma compuerta que el resto (en simulación no sale nada a Home Assistant). Sin `tv_lights` la opción no aparece y
no se envía nada.

La **cámara** (`camera: camera.x`, o `camera: { entity: camera.x, name: Cámara de seguridad }`; sin `name`, el
`friendly_name` de la entidad, o «Cámara») aparece solo si la entidad existe y la habitación tiene TV, y muestra en
la TV en 3D la imagen en vivo: el *proxy* MJPEG de HA (`/api/camera_proxy_stream/<entidad>`) leído con `hass.fetchWithAuth`
(el token va en la cabecera, nunca en la URL; si falta, una ruta firmada con `auth/sign_path`). Los JPEG se
recortan del flujo y se dibujan a ~12 fps (4 fps con Modo ahorro o `prefers-reduced-motion`) en un canvas de
640×360. Solo lectura. Al volver a elegirla, la TV vuelve a lo que mostraba antes (un show o apagada); otro show
o **Apagar pantalla 3D** la reemplazan. El flujo se corta al apagarla y mientras la tarjeta no se ve; ante un corte reintenta
con espera creciente (2 s → 30 s) y con 401/403 se detiene («Sin acceso») para no provocar un *ip_ban* (`src/tv-camera.ts`).

### TV real

Con `tv: { entity: media_player.living_room_tv, media: [media_player.tv_music] }` (como en la sala de ejemplo; sin
`tv`, o con `tv: false`, no hay TV real) la pantalla 3D muestra la TV de verdad mientras está encendida y no se eligió un programa ni la cámara:
la app o el título, el artista o la serie, la carátula (solo rutas del propio HA, `/api/media_player_proxy/…`)
y un símbolo de reproducción o pausa. Si un reproductor compañero (`media`, p. ej. el de Music Assistant en la
LG) está sonando, se muestra lo suyo. Se redibuja solo cuando cambia lo que se ve. Al tocar la TV (o su marcador)
se abre un panel con lo que la entidad soporta de verdad: apagar, anterior / reproducir-pausa / siguiente,
volumen, silencio y entrada. La LG webOS no trae `TURN_ON`: para encenderla, el interruptor del panel corre
`tv.power_on` (en la sala de ejemplo, `script.tv_ir_power_on`: manda «power» por IR con el
Broadlink `remote.rm4_mini`) y muestra «Encendiendo…» hasta que webOS responde. Mientras está apagada HA la
informa como `unavailable`; si no hay ni `TURN_ON` ni script, el panel dice que se use el control remoto.
**Control remoto** (solo con la TV encendida y si es webOS, o con `tv.remote: true`): una cruceta con OK y las teclas
Atrás, Inicio, Menú e Información, enviadas por la red con `webostv.button` (no usan el infrarrojo, que solo hace
falta para encender). Con la cruceta enfocada, las flechas del teclado, Enter y Retroceso también funcionan.
En **Pantalla 3D**, debajo de los controles de la TV real, **Mostrar TV real** reemplaza a **Apagar pantalla 3D**
cuando la TV está encendida. En simulación los
controles cambian solo la copia local.

## Dispositivos

Persianas y cortinas, puertas y ventanas, clima e interruptores, cada uno con su forma en 3D y su panel. Todos son
opcionales: sin estas claves la tarjeta no cambia en nada. Con alguno, el menú **Luces** pasa a llamarse
**Dispositivos** y suma una sección por tipo; cada dispositivo tiene su marcador (un cuadrado redondeado, lleno
cuando está abierto o encendido) y su contorno al seleccionarlo.

```yaml
covers:                          # persianas y cortinas (cover.*), siempre en una ventana
  - entity: cover.persiana_sala
    window: east                 # la primera ventana del muro este; east:2 es la segunda (en el orden de room.walls)
    style: blind                 # blind (persiana enrollable, por defecto) | curtain (dos cortinas)
    name: Persiana               # opcional; si no, friendly_name
  - virtual: true                # sin entidad: una cortina o persiana que existe solo en el 3D
    window: south
    style: curtain
    name: Cortina sillón         # opcional; si no, «Cortina 3D» / «Persiana 3D»
openings:                        # puertas y ventanas que se abren
  - entity: binary_sensor.puerta_entrada   # device_class door / window / opening: on = abierta
    door: south
  - entity: binary_sensor.ventana_sala
    window: east
    style: slide                           # opcional; swing (gira) | slide (corredera); si no, el room.opens de su tipo, si no swing
    open_amount: 0.3                       # opcional (solo binary_sensor); cuánto se ve abierta, 0,05..1 del recorrido (por defecto 1)
  - entity: cover.porton                   # un cover de garaje o puerta: la hoja según su posición, con controles
    door: north
climate:                         # climate.*: en un punto (contra el muro más cercano) o sobre un mueble
  - entity: climate.aire_sala
    position: [0.8, 0, 2.1]      # metros; desde 1,2 m de alto es un split en la pared, más abajo una estufa
    type: ac                     # opcional; ac | heater (por defecto según la altura)
  - entity: climate.radiador
    furniture: mueble TV         # un indicador sobre el mueble (por su nombre en room.furniture)
switches:                        # switch.*, fan.*, input_boolean.*: en un punto o sobre un mueble
  - entity: fan.ventilador
    position: [4.4, 0.6, 0]      # un ventilador de pie; cerca del techo, uno de techo; sobre un mueble, uno de mesa
  - entity: switch.enchufe_tv
    furniture: mueble TV
    tap_action: toggle           # opcional; panel | toggle (por defecto, el de la tarjeta)
  - entity: switch.luces_navidad # luces de Navidad afuera de la casa (style: xmas_lights)
    style: xmas_lights
    walls: [south, east]         # los aleros por donde va la guirnalda (por fuera, arriba)
    stars: east                  # opcional; una cortina de estrellas colgando de ese muro
    reindeer: [6.6, 0.4]         # opcional; un reno de alambre con luces, de pie en el techo sobre ese punto
  - entity: switch.luces_ventana   # luces de Navidad colgando del riel de una cortina (style: xmas_window)
    style: xmas_window
    window: east                 # la ventana sobre la que cuelgan, por dentro, a lo largo de su borde de arriba
  - entity: input_boolean.arbolito
    position: [4.3, 3.1, 0]
    style: xmas_tree             # un árbol de Navidad en el suelo (o uno chico sobre un mueble): sus luces son el switch
    size: { width: 0.7, height: 0.85 }  # opcional, solo xmas_tree; o un número (size: 0.8) para ambos
```

- **Ubicación.** Una abertura admite una persiana o cortina y una hoja (un sensor o un cover de garaje), no dos de
  cada una. `window:` y `door:` nombran una abertura de la habitación por su muro (`east`, `south`…) y, si hay
  más de una del mismo tipo en ese muro, `east:2`, `east:3`… en el orden en que `room.walls` las escribe (`type:
  window` cuenta como ventana, `type: door` como puerta). `furniture:` usa el `name` de un mueble de `room.furniture`
  (el living genérico tiene «mueble TV», «TV», «sofá», «alfombra» y «mesa de centro») y el dispositivo queda en su
  centro, sobre la caja que está debajo (el asiento de un sofá, no el respaldo). `position: [x, y, z]` es un punto en
  metros. Un error lo dice con lo que la habitación tiene: `covers[0].window: "west" is not a window of the room
  (windows: east; "east:2" is the east wall's second one)`.
- **Persianas y cortinas.** La persiana baja desde su cajón según `current_position` (o `open`/`closed` si no la
  informa); las cortinas se cierran desde los lados (y reemplazan las cortinas decorativas de esa ventana). Panel:
  **Abrir**, **Detener** y **Cerrar** según `supported_features` (sin ninguno escrito: abrir y cerrar) y la
  **Apertura** en un deslizador si admite posición. Tapan la luz de su ventana: la mancha de sol y la luz de día
  salen solo de la parte abierta (ver «Sol por la ventana»).
- **Persianas y cortinas virtuales.** `virtual: true` en lugar de `entity` pone en una ventana una persiana o
  cortina que no existe en Home Assistant: se dibuja, se toca, aparece en el menú **Dispositivos** y tapa la luz como
  una real, y su panel tiene los mismos **Abrir**, **Cerrar** y **Apertura**, pero no llama a Home Assistant (ni al
  simulador) y dice que es solo del 3D. Su posición la recuerda cada navegador (por defecto, abierta). Sirve para
  una cortina de tela sin motor. Una ventana admite una sola persiana o cortina, real o virtual; `virtual` con
  `entity` es un error. En el editor visual: **Agregar una cortina solo en el 3D** (la pone en la primera ventana
  libre; su fila tiene un nombre en vez de la entidad).
- **Puertas y ventanas.** La hoja de la puerta (hasta 80°) o la ventana (hasta 35°) gira hacia adentro desde el
  extremo `from` de la abertura, en lugar del relleno fijo. Si es **corredera** (`style: slide`, o `room.opens: {
  window: slide }` para todas las ventanas de la habitación y `door: slide` para las puertas), se dibujan dos hojas
  dentro del grosor del muro: una fija del lado `to` y otra, con tirador, que se desliza desde el lado `from` sobre
  la fija; del todo abierta queda libre cerca de la mitad del vano (una puerta corredera se dibuja igual, como una
  puerta de terraza de dos hojas). Un `binary_sensor` abierto lleva la hoja todo su recorrido, o `open_amount` de él
  (0,3: una ventana entreabierta, como la que se deja para el gato); un `cover` la lleva según `current_position`.
  `style` gana a `room.opens`, y sin ninguno de los dos todo gira como siempre. El estado (marcador lleno,
  «Abierta desde…») no depende de `open_amount`: solo cambia el dibujo. Un `binary_sensor` solo se muestra: tocarlo dice
  «Abierta desde 19:05» (hora del último cambio, en la zona horaria del perfil). Un `cover` de garaje o puerta abre la
  hoja según su posición y tiene el panel de una persiana.
- **Clima.** Un split blanco en la pared o una estufa de aletas contra el muro más cercano (o un disco sobre el mueble)
  con un LED y un halo suave del color del modo: azul frío, naranja calor, amarillo secar, verde ventilar, violeta
  automático (en frío/calor, el color de lo que está haciendo según `hvac_action`); más tenue en espera, apagado sin
  halo. Panel: temperatura actual, objetivo con **−** / **+** (paso `target_temp_step`, si no 0,5; entre `min_temp` y
  `max_temp`), los modos de `hvac_modes`, el ventilador (`fan_modes`) y encendido (con `climate.turn_on`/`turn_off`
  solo si la entidad los declara en `supported_features`; si no, `set_hvac_mode`). La temperatura actual también se
  ve en su botón del menú y en la etiqueta de su marcador. En modo rango (`target_temp_low`/
  `high`) se muestra el rango y se cambia en HA.
- **Interruptores y ventiladores.** Un enchufe con LED (o un disco sobre el mueble) y ventiladores de pie, de techo o
  de mesa. Tocarlos sigue `tap_action` (el suyo, o el de la tarjeta). Panel: encendido y, en un ventilador,
  **Velocidad** y **Oscilar** si los admite. Las persianas, puertas y el clima siempre abren su panel al tocarlos: un
  toque no debería mover una persiana ni cambiar un termostato.
- **Luces de Navidad.** `style: xmas_tree` dibuja un árbol en maceta con adornos, regalos y una guirnalda en espiral;
  `size` lo achica o agranda respecto del árbol por defecto (de 0,3 a 2): un número escala todo, `{ width, height }`
  separa el ancho (ramas y anillos de regalos, que conservan su forma) del alto, para un árbol más angosto;
  `style: xmas_lights` pone las luces afuera de la casa: una guirnalda multicolor colgando de los aleros de `walls`,
  una cortina de estrellas en `stars` (desde dentro se ve por sus ventanas) y un reno blanco de alambre con luces
  amarillas en el techo (`reindeer`). `style: xmas_window` cuelga una guirnalda cálida tipo cascada (blanco cálido,
  con hebras cortas) por dentro, a lo largo del riel sobre la ventana `window:`, un poco más ancha que ella. Apagadas son vidrio oscuro; encendidas brillan y **titilan** (~8 cuadros por
  segundo, solo mientras están encendidas; quietas en Modo ahorro o con movimiento reducido). Para un `switch` o un
  `input_boolean`, no un ventilador. Tocarlas (el reno, o el alero del primer muro) sigue `tap_action`.
- **Movimiento y costo.** Nada se anima en reposo. Una persiana, cortina o puerta se mueve 0,7 s al cambiar de estado
  (con movimiento reducido salta). Un ventilador encendido rompería los 0 fps si girara siempre, así que **gira
  ~3,5 s al encenderse** (acelera y se detiene), frena 1,5 s al apagarse y **gira mientras su panel está abierto**;
  después queda quieto y su LED dice que está encendido. En Modo ahorro y con movimiento reducido no gira. Las piezas
  son cajas Lambert sin luces propias (el halo es un sprite aditivo); los dispositivos de un muro que la cámara
  recorta (persianas, hojas, splits, estufas y enchufes) se desvanecen con él, pero solo hasta un 30 %, para que una
  persiana cerrada o una puerta abierta se sigan leyendo; mientras tanto no se tocan en 3D (el toque es para lo que
  se ve a través) y se llegan por su marcador o el menú. Un cambio de otra entidad, o solo de un atributo que no se ve (la temperatura actual), no redibuja.
- **Simulación.** Las llamadas de cover, climate, switch, fan e input_boolean se simulan (la persiana llega de una
  vez a su posición; la escena anima el recorrido).

En el harness: `?room=generic&devices=1` (persiana, sensor de puerta y de ventana, aire, estufa, ventilador,
enchufe y un input_boolean; `devices=curtain` pone cortinas en vez de persiana; `devices=alt`, las otras formas:
un portón de garaje como puerta, ventilador de techo, enchufe en la pared y clima sobre un mueble; `devices=slide`, la
ventana y la puerta correderas, sin persiana, con `&amount=0.3` como `open_amount` de la ventana). `&window=open|closed`
y `&door=open|closed` fijan sus sensores.

## Paneles

Todos los paneles (luces, TV, persianas y cortinas, puertas y ventanas, clima, interruptores, lecturas, presencia,
impresora) tienen la misma cabecera: el icono en el color de lo que controla (el de la luz, ámbar si la puerta está
abierta, gris apagado), el nombre, el estado con **hace cuánto cambió** («Encendida · 45 % · hace 5 min»; se
actualiza cada minuto solo mientras el panel está abierto) y un botón que abre la **ficha de Home Assistant** de esa
entidad (`hass-more-info`: historial, ajustes). Las cortinas y persianas virtuales, la pantalla 3D sin TV real y la
impresora no están en HA, así que no tienen ese botón.

### Deshacer

Después de una escena o un modo (también un «Apagar salón» con `mode: true`) o de un cambio hecho en un panel
(encender o apagar, brillo, color, temperatura, el efecto, la posición de una persiana, un enchufe o ventilador, apagar la TV)
aparece un aviso de 5 s con **Deshacer** (arriba a la izquierda; en el teléfono arriba al centro; también **Ctrl+Z** o
**⌘Z** con el foco en la tarjeta), que devuelve esas entidades a como estaban: una foto de cada una justo antes del
cambio (como la ruleta con sus luces). Tras un cambio de panel se reenvía la foto de esa entidad; tras una escena,
solo lo que sigue distinto, así una entidad que la escena no tocó no recibe nada. Una escena usa su propia lista de
entidades cuando HA la da (`entity_id` de la escena); si no, todo lo que controla la tarjeta. «Listo: volvió como
estaba» aparece solo cuando HA aceptó las llamadas.
Los programas (scripts sin `mode: true`) no tienen Deshacer: tienen **Detener**. Mover un deslizador varias veces
guarda la foto de antes del primer movimiento; una acción nueva reemplaza el aviso, que se queda mientras el puntero o
el foco estén encima. Deshacer un **efecto** vuelve al efecto anterior por su nombre (`light.turn_on` con `effect:`,
como en WLED); si antes no había efecto («Solid», «None»), devuelve el color y el brillo junto con la entrada «sin
efecto» de la lista de efectos de esa luz, cuando la tiene. No se deshacen el clima, encender la TV (una TV que todavía está
arrancando no obedece un «apagar») ni el toque que enciende o apaga una lámpara con `tap_action: toggle`. Funciona igual
en Simulación.

### Temporizador

Con `timer_script:` los paneles de luces, la TV, enchufes y ventiladores (mientras están encendidos) ofrecen **Apagar
en 15 min · 30 min · 1 h**. La espera la hace un **script de Home Assistant**, no el navegador: sigue aunque se cierre
el dashboard. Sin `timer_script`, o mientras ese script no exista en HA, no aparece. Contrato:

- programar: `script.turn_on` con `entity_id: <timer_script>` y `variables: { entity_id: light.x, minutes: 15 }`;
- cancelar: la misma llamada con `minutes: 0`.

Cada ejecución del script dispara primero el evento `plano_3d_timer_cancel` con su `entity_id`, que termina la espera
de cualquier ejecución anterior para esa misma entidad: programar otra vez reemplaza el tiempo, y `minutes: 0` solo
cancela. Así cancelar es una llamada de servicio corriente, como cualquier otra de la tarjeta (disparar un evento
directamente desde el navegador, por la API REST o el WebSocket, puede exigir un usuario administrador). Si la entidad
se apaga antes por otro lado, la espera termina sin hacer nada.
La receta ([`docs/examples/timer-script.yaml`](docs/examples/timer-script.yaml); en `scripts.yaml`, o en el editor
de scripts en YAML):

```yaml
plano_3d_temporizador:
  alias: Plano 3D · apagar en N minutos
  mode: parallel
  max: 20
  fields:
    entity_id: { name: Entidad, required: true, selector: { entity: {} } }
    minutes: { name: Minutos, required: true, selector: { number: { min: 0, max: 1440, unit_of_measurement: min } } }
  sequence:
    - event: plano_3d_timer_cancel          # termina el temporizador anterior de esta entidad
      event_data: { entity_id: "{{ entity_id }}" }
    - condition: template                   # minutes: 0 solo cancelaba
      value_template: "{{ (minutes | int(0)) > 0 }}"
    - wait_for_trigger:                     # los minutos, una cancelación o que se apague por otro lado
        - trigger: event
          event_type: plano_3d_timer_cancel
          event_data: { entity_id: "{{ entity_id }}" }
        - trigger: template
          value_template: "{{ states(entity_id) in ['off', 'standby', 'unavailable'] }}"
      timeout: { minutes: "{{ minutes | int(0) }}" }
      continue_on_timeout: true
    - if:                                   # se cumplió el tiempo: apagar
        - condition: template
          value_template: "{{ wait.trigger is none }}"
      then:
        - action: homeassistant.turn_off
          target: { entity_id: "{{ entity_id }}" }
```

Un script no dice cuándo termina cada una de sus ejecuciones, así que el navegador recuerda los temporizadores que
programó él (entidad → hora de fin, en `localStorage`) para mostrar **Se apaga a las 22:45** y **Cancelar**; uno ya
vencido, o cuya entidad se apagó, se olvida. Un temporizador programado desde otro teléfono no se ve aquí (pero se
cumple igual). En Simulación el temporizador corre en la tarjeta (solo en memoria) y apaga la entidad simulada.
En el editor: **Opciones › Temporizador**. En el harness: la sala de ejemplo ya lo trae; `?timer=1` lo agrega a
cualquier sala.

### Historial

Al abrir el panel de una lectura se ve un mini gráfico de las **últimas 24 h** por sensor (temperatura, humedad, luz
o cualquier número), con su mínimo y máximo en el formato de números de HA. El de una puerta o ventana con sensor dice
**cuándo se abrió por última vez** dentro de esas 24 h («Última vez abierta: hace 2 h (14:05)», «Abierta desde las
12:39», «Abierta desde hace más de 24 h») sobre una franja de abierta/cerrada. Se pide a HA por WebSocket
(`history/history_during_period` con `minimal_response`, `no_attributes` y `significant_changes_only`) solo al abrir
el panel y se guarda 5 minutos; si HA no lo da, el panel dice «Historial no disponible». Es solo lectura, así que se
pide también en Simulación. En el harness hay un día inventado (`?history=0` simula un error).

### Cortinas que avisan

El panel de una persiana o cortina en una ventana (real o virtual) dice cuándo entra sol por esa ventana el resto del
día: «Si la abres, entra sol hasta las 11:20», «Entra sol por esta ventana hasta las…» si ya está abierta, «Hoy entra
sol de 14:05 a 20:05» o «Hoy ya no entra sol por esta ventana»; de noche no dice nada. `sun.sun` solo sabe dónde está
el sol ahora, así que la tarjeta calcula su posición a cualquier hora (aproximación de NOAA, con la latitud y longitud
de HA) y prueba cada 5 minutos hasta la medianoche la misma geometría de la mancha de sol, con esa ventana abierta y
las demás cerradas, según `sun.orientation`. Una franja de sol muy delgada junto al muro no cuenta. No mira el clima.
Sin `sun` (`sun: false`) o sin la ubicación de la casa, no aparece. El botón **Ventana · sol hoy** del panel abre el
de su ventana.

### Ventanas: sol hoy

Cada ventana de la habitación (`type: window`), tenga o no sensor o persiana, se toca en 3D y abre su propio panel.
Una ventana del muro que la cámara recorta también se toca, pero solo si no hay otra cosa debajo del dedo (lo que se
ve a través gana). También está en **Dispositivos › Ventanas** (las que tienen sensor siguen en «Puertas y ventanas» y
abren este mismo panel). Se llama como el `name:` de su sensor o, si no, «Ventana este» («Ventana este 2» si ese muro
tiene varias); sin sensor, el estado dice hacia dónde mira de verdad según `sun.orientation` («Mira al noreste»).

- **Sol hoy:** una línea del día, de la salida a la puesta del sol (en la zona horaria de HA), con las horas en que el
  sol llega a la sala por esa ventana (la misma geometría de la mancha de sol, con la ventana abierta y sin mirar
  persianas ni cortinas; lo que ya pasó, lleno; lo que falta, rayado) y, debajo, el cielo de verdad hasta ahora según
  el historial de 24 h de la entidad `weather:` (despejado, parcial, nublado, lluvia). Una frase lo resume: «Hoy entró
  sol de 06:50 a 11:40», «Hoy entró sol a ratos…», «Hoy pudo entrar sol de 06:50 a 11:40, pero estuvo nublado»
  (o lluvioso), «Desde las 06:50 entra sol a ratos; puede seguir hasta las 11:40», «Hoy puede entrar sol de 14:05 a
  20:05», «Hoy no entra sol por esta ventana», y si hay otro tramo más tarde, «Vuelve a entrar de… a…». Abajo,
  «Mañana: de 06:49 a 11:41». Sin `weather:` solo dice la geometría («Hoy el sol llegó a esta ventana de… a…»,
  «Todavía puede entrar sol hasta las…»). Sin la ubicación de la casa lo dice; con `sun: false` no aparece.
- **Sensor de contacto** (`openings:`): abierta o cerrada desde cuándo, «última vez abierta» y la franja de 24 h; si
  está sin conexión, «Sensor sin conexión desde las 10:30 (hace 2 h)».
- **Persiana o cortina** (real o virtual) o ventana motorizada: su posición y un botón **Controles** que abre su panel.

En el harness, `?room=generic&devices=1` (ventana con sensor y persiana) o la sala de ejemplo (ventana este sin
nada, ventana sur con la cortina virtual); el historial simulado del clima mezcla despejado, nubes y un chubasco.

## Lecturas

`readings: [{ name, entities }]` muestra una tira compacta abajo a la izquierda, fuera de la sala: «Sala 21,4 °C ·
56 % | Luz ambiente 83 lx | Afuera 15,7 °C · lluvia» (en el teléfono solo los valores, sobre la barra; el nombre
sigue en su etiqueta accesible). Antes eran etiquetas flotando en la sala: con la sala quieta y la cámara moviéndose
se tapaban con los marcadores y las zonas; la tira se lee siempre igual y no se recalcula en cada cuadro. Su
`position` ya no se usa, pero se sigue aceptando (y validando) para no romper configs. Sin `readings`
(o con `readings: false`) no hay lecturas. La sala de ejemplo (`docs/examples/example-home.yaml`) trae tres: el Xiaomi
LYWSD03MMC sobre el mueble de la TV (temperatura y humedad), la luz ambiente del FP2 y la temperatura exterior de
`weather.forecast_home` en la ventana este. Un sensor sin datos se ve
«—» con borde punteado; las lecturas cuyas entidades no existen en ese HA no aparecen. Al tocar una se abre su
panel con las últimas 24 h de cada sensor (ver «Paneles»); el diálogo de HA queda a un toque, en su cabecera.
**Vista → Lecturas** las oculta o muestra (como **Zonas de presencia**); la elección se recuerda por navegador.

## Impresora

Al tocar la impresora en 3D (o **Luces › Impresora 3D**) se abre su panel, **Imprimir una figura**, que muestra la
impresora 3D imprimiendo (solo en 3D: no se enciende la impresora ni su luz real). Existe en las habitaciones que
declaran `printer` (ver «Habitación»). Si la luz de la impresora (`printer.light`) es una luz de la tarjeta, su
esfera de toque está delante y gana: el panel de esa luz trae un botón **Impresora 3D** que lleva al de la impresora. Al elegir una figura —Chucky, Leatherface, Michael Myers, Freddy o
Jason, versiones chibi low-poly de las figuras de Tinnik3D hechas con primitivas (menos de 3000 triángulos,
un material por color de filamento)— la cámara se acerca a la impresora, la luz de la impresora se ve encendida y la
figura aparece capa por capa desde abajo en ~50 s, con la capa actual brillando y el bandeado de capas; el
cabezal recorre el eje X, la cama se desliza en Y (bed slinger) y el pórtico sube con cada capa. Al terminar
queda la figura completa (el bucle de render se detiene). Al elegir la figura el panel se cierra y abajo una barra permite cambiar de figura y **Salir**
(vuelve la cámara y libera todo). Con `prefers-reduced-motion` se muestra la figura terminada sin animar.

## Luz en paredes

Siempre activa (no es una opción): cada luz tiñe la(s) pared(es) más cercana(s) (hasta 1,6 m; los apliques del
TV en la pared norte, `dining_wall` en la sur…) con una calcomanía radial aditiva (una textura y una geometría
compartidas), con el mismo color y la misma salida que su halo; las luces apagadas no se ven. Sigue a la
simulación y a los fundidos. Es estática: solo se redibuja cuando cambia una luz.

## Fundidos

HA informa el estado final de una luz apenas empieza una transición, mientras la ampolleta real se funde
hacia él. Por eso la escena interpola el color (en RGB lineal) y el brillo de cada luz durante el mismo tiempo
que se le pidió a HA: el `fade` (en segundos) del script de `actions` que esté en curso, o 0,3 s si ninguno lo
declara (`src/light-fade.ts`). En la sala de ejemplo, 8 s mientras corre Halloween Suave y 0 s con Halloween Terror (sus
sustos son instantáneos). Si corren varios, manda el primero que lo declare en el orden de `actions`. Vale igual
en simulación. El bucle de
render solo corre mientras hay un fundido en curso; las tiras WLED (en vivo o simuladas) no cambian.

## Brillo

El brillo de HA (0–255) se convierte con un modelo perceptual (`src/brightness.ts`):
salida física = (brillo/255)^gamma (intensidad de la luz y emisión) y nivel percibido = salida^(1/2,2)
(brillo del halo y de la mancha en el piso). Con gamma 2,2 (Hue, WiZ y otras) el nivel percibido coincide
con el porcentaje de HA, y 10/30/60/100 % se distinguen claramente. WLED usa 2,8 (su corrección gamma de
brillo); los fotogramas en vivo de WLED vienen **sin** el brillo maestro y se escalan con él.
Configurable: `brightness_gamma` (tarjeta o por luz) y `max_intensity` por luz.

## Barra de herramientas

Tres botones, cada uno abre su menú y queda resaltado mientras está abierto: en el escritorio arriba a la derecha y
con texto; en el teléfono (tarjeta de menos de 520 px de ancho) como barra inferior. Áreas táctiles de 44–48 px.

- **Escenas** (un punto indica que hay una en curso): ver abajo.
- **Luces**: **Mostrar en la vista** (todos los marcadores visibles y enfocables, aunque la cámara esté lejos) y la
  lista de las luces de la tarjeta con su estado (y la TV, la impresora y los sensores de presencia); al tocar una se
  abren sus controles (siempre, también con `tap_action: toggle`). Con dispositivos se llama **Dispositivos** y suma
  Persianas y cortinas, Puertas y ventanas, Clima e Interruptores (ver «Dispositivos»).
- **Vista** (un punto indica la órbita automática), por secciones: **Cámara** (las vistas guardadas, **Centrar**,
  **Órbita automática** —una vuelta en ~27 s; se pausa al arrastrar y sigue tras 4 s— y las acciones `effect: focus`),
  **Mostrar** (**Zonas de presencia**, **Lecturas**), **Aspecto** (**Auto / Día / Noche** y **Normal / Plano técnico /
  Plano de noche** en controles segmentados, que con el teclado se recorren con las flechas, y **Viñeta**) y **Avanzado** (**Modo ahorro**, **Simulación**).

`menu:` puede ocultar cualquiera de los tres botones y partes de sus menús (ver «Menús y toque»).

Cuando la cámara se aleja de su encuadre inicial aparece un botón redondo **Centrar** abajo a la derecha (no
mientras gira sola ni con un menú o panel abierto). El ambiente nocturno está siempre activo para que las luces
reales destaquen.

Los menús son una ventana en el escritorio y una hoja inferior sobre la barra en el teléfono: a media altura, con
un asa que la lleva a toda la altura (tocar o arrastrar hacia arriba; hacia abajo la baja o la cierra) y un borde
difuminado cuando la lista sigue más abajo. Mientras un menú, una hoja o el panel de una luz tapan parte de la
tarjeta, la vista 3D se reencuadra (desplaza y aleja su proyección) para que la sala quede en la parte libre; la
cámara no se mueve. Cuando la lista de un menú sigue más abajo, además del borde difuminado aparece una flecha abajo
al centro (un clic baja casi una pantalla) y una barra de desplazamiento fina y clara (los paneles de una lámpara o
de la TV más altos que la tarjeta difuminan su borde inferior igual, porque las barras superpuestas de macOS e iOS se
ocultan solas), para que un corte justo entre secciones no parezca el final; con tarjetas bajas (420 px) todo se alcanza
desplazando dentro de la tarjeta. No hay chip «Presencia: …» (las etiquetas de cada zona ya lo dicen; un texto solo
para lectores de pantalla lo sigue anunciando), y el punto de una etiqueta de zona late tres veces al aparecer y
luego queda quieto, y
la ayuda «Arrastra para girar…» solo aparece hasta la primera vez que se toca la vista, un marcador o un menú (se
recuerda por navegador). Escenas muestra una
pestaña a la vez, **Luces** o **3D**: lo que cambia luces reales nunca se mezcla con lo que solo cambia el dibujo (la
última pestaña se recuerda durante la sesión, y una guardada por una versión anterior, Eventos o Ambiente, vuelve
como 3D; un punto indica que algo de esa pestaña está en curso):

- **Luces** (todo lo que cambia las luces reales). Arriba, mientras corre un programa, **En curso**: el programa y
  **Detener** (ejecuta su `stop_with` si lo tiene, si no `script.turn_off`; en simulación no se envía nada). Después,
  las acciones de `actions` con `service`, con los encabezados:

  | Encabezado | Acciones |
  |---|---|
  | Modos | las de `section: Modos` (en la sala de ejemplo: sus 13 escenas, cada una con su transición, y Apagar salón) |
  | Programas | todas las secciones hechas solo de **programas** (scripts sin `mode: true`), juntas, en el orden de la config y con las que abren un panel (la ruleta) al final (en la sala de ejemplo: Halloween Terror, Suave y Detener, Show de luces y Elegir jugador inicial); «En curso» en el que corre |

  Las demás secciones (p. ej. una que mezcla escenas y programas) aparecen después, bajo su propio encabezado (sin
  `section`, «Acciones»). Los encabezados Modos, Programas y Acciones se muestran en el idioma de HA. Sin `actions`, la
  pestaña Luces muestra las escenas del área `area` bajo **Modos**, ordenadas por nombre (las del área misma, o las
  de un dispositivo de esa área si la escena no tiene área propia; no las ocultas ni las desactivadas), con su
  `friendly_name` y su icono (o `mdi:palette`). Si `actions` está, aunque sea `[]`, manda y `area` no cambia el
  menú. Sin `actions` ni `area` no hay acciones.

  Al final, **Siguen al 3D**: los interruptores con los que el dibujo maneja luces reales, **Modo vivo → luces
  reales** (con `live_scenes`; «Requiere Modo vivo» mientras está apagado) y **Luces reales siguen la TV** (con
  `tv_lights`).
- **3D** (solo el dibujo): **Modo vivo** (su interruptor), **Lanzar ahora** (sus eventos) y **Ambiente** (Calabaza,
  Lluvia en ventana). Los shows de TV están en el panel de la TV y las figuras en el de la impresora.

Las acciones con `effect` (Enfocar luces encendidas) van a la ventana **Vista**. **Zonas de presencia** está ahí
siempre que haya sensores de presencia, sin listarla (si `actions` trae su propia `effect: zones`, se usa esa).

```yaml
actions:                               # sin actions no hay acciones
  - name: Amigos
    section: Modos                     # opcional; por defecto «Acciones»
    icon: mdi:account-group
    service: scene.turn_on             # script.turn_on, scene.turn_on o button.press
    target:
      entity_id: scene.modo_amigos
    data:                              # opcional; se agrega a la llamada
      transition: 3
  - name: Apagar salón
    section: Modos
    service: script.turn_on
    target:
      entity_id: script.apagar_salon
    mode: true                         # el script deja un modo de luz, como una escena
  - name: Jugador inicial
    section: Juegos
    service: script.turn_on
    target:
      entity_id: script.jugar_ruleta
    panel: starting_player             # abre el panel de cantidad de jugadores
    count: input_number.jugadores      # opcional; ver «Elegir jugador inicial»
    colors: input_select.colores       # opcional
    lights: [light.a, light.b]         # opcional; por defecto todas las luces de la tarjeta
  - name: Fiesta
    service: script.turn_on
    target:
      entity_id: script.fiesta
    stop_with: script.fiesta_detener   # opcional; el script que la detiene limpio (si no, script.turn_off)
    fade: 8                            # opcional; segundos de fundido en 3D mientras corre (0 a 60)
    view: sofa                         # opcional; luego la cámara vuela a esa vista (id de room.views; también en quick_actions)
  - name: Encuadrar
    effect: focus                      # focus | zones
```

Una sola regla para no mezclar programas: antes de iniciar cualquier acción de servicio (una escena, un script con
`mode: true` o cualquier otro script), la tarjeta detiene los **otros** scripts de `actions` que estén en curso:
ejecuta su `stop_with` si lo tienen (en la sala de ejemplo, Detener Halloween, que además restaura las luces) o
`script.turn_off` si no, y espera a que terminen (máx. 8 s; si no, muestra un error y no inicia nada). Iniciar un
script que es el `stop_with` de otra acción no detiene nada antes, y un script `stop_with` que ya corre no se
apaga: se espera a que termine. Los scripts del usuario no se modifican (`src/exclusive.ts`).

En simulación, un modo se reproduce leyendo su configuración guardada con la API de configuración de HA (solo lectura, requiere
usuario administrador; se guarda en memoria): si no se puede leer, aparece «Este modo no se puede simular». Un
script con `mode: true` apaga las luces que apaga su script (`config/script/config/<id>`), o todas las de la tarjeta
si no se puede leer.

**Elegir jugador inicial** (la acción con `panel: starting_player`) abre un panel (hoja inferior en el teléfono,
ventana centrada en escritorio) con la cantidad de jugadores (recuerda la última en `localStorage`; si no, usa el
valor y el rango del `input_number` de `count`, o 4 entre 2 y 8 sin él) y los colores del `input_select` de
`colors` (sin él, una lista propia). «Comenzar» fija `count` (si está) y ejecuta el script de la acción **sin
modificarlo**. El script no devuelve el resultado: la tarjeta lo detecta cuando la mayoría de las luces de `lights`
muestran el mismo color, lo anuncia («Comienza el jugador Azul») y encuadra esas luces en 3D. En la sala de ejemplo:
`script.starting_player_roulette`, `input_number.player_count`, `input_select.player_colors` y ocho luces.
En simulación, la tarjeta juega esta misma ruleta por su cuenta (con sus `lights`, `colors` y `count`) sobre la
copia local, sin ejecutar el script ni enviar nada a Home Assistant (ver «Lo lúdico»).

### Acciones rápidas

`quick_actions` pone una fila de botones siempre visible sobre la sala, sin abrir ningún menú: arriba a la izquierda
junto a la barra en escritorio y a lo ancho del borde superior en el teléfono, donde cada botón es una celda igual
con el ícono sobre un texto de hasta dos líneas (si no caben en celdas de 64 px, la fila se desplaza de lado). Sirve
para lo que se usa mucho en una temporada: las escenas de una celebración, una fiesta o un modo noche. Los botones
aceptan las mismas claves que `actions` (escenas, scripts, `button.press`, `data`, `stop_with`, `fade`, `mode`) y
además:

- `active`: una entidad que enciende el botón mientras está `on` o `playing` (por ejemplo, el parlante donde suena la
  música que inicia el script);
- `stop_name`: el texto del botón mientras está encendido (por defecto «Detener «nombre»»);
- `show_when`: una entidad (o una lista) con la que el botón solo aparece mientras está `on` o `playing`.

Solo aquí, un botón puede saltar a la siguiente canción: `service: media_player.media_next_track` con uno o varios
parlantes en `target.entity_id` (actúa sobre el primero que esté reproduciendo, por ejemplo un grupo y, si no suena,
el parlante solo). Aparece solo mientras uno de ellos reproduce y muestra la canción que suena: a su lado en
escritorio, en una línea bajo la fila en el teléfono. Sin ese botón, con el modo Navidad encendido, la fila muestra la
canción de `xmas.music` mientras suena, leída de sus atributos `media_title` y `media_artist` (sirve también un
`binary_sensor` que los traiga, p. ej. uno espejado desde otra casa).

Un botón de script se enciende (color de acento y tres barras que se mueven) mientras el script corre o mientras su
`active` está encendido; entonces un toque lo detiene (`stop_with` si lo tiene, si no `script.turn_off`). Las escenas
solo se ejecutan. Como en el menú, iniciar una acción detiene antes los otros scripts en curso de la tarjeta.

```yaml
quick_actions:
  title: Navidad            # opcional; no se muestra en el teléfono
  icon: mdi:pine-tree
  items:
    - name: Música navideña
      icon: mdi:music-clef-treble
      service: script.turn_on
      target: { entity_id: script.musica_navidena }
      stop_with: script.musica_navidena_detener
      active: media_player.living
      stop_name: Detener música
    - name: Clásica
      icon: mdi:pine-tree
      service: scene.turn_on
      target: { entity_id: scene.navidad_clasica }
      data: { transition: 3 }
    - name: Siguiente canción
      icon: mdi:skip-next
      service: media_player.media_next_track
      target: { entity_id: [media_player.living, media_player.kitchen] }
    - name: Noche Buena
      icon: mdi:star-shooting-outline
      service: script.turn_on
      target: { entity_id: script.christmas_eve }
      view: arbol               # opcional; después la cámara vuela a esa vista de la sala (su id en room.views)
```

También vale una lista sin título (`quick_actions: [ ... ]`). Sin `quick_actions` no aparece nada. Se configura
solo en YAML. En el arnés de desarrollo: `?quick=1`.

### Lámparas

- **Contorno**: la lámpara con su panel abierto se ve contorneada (cascos invertidos de 1,8 cm alrededor de cada
  pieza, en el color de acento), solo esa lámpara y solo mientras está seleccionada.
- **Pulso**: cuando una luz cambia desde fuera de la tarjeta (otra app, un interruptor, una automatización), un aro
  de su nuevo color se abre y se apaga alrededor de ella (0,9 s). No en la primera carga, ni dentro de los 3 s
  siguientes a algo que hizo la tarjeta (sus llamadas o un toque), ni en simulación, ni mientras corre un script del
  menú (un show de luces), ni en tiras direccionables, ni dos veces seguidas en 1,5 s (`src/feedback.ts`).
- **Rebote**: al tocar una lámpara (en 3D o su marcador) su pantalla da un saltito (0,3 s).
- Con `prefers-reduced-motion` no hay pulso ni rebote. Son ráfagas cortas: el bucle de render vuelve a 0 fps al
  terminar.
- **Color en paredes y piso**: lo que una luz de color tiñe (su PointLight, la calcomanía en la pared y la mancha
  del piso) se desatura un 30 % en luz lineal con el mismo brillo (en la captura, ~10–13 % menos saturación), para que el material no desaparezca bajo un rojo o
  azul puro; la pantalla de la lámpara brilla un 30 % más y queda como lo más puro de su color.
- **Sombras de contacto** suaves bajo las lámparas de pie (`pedestal`, `ufo`, `bar`), como bajo los muebles.
- **Colgante** (`pendant`): una pantalla que cuelga de su cordón desde el techo; `position` es el centro de la
  pantalla (en el editor, un toque en el techo la deja colgando a ~55 cm de él).

### Ambiente

Tres opciones independientes, todas apagadas por defecto (Calabaza y Lluvia en **Escenas › 3D › Ambiente**, Viñeta
en **Vista › Aspecto**; `menu: { ambience: false }` oculta y apaga las dos primeras):

- **Viñeta**: oscurecido de bordes en CSS, sin costo de GPU.
- **Calabaza**: calabaza low-poly en la mesa de comer con brillo emisivo que parpadea (sin PointLight).
- **Lluvia en ventana**: gotas sobre el vidrio de las dos ventanas (la este, junto a la mesa, y la sur sobre el
  sillón; no el vidrio angosto junto a la puerta), vistas desde dentro (vistas «Mesa» y «Sillón»), con la técnica de halloween.dev: texturas de gotas horneadas una vez (normal en RG, máscara
  en B, fase en A; 512×512 de gotas fijas que aparecen y se secan, 256×512 de gotas que resbalan con su
  rastro), y un shader en un plano por ventana (mismas texturas y mismo programa; cada ventana con su escala
  para que las gotas no se estiren y su propia fase) que usa esas normales para desviar la lectura de un
  exterior nocturno totalmente desenfocado (bokeh cálido y frío en un canvas de 256 px, sin edificios). Entre
  gotas el vidrio se ve empañado (más borroso y oscuro). Anima a ~30 fps solo si alguna ventana está en cuadro y se
  ve desde dentro; desde la vista inicial (fuera de la sala) el bucle queda quieto. Con
  `prefers-reduced-motion` las gotas quedan fijas.

**Clima en las ventanas** (`weather: weather.home`, una entidad `weather.*`): la condición real se ve sola en las
ventanas: lluvia (`rainy`, `pouring`, `hail`), tormenta eléctrica (`lightning-rainy`, `lightning`: la lluvia con el
cielo más oscuro y, cada 3,5 a 10 s, un relámpago de uno o dos destellos que aclara el cielo, dibuja un rayo en una de
las ventanas e ilumina la sala un instante; nunca más de dos destellos por segundo y ninguno con
`prefers-reduced-motion`), nieve que cae afuera (`snowy`, `snowy-rainy`; copos procedurales en el mismo plano por
ventana, sin partículas), niebla (`fog`; el vidrio se pone lechoso, estático) o cielo despejado (`sunny`,
`clear-night`): de día un cielo azul con el sol donde está, visto por esa ventana (a un lado u otro, más alto o más
bajo según `sun.sun` y `sun.orientation`), con su halo, y de noche un cielo azul oscuro con estrellas; estático.
De día el exterior de la lluvia y la nieve es un gris de día nublado en vez de la ciudad nocturna. Precedencia: la
**Lluvia en ventana** manual, encendida, siempre gana (una elección explícita; los relámpagos de una tormenta real
siguen); apagada no oculta el clima real (es
también el valor por defecto, así que no puede querer decir «sin clima»): para no ver el clima, quita `weather:`.
En la franja de lecturas, una lectura `weather.*` lleva el ícono de su condición (sol, nube, lluvia, rayo…).
Con Modo ahorro el clima automático se apaga (la lluvia manual sigue, como cuadro fijo). Una habitación sin
ventanas no muestra nada. La clave va en la raíz de la config (no en `ambience`, que guarda interruptores por
navegador).

Una opción apagada no reserva nada: su geometría, materiales y texturas se crean al activarla y se liberan
(`dispose()`) al apagarla. La Calabaza y la Lluvia en ventana mantienen el bucle de render (~30 fps) solo
mientras están activas y la tarjeta se ve; con `prefers-reduced-motion` quedan estáticas. La elección se guarda por navegador
(`localStorage`); los valores por defecto se pueden fijar en YAML (las opciones retiradas `city`, `rain`, `sky`,
`walls` y `views` se ignoran sin error):

```yaml
ambience: { vignette: true, pumpkin: false, window_rain: false }
```

### Modo vivo

**Modo vivo** (Escenas › 3D; apagado por defecto, por navegador; `menu: { live: false }` lo oculta y lo apaga) hace que de vez en cuando pase algo en la sala 3D:
un evento cada 3–7 min, de 60–180 s, uno a la vez. La impresora imprime una figura al azar, aparece un juego de
mesa sobre la mesa (`room.table`; piezas genéricas sin arte ni logos), la TV se enciende con un show, alguien deja un
libro y una manta en el sofá, una taza humea, un móvil recibe notificaciones, o entra una mascota, camina por
`room.pets` hasta su final, se sienta un rato y sale. Los juegos y las mascotas se declaran en `live:` (sin `live:`,
un juego de mesa, un gato y un perro, con nombres en el idioma de HA):

```yaml
live:
  games:                      # juegos sobre la mesa; [] = ninguno
    - id: tablero             # palabra en minúsculas (a-z, 0-9, _): la clave en live_scenes
      name: Juego de tablero  # opcional; si no, «Juego de mesa»
      model: hex              # aspecto: hex (losetas hexagonales), tiles (losetas cuadradas y una tablet), book (libro de escenarios con figuras)
      icon: mdi:dice-multiple # opcional; por defecto según el aspecto
  pets:                       # mascotas; [] = ninguna
    - id: gato
      name: Gato              # opcional; si no, «Gato» / «Perro» / «Cachorro»
      model: cat              # aspecto: cat (gato de pelo largo con corbatín), dog (perro pequeño tipo yorkshire), puppy (cachorro tipo chihuahua)
```

La sala de ejemplo declara un juego de tablero, uno de cartas y uno de rol, y a Gato, Perro y Cachorro. No pasa
nada con Simulación activa, con un script de `actions` en curso (sin contar los `stop_with`), ni durante 60 s tras un cambio del
usuario; cualquier acción del usuario desvanece el evento. Con Modo ahorro, `prefers-reduced-motion` o la pestaña
oculta queda en pausa. Cada evento se construye al empezar y se libera al terminar. **Modo vivo → luces reales**
(en Escenas › Luces › Siguen al 3D; opcional, apagado; solo aparece con `live_scenes`) aplica la escena real que `live_scenes` asigna al evento, por
la misma compuerta (en simulación no sale nada). Las claves son los eventos: `printer`, `tv`, `lectura`, `taza`,
`telefono` y los `id` de `live:` (sin `live:`, `game`, `cat` y `dog`; una clave desconocida se ignora en vez de dar
error, para las configs de antes de `live:`). En la sala de ejemplo:

```yaml
live_scenes:
  tablero: scene.modo_juego_mesa
  rol: scene.modo_juego_mesa
  cartas: scene.modo_juego_mesa
  tv: scene.modo_ver_tv
  lectura: scene.modo_leer_sillon
```

**Lanzar ahora** (Escenas › 3D) inicia ya cualquier evento, con Modo vivo encendido o apagado y con su
duración normal; si hay otro en curso, lo reemplaza, y al tocarlo de nuevo («En curso») termina. Un evento lanzado no
se cancela con otras acciones del usuario (sí los aleatorios); al terminar, el siguiente aleatorio llega 3–7 min
después. La impresora se desactiva mientras hay una impresión, la TV mientras está encendida, y todos con Simulación
o Modo ahorro. **Modo vivo → luces reales** solo se puede cambiar con Modo vivo activado; su valor vale también aquí.

### Modo ahorro

En la ventana **Vista**, **Modo ahorro** (apagado por defecto; se guarda por navegador y acepta `power_saving: true`
en YAML como valor por defecto) limita todo lo que anima la escena a 30 fps (cámara, fundidos, efectos,
impresión), fija la resolución en 1 píxel por píxel CSS, desactiva la órbita automática y el balanceo al llegar a
una vista, y deja estáticos los efectos decorativos (Calabaza, Lluvia en ventana) y la impresión (muestra la figura
terminada). Los fundidos de luz siguen ocurriendo, a 30 fps. Además: el piso, las paredes, el techo y los muebles
pasan a `MeshLambertMaterial` (sin el BRDF especular por luz del material estándar; con hasta 9 luces por píxel era
el mayor costo de GPU; se pierde el brillo especular del parqué), el clima automático en las ventanas se apaga, los
ventiladores no giran, el
punto de las etiquetas de zona no late y un efecto WLED simulado se dibuja una vez cada 2 s. Sin nada que animar, el
bucle queda en 0 fps.

### Simulación

**Vista › Avanzado › Simulación** activa el **modo simulación** (solo en memoria; siempre empieza apagado). Mientras
está activo, la tarjeta muestra la insignia «SIMULACIÓN» con su botón **Salir**, un borde violeta, y **no envía nada a
Home Assistant**: todas las llamadas (encender/apagar, brillo, color, temperatura, efecto y Escenas)
pasan por una única compuerta (`routeCall` en `src/simulation.ts`) que las aplica a una copia local de los
estados. Al activarlo, la copia parte de los estados reales; al desactivarlo se descarta y se vuelve a los
estados reales sin escribir nada. La vista en vivo de WLED se pausa (se simula el efecto).

Solo se simula lo genérico: las luces, los dispositivos (persianas, clima, interruptores, ventiladores e
`input_boolean`), las escenas y los scripts con `mode: true` (desde su configuración en HA,
ver «Barra de herramientas»). Los pasos de un script viven solo en Home Assistant, así que los demás scripts no se
simulan: al tocarlos aparece «Este programa no se puede simular» y no se envía nada. La ruleta del jugador inicial
por script se juega con el motor de la tarjeta (ver «Lo lúdico»); con `fun: false` no aparece en el menú mientras dura
la simulación, para no abrir un panel que no podría hacer nada. En simulación no se detienen otros scripts antes de un modo.

Las zonas del FP2 se marcan solo cuando su estado es exactamente `on`: relleno suave, etiqueta
«Zona · presencia», un chip «Presencia: …» arriba a la izquierda y, en el panel del sensor, cada zona con
«desde hh:mm» (en la zona horaria del perfil de HA). «Salón» (toda la sala) se dibuja muy tenue.

### Lo lúdico

Todo lo lúdico es opcional y se apaga entero con **`fun: false`**: habitantes, ruleta propia, decoración de temporada,
Simon y también **Modo vivo** (sus eventos al azar son juego). Lo que el usuario configuró como acción propia de Home
Assistant sigue igual: una ruleta por script (`panel: starting_player`) funciona con `fun: false`. Reglas comunes:
nada lúdico cambia luces reales sin una acción explícita (solo la ruleta, y solo con «Comenzar»), nada va en la barra
de botones, lo decorativo queda quieto con Modo ahorro o `prefers-reduced-motion` (los habitantes no caminan, la
decoración es estática siempre), y no hay logros, rachas, puntajes guardados ni mascotas con necesidades. La ruleta y
Simon solo empiezan cuando la persona los inicia y funcionan también con Modo ahorro (no dibujan nada continuo: la
escena se redibuja solo cuando cambia una luz), pero sin vuelos de cámara. En el editor visual: **Opciones › Lo lúdico**.

**Habitantes** (`residents:`; ninguno por defecto). Mascotas que viven en la sala y reaccionan a los estados reales:
con la TV encendida (la real, o un show en la TV 3D) se sientan frente a ella; con todas las luces de la tarjeta
apagadas duermen acurrucadas en su sitio (las luces no disponibles no cuentan, y una tarjeta sin luces nunca está
«a oscuras»); si hay alguien en una zona de `presence`, van a la zona ocupada más pequeña (y se quedan mientras siga
ocupada); si no, descansan donde se sientan las mascotas del Modo vivo (el final de `room.pets`, o el centro). Buscan
piso libre (no se meten en el sofá) y caminan rodeando los muebles. Solo se mueven cuando cambia eso que miran: una
caminata corta (unos segundos) y luego quietas, sin animación en reposo (0 fps; un modelo propio con animaciones hace de vez
en cuando un gesto corto, ver abajo). Sin movimiento (Modo ahorro, movimiento reducido) aparecen directamente en su
nuevo sitio y quedan quietas. Con habitantes, el Modo vivo no hace entrar mascotas (serían dos
gatos). Un lector de pantalla oye «Nube duerme · Rocco mira la TV».

Al salir se giran hacia donde van, siempre por el lado más corto: un ángulo chico lo corrigen ya caminando y uno grande
en el lugar, con pasitos. Redondean las esquinas (si no hay espacio, giran ahí mismo) y al llegar se giran a su posición
de descanso. Los pasos avanzan con los metros recorridos y no con el tiempo, así las patas apoyadas no resbalan al
acelerar ni al frenar. Una orden nueva a mitad de camino sigue desde donde van, a la velocidad que llevan. Todo el
recorrido se calcula al salir (`src/resident-motion.ts`).

Varios habitantes no se atraviesan. Cada uno conoce el camino de los demás y elige el primero que llega sin tocar a
nadie: directo, rodeando al que está quieto o esperando un momento. Si el lugar está ocupado, queda al lado. En un
sillón al que se sube de un salto (`jump: true`) usan partes paralelas del mismo asiento, sin configurar nada: se
deducen de sus cajas (`furniture`), lejos de los brazos y del borde. Si arriba no cabe otro, el que está se baja. Cuando no
hay ningún paso libre, la orden se cumple igual, por donde menos se tocan. Un habitante solo camina como siempre.

```yaml
residents: true               # las mascotas de live.pets (o el gato y el perro por defecto) viven en la sala
residents:                    # o una lista propia (máx. 4)
  - name: Nube                # opcional; si no, «Gato» / «Perro» / «Cachorro»
    model: puppy              # cat | dog | puppy (los mismos modelos del Modo vivo)
    color: "#d8c0a0"          # opcional; color del pelaje principal ("#rrggbb" o [r, g, b])
  - { name: Rocco, model: dog, color: [200, 144, 74] }
  - name: Nube                # o con su propio modelo 3D
    model: puppy              # el aspecto que se ve mientras carga (o si el archivo no está)
    glb: /local/plano-3d/nube.glb   # un .glb/.gltf que el navegador pueda pedir (en /config/www/…)
    size: 0.24                # opcional; su lado más largo en metros (cat 0,42 · dog 0,32 · puppy 0,24)
    turn: 0                   # opcional; grados para girarlo si no mira hacia adelante (+z de glTF)
```

**Modelo propio** (`glb:`). Una mascota real hecha con un generador de modelos 3D (Tripo, TRELLIS, Hunyuan3D…) vive
en la sala en vez del modelo de cajitas. El archivo se pide una vez por página (lo comparten todas las tarjetas) y,
hasta que llega o si no se puede leer, se ve el aspecto de `model`. Se escala a `size` (con más de 0,42 descansa
más separado de los demás, en proporción), se apoya en el piso y gira hacia donde va. Sin animaciones es una pose fija: al caminar da saltitos y duerme y se sienta en la misma pose.

**Con animaciones** (un modelo con esqueleto y clips con estos nombres; puede faltar cualquiera): `walk` al caminar (en el
lugar, la tarjeta lo mueve; avanza con el camino recorrido: 4 s de clip por metro, es decir, 2,2× a 0,55 m/s, así que las
patas quedan fijas si el clip a velocidad normal corresponde a 0,25 m/s con el `size` usado), y en reposo una pose quieta
(el primer cuadro de `idle`) con un gesto corto cada 5–14 s: `wag`, `idle`, `laugh`, `yawn`, `look` (mira a los lados),
`cuddle` (regalonea: orejas atrás, frotando la cabeza), `hop` (un saltito) o `sit` (este, unos segundos). `gas` (cascabelear) solo se hace a pedido, desde su panel. Con todo apagado se echa (`lie_down`, sin loop) y duerme (`sleep`, quieta, con una respiración cada 12–22 s);
al despertar se para con `lie_down` al revés. Solo se dibuja mientras corre uno de esos clips (un temporizador avisa el
siguiente gesto); sin movimiento queda en la pose de su estado. Cada clip debería mover los mismos huesos (los que no
mueve quedan como los dejó el anterior). Tripo hace el esqueleto de un cuadrúpedo y su caminar
(`preset:quadruped:walk`); lo demás hay que animarlo aparte. Conviene
aligerarlo antes de subirlo: ~20 mil triángulos y textura de 1024 px bastan para una mascota de 30 cm (un modelo de
Tripo de 125 mil caras pasa de 3,3 MB a ~0,5 MB con `gltf-transform weld`, `simplify --ratio 0.12`, `resize --width
1024 --height 1024` y `webp`).

Dos clips más, opcionales, son para los lugares en alto con `jump: true`: `jump_up` (subir) y `jump_down` (bajar). Van en
el lugar, sin loop, mirando igual que `walk`, y su primer y último cuadro son la pose de `idle`. Los tiempos son
fracciones fijas del clip: 0–0,30 preparación (se agacha), 0,30–0,70 en el aire y 0,70–1 caída. La tarjeta solo mueve
el cuerpo hacia adelante y por el arco de la gravedad durante el tramo en el aire, y ajusta cada parte a su duración
(360 ms, lo que pida la altura y 360 ms). Sin esos clips, el modelo completo se agacha, se inclina y amortigua la caída; el
de cajitas además estira las patas.

**Su panel** (tocar al habitante en la sala, también junto a otra cosa que se toca, como el árbol: gana lo que se ve bajo el dedo; con teclado, el botón oculto «Acciones de Nube» después del texto para
lectores de pantalla). Tiene tres partes:

- **Ir a**: «Su lugar» (donde descansa), «Frente a la TV» y los lugares de la sala. Son los de `room.places` o, si no
  hay, los objetivos de las vistas con nombre («Living», «Comedor»…). Al final van las zonas de `presence`. Un lugar a
  menos de 60 cm de otro anterior no se repite. Con `room.climbs`, también los lugares en alto («Sillón»): sube por su
  escalera (más lento, la nariz hacia arriba) y, para ir a otro lado, baja por ella primero. Con `jump: true` no hay
  escalera: se gira hacia el sillón, se agacha, y sube (y baja) de un salto; una orden nueva a mitad del salto espera
  a que caiga. Arriba puede acostarse,
  dar saltitos, regalonear…
- **Acciones**: pasear (tres puntos libres de la sala y de vuelta), dar vueltas (dos, en el lugar), sentarse,
  acostarse, levantarse, subirse y bajarse (con `room.climbs`: al primer lugar en alto y al pie de su escalera),
  mover la colita (`wag`), mover la cabeza (`look`, o `idle` si no lo trae), reírse (`laugh`),
  bostezar (`yawn`), regalonear (`cuddle`, las orejas hacia atrás), dar saltitos (`hop`, tres) y cascabelear (`gas`: se le escapa un gas, lo huele y
  sacude la cabeza). Las que dependen de un clip solo aparecen si su modelo lo trae; el modelo de cajitas camina, da
  vueltas, se sienta y se acuesta.
- **Programa**: con «Programar» encendido, tocar lugares y acciones los suma en orden (hasta 12 pasos).
  «Ejecutar» los hace uno tras otro; con «Repetir» vuelve a empezar, durante media hora como máximo. El programa queda
  guardado en ese navegador.

Mientras obedece, los estados (TV, luces, presencia) no lo mueven. Vuelve a lo suyo 10 minutos después de la última
orden, o al tocar «Que haga lo suyo»; si estaba acostado, primero se para. Sin movimiento (Modo ahorro, movimiento
reducido) cada paso es instantáneo: aparece en el lugar o toma la pose, y un programa corre una sola vez. Todo es solo
del dibujo: nada va a Home Assistant.

**Ver de cerca** (primer botón de su panel): la cámara vuela hasta el habitante y lo acompaña mientras camina, salta,
sube, se sienta o duerme.

- Un dedo (o el ratón) gira a su alrededor; el pellizco o la rueda van del cuerpo entero a la cara. El encuadre sale de
  su propio `size`, y el giro y el acercamiento elegidos se mantienen mientras se mueve: la cámara no gira con él.
- Parte de frente o de tres cuartos y a la altura de sus ojos; desde arriba solo si no hay otro ángulo libre. Cuando se queda quieto dando la espalda (al sentarse, acostarse o hacer algo en el
  lugar), la cámara rodea despacio hasta verle la cara, si hay un ángulo sin muros ni muebles; a veces se acerca un poco
  para lograrlo. No lo hace mientras camina, ni si giraste la cámara después de la última orden: tu ángulo manda hasta la
  siguiente. Con movimiento reducido solo elige el ángulo al entrar.
- Una barra abajo tiene sus acciones a mano (las mismas de su panel) y **Volver**; el habitante se encuadra en el espacio
  libre sobre la barra. Mientras dura, tocar la sala no abre nada.
- La cámara no sale de la sala y rodea o pasa por encima de los muebles que lo taparían, y también de otro habitante que
  se quede delante; si solo pasa de largo, no se mueve. Entre sillas muy juntas o bajo
  una mesa puede quedar tapado un momento.
- Si hay poca luz, una luz suave aclara solo al habitante que miras, más cuanto más oscuro está; aparece y se va
  de a poco y no toca la sala ni las lámparas.
- En el teléfono la imagen es más nítida solo de cerca (hasta 2,5 píxeles por punto) y baja sola si los cuadros se
  vuelven lentos. En Modo ahorro no sube.
- **Volver** o Escape devuelven la cámara, sus límites y la nitidez a como estaban. También termina al elegir una vista,
  Centrar, la vista desde arriba, la impresora o la órbita automática, o si el habitante se quita de la configuración.
  Con movimiento reducido, entra y sale sin vuelo.

```yaml
room:
  places:                     # opcional; adónde se puede mandar a los habitantes (máx. 16)
    - { name: Comedor, at: [6.9, 2.2] }   # [x, y] en metros dentro de la sala
    - { name: Ludoteca, at: [8.2, 2.2] }
  climbs:                     # opcional; lugares en alto y el camino para subir (máx. 8)
    - name: Sillón
      path:                   # [x, y, z] en metros: desde el piso (z 0) por cada peldaño hasta arriba
        - [4.47, 1.89, 0]
        - [4.15, 1.89, 0.11]
        - [3.7, 1.89, 0.43]
        - [3.82, 2.42, 0.5]   # el último punto es el lugar
      facing: -90             # opcional; adónde mira arriba (grados: 0 este, 90 sur); si no, hacia donde subió
    - name: Sofá              # sin escalera: sube y baja de un salto
      jump: true              # con dos puntos: de dónde salta (en el piso, frente al borde) y dónde cae
      path: [[1.5, 1.2, 0], [1.5, 2, 0.45]]
      facing: -90
  furniture:
    - { element: escalera_mascota, at: [3.92, 1.89], facing: E }   # paralela al frente del sofá; turn: 28 la giraría
```

Se decidió una clave nueva (`residents:`) y no meterlos en `live:` porque son otra cosa: el Modo vivo es un
interruptor por navegador, apagado por defecto y con eventos al azar que empiezan y terminan; los habitantes son
permanentes y siguen el estado real. Comparten los modelos y `residents: true` reutiliza `live.pets`; `live:` no cambia.

**Ruleta propia** (`roulette:`). Elegir jugador inicial sin script: en **Escenas › Luces › Juegos**. La tarjeta
pinta las luces elegidas con el color de cada jugador por turno (`light.turn_on` con `rgb_color`, brillo 255 y
`transition: 0`, una llamada por paso con todas las luces), cada vez más lento (de 0,38 s a 1 s entre pasos, 7–12 s
en total; con movimiento reducido, solo el resultado), y termina en el color ganador. Antes detiene los programas
en curso, como cualquier acción. El resultado se ve en 3D: un peón del color ganador sobre la mesa y la cámara a la
mesa (o a una vista de la habitación). **Restaurar luces** las deja como estaban antes del primer giro (apagadas,
con su brillo y su color o su blanco, y su efecto); cerrar el panel a mitad de giro también las restaura, igual que activar o salir de la Simulación o quitar la
tarjeta mientras gira (siempre por donde se leyeron: la copia simulada o Home Assistant). Si el giro ya terminó, las
luces quedan con el color ganador hasta que se toque Restaurar luces. En
simulación todo va a la copia local: nada llega a Home Assistant. Mientras gira, «Luces reales siguen la TV» no
escribe y el Modo vivo no empieza eventos.

```yaml
roulette: true                # ofrecerla siempre (sin la clave: solo si no hay una ruleta por script)
roulette: false               # no ofrecerla
roulette:
  lights: [light.techo, light.pie]   # opcional; por defecto, las luces de la tarjeta que tienen color
  colors: [red, blue, green, yellow] # opcional; 2–8 colores (nombres de HA) o un input_select.*
  view: table                        # opcional; table (por defecto), el id de una vista de room.views, o false
```

**Decoración de temporada** (`seasonal:`; activa por defecto). Un objeto pequeño y estático (sin animación ni
luces nuevas) donde va la calabaza (`room.pumpkin`, sobre la mesa): calabaza encendida en **Halloween** (24 oct – 1
nov), un arbolito con lucecitas en **Navidad** (1–30 dic), botella, copas y confeti en **Año Nuevo** (31 dic – 2 ene),
la bandera chilena con empanadas en **Fiestas Patrias** (14–20 sep, solo si `hass.config.country` es `CL`) y un
florero en **primavera** (21 mar – 20 abr en el hemisferio norte; 21 sep – 20 oct en el sur, según
`hass.config.latitude`). La fecha se lee en la zona horaria de Home Assistant. Mientras la Calabaza de Ambiente está
encendida, la decoración se oculta (usan el mismo sitio). Una habitación sin mesa no tiene decoración.

```yaml
seasonal: false               # sin decoración
seasonal: xmas                # forzar una: halloween | xmas | newyear | fiestas_patrias | spring (para probar)
```

**Modo Navidad** (`xmas:`; apagado por defecto). Un interruptor para toda la sala, pensado para un ayudante que una
automatización enciende en diciembre y que cualquiera puede apagar (las opciones de Ambiente son de cada navegador y no
sirven como interruptor común). Con el modo encendido:

- **Regalos bajo el árbol** (`style: xmas_tree`): uno más cada día de diciembre hasta 24; desde el 25 aparecen
  abiertos (sin cinta, con papel de seda asomando y la tapa en el suelo). Fuera de diciembre, o con el modo apagado, el
  árbol tiene sus tres regalos de siempre. Todos se dibujan en pocas mallas (una por color).
- **Nieve tras las ventanas y escarcha en las esquinas del vidrio.** Es decorativa: no depende de `weather:` (en el
  hemisferio sur diciembre es verano) y le gana al clima real; la Lluvia en ventana manual le sigue ganando. La nieve
  se anima a ~30 fps solo con una ventana en cuadro; en Modo ahorro y con movimiento reducido queda quieta. La escarcha
  es estática.
- **Cuenta regresiva**: un chip «Faltan 17 días para Navidad» (arriba a la derecha; en el teléfono, bajo la fila de
  acciones rápidas) que en la última hora del 24 muestra mm:ss y el 25 dice «¡Feliz Navidad!». El reloj solo reescribe
  el texto del chip (la escena 3D no se redibuja); a la medianoche de Home Assistant se actualizan los regalos. No se
  muestra al repetir el día ni al grabar un video.
- Si la configuración tiene un `xmas_tree`, el arbolito de mesa de `seasonal:` se oculta en Navidad (no hay dos árboles).
- **Luces al ritmo de la música** (`music:`): mientras ese reproductor está en `playing` (o, si es un `binary_sensor`,
  mientras está en `on`: sirve en una casa que ve la música solo por un sensor espejado, p. ej. un puente MQTT que no
  transporta reproductores), el árbol, las guirnaldas de
  los aleros y las luces de la ventana (`xmas_tree`, `xmas_lights`, `xmas_window`) dejan el titileo lento y laten con
  la energía del cuadro en vivo de una tira WLED de la sala (la que la tarjeta ya dibuja en vivo), normalizada a su
  rango reciente y suavizada (sube rápido, baja más lento) para que no quede plana ni parpadee. Sin vista en vivo
  (https sin `wled_secure_host`, otra pantalla con la conexión, tira apagada) titilan más rápido. Las luces de
  `halos:` laten igual con su halo. Mientras suena la música, una luz de `halos:` que Home Assistant reporta apagada
  (LedFx la maneja por fuera: WLED por DDP, Hue por Entertainment) se dibuja encendida: con el color medio del cuadro
  en vivo de la tira si trae luz, o en rojo, verde y dorado; una tira WLED en `halos:` muestra su cuadro en vivo y, si
  llega en negro, una persecución navideña simulada. Como mucho 20 redibujos por segundo; en Modo ahorro, con movimiento reducido, al
  repetir el día o al grabar video vuelven al titileo normal.
- **Color en vivo** (`live_color:`): un sensor con el color real de las luces de `halos:` mientras suena la música,
  para cuando otro programa las maneja por fuera de Home Assistant y este conserva los colores de la última escena. El
  sensor está en `on` mientras suena (en `off` al detenerse) y trae el atributo `lights`, con el color a brillo
  completo y el nivel (0–1) de cada luz: `{"light.lampara_tv": {"rgb": [255, 0, 0], "level": 0.6}}`. Mientras suena
  la música, esas luces se dibujan con ese color y nivel en lugar de su estado en Home Assistant (una tira WLED, de un
  solo color), con un fundido suave entre actualizaciones (pensado para 4–5 por segundo) y sin el latido encima. Sin
  el sensor, apagado o sin una luz, todo sigue como antes. En Modo ahorro y con movimiento reducido, sin fundidos y
  como mucho una actualización cada 2 s. Conviene excluir el sensor del `recorder`.
- **Prefijo del color en vivo** (`live_color_prefix:`): para una casa que ve esas luces y el sensor espejados desde
  otra (p. ej. por un puente MQTT que antepone un prefijo a los ids), donde el atributo `lights` sigue nombrando las
  luces de la casa de origen. Con `live_color_prefix: remote_`, una luz de `halos:` `light.remote_lampara_tv` toma el
  color de `light.lampara_tv` en el sensor. Si el sensor trae la luz con su propio id, ese gana. Solo letras
  minúsculas, dígitos y `_`.
- **Trineo de medianoche** (`moment:`): cada vez que esa entidad cambia a un valor nuevo (un `input_button` que se
  presiona, un `input_datetime`, o un sensor de tipo timestamp con la hora de la pulsación, p. ej. uno espejado desde
  otra casa, donde un botón MQTT no tiene estado), un trineo con renos vuela sobre la casa en 20 s y en tres actos, encuadrado desde la
  cámara de ese momento (también en la vista desde arriba): aparece como un destello lejano arriba a la izquierda, baja
  en curva y pasa cerca sobre el techo, y sale subiendo y acelerando hacia arriba a la derecha. Al pasar baña de dorado
  el piso con una sombra suave, deja una cinta de luz que se afina y polvo de estrellas que cae y se apaga antes del
  piso (la mitad en tablets de pared). Los renos trotan desfasados, cabecean con sus astas, las riendas se tensan y se
  aflojan, el saco y el pompón del gorro rebotan, y quien conduce saluda al pasar cerca; un farol dorado al frente y
  los cascabeles brillan, visibles ya desde lejos. A los 9 s, sobre el árbol (`style: xmas_tree`; sin árbol, sobre el
  centro de la sala), cae una lluvia de destellos y la estrella da un fogonazo; el 25 los regalos se abren en ese
  instante y no antes (la ráfaga dorada de violet-fall-card se sincroniza con `burst_delay=9000`). Con árbol, quien
  conduce levanta el brazo con un regalo en la mano y lo lanza desde donde va el trineo en ese instante: sube un poco,
  cae en un solo arco continuo girando (si se lanza desde fuera, entra por encima de los muros en pie; por el lado recortado hacia la cámara entra directo) hasta un hueco junto
  al árbol (frente a la cámara, fuera de las ramas y dentro del alcance de la pila), rebota suave y queda ahí con un destello hasta desvanecerse antes del final; no cambia los regalos del día. Al final el trineo
  se encoge en un punto de luz que estalla en una estrella de cuatro puntas. Si hay un reno en el techo
  (`xmas_lights` con `reindeer`), al paso cercano del trineo se levanta sobre las patas traseras, saluda con una pata
  delantera y sus focos titilan más fuerte unos 2,6 s, y vuelve suave a su pose. El modelo (`ha-plano-3d-sleigh.glb`,
  ~200 KB y 4 draw calls, un archivo de la release junto
  al JS que HACS instala en la misma carpeta) se descarga solo al lanzarse el momento, o antes en la última hora de la
  cuenta regresiva para que todas las pantallas empiecen juntas; si no carga, vuela un trineo de cajas.
  Todas las pantallas abiertas lo ven a la vez y ninguna llama a Home Assistant: la escena, la música y el aviso
  pertenecen solo a la automatización que presiona el botón (por ejemplo a las 00:00 del 25), y «Lanzar ahora» es el
  mismo botón. Al abrir la página después no aparece, ni en una pantalla que recibe la pulsación tarde (más de 90 s
  después de la hora del botón, o de su `last_changed` si el valor no es una hora: una tablet que se despierta); con movimiento reducido o Modo ahorro queda quieto sobre la sala.
- El chip de cuenta regresiva se anuncia con `aria-live="polite"`, salvo en la última hora (`off`), para que un lector
  de pantalla no lea cada segundo.

Todas las fechas se leen en la zona horaria de Home Assistant.

```yaml
xmas: true                                # por fecha: del 1 al 30 de diciembre (la ventana de seasonal: xmas)
xmas:
  entity: input_boolean.modo_navidad           # input_boolean, switch o binary_sensor: el modo sigue su "on"
  music: media_player.living              # opcional; con él en playing, las luces de Navidad laten con la música
  # music: binary_sensor.musica_navidad   # alternativa: un binary_sensor en on mientras suena la música
  #                                        # (con media_title / media_artist, la fila rápida muestra la canción)
  halos: [light.lampara_tv, light.lampara_comedor]  # opcional; luces cuyo halo late con ellas (encendidas mientras suena)
  moment: input_button.trineo              # opcional; cada pulsación hace cruzar el trineo sobre el techo
  # moment: sensor.trineo_remoto          # alternativa: un sensor timestamp con la hora de cada pulsación
  live_color: sensor.colores_en_vivo        # opcional; color real de las luces de halos mientras suena la música
  # live_color_prefix: remote_             # opcional; halos espejados light.remote_x leen light.x del sensor
```

**Simon de luces** (Escenas › 3D › Juegos, solo con **Simulación** activa y al menos dos luces). Hasta cuatro
lámparas, separadas entre sí, se encienden en 3D en secuencia (verde, rojo, amarillo, azul) y hay que repetirla
tocándolas en 3D, con los botones del panel o con las teclas 1–4; cada ronda suma una, y con 8 se gana. Se dibuja
solo en la escena: no envía nada a Home Assistant ni cambia la copia simulada (`src/simon.ts`; un test lo
comprueba). Termina al cerrar el panel (o con Escape) o al salir de la simulación, y las lámparas vuelven a mostrar su
estado. Mientras dura, tocar una lámpara del juego es una jugada; el resto de la sala (otras luces, la TV, los
dispositivos) responde como siempre.

## Plano técnico

```yaml
style: blueprint      # normal (por defecto) | blueprint | blueprint_night
```

`blueprint` dibuja la sala como un plano: una hoja azul con una cuadrícula fina (una línea cada 25 cm y una más
marcada cada metro, alineadas con la esquina de la habitación), muros, piso y muebles en azul plano translúcido con
sus aristas en líneas claras, y el vidrio casi transparente. Las fuentes de luz encendidas (pantallas, focos, tiras)
se ven en un blanco cálido teñido del color de la lámpara; apagadas, azules como el resto. Los halos, las manchas de
luz, el sol por la ventana y la luz en las paredes siguen encima, así que las lámparas encendidas se leen como
manchas cálidas. No hay sombras de contacto. La pantalla de la TV, los LED de los dispositivos y las etiquetas,
lecturas y menús (que van sobre la escena) se ven igual que siempre.

`blueprint_night` es el plano solo mientras la tarjeta está de noche (según **Día / Noche**: Auto sigue a `sun.sun`)
y el estilo normal de día. Cada navegador puede cambiarlo en **Vista › Aspecto** (**Normal / Plano técnico / Plano
de noche**), recordado en ese navegador; si `menu: { view: false }`, vale el del YAML. En el editor visual está en
**Opciones › Estilo**.

Todo lo de la sala lo sigue: luces que cambian desde fuera, persianas y cortinas (también las virtuales), puertas y
ventanas, habitantes, impresora, decoración de temporada, ambiente; el corte de muros funde también las líneas.
El estilo se aplica solo al dibujar (los materiales propios de la escena no se tocan), así que volver a **Normal**
deja la sala exactamente como estaba y no se pelea con el **Modo ahorro**. Es barato (materiales sin iluminación)
y respeta el render bajo demanda: cambiar de estilo pide un solo cuadro. Se construye la primera vez que se usa y
se guarda para las siguientes; si nunca se usa no ocupa memoria.

Con `experimental_style: pixel` gana el pixel art: `style` se ignora y el selector no aparece.

## Pixel art (experimental)

> **Prueba de concepto, no una opción estable**: puede cambiar o desaparecer sin aviso. No está en el editor.

```yaml
experimental_style: pixel     # normal (por defecto) | pixel
```

La escena se dibuja en un render target pequeño (un texel por bloque de ~3 px CSS en escritorio y ~2,5 en una
tarjeta angosta, redondeado a píxeles enteros del dispositivo: 3 a ratio 1, 6 a ratio 2, 4 en un teléfono a 1,5),
con `NearestFilter` y su `depthTexture`. Luego un solo pase propio a pantalla completa (un quad con un
`ShaderMaterial` escrito a mano; sin EffectComposer ni dependencias nuevas, `src/pixel-pass.ts`) aplica el tone
mapping y el sRGB que three.js no aplica fuera de pantalla, posteriza el brillo en 8 niveles con un dither Bayer
4×4 a media intensidad (indexado en texels) y el tono en 6 pasos sin dither (bandas de valor sin motas de
color), oscurece el borde cercano donde la profundidad salta (laplaciano de 1/z: cero en cualquier plano, también
un piso visto de canto) y amplía cada texel a un bloque exacto de píxeles. El tamaño CSS del canvas y la cámara no
cambian: solo para el pase chico la proyección se estira lo justo para que los bloques enteros calcen con el canvas,
así que tocar una lámpara, los marcadores, etiquetas, menús y paneles (DOM, nítidos) funcionan igual. Ajustes: la TV
muestra su imagen como un mosaico de 16 × 9 colores (el texto sería ilegible) y los postes de lámparas de pie y las
varillas de techo son 2,4 veces más gruesos. Sin cámara ortográfica por pasos (queda para después).

Costo (harness, Chromium con SwiftShader): el mismo número de draw calls de la escena (99 en la sala de ejemplo,
42–44 en la genérica) más 1 del quad; la escena se rasteriza en 367 × 187 texels en una tarjeta de 1100 × 560
(1/9 de los píxeles a ratio 1, 1/36 a ratio 2) y 148 × 173 en el teléfono; color RGBA de media precisión (~0,5 MB) y
profundidad de 32 bits (~0,3 MB). El quad lee 1 color y 5 profundidades por píxel. En reposo sigue en **0 fps**
(dibuja solo cuando la escena pide un cuadro; medido en las dos salas, de día y de noche, con el efecto WLED
simulado de la barra WLED apagada, que anima igual en los dos estilos) y respeta el Modo ahorro (ratio 1, tope de 30 fps).
Mientras algo anima, en SwiftShader (CPU, no representativo de una GPU) la sala de ejemplo pasa de ~7–10 fps a
~18–30: rasterizar la escena es lo caro y el pase chico tiene muchos menos píxeles. En el harness: `?style=pixel`.

## Uso

- Arrastra para girar, pellizca o usa la rueda para acercar hasta 90 cm hacia lo que está bajo los dedos o el cursor;
  **Centrar** (botón redondo, o Vista › Centrar) vuelve al encuadre inicial. Para ver a un habitante más de cerca, usa
  «Ver de cerca» en su panel.
- Toca una lámpara en 3D para abrir sus controles (con `tap_action: toggle`, el toque la enciende o apaga y
  mantener presionado abre sus controles), o elígela en el menú **Luces**. Los marcadores están ocultos y
  aparecen al acercarse (cada vista de «Vistas» muestra los de su zona); Luces › **Mostrar en la vista** los muestra
  todos. Con teclado: activa «Mostrar en la vista» y Tab recorre los marcadores,
  Enter abre el panel, Escape lo cierra y devuelve el foco al marcador.
- Las luces `unavailable` se ven grises con una insignia «!» y sus controles quedan desactivados.
- Tras una escena o un cambio desde un panel, **Deshacer** (arriba, 5 s) lo devuelve como estaba (ver «Paneles»).

## Licencia

MIT — ver [LICENSE](LICENSE).
