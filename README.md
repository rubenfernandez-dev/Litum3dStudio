# LITUM3D Studio

Abre `index.html` en un navegador con WebGL 2. El editor es estático y no requiere instalación ni conexión. Incluye una imagen de ejemplo. Puedes importar JPG, PNG, WebP y otros formatos que tu navegador pueda decodificar.

En la placa plana, el ancho y el alto corresponden a la cara de la pieza. En las formas envolventes, el diámetro de base corresponde al interior y el relieve se añade hacia fuera. En la poligonal el diámetro se mide entre vértices opuestos del círculo circunscrito. En la cónica, el porcentaje configura el diámetro interior superior. Las fotografías se ajustan a toda la superficie y los perfiles cerrados suavizan la unión de los bordes de la imagen.

El contraluz usa una estimación visual de la luz transmitida según el grosor. Exportar STL descarga una malla binaria de mayor resolución que la vista previa, con coordenadas interpretables en milímetros. La placa queda apoyada sobre su cara lisa y las geometrías envolventes quedan en posición vertical.

## Añadir geometrías

Añade una entrada a `profiles` en `geometry.js` con `label`, `icon`, `closed` y `point(u, v, thickness, options)`. La función devuelve `[x, y, z]` en milímetros para coordenadas `u` y `v` entre 0 y 1. El eje Y es vertical. El grosor cero define el interior o el dorso. Un perfil cerrado comparte la columna de inicio y fin. Si el perfil tiene aristas, usa `segments(count, options)` para alinear la cuadrícula con sus esquinas.

El selector se construye a partir del registro. Si una nueva geometría requiere parámetros, añade sus entradas al panel en `index.html` y conecta su lectura y visibilidad en `studio.js`.

## Ajustar la imagen

Abre **Ajustar imagen** para cambiar brillo, contraste y exposición en EV, girar la foto en incrementos de 90 grados o aplicarle un espejo horizontal. Los cambios se aplican al mapa de grosor de la vista 3D y del STL. **Iluminación** controla el contraluz de la vista previa.

## Soporte de lámpara

Elige una forma cilíndrica, cónica o poligonal y activa **Mostrar soporte en la base**. El soporte añade un aro central con orificio para el portalámparas, brazos y un aro periférico con un escalón de 2 mm que recibe la pantalla. Ajusta el diámetro del orificio, altura interior, grosor, número y ancho de brazos y holgura por lado. Si las medidas impiden generar el soporte, el editor indica qué ajuste revisar.

Usa **Ver desde abajo** para inspeccionar el encaje y **Exportar soporte STL** para descargar la pieza independiente. El botón principal exporta la pantalla. Las medidas son geométricas. El ajuste físico y la resistencia al calor se deben comprobar con el portalámparas y el material finales.

## Usar varias fotos

En **Poligonal**, el número de lados determina las posiciones disponibles. Selecciona una cara para cargar, quitar o editar su foto. En **Plana**, elige de una a tres fotos. Las posiciones ocupan franjas verticales del mismo ancho, de izquierda a derecha, dentro de una única placa.

Al seleccionar o arrastrar varias fotos juntas, se asignan en el orden recibido desde la primera posición. La placa se amplía a dos o tres posiciones automáticamente según la selección. Al subir una sola foto, se reemplaza la posición activa. Una posición vacía conserva el grosor mínimo, con una transición en sus bordes. Los ajustes de imagen son independientes por posición. Las fotos permanecen en memoria al cambiar de geometría o reducir temporalmente el número de posiciones.

**Exportar pieza unida STL** integra la pantalla y el soporte en una sola malla para imprimirlos juntos. La malla conserva las fotos, el orificio y los brazos del soporte. Los botones **Exportar STL** y **Exportar soporte STL** siguen descargando las piezas por separado.

## Zoom y preajustes

Selecciona una cara o posición y abre **Ajustar imagen → Zoom de la foto**. Puedes reducir o ampliar la foto desde el centro entre el 25 % y el 300 %. El zoom se aplica al STL de esa foto. **Restablecer** devuelve la foto seleccionada al 100 %.

En **Preajustes**, escribe un nombre y pulsa **Guardar**. Se conservan la forma, las dimensiones, el grosor, el número de caras o posiciones, el soporte y el contraluz. Vuelve a guardar con el mismo nombre para actualizarlo. Selecciona un preajuste y pulsa **Cargar** para reutilizarlo antes de importar fotos nuevas. Los preajustes se guardan en el navegador y no contienen fotografías ni sus ediciones.

## Borde perimetral

Activa **Borde perimetral → Añadir borde**. El ancho se mide hacia el interior: en la placa recorre los cuatro lados y en las formas envolventes se mide en vertical desde los cantos superior e inferior. La altura adicional se suma al grosor máximo de la litofanía y hace sobresalir el borde hacia fuera. Los ajustes se guardan en los preajustes e intervienen tanto en el STL de la pantalla como en el STL de la pieza unida.

## Fotos en el cilindro

El cilindro divide la circunferencia en posiciones iguales. Selecciona varias fotos de golpe para crear sus posiciones automáticamente, o usa **+** y **−** para ajustar cuántas caben según el diámetro, el alto y el encuadre. Cada foto conserva sus proporciones, incluso si se usa una sola. El espacio restante se imprime con el grosor mínimo. El número de posiciones también se guarda en los preajustes.

