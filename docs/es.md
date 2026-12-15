# QNAP QVR Pro

Integra en Gladys las cámaras de **QNAP QVR Pro** (y QVR Elite), la aplicación
de videovigilancia de los NAS QNAP, **en local**: una cámara de Gladys por
cámara de QVR Pro con su imagen, si QVR Pro la graba, un interruptor para la
grabación manual y un aviso cuando QVR Pro pierde una cámara. Sin cuenta en la
nube, nada sale de su red.

> **Developed without the hardware: feedback welcome.** Esta integración se
> escribió a partir de la API de QVR Pro tal como la habla la biblioteca libre
> pyqvrpro (usada por Home Assistant), con sus respuestas grabadas, y se probó
> contra un QVR Pro simulado, sin un NAS QNAP a mano. Si algo no funciona como se
> describe, abra una incidencia en
> [github.com/guim31/gladys-qvr-pro/issues](https://github.com/guim31/gladys-qvr-pro/issues).

Esta integración no está afiliada a QNAP. QNAP y QVR Pro son marcas de QNAP
Systems, Inc.

## Lo que necesita

- Un NAS QNAP con **QVR Pro** o **QVR Elite**, accesible desde Gladys en su red.
- Un **usuario para Gladys** en QVR Pro, con derechos sobre las cámaras (vista
  en directo, y grabación si quiere iniciar una desde Gladys). Su cuenta no debe
  usar la verificación en dos pasos: la integración no puede introducir un
  código.
- Gladys 5.1 o posterior.

## Puesta en marcha

### Ajustes

- **Dirección del NAS**: su dirección IP o su nombre, p. ej. `192.168.1.20`.
  Una dirección completa como `https://192.168.1.20:443` también sirve: su
  esquema y su puerto prevalecen sobre los dos ajustes siguientes.
- **Puerto**: el puerto de la interfaz web del NAS, 8080 por defecto (443 u
  8081 con HTTPS, según sus ajustes).
- **Usar HTTPS**: recomendado, sin él la contraseña solo viaja codificada
  (base64), no cifrada. Se acepta el certificado autofirmado que el NAS usa por
  defecto.
- **Nombre de usuario** y **Contraseña**: el usuario creado para Gladys.
- **Cámaras a importar**: números de canal como los muestra QVR Pro, p. ej.
  `1, 3, 5-8`. Vacío: todas las cámaras.
- **Actualización de imágenes**: con qué frecuencia se envía la imagen de cada
  cámara añadida en Gladys (10 s a 15 min, o «Solo cuando se pida»: solo cuando
  Gladys, el widget o una escena la piden).
- **Idioma de los nombres**: los nombres dados a las funciones al añadir una
  cámara (Imagen, Grabación).

Abra luego la pestaña **Descubrir** de la integración: un dispositivo por
cámara.

### Acciones de configuración

- **Comprobar la conexión**: vuelve a conectarse a QVR Pro, incluso tras una
  contraseña rechazada, y enumera las cámaras importadas, en línea y grabando.
  La integración nunca reintenta por sí sola una contraseña rechazada: QTS
  bloquea una dirección tras algunos intentos fallidos. Corrija la contraseña y
  guarde, o use este botón.

## Los dispositivos

Cada cámara de QVR Pro se convierte en una cámara de Gladys, con el nombre de
QVR Pro, con:

- **Imagen**: la imagen de la cámara, mostrada por el recuadro de cámara del
  panel y enviada por las escenas y los mensajes. QVR Pro envía una imagen a
  tamaño completo; cuando supera los 150 KB que acepta Gladys, la integración la
  reduce.
- **Grabación**: si QVR Pro graba esta cámara ahora (cualquier grabación:
  programación, alarma o manual). Enciéndala para iniciar una **grabación
  manual** en QVR Pro, apáguela para detenerla. Apagarla solo termina una
  grabación manual: una programación de grabación de QVR Pro continúa, y el
  estado sigue entonces encendido.
- **En línea**: si QVR Pro llega a la cámara se ve en la insignia del
  dispositivo (local o inaccesible) y con el disparador «QVR Pro: cámara sin
  conexión», no con una función.

## Panel

El widget **Cámara QVR Pro** muestra, para la cámara elegida en sus ajustes, la
imagen y su hora, los estados Grabación y En línea, un botón para iniciar o
detener la grabación manual y un botón «Nueva imagen». Cada botón tiene un
ajuste para ocultarlo (**Mostrar el botón de grabación**, **Mostrar el botón de
nueva imagen**).

## Escenas

### Disparadores

- **QVR Pro: cámara sin conexión**: QVR Pro pierde una cámara, o el propio QVR
  Pro deja de responder (dos listas de cámaras fallidas seguidas, un minuto
  aproximadamente). Filtro por cámara, o vacío para todas. Variable: el nombre de
  la cámara.

### Acciones

- **QVR Pro: grabar un rato**: inicia una grabación manual de una cámara, que se
  detiene sola tras el tiempo elegido (1 minuto a 1 hora). El final se guarda en
  el disco de la integración: un reinicio entretanto la detiene igualmente.
- **QVR Pro: actualizar la imagen**: envía ahora una nueva imagen de la cámara a
  Gladys, para que un «Enviar una imagen de cámara» posterior muestre ese
  momento.

Para iniciar o detener una grabación sin límite de tiempo, use «Controlar un
dispositivo» en la función Grabación.

### Ideas de escenas

- Salta la alarma: **QVR Pro: grabar un rato** (10 minutos) en todas las cámaras
  exteriores, luego un mensaje con la imagen.
- Llaman a la puerta: **QVR Pro: actualizar la imagen** en la cámara de la
  puerta, luego «Enviar una imagen de cámara».
- **QVR Pro: cámara sin conexión**: una notificación, puede que la cámara esté
  desenchufada o tapada.

## Actualización y límites

La lista de cámaras (nombres, en línea, grabación) se lee cada 30 segundos; una
orden se comprueba de nuevo 5 segundos después. Las imágenes siguen la
**Actualización de imágenes**, una cada 5 segundos por cámara como máximo. Todo
se queda en su red: QVR Pro no tiene cuota para las peticiones locales, pero
cada inicio de sesión escribe una línea en el registro de conexiones del NAS,
así que la sesión se conserva mientras QVR Pro la acepte.

## Solución de problemas

- «QVR Pro no responde»: compruebe la dirección y el puerto (el de la interfaz
  web del NAS), y que Gladys llega al NAS.
- «Algo responde, pero no como QVR Pro»: puerto incorrecto, HTTPS marcado en un
  puerto HTTP (o al revés), o QVR Pro no instalado.
- «rechazó el usuario o la contraseña»: corríjalos y guarde. Si QTS bloqueó la
  dirección de Gladys tras intentos fallidos, desbloquéela en Panel de control →
  Seguridad → Protección de acceso IP.
- «verificación en dos pasos»: cree para Gladys un usuario sin ella.
- «La cuenta no tiene este permiso»: dé al usuario los derechos sobre las
  cámaras en QVR Pro y luego use **Comprobar la conexión**.
- Registros: ponga el nivel de registro de la integración en debug para ver cada
  petición (nunca la contraseña ni la sesión).

## Límites

- Ni vídeo en directo ni eventos de movimiento: la API usada aquí solo da
  imágenes y el estado de grabación.
- El significado de los estados de las cámaras viene de respuestas grabadas
  (`NVR_CAM_CONNECT_IDLE`, `NOT_RECORDING`); los demás valores de QVR Pro no
  están documentados y se deducen (un estado que dice «fail» o «disconnect» está
  sin conexión, todo «recording» graba). Sus comentarios son bienvenidos.
- Detener una grabación desde Gladys solo termina una grabación manual.
- Desarrollada y probada sin un NAS QNAP (ver arriba).

## Créditos

Llamadas a la API y respuestas de prueba de
[pyqvrpro](https://github.com/oblogic7/pyqvrpro) (MIT, Matt Snyder), la
biblioteca de la integración `qvr_pro` de Home Assistant (Apache 2.0).
