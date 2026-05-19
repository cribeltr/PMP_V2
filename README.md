# Sistema PMP HHHA — Primer Prototipo

Sistema web autocontenido para el **Programa de Mantenimiento Preventivo** del Hospital Dr. Hernán Henríquez Aravena (HHHA), Subdepto. de Equipamiento Clínico (SEC), Temuco — Chile.

## Cómo usarlo

1. Abrí `pmp.html` directamente en tu navegador (doble click).
2. En el Dashboard, hacé click en **«Cargar datos demo»** para probar con 10 equipos de ejemplo, o usá **«📁 Cargar maestro»** para importar tu archivo Excel real (`Programación MP 2026.xlsm`).
3. Los datos quedan guardados automáticamente en el navegador (`localStorage`). Funciona 100% offline.
4. Hacé **«⬇ Backup»** cada vez que termines de trabajar para descargar un JSON con todo el estado.

## Qué hace este primer prototipo

Cubre el flujo central descrito en el Brief Operativo v12:

- **Dashboard** con KPIs (equipos activos, MPs ejecutadas, pendientes, en ST, No Operativos) y carga del mes por técnico.
- **Inventario** con búsqueda inmediata (serie, inventario, nombre, marca, modelo, servicio) y filtros por familia, estado y servicio.
- **Ficha 360° lateral** colapsable: datos técnicos, badge de estado, responsable del mes, grilla anual de 12 meses, historial, ciclos correctivos abiertos, timeline. Persiste tras registrar MP.
- **Modal de Registro de MP** rápido (<20 s) con resultado SI / C1-C8 / FS / BAJA.
  - **R10**: el campo "Estado del equipo" sólo aparece cuando el resultado es SI.
  - **R1**: aviso no-bloqueante si el mes no tiene MP programada.
  - **R2**: si se registra una causal, marca `R` automáticamente en el mes siguiente si está vacío.
  - **R6**: aviso de fin de semana sin bloquear.
- **Flujo de Solicitud de Trabajo (R12)**: al registrar C2/C3 o SI+NoOperativo se abre modal con 3 opciones (vincular / crear nuevo con folio SIGEM obligatorio / sólo registrar la causal). Sin correctivos automáticos.
- **Edición y eliminación auditadas del historial** con diff campo a campo y badge `✏ editado`. Doble confirmación al eliminar.
- **Alerta 30 días** (R3 v27): cuenta regresiva o badge rojo en la ficha; cualquier acción posterior cierra la alerta.
- **Promoción de slots** Disponible a equipo activo conservando N° de Carpeta, con PM registrado.
- **Pendientes** con asignado, fecha de compromiso y vencimiento.
- **Reportes** consolidados: equipos en ST, No Operativos, con alerta 30 días vencida.
- **Imprimir terreno**: hoja Carta por técnico/mes con CSS `@page size letter; margin 0`.
- **Carga del Excel maestro** leyendo hojas PMP* y Registro_MP* (R13). Slots estrictos (R4). Identificación por serie primero, inventario después (R9).
- **Backup JSON** exportable e importable.
- **Persistencia local** en 5 claves de `localStorage`.
- **Lista oficial de técnicos del SEC** (10 nombres + "Personal externo").
- **Causales C1-C8** con texto oficial del procedimiento PR-DC-0113/EQ2.1 v10.

## Qué NO incluye este prototipo (siguientes iteraciones)

- Carga de planilla mensual de asignación XLSX (hoy se siembra desde el demo).
- Generación de plantilla XLSX con dropdown nativo de Excel.
- Anexos 1/3/4/5 imprimibles completos del PDF institucional.
- Pestaña Agenda de contactos por servicio.
- Pestaña Informe por servicio con envío directo por mail.
- Diff visual al recargar maestro (5 grupos).
- Grabación de sesión (REC).
- Rutas B y C completas del ciclo correctivo (hoy sólo Ruta A simplificada).
- Inline de SheetJS para ser 100% offline (hoy CDN).

## Arquitectura

Un único archivo HTML autocontenido (`pmp.html`) sin frameworks. JavaScript vanilla. CSS embebido. Dependencia externa: SheetJS desde CDN.

— Prototipo v1 · basado en Brief Operativo v12