## Arco, portavelas y florero

**Arco** crea una pantalla abierta con ángulo regulable de 35° a 330°. El diámetro es el del círculo del que parte el arco. Puedes añadir un borde que recorre sus cuatro cantos y un soporte circular para lámpara, que se descarga como STL separado.

**Portavelas** y **Florero** tienen un fondo sólido integrado de grosor regulable y una boca abierta. El portavelas está pensado para velas LED. Para flores con agua, usa un recipiente interior. Las medidas específicas de cada forma se pueden guardar en preajustes.

El arco, el portavelas y el florero también admiten varias fotos. Puedes seleccionarlas de golpe o ajustar las posiciones con **+** y **−**. Con una sola foto, se centra y mantiene la proporción en la superficie. En los recipientes, el encuadre compensa los cambios de diámetro entre la base, el cuerpo y la boca. El número de posiciones se puede guardar en un preajuste.

En **Geometría**, elige un perfil de recipiente. **Portavelas** ofrece Redondo, Cuenco, Tulipa y Barril. **Florero** ofrece Clásico, Botella, Ánfora y Trompeta. El diámetro indicado corresponde a la base. El perfil elegido se guarda en los preajustes y se aplica al encuadre de las fotos y al STL.

En **Borde perimetral**, deja desactivado **Ajustar bordes por separado** para usar las mismas medidas. Actívalo para configurar por separado **Superior**, **Inferior** y, en la placa o el arco, **Laterales**. Puedes apagar cualquiera de ellos. La configuración se guarda en los preajustes y se aplica al STL, incluida la exportación con soporte unido.

## Pantallas cilíndricas por piezas

En **Cilíndrica**, activa **Pantalla por piezas** e indica el diámetro interior, el alto y el volumen útil de tu impresora. Con el número de sectores en 0, el editor calcula los sectores y las filas que caben. El visor coloca las mallas de los sectores en su posición de montaje.

Descarga el ZIP y abre cada STL en el laminador. Para una pantalla de 500 mm de diámetro interior y 180 mm de alto en una impresora de 220 × 220 × 220 mm, el editor propone 8 sectores de una fila. Abrir el ZIP no requiere conexión. Los refuerzos son piezas curvas que se pegan por el interior sobre uniones a tope. El ZIP incluye un cupón para imprimir dos veces y comprobar el ajuste con un refuerzo. Usa una base o estructura independiente para el portalámparas. El ajuste y la resistencia deben comprobarse con el material y la impresora finales.

Para generar cantos tipo puzle, activa **Cantos tipo puzle**. Puedes introducir el diámetro o la circunferencia interior, el alto, las dimensiones útiles de la impresora, el ancho máximo del sector antes de girarlo, el tamaño de la pestaña y la holgura. Con sectores en 0, se comparan combinaciones de sectores y filas, incluida la rotación en la cama, y se elige la de menos piezas que respeta los límites de este despiece. El ZIP contiene dos STL de prueba y las piezas numeradas. El visor muestra los cantos y los clips de las mallas que se exportan. Activa **Separar las piezas en la vista** para inspeccionar las uniones. Este ajuste visual no modifica los STL.

La configuración inicial usa 220 × 220 × 220 mm de volumen y limita el ancho del sector a 210 mm. Prueba los dos cupones con tu filamento y con la lámpara encendida. La holgura, la visibilidad de las juntas y los soportes en los salientes se comprueban en la impresión física y en el laminador.

En las formas poligonales, cada foto se encuadra según el ancho real y el alto de su cara. Por defecto, **Llenar cara** cubre la superficie con un recorte centrado. Usa los controles de posición y zoom para decidir qué parte queda visible. Elige **Foto completa** si prefieres conservar toda la imagen con márgenes. Cada cara conserva sus propios ajustes.

En todas las geometrías, usa **Encuadre**, **Posición horizontal**, **Posición vertical** y **Zoom** sobre la foto seleccionada. El modo **Llenar espacio** recorta para cubrir la superficie y **Foto completa** conserva la imagen con margen. En el cono y los recipientes el encuadre sigue la variación del diámetro.

### Enganche al aro metálico

En **Pantalla por piezas → Cantos tipo puzle**, activa **Enganche a aro metálico**. La configuración inicial usa un aro exterior de 300 mm y un hueco de 3,70 mm, con la abertura de 3,08 mm de los clips ya probados. Elige el borde, la cantidad de clips por sector y su desplazamiento. La pantalla debe tener un diámetro cercano al del aro para que los clips puedan salir directamente de su canto.

**Ver tramo de prueba en 3D** y **Exportar tramo de prueba** permiten inspeccionar el clip integrado. Al exportar la pantalla, las pestañas se integran en la malla de sus sectores exteriores. Prueba el tramo en la lámpara apagada y fría. La vista previa y el STL no validan la resistencia al peso o al calor.

**Oculto tras el borde** coloca el enganche hacia el interior, sin aumentar la altura de la pantalla. El clip oculto nace directamente de la cara interior de la pantalla, sin una lengüeta entre ambos. **Ajustar pantalla** calcula el diámetro de contacto. Para el aro de 300 mm y un hueco de 3,70 mm, propone 302 mm de diámetro interior de pantalla. El modo **Por fuera del canto** sigue disponible.
