# PMP HHHA — Prototipo del Sistema de Gestión del Programa de Mantención Preventiva

Aplicación web local, sin servidor, sin instalación, sin conexión a internet.

## Cómo abrirlo

1. Descarga la carpeta completa (`index.html`, `styles.css`, `app.js`, `xlsxlite.js`).
2. Abre `index.html` con doble clic en un navegador moderno (Chrome, Edge o Firefox actualizados).
3. Listo.

Los datos se guardan en el propio navegador. No salen del computador.

## Primera vez

1. Botón **Cargar maestro** (arriba a la derecha) → selecciona el archivo `.xlsx` del PMP.
   - El sistema lo lee; nunca lo modifica.
   - Detecta los slots disponibles (R2/R3).
   - Importa los resultados ejecutados desde la hoja `Registro_MP-...` al historial de cada equipo.
2. Aparece la lista del **Inventario**. Haz clic en cualquier equipo para abrir su ficha.

## Uso diario

- **Inventario:** buscador, filtros por familia, servicio, estado, mes con programación, alerta 30 días, solo slots.
- **Ficha del equipo:** datos, programación anual (grilla 12 meses), historial de MP, línea de tiempo, ciclo correctivo y pendientes asociados, alertas visibles.
- **Registrar mantención preventiva:** desde la ficha. Resultado SI o causal C1–C8 (texto oficial). Pre-completa el ejecutor según asignación cargada del mes.
- **Ciclo correctivo:** abre desde la ficha o se sugiere automáticamente tras una MP No Operativa, o tras causales C2/C3. Tres rutas (A, B, C) y seis eslabones.
- **Asignación mensual:** descarga planilla CSV del mes, complétala (columna Responsable) y vuelve a cargarla. La asignación cargada es la fuente oficial del mes.
- **Contactos:** agenda por servicio clínico con copia de correos al portapapeles e informe del servicio imprimible.
- **Dashboard / Reportes / Pendientes:** vistas operativas.
- **Anexos imprimibles:** desde la ficha (1, 2.x, 3, 4, 5).

## Grabar tu sesión para iterar conmigo

1. Pulsa **● REC** arriba a la derecha → empieza a grabar.
2. Usa el sistema como lo harías normalmente.
3. Pulsa **■ Detener** → se descargan dos archivos pareados:
   - `pmp-sesion-…json` (recorrido, clicks, vistas, acciones)
   - `pmp-respaldo-…json` (estado completo del sistema en ese momento)
4. Envíame ambos archivos junto con tus observaciones.

Los folios SIGEM y textos largos se redactan automáticamente en la grabación.

## Respaldo, restaurar y borrar

- **Respaldo:** descarga el estado completo como JSON.
- **Importar:** reemplaza el estado actual con un respaldo previo (pide confirmación).
- **Borrar todo:** elimina toda la data local (doble confirmación).

## Reglas duras

R1 a R12 del brief están implementadas. La columna *Responsable MP* del maestro se ignora. Los textos oficiales de C1–C8 son literales. La alerta de 30 días requiere las tres condiciones simultáneas. Recargar el maestro nunca sobrescribe historial, eventos, ciclos ni pendientes. Toda eliminación pide doble confirmación y queda trazada.

## Pendiente para próximas iteraciones

- Planilla de asignación en `.xlsx` con dropdown de validación nativo (hoy es CSV con la lista de técnicos al pie).
- Anexos 2.x específicos por familia (hoy es una versión genérica de chequeo).
- Cierre anual de carpetas y arrastre automático RA al año siguiente.
- Gráficos en el dashboard (hoy son indicadores numéricos).
- Subtareas dentro de pendientes (atributo declarado, sin UI de subtareas aún).
- Apertura del cliente de correo (mailto) con destinatarios desde la agenda (hoy se copia al portapapeles y se imprime el informe).
- Detección automática del año del archivo maestro (hoy usa el año del sistema).
- Persistencia en IndexedDB cuando el volumen exceda los ~4 MB de localStorage.
- Patrón alternado trimestral/semestral de incubadoras por contador interno (hoy se respeta la frecuencia declarada por equipo pero no la alterna automáticamente).
- Adelanto de 15 días hábiles en familias externas: hoy se permite registrar la fecha real, pero no se calcula automáticamente la pertenencia al mes contable.
