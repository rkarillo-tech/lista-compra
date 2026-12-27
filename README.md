# Lista de la compra

Una lista por tienda, compartida, que funciona también sin cobertura. La misma web sirve para el móvil (se instala como una aplicación) y para el ordenador, donde se ven todas las listas a la vez.

- **Compra**: una lista por tienda. En el móvil se entra en cada una desde **Inicio**, y la flecha **←**, la casa y el «atrás» del móvil vuelven siempre a Inicio; en el ordenador se ven todas a la vez. Toca un artículo para marcarlo; «Quitar» limpia lo comprado.
  - **Cantidades**: escribe «2 leches», «1,5 kg de naranjas» o «pan x3» y la cantidad se separa sola. Se cambia con el **lápiz** del artículo, con − y +.
  - **Precios**, si quieres: se ponen con el lápiz y arriba aparecen el total de la lista y lo que llevas comprado. El último se recuerda para la próxima vez. Con kilos o litros es el precio por kilo o por litro; con gramos, el del envase.
  - **Agrupar por pasillos** (en el lápiz de cada tienda) junta fruta, carne, lácteos, limpieza… El pasillo se adivina por el nombre; si no acierta, se elige en el lápiz del artículo y se recuerda. El botón de las flechas ordena entonces los pasillos.
  - Al escribir, sugiere lo que ya se ha comprado otras veces.
  - Si copias una lista de WhatsApp o de otro sitio y la **pegas** en «Añadir…», cada línea se convierte en un artículo.
  - El botón de las flechas permite **ordenarlos** arrastrando, según el recorrido de la tienda. El orden se recuerda para las siguientes compras.
  - Cuando otra persona añade algo, o le cambia el nombre, la cantidad o la nota, se abre una **ventana** que dice quién, qué y dónde, y se queda hasta que la cierras. «Ver» te lleva hasta ello. Además queda marcado como **Nuevo** hasta que sales de la lista. Lo que marca como comprado o quita no la abre, para no molestar mientras compráis a la vez.
  - Dentro de una lista la pantalla no se apaga, salvo que pasen 10 minutos sin tocarla.
- **Futuras**: lo que quieres comprar más adelante, con foto, cantidad, precio, nota o enlace, y el total de cada lista. El círculo lo marca como comprado.
  - Se reparte en las listas que quieras: Viajes, Regalos, Casa… **+ Nueva lista** las crea y el **lápiz** les cambia el nombre, el color o las elimina. De entrada hay una, «Varios», que también se puede cambiar.
  - La **cámara** hace la foto en el momento; el botón de al lado la elige de la galería.
  - Si pegas un enlace, se abre la ventana para ponerle nombre.
  - En **Android**, con la aplicación instalada, el botón **Compartir** del navegador, de una tienda o de la galería permite elegir «Compra», y aquí llega el producto con su enlace o la **foto**. De varias fotos, solo la primera. En el iPhone no existe esa posibilidad: hay que copiar el enlace y pegarlo, o elegir la foto de la galería.
  - En un **ordenador**, «Copiar imagen» en cualquier web y pegarla en Futuras (Ctrl + V) abre la ventana con esa foto.
  - Cuando toque comprarlo, ábrelo y cámbialo a una tienda.
- **Menú**: qué se come cada día, por semanas. La comida y la cena están siempre a la vista; el **+** de cada día añade otro plato, un desayuno o una merienda.
  - Si pones los **ingredientes** (uno en cada línea, con su cantidad), **Pasar ingredientes a la compra** junta los de toda la semana, suma lo que se repite y los añade a la tienda que elijas. Antes puedes desmarcar lo que ya tengas en casa. Los días pasados no cuentan.
  - Al volver a poner un plato, se sugiere con sus ingredientes. En una semana vacía, **Repetir la semana anterior** copia los platos.
  - **Mover** permite arrastrar cada plato a otro día o a otro momento de esa semana.
  - **Enviar** manda la semana como texto, por WhatsApp o por donde quieras. En un ordenador la copia, para pegarla.
  - Lo de hoy se ve también en **Inicio**.
- **Listas modelo**: lo que se repite (la compra del mes, la maleta), para añadirlo de un toque. En cualquier lista, **Listas modelo** guarda lo que hay en ella y añade lo que falte de las guardadas.
- **Ajustes** (la rueda dentada): tu nombre, para que los demás sepan qué añades tú; tema claro, sepia u oscuro, color de la cabecera, de los botones, de cada tienda y de cada lista de Futuras, tamaño de letra y pantalla encendida. Cada dispositivo tiene los suyos, salvo el color de las tiendas y las listas, que lo ven todos. También permite quitar sugerencias, y eso se quita para todos.
- **+ Nueva lista** crea una tienda con el nombre y el color que quieras. El **lápiz** cambia o elimina una lista o un artículo.

