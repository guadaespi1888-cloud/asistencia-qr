# Asistencia con QR

Aplicación web para tomar asistencia escolar con códigos QR. Funciona en celulares, tablets y computadoras, y sigue registrando sin Internet.

## Cómo está armada

| Archivo | Qué es |
|---|---|
| `index.html`, `estilos.css`, `app.js` | La página: pantallas, diseño y funcionamiento |
| `informes.js` | Descarga de informes en Excel, PDF y CSV |
| `sw.js`, `manifest.webmanifest`, `iconos/` | Instalación y funcionamiento sin conexión |
| `lib/`, `fuentes/` | Bibliotecas y tipografías incluidas, para no depender de otros sitios |
| `servidor/Codigo.gs` | Copia del script de Google, **sin PIN**. No lo usa la página: se pega en Apps Script |

Los datos de los alumnos **no están en este repositorio**. Viven en una planilla privada de Google; la página los pide a un script que exige PIN.

```
Celular / tablet / PC  →  Script de Google (controla el PIN)  →  Planilla privada
  guarda primero en el dispositivo y envía cuando hay conexión
```

## Actualizar a esta versión

El orden no importa: hasta que hagas el paso 2, la página sigue guardando los presentes como antes y avisa que falta actualizar el script.

### 1. Publicar la página

1. En GitHub, abrí el repositorio y tocá **Add file → Upload files**.
2. Arrastrá **todo el contenido** de la carpeta, incluidas las subcarpetas `lib`, `fuentes`, `iconos` y `servidor`.
3. Tocá **Commit changes**. GitHub Pages publica en uno o dos minutos.

### 2. Actualizar el script de Google

1. Hacé una copia de la planilla: **Archivo → Hacer una copia**.
2. En [script.google.com](https://script.google.com) abrí **Asistencia QR - backend**. Anotá el PIN actual, que está arriba de todo.
3. Borrá el código, pegá el contenido de `servidor/Codigo.gs` y en `const PIN = 'CAMBIAR'` poné tu PIN entre las comillas.
4. Opcional: en `PIN_DOCENTE` poné otro PIN. Quien entre con ese puede tomar asistencia y consultar, pero no modificar alumnos ni cursos.
5. Guardá. Elegí la función `autorizar` y tocá **Ejecutar**: crea las hojas nuevas.
6. **Implementar → Administrar implementaciones → lápiz (Editar) → Versión: Nueva versión → Implementar.** Así la dirección sigue siendo la misma. No uses "Nueva implementación": crearía otra dirección.

### 3. Comprobar

Abrí la página, escaneá un QR y mirá que aparezca en la hoja `Registros`. Los QR ya impresos siguen sirviendo.

## Cuestionarios con las tarjetas

Cada lado de la tarjeta QR tiene una letra: A arriba, B a la derecha, C abajo y D a la izquierda. El alumno la gira para que **la letra elegida quede arriba**.

1. En **Alumnos**, imprimí las tarjetas. **Imprimir grandes** usa una hoja por alumno y se lee desde más lejos.
2. En **Escanear → Cuestionario**, poné un título, escribí la pregunta (opcional) y marcá la respuesta correcta.
3. Tocá **Leer respuestas** y pasá la cámara por el curso. Si un alumno cambia de letra, vale la última.
4. **Nueva** pasa a otra pregunta. **Terminar** muestra los resultados, que se descargan en Excel, PDF o CSV.

El código no cambió: las tarjetas anteriores siguen sirviendo para la asistencia. Los cuestionarios se guardan **solo en el dispositivo donde se toman** y no entran en la copia de seguridad: descargá los resultados.

## Hojas de la planilla

- **Alumnos**, **Registros**, **Hoy** y **Mes**: las de siempre. `Registros` contiene a quienes vinieron (presentes y tarde).
- **Novedades**: ausentes y justificados. En "Hoy" y "Mes" ambos figuran como ausentes.
- **Cierres**, **Cursos**, **Bajas**: días cerrados, cursos creados y alumnos quitados.

No cambies los ID de los alumnos ni los títulos de las columnas.

## Privacidad

- No subas a GitHub el script con el PIN, copias de seguridad ni informes.
- Usá un PIN de 8 caracteres o más, con letras y números. Tras 30 intentos fallidos el acceso se bloquea 10 minutos.
- En equipos compartidos usá **Ajustes → Cerrar sesión**: los datos quedan guardados en el dispositivo mientras la sesión está abierta.
- Descargá una copia de seguridad cada tanto y guardala en un lugar privado.