## Cómo funciona

No hay servidor ni base de datos: son archivos HTML que se ejecutan en tu móvil. Solo tienen que estar en una dirección `https`, porque los navegadores no dejan instalar una web abierta como archivo con doble clic. Se usan dos repositorios de GitHub:

| Repositorio | Visibilidad | Contenido |
| --- | --- | --- |
| Este | Público | La aplicación. No contiene datos tuyos. |
| `lista-compra-datos` | **Privado** | `lista.json` (texto, se puede leer y editar a mano) y la carpeta `fotos/` |

Cada móvil guarda su copia y envía los cambios al momento; los de los demás llegan en unos 15 segundos mientras la aplicación está abierta. Si dos personas cambian cosas a la vez, se juntan los cambios de ambas.

Lo que se compra se recuerda en `lista.json`, en `habituales` (los últimos 500 artículos distintos, con su sitio en cada tienda), así que las sugerencias son las mismas en todos los dispositivos. El menú está en `menu` (los últimos 500 platos). En lo que alguien añade o cambia, `de` es su nombre y `tocado`, cuándo. Para que deje de sugerir algo, quítalo en **Ajustes → Sugerencias al escribir**.

### Cuánto ocupan las fotos

Antes de guardarse, cada foto se reduce a 1200 píxeles de lado, así que pasa de varios megas a unos cientos de KB como mucho. GitHub recomienda no pasar de 1 GB por repositorio: caben miles. Las que se quitan siguen contando, porque quedan en el historial.

## 1. Publicar la aplicación

1. Sube esta carpeta a un repositorio **público** (GitHub Pages gratis lo exige).
2. En ese repositorio: **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.
3. En un par de minutos estará en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPOSITORIO/`.

## 2. Compartir la lista

Lo hace una sola persona, una vez. En la aplicación, **Compartir → Quiero compartir la mía**, que lleva a los dos pasos en GitHub:

1. Crear el repositorio privado `lista-compra-datos`.
2. Crear la llave (un *fine-grained token*). En **Repository access** elige **Only select repositories** y marca solo `lista-compra-datos`. El permiso **Contents: Read and write** ya viene puesto.

Pega los dos datos y pulsa **Enviar invitación**. Los demás solo abren el enlace; no necesitan cuenta de GitHub.

Si recibes una invitación y tienes datos locales, la aplicación te pedirá confirmación antes de añadirlos al repositorio de destino. Esto incluye las fotos, las sugerencias y el menú. Si ya compartes otra lista, primero deben enviarse los cambios pendientes. Al cambiar de repositorio, la lista anterior se queda en el suyo.

**Desconectar este dispositivo** conserva la copia local y deja de sincronizarla en todas las pestañas de ese navegador. Si después quieres compartir esa copia en otro repositorio, tendrás que confirmar que quieres mezclar los datos.

> **El enlace de invitación lleva la llave dentro.** Quien lo tenga puede ver y cambiar la lista, pero nada más de tu GitHub. Para echar a alguien, borra la llave en [GitHub → Fine-grained tokens](https://github.com/settings/personal-access-tokens), crea otra, ponla en **Compartir** y vuelve a invitar a los demás.

## 3. Ponerla en el móvil

- **Android (Chrome)**: menú ⋮ → **Añadir a pantalla de inicio**.
- **iPhone (Safari)**: Compartir → **Añadir a pantalla de inicio**. En el iPhone la aplicación instalada no comparte datos con Safari, así que ábrela desde el icono y pega ahí la invitación: **Me han pasado una invitación**.

## Recuperar algo borrado

Cada cambio queda en el historial del repositorio de datos (**Commits**). Eso incluye las fotos: aunque las quites de la lista, siguen en el historial.

## Desarrollo

Sin dependencias ni compilación. Hace falta Node 22.

```sh
npm run demo   # con un GitHub simulado: repositorio demo/lista, llave prueba
npm start      # conectada al GitHub real
npm test       # pruebas de todo lo que no es pantalla
```

Para publicar una versión basta con subir los cambios: quien tenga la aplicación abierta verá «Hay versión nueva · Actualizar». Si añades un archivo, apúntalo también en la lista `ARCHIVOS` de `sw.js`.
